export type ResolvedStreamMode = 'embed' | 'network' | 'transcode';

export interface ResolvedStream {
  ok: true;
  mode: ResolvedStreamMode;
  platform: string;
  originalUrl: string;
  playbackUrl: string;
  embedUrl?: string;
  isDirectMedia?: boolean;
  isHls?: boolean;
  isDash?: boolean;
  reason: string;
}

export interface StreamResolveError {
  ok: false;
  error: string;
}

export type StreamResolveResult = ResolvedStream | StreamResolveError;

const DIRECT_VIDEO_EXT_RE = /\.(mp4|webm|ogv|ogg|m4v|mov|mkv|avi|flv|wmv)(\?.*|#.*)?$/i;
const DIRECT_AUDIO_EXT_RE = /\.(mp3|wav|aac|m4a|flac|opus)(\?.*|#.*)?$/i;
const HLS_EXT_RE = /\.m3u8(\?.*|#.*)?$/i;
const DASH_EXT_RE = /\.mpd(\?.*|#.*)?$/i;
const BLOCKED_SCHEME_RE = /^\s*(javascript|data|vbscript|file|blob|about|chrome|edge):/i;
const HAS_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const DOMAIN_LIKE_RE = /^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/|\?|#|$)/;
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;
const NON_EMBEDDABLE_YT_LIST_RE = /^(RD|LM|LL|WL|FL)/i;

/**
 * Valid non-YouTube HTTPS identity Referer used by desktop Electron & mobile WebView
 * embedded players. Sending "https://www.youtube.com/" as Referer on /embed/ requests
 * triggers YouTube's self-referer anti-spoofing block (Error code: 152 - 4), while
 * omitting Referer (or sending file://) triggers Error 153.
 */
export const APP_EMBED_REFERER = 'https://com.adb.videoplayer/';

/**
 * Returns true only for YouTube playlists that work reliably in /embed/ players.
 * Auto-generated Mix/Radio (RD...) and personal (LL/LM/WL/FL) lists fail in embeds.
 */
export function isEmbeddableYouTubePlaylist(listId: string | null | undefined): boolean {
  const trimmed = (listId || '').trim();
  if (!trimmed) return false;
  return !NON_EMBEDDABLE_YT_LIST_RE.test(trimmed);
}

/**
 * Pure helper for Electron webRequest.onBeforeSendHeaders to ensure embedded video
 * players receive a valid HTTPS app Referer and standard Chrome User-Agent.
 */
export function rewriteEmbedRequestHeaders(
  requestUrl: string,
  rawHeaders: Record<string, string>,
  resourceType?: string
): Record<string, string> {
  const headers: Record<string, string> = { ...rawHeaders };
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return headers;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === '127.0.0.1' || host === 'localhost') {
    return headers;
  }

  // Strip Electron/app tokens from User-Agent so video platforms serve standard Chrome playback
  const uaKey = Object.keys(headers).find((k) => k.toLowerCase() === 'user-agent');
  if (uaKey && headers[uaKey]) {
    headers[uaKey] = headers[uaKey]
      .replace(/\s+Electron\/[^\s]+/gi, '')
      .replace(/\s+adb-video-player\/[^\s]+/gi, '');
  }

  const isYouTubeHost =
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com');
  const isYouTubeEmbedPath = isYouTubeHost && parsed.pathname.toLowerCase().startsWith('/embed/');
  const isKnownEmbedHost =
    isYouTubeHost ||
    host === 'vimeo.com' ||
    host.endsWith('.vimeo.com') ||
    host === 'dailymotion.com' ||
    host.endsWith('.dailymotion.com') ||
    host === 'facebook.com' ||
    host.endsWith('.facebook.com') ||
    host === 'tiktok.com' ||
    host.endsWith('.tiktok.com') ||
    host === 'instagram.com' ||
    host.endsWith('.instagram.com') ||
    host === 'twitch.tv' ||
    host.endsWith('.twitch.tv') ||
    host === 'loom.com' ||
    host.endsWith('.loom.com') ||
    host === 'streamable.com' ||
    host.endsWith('.streamable.com') ||
    host === 'rumble.com' ||
    host.endsWith('.rumble.com');

  if (!isKnownEmbedHost) {
    return headers;
  }

  // Normalize Referer key casing so we never send duplicate headers
  let existingRef = '';
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === 'referer') {
      existingRef = headers[key] || '';
      delete headers[key];
    }
  }

  const lowerRef = existingRef.toLowerCase();
  const isMissingOrLocalRef =
    !existingRef ||
    lowerRef.startsWith('file://') ||
    lowerRef.startsWith('http://127.0.0.1') ||
    lowerRef.startsWith('http://localhost');
  const isSelfYouTubeRef =
    lowerRef.startsWith('https://www.youtube.com') ||
    lowerRef.startsWith('https://youtube.com') ||
    lowerRef.startsWith('https://m.youtube.com') ||
    lowerRef.startsWith('https://www.youtube-nocookie.com') ||
    lowerRef.startsWith('https://youtu.be');

  if (isYouTubeEmbedPath && (isMissingOrLocalRef || isSelfYouTubeRef)) {
    headers['Referer'] = APP_EMBED_REFERER;
  } else if (isMissingOrLocalRef && (resourceType === 'subFrame' || !resourceType || isYouTubeEmbedPath)) {
    headers['Referer'] = APP_EMBED_REFERER;
  } else if (existingRef) {
    headers['Referer'] = existingRef;
  }

  // Remove opaque Origin: null / file:// sent by packaged Electron file:// windows
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === 'origin') {
      const val = (headers[key] || '').trim().toLowerCase();
      if (val === 'null' || val.startsWith('file://')) {
        delete headers[key];
      }
    }
  }

  return headers;
}

/**
 * Pure helper for Electron webRequest.onHeadersReceived to strip frame-blocking
 * headers (X-Frame-Options & CSP frame-ancestors) on external subframes so Direct Page
 * mode renders embed-restricted videos inside the player stage.
 */
export function stripFrameBlockingHeaders(
  requestUrl: string,
  responseHeaders: Record<string, string[]>,
  resourceType?: string
): Record<string, string[]> {
  if (resourceType && resourceType !== 'subFrame') {
    return responseHeaders;
  }
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return responseHeaders;
  }
  const host = parsed.hostname.toLowerCase();
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || host === '127.0.0.1' || host === 'localhost') {
    return responseHeaders;
  }

  const next: Record<string, string[]> = {};
  for (const [key, values] of Object.entries(responseHeaders)) {
    const lower = key.toLowerCase();
    if (lower === 'x-frame-options') {
      continue;
    }
    if (lower === 'content-security-policy' && Array.isArray(values)) {
      const cleaned = values
        .map((v) => v.replace(/frame-ancestors\s+[^;]*(;|$)/gi, '').trim())
        .filter(Boolean);
      if (cleaned.length > 0) {
        next[key] = cleaned;
      }
      continue;
    }
    next[key] = values;
  }
  return next;
}

/**
 * Safely extracts an embed URL if the user pastes a full <iframe> snippet.
 * Never evaluates or injects HTML — only extracts the quoted src attribute.
 */
export function extractUrlFromInput(rawInput: string): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return '';

  if (/<iframe[\s>]/i.test(trimmed)) {
    const srcMatch = trimmed.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    if (srcMatch) {
      return (srcMatch[1] || srcMatch[2] || srcMatch[3] || '').trim();
    }
  }

  return trimmed;
}

/**
 * Parses YouTube timestamp formats like "90", "120s", "1m30s", "1h2m3s" into seconds.
 */
export function parseTimeOffsetSec(raw: string | null): number {
  if (!raw) return 0;
  const trimmed = raw.trim().toLowerCase();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  if (/^\d+s$/.test(trimmed)) return Number(trimmed.slice(0, -1));
  const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

function normalizeParentHost(hostHint?: string): string {
  const candidate = (hostHint || '').trim().toLowerCase();
  if (candidate && /^[a-z0-9.-]+$/.test(candidate)) {
    return candidate;
  }
  return 'localhost';
}

function normalizeCandidateUrl(rawInput: string): { url?: URL; normalized?: string; error?: string } {
  const extracted = extractUrlFromInput(rawInput);
  if (!extracted) {
    return { error: 'Please paste a video or stream URL.' };
  }

  if (BLOCKED_SCHEME_RE.test(extracted)) {
    return { error: 'Unsupported or unsafe URL scheme. Only HTTP/HTTPS stream links are allowed.' };
  }

  let candidate = extracted;
  if (!HAS_SCHEME_RE.test(candidate)) {
    // Reject unknown custom schemes like "ftp:..." or "mailto:..."
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      return { error: 'Only HTTP, HTTPS, HLS, or RTSP stream links are supported.' };
    }
    if (DOMAIN_LIKE_RE.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return { error: 'Please enter a valid video URL (for example: https://youtu.be/... or https://facebook.com/...).' };
    }
  }

  try {
    const parsed = new URL(candidate);
    const proto = parsed.protocol.toLowerCase();
    if (proto !== 'http:' && proto !== 'https:' && proto !== 'rtsp:' && proto !== 'rtmp:') {
      return { error: 'Only HTTP, HTTPS, RTSP, and RTMP stream protocols are allowed.' };
    }
    if (!parsed.hostname) {
      return { error: 'The stream link is missing a valid website domain.' };
    }
    return { url: parsed, normalized: parsed.toString() };
  } catch {
    return { error: 'Invalid URL format. Please check the link and try again.' };
  }
}

function resolveYouTube(parsed: URL): StreamResolveResult | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const isYtDomain =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com';

  if (!isYtDomain) return null;

  // Handle YouTube attribution_link redirect URLs (e.g. /attribution_link?u=%2Fwatch%3Fv%3D...)
  let targetUrl = parsed;
  if (parsed.pathname === '/attribution_link' && parsed.searchParams.get('u')) {
    try {
      targetUrl = new URL(parsed.searchParams.get('u')!, 'https://www.youtube.com');
    } catch {
      targetUrl = parsed;
    }
  }

  const segments = targetUrl.pathname.split('/').filter(Boolean);
  let videoId = '';
  const listId = targetUrl.searchParams.get('list') || '';
  const startSec = parseTimeOffsetSec(targetUrl.searchParams.get('t') || targetUrl.searchParams.get('start'));

  if (host === 'youtu.be') {
    videoId = segments[0] || '';
  } else if (targetUrl.pathname === '/watch' || segments[0] === 'watch') {
    videoId = targetUrl.searchParams.get('v') || '';
  } else if (segments[0] === 'shorts' || segments[0] === 'live' || segments[0] === 'embed' || segments[0] === 'v' || segments[0] === 'e') {
    videoId = segments[1] || '';
  } else if (segments[0] === 'playlist' && isEmbeddableYouTubePlaylist(listId)) {
    const params = new URLSearchParams({
      list: listId,
      autoplay: '1',
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      iv_load_policy: '3'
    });
    const embedUrl = `https://www.youtube.com/embed/videoseries?${params.toString()}`;
    return {
      ok: true,
      mode: 'embed',
      platform: 'YouTube Playlist',
      originalUrl: parsed.toString(),
      playbackUrl: embedUrl,
      embedUrl,
      reason: 'YouTube Playlist Video Player'
    };
  }

  if (videoId && YOUTUBE_ID_RE.test(videoId)) {
    const params = new URLSearchParams({
      autoplay: '1',
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      iv_load_policy: '3'
    });
    if (startSec > 0) params.set('start', String(startSec));
    if (isEmbeddableYouTubePlaylist(listId)) {
      params.set('list', listId);
    }

    const embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
    const label = segments[0] === 'shorts' ? 'YouTube Shorts' : segments[0] === 'live' ? 'YouTube Live' : 'YouTube';
    return {
      ok: true,
      mode: 'embed',
      platform: label,
      originalUrl: parsed.toString(),
      playbackUrl: embedUrl,
      embedUrl,
      reason: `${label} Video Player`
    };
  }

  // Never fall through and render the full YouTube homepage/channel/search webpage inside the video player
  return {
    ok: false,
    error: 'Please paste a specific YouTube video or playlist link (not a YouTube homepage, channel, or search page).'
  };
}

function resolveFacebook(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const isFbDomain =
    host === 'facebook.com' ||
    host === 'm.facebook.com' ||
    host === 'web.facebook.com' ||
    host === 'fb.watch' ||
    host === 'fb.com';

  if (!isFbDomain) return null;

  // Already a Facebook video plugin embed URL
  if (parsed.pathname.toLowerCase().startsWith('/plugins/video.php')) {
    const embedUrl = parsed.toString();
    return {
      ok: true,
      mode: 'embed',
      platform: 'Facebook Video',
      originalUrl: embedUrl,
      playbackUrl: embedUrl,
      embedUrl,
      reason: 'Facebook Embedded Player'
    };
  }

  // Normalize mobile subdomains so Facebook's official video plugin resolves reliably
  const canonical = new URL(parsed.toString());
  if (host === 'm.facebook.com' || host === 'web.facebook.com' || host === 'fb.com') {
    canonical.hostname = 'www.facebook.com';
  }
  const cleanHref = canonical.toString();
  const isReel = /\/reel\//i.test(canonical.pathname) || /\/share\/r\//i.test(canonical.pathname);
  const params = new URLSearchParams({
    href: cleanHref,
    show_text: 'false',
    autoplay: 'true',
    allowfullscreen: 'true'
  });
  const embedUrl = `https://www.facebook.com/plugins/video.php?${params.toString()}`;
  return {
    ok: true,
    mode: 'embed',
    platform: isReel ? 'Facebook Reel' : 'Facebook Video',
    originalUrl: parsed.toString(),
    playbackUrl: embedUrl,
    embedUrl,
    reason: isReel ? 'Facebook Reel Stream' : 'Facebook Video Stream'
  };
}

function resolveVimeo(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null;

  const match = parsed.pathname.match(/(?:\/(?:video|channels\/[^/]+|groups\/[^/]+\/videos|album\/\d+\/video|ondemand\/[^/]+))?\/(\d+)(?:\/([a-f0-9]+))?/i);
  if (!match) return null;
  const videoId = match[1];
  const privacyHash = match[2] || parsed.searchParams.get('h') || '';
  const params = new URLSearchParams({ autoplay: '1' });
  if (privacyHash) params.set('h', privacyHash);
  const embedUrl = `https://player.vimeo.com/video/${encodeURIComponent(videoId)}?${params.toString()}`;
  return {
    ok: true,
    mode: 'embed',
    platform: 'Vimeo',
    originalUrl: parsed.toString(),
    playbackUrl: embedUrl,
    embedUrl,
    reason: 'Vimeo Stream Player'
  };
}

function resolveDailymotion(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'dailymotion.com' && host !== 'dai.ly' && host !== 'geo.dailymotion.com') return null;

  let videoId = '';
  if (host === 'dai.ly') {
    videoId = parsed.pathname.replace(/^\//, '').split('/')[0] || '';
  } else {
    const m = parsed.pathname.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]+)/i);
    videoId = m?.[1] || parsed.searchParams.get('video') || '';
  }
  if (!videoId) return null;

  const embedUrl = `https://www.dailymotion.com/embed/video/${encodeURIComponent(videoId)}?autoplay=1`;
  return {
    ok: true,
    mode: 'embed',
    platform: 'Dailymotion',
    originalUrl: parsed.toString(),
    playbackUrl: embedUrl,
    embedUrl,
    reason: 'Dailymotion Stream Player'
  };
}

function resolveTwitch(parsed: URL, parentHostHint?: string): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'twitch.tv' && host !== 'm.twitch.tv' && host !== 'clips.twitch.tv' && host !== 'player.twitch.tv') {
    return null;
  }

  const parent = normalizeParentHost(parentHostHint);
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'clips.twitch.tv' && segments[0]) {
    const embedUrl = `https://clips.twitch.tv/embed?clip=${encodeURIComponent(segments[0])}&parent=${encodeURIComponent(parent)}&autoplay=true`;
    return {
      ok: true,
      mode: 'embed',
      platform: 'Twitch Clip',
      originalUrl: parsed.toString(),
      playbackUrl: embedUrl,
      embedUrl,
      reason: 'Twitch Clip Player'
    };
  }

  if (segments[0] === 'videos' && segments[1]) {
    const embedUrl = `https://player.twitch.tv/?video=${encodeURIComponent(segments[1])}&parent=${encodeURIComponent(parent)}&autoplay=true`;
    return {
      ok: true,
      mode: 'embed',
      platform: 'Twitch VOD',
      originalUrl: parsed.toString(),
      playbackUrl: embedUrl,
      embedUrl,
      reason: 'Twitch VOD Player'
    };
  }

  if (segments[1] === 'clip' && segments[2]) {
    const embedUrl = `https://clips.twitch.tv/embed?clip=${encodeURIComponent(segments[2])}&parent=${encodeURIComponent(parent)}&autoplay=true`;
    return {
      ok: true,
      mode: 'embed',
      platform: 'Twitch Clip',
      originalUrl: parsed.toString(),
      playbackUrl: embedUrl,
      embedUrl,
      reason: 'Twitch Clip Player'
    };
  }

  if (segments[0] && segments[0] !== 'directory' && segments[0] !== 'downloads') {
    const embedUrl = `https://player.twitch.tv/?channel=${encodeURIComponent(segments[0])}&parent=${encodeURIComponent(parent)}&autoplay=true`;
    return {
      ok: true,
      mode: 'embed',
      platform: 'Twitch Live',
      originalUrl: parsed.toString(),
      playbackUrl: embedUrl,
      embedUrl,
      reason: 'Twitch Live Stream'
    };
  }

  return null;
}

function resolveTikTok(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'tiktok.com' && host !== 'm.tiktok.com') return null;

  const match = parsed.pathname.match(/\/(?:video|embed\/v2|embed)\/(\d+)/i);
  if (!match) return null;
  const embedUrl = `https://www.tiktok.com/embed/v2/${encodeURIComponent(match[1])}`;
  return {
    ok: true,
    mode: 'embed',
    platform: 'TikTok',
    originalUrl: parsed.toString(),
    playbackUrl: embedUrl,
    embedUrl,
    reason: 'TikTok Stream Player'
  };
}

function resolveInstagram(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'instagram.com') return null;

  const match = parsed.pathname.match(/\/(?:reel|reels|p|tv)\/([a-zA-Z0-9_-]+)/i);
  if (!match) return null;
  const embedUrl = `https://www.instagram.com/p/${encodeURIComponent(match[1])}/embed`;
  return {
    ok: true,
    mode: 'embed',
    platform: 'Instagram',
    originalUrl: parsed.toString(),
    playbackUrl: embedUrl,
    embedUrl,
    reason: 'Instagram Video Embed'
  };
}

function resolveGoogleDrive(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase();
  if (host !== 'drive.google.com') return null;

  const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  const fileId = fileMatch?.[1] || parsed.searchParams.get('id') || '';
  if (!fileId) return null;

  const embedUrl = `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
  return {
    ok: true,
    mode: 'embed',
    platform: 'Google Drive',
    originalUrl: parsed.toString(),
    playbackUrl: embedUrl,
    embedUrl,
    reason: 'Google Drive Video Preview'
  };
}

function resolveLoom(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'loom.com') return null;

  const match = parsed.pathname.match(/\/(?:share|embed)\/([a-f0-9]+)/i);
  if (!match) return null;

  const embedUrl = `https://www.loom.com/embed/${encodeURIComponent(match[1])}?autoplay=1`;
  return {
    ok: true,
    mode: 'embed',
    platform: 'Loom',
    originalUrl: parsed.toString(),
    playbackUrl: embedUrl,
    embedUrl,
    reason: 'Loom Video Player'
  };
}

function resolveStreamable(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'streamable.com') return null;

  const match = parsed.pathname.match(/^\/(?:e\/)?([a-zA-Z0-9]+)/);
  if (!match) return null;

  const embedUrl = `https://streamable.com/e/${encodeURIComponent(match[1])}?autoplay=1`;
  return {
    ok: true,
    mode: 'embed',
    platform: 'Streamable',
    originalUrl: parsed.toString(),
    playbackUrl: embedUrl,
    embedUrl,
    reason: 'Streamable Video Player'
  };
}

function resolveRumble(parsed: URL): ResolvedStream | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'rumble.com') return null;

  const embedMatch = parsed.pathname.match(/^\/embed\/([a-zA-Z0-9_-]+)/i);
  if (embedMatch) {
    const embedUrl = `https://rumble.com/embed/${encodeURIComponent(embedMatch[1])}/`;
    return {
      ok: true,
      mode: 'embed',
      platform: 'Rumble',
      originalUrl: parsed.toString(),
      playbackUrl: embedUrl,
      embedUrl,
      reason: 'Rumble Stream Player'
    };
  }
  return null;
}

/**
 * Resolves any user-provided stream URL or <iframe> embed snippet into a safe,
 * ready-to-play stream descriptor supporting YouTube, Facebook, Vimeo, Dailymotion,
 * Twitch, TikTok, Instagram, Google Drive, Loom, Streamable, Rumble, Direct Media,
 * HLS/DASH, RTSP/RTMP, and generic web embeds.
 */
export function resolveStreamUrl(rawInput: string, parentHostHint?: string): StreamResolveResult {
  const norm = normalizeCandidateUrl(rawInput);
  if (!norm.url || !norm.normalized) {
    return { ok: false, error: norm.error || 'Invalid stream URL.' };
  }

  const parsed = norm.url;
  const fullUrl = norm.normalized;
  const proto = parsed.protocol.toLowerCase();

  // RTSP / RTMP require FFmpeg bridge (Desktop Electron)
  if (proto === 'rtsp:' || proto === 'rtmp:') {
    return {
      ok: true,
      mode: 'transcode',
      platform: proto.replace(':', '').toUpperCase(),
      originalUrl: fullUrl,
      playbackUrl: fullUrl,
      reason: `${proto.replace(':', '').toUpperCase()} Network Stream`
    };
  }

  // Known web video platforms
  const platformResolvers = [
    () => resolveYouTube(parsed),
    () => resolveFacebook(parsed),
    () => resolveVimeo(parsed),
    () => resolveDailymotion(parsed),
    () => resolveTwitch(parsed, parentHostHint),
    () => resolveTikTok(parsed),
    () => resolveInstagram(parsed),
    () => resolveGoogleDrive(parsed),
    () => resolveLoom(parsed),
    () => resolveStreamable(parsed),
    () => resolveRumble(parsed)
  ];

  for (const resolver of platformResolvers) {
    const matched = resolver();
    if (matched) return matched;
  }

  // HLS (.m3u8) / DASH (.mpd)
  if (HLS_EXT_RE.test(parsed.pathname) || HLS_EXT_RE.test(fullUrl)) {
    return {
      ok: true,
      mode: 'network',
      platform: 'HLS Stream',
      originalUrl: fullUrl,
      playbackUrl: fullUrl,
      isHls: true,
      reason: 'HLS (.m3u8) Live / VOD Stream'
    };
  }

  if (DASH_EXT_RE.test(parsed.pathname) || DASH_EXT_RE.test(fullUrl)) {
    return {
      ok: true,
      mode: 'network',
      platform: 'DASH Stream',
      originalUrl: fullUrl,
      playbackUrl: fullUrl,
      isDash: true,
      reason: 'DASH (.mpd) Adaptive Stream'
    };
  }

  // Direct HTML5 video/audio URLs
  if (DIRECT_VIDEO_EXT_RE.test(parsed.pathname)) {
    const ext = parsed.pathname.split('.').pop()?.toUpperCase() || 'VIDEO';
    return {
      ok: true,
      mode: 'network',
      platform: `Direct ${ext}`,
      originalUrl: fullUrl,
      playbackUrl: fullUrl,
      isDirectMedia: true,
      reason: `Direct ${ext} Network Stream`
    };
  }

  if (DIRECT_AUDIO_EXT_RE.test(parsed.pathname)) {
    const ext = parsed.pathname.split('.').pop()?.toUpperCase() || 'AUDIO';
    return {
      ok: true,
      mode: 'network',
      platform: `Direct ${ext}`,
      originalUrl: fullUrl,
      playbackUrl: fullUrl,
      isDirectMedia: true,
      reason: `Direct ${ext} Audio Stream`
    };
  }

  // Generic HTTP/HTTPS website or third-party embed URL -> open in sandboxed Web Stream Player
  const hostLabel = parsed.hostname.replace(/^www\./, '');
  return {
    ok: true,
    mode: 'embed',
    platform: 'Web Stream',
    originalUrl: fullUrl,
    playbackUrl: fullUrl,
    embedUrl: fullUrl,
    reason: `Web Stream (${hostLabel})`
  };
}
