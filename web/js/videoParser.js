(function (global) {
  'use strict';

  const DIRECT_MEDIA_RE = /\.(mp4|webm|ogg|ogv|m4v|mov|mp3|wav)(\?.*)?(#.*)?$/i;

  function sanitizeHttpUrl(candidate) {
    if (!candidate || typeof candidate !== 'string') return null;
    const trimmed = candidate.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      return parsed;
    } catch (_err) {
      return null;
    }
  }

  function extractIframeSrc(input) {
    const trimmed = (input || '').trim();
    if (!trimmed.toLowerCase().includes('<iframe')) return trimmed;
    const match = trimmed.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    if (!match) return '';
    return (match[1] || match[2] || match[3] || '').trim();
  }

  function parseTimeToSeconds(rawTime) {
    if (!rawTime) return 0;
    if (/^\d+$/.test(rawTime)) return Number(rawTime);
    const match = rawTime.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
    if (!match) return 0;
    const h = Number(match[1] || 0);
    const m = Number(match[2] || 0);
    const s = Number(match[3] || 0);
    return h * 3600 + m * 60 + s;
  }

  function getOriginParam() {
    if (global.location && (global.location.protocol === 'http:' || global.location.protocol === 'https:')) {
      return global.location.origin;
    }
    return '';
  }

  function parseVideoInput(rawInput) {
    const extracted = extractIframeSrc(rawInput);
    if (!extracted) {
      return { ok: false, kind: 'none', error: 'Enter a video URL or embed snippet.' };
    }

    const url = sanitizeHttpUrl(extracted);
    if (!url) {
      return {
        ok: false,
        kind: 'invalid',
        error: 'Please enter a valid http:// or https:// video link or <iframe> snippet.'
      };
    }

    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    const path = url.pathname;
    const originParam = getOriginParam();

    // 1. YouTube videos, live streams, shorts, embeds, and playlists
    if (host === 'youtu.be' || host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
      const listId = url.searchParams.get('list') || '';
      let videoId = '';

      if (host === 'youtu.be') {
        videoId = path.replace(/^\/+/, '').split('/')[0];
      } else if (path === '/watch') {
        videoId = url.searchParams.get('v') || '';
      } else if (path.startsWith('/embed/') || path.startsWith('/live/') || path.startsWith('/shorts/')) {
        videoId = path.split('/')[2] || '';
      }

      if (videoId) {
        const start = parseTimeToSeconds(url.searchParams.get('t') || url.searchParams.get('start'));
        const params = new URLSearchParams({
          enablejsapi: '1',
          rel: '0',
          modestbranding: '1',
          playsinline: '1'
        });
        if (listId) params.set('list', listId);
        if (start > 0) params.set('start', String(start));
        if (originParam) params.set('origin', originParam);

        return {
          ok: true,
          kind: 'youtube',
          label: listId ? 'YouTube Video + List' : 'YouTube',
          youtubeId: videoId,
          playlistId: listId,
          startSeconds: start,
          embedUrl: 'https://www.youtube.com/embed/' + encodeURIComponent(videoId) + '?' + params.toString(),
          externalUrl: url.href
        };
      }

      if (listId && (path === '/playlist' || path === '/embed/videoseries')) {
        const params = new URLSearchParams({
          list: listId,
          enablejsapi: '1',
          rel: '0'
        });
        if (originParam) params.set('origin', originParam);
        return {
          ok: true,
          kind: 'youtube-playlist',
          label: 'YouTube Playlist',
          youtubeId: '',
          playlistId: listId,
          embedUrl: 'https://www.youtube.com/embed/videoseries?' + params.toString(),
          externalUrl: url.href
        };
      }
    }

    // 2. Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = path.match(/\/(?:video\/)?(\d+)/);
      if (match) {
        return {
          ok: true,
          kind: 'iframe',
          label: 'Vimeo',
          embedUrl: 'https://player.vimeo.com/video/' + match[1],
          externalUrl: url.href
        };
      }
    }

    // 3. Twitch
    if (host === 'twitch.tv' || host === 'player.twitch.tv') {
      const parentHost = global.location && global.location.hostname ? global.location.hostname : '';
      if (!parentHost) {
        return {
          ok: false,
          kind: 'invalid',
          error: 'Twitch embeds require running over http://localhost (use start.bat / serve.ps1).'
        };
      }
      const videoMatch = path.match(/^\/videos\/(\d+)/);
      if (videoMatch) {
        return {
          ok: true,
          kind: 'iframe',
          label: 'Twitch VOD',
          embedUrl: 'https://player.twitch.tv/?video=' + encodeURIComponent(videoMatch[1]) + '&parent=' + encodeURIComponent(parentHost),
          externalUrl: url.href
        };
      }
      const channel = url.searchParams.get('channel') || path.replace(/^\/+/, '').split('/')[0];
      if (channel) {
        return {
          ok: true,
          kind: 'iframe',
          label: 'Twitch Stream',
          embedUrl: 'https://player.twitch.tv/?channel=' + encodeURIComponent(channel) + '&parent=' + encodeURIComponent(parentHost),
          externalUrl: url.href
        };
      }
    }

    // 4. Google Drive share URL -> /preview
    if (host === 'drive.google.com') {
      const fileMatch = path.match(/\/file\/d\/([^/]+)/);
      if (fileMatch) {
        return {
          ok: true,
          kind: 'iframe',
          label: 'Google Drive',
          embedUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(fileMatch[1]) + '/preview',
          externalUrl: url.href
        };
      }
    }

    // 5. Loom
    if (host === 'loom.com') {
      const loomMatch = path.match(/\/(?:share|embed)\/([a-zA-Z0-9]+)/);
      if (loomMatch) {
        return {
          ok: true,
          kind: 'iframe',
          label: 'Loom',
          embedUrl: 'https://www.loom.com/embed/' + encodeURIComponent(loomMatch[1]),
          externalUrl: url.href
        };
      }
    }

    // 6. Direct HTML5 Video / Audio URL
    if (DIRECT_MEDIA_RE.test(url.href)) {
      return {
        ok: true,
        kind: 'html5',
        label: 'Direct Video',
        directUrl: url.href,
        externalUrl: url.href
      };
    }

    // 7. Generic HTTPS iframe player URL
    return {
      ok: true,
      kind: 'iframe',
      label: 'Web Embed (' + host + ')',
      embedUrl: url.href,
      externalUrl: url.href
    };
  }

  function resolvePlaceDescriptor(place) {
    if (!place) {
      return {
        kind: 'ambient',
        label: 'Study Studio',
        displayName: 'Rainy Midnight Cafe',
        ambientScene: 'rainy-cafe'
      };
    }

    if (place.sourceType === 'ambient') {
      return {
        kind: 'ambient',
        label: 'Ambient Place',
        displayName: place.name,
        ambientScene: place.ambientScene || 'rainy-cafe'
      };
    }

    if (place.sourceType === 'local') {
      return {
        kind: 'local',
        label: 'Local Video',
        displayName: place.name,
        localFileId: place.localFileId || '',
        localFileName: place.localFileName || place.name
      };
    }

    const parsed = parseVideoInput(place.rawInput);
    if (!parsed.ok) {
      return {
        kind: 'error',
        label: 'Invalid Source',
        displayName: place.name,
        error: parsed.error
      };
    }
    return Object.assign({}, parsed, { displayName: place.name });
  }

  function resolveSessionDescriptor(session, playlist, placesMap) {
    if (!session) {
      return null;
    }

    if (session.sourceMode === 'favorite') {
      const place = placesMap.get(session.placeId);
      if (place) {
        return resolvePlaceDescriptor(place);
      }
    }

    if (session.sourceMode === 'url' && session.rawUrl) {
      const parsed = parseVideoInput(session.rawUrl);
      if (parsed.ok) {
        return Object.assign({}, parsed, { displayName: parsed.label });
      }
      return {
        kind: 'error',
        label: 'Invalid URL',
        displayName: 'Invalid URL',
        error: parsed.error
      };
    }

    if (session.sourceMode === 'local') {
      return {
        kind: 'local',
        label: 'Local Video',
        displayName: session.localFileName || 'Local Video',
        localFileId: session.localFileId || '',
        localFileName: session.localFileName || 'Local Video'
      };
    }

    // Fallback: 'default' mode uses playlist's pinned Favorite Place (or built-in studio)
    const pinnedPlace = playlist && playlist.pinnedPlaceId ? placesMap.get(playlist.pinnedPlaceId) : null;
    if (pinnedPlace) {
      const desc = resolvePlaceDescriptor(pinnedPlace);
      desc.viaPinnedPlace = true;
      return desc;
    }

    return {
      kind: 'ambient',
      label: 'Study Studio',
      displayName: 'Rainy Midnight Cafe',
      ambientScene: 'rainy-cafe',
      viaPinnedPlace: false
    };
  }

  global.VideoParser = {
    parseVideoInput: parseVideoInput,
    resolvePlaceDescriptor: resolvePlaceDescriptor,
    resolveSessionDescriptor: resolveSessionDescriptor,
    sanitizeHttpUrl: sanitizeHttpUrl
  };
})(window);
