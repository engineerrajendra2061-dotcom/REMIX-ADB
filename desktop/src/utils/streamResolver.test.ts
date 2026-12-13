import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_EMBED_REFERER,
  extractUrlFromInput,
  isEmbeddableYouTubePlaylist,
  parseTimeOffsetSec,
  resolveStreamUrl,
  rewriteEmbedRequestHeaders,
  stripFrameBlockingHeaders
} from './streamResolver';

test('resolves YouTube watch, youtu.be, shorts, live, and playlist links', () => {
  const watch = resolveStreamUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s');
  assert.equal(watch.ok, true);
  if (watch.ok) {
    assert.equal(watch.mode, 'embed');
    assert.equal(watch.platform, 'YouTube');
    assert.match(watch.embedUrl || '', /^https:\/\/www\.youtube\.com\/embed\/dQw4w9WgXcQ\?/);
    assert.match(watch.embedUrl || '', /start=90/);
  }

  const shortLink = resolveStreamUrl('youtu.be/dQw4w9WgXcQ');
  assert.equal(shortLink.ok, true);
  if (shortLink.ok) {
    assert.equal(shortLink.mode, 'embed');
    assert.match(shortLink.embedUrl || '', /^https:\/\/www\.youtube\.com\/embed\/dQw4w9WgXcQ\?/);
  }

  const shorts = resolveStreamUrl('https://youtube.com/shorts/abcDEF12345');
  assert.equal(shorts.ok, true);
  if (shorts.ok) {
    assert.equal(shorts.platform, 'YouTube Shorts');
    assert.match(shorts.embedUrl || '', /embed\/abcDEF12345/);
  }

  const live = resolveStreamUrl('https://m.youtube.com/live/jfKfPfyJRdk');
  assert.equal(live.ok, true);
  if (live.ok) {
    assert.equal(live.platform, 'YouTube Live');
    assert.match(live.embedUrl || '', /embed\/jfKfPfyJRdk/);
  }

  const playlist = resolveStreamUrl('https://www.youtube.com/playlist?list=PL1234567890');
  assert.equal(playlist.ok, true);
  if (playlist.ok) {
    assert.equal(playlist.platform, 'YouTube Playlist');
    assert.match(playlist.embedUrl || '', /embed\/videoseries\?list=PL1234567890/);
  }
});

test('resolves Facebook video, watch, reel, mobile, and fb.watch links', () => {
  const fbWatch = resolveStreamUrl('https://www.facebook.com/watch/?v=123456789012345');
  assert.equal(fbWatch.ok, true);
  if (fbWatch.ok) {
    assert.equal(fbWatch.mode, 'embed');
    assert.equal(fbWatch.platform, 'Facebook Video');
    assert.match(fbWatch.embedUrl || '', /^https:\/\/www\.facebook\.com\/plugins\/video\.php\?/);
    assert.match(fbWatch.embedUrl || '', /123456789012345/);
  }

  const fbReel = resolveStreamUrl('https://m.facebook.com/reel/9876543210');
  assert.equal(fbReel.ok, true);
  if (fbReel.ok) {
    assert.equal(fbReel.platform, 'Facebook Reel');
    assert.match(fbReel.embedUrl || '', /www\.facebook\.com%2Freel%2F9876543210/);
  }

  const fbShort = resolveStreamUrl('fb.watch/abcd1234/');
  assert.equal(fbShort.ok, true);
  if (fbShort.ok) {
    assert.equal(fbShort.mode, 'embed');
    assert.equal(fbShort.platform, 'Facebook Video');
    assert.match(fbShort.embedUrl || '', /plugins\/video\.php\?/);
  }
});

test('resolves Vimeo, Dailymotion, Twitch, TikTok, Instagram, Drive, Loom, and Streamable', () => {
  const vimeo = resolveStreamUrl('https://vimeo.com/76979871');
  assert.equal(vimeo.ok, true);
  if (vimeo.ok) assert.match(vimeo.embedUrl || '', /^https:\/\/player\.vimeo\.com\/video\/76979871/);

  const dm = resolveStreamUrl('https://dai.ly/x8abcde');
  assert.equal(dm.ok, true);
  if (dm.ok) assert.match(dm.embedUrl || '', /^https:\/\/www\.dailymotion\.com\/embed\/video\/x8abcde/);

  const twitch = resolveStreamUrl('https://www.twitch.tv/videos/192837465', 'localhost');
  assert.equal(twitch.ok, true);
  if (twitch.ok) assert.match(twitch.embedUrl || '', /^https:\/\/player\.twitch\.tv\/\?video=192837465&parent=localhost/);

  const tiktok = resolveStreamUrl('https://www.tiktok.com/@creator/video/7123456789012345678');
  assert.equal(tiktok.ok, true);
  if (tiktok.ok) assert.equal(tiktok.embedUrl, 'https://www.tiktok.com/embed/v2/7123456789012345678');

  const ig = resolveStreamUrl('https://www.instagram.com/reel/Cx12345AbCd/');
  assert.equal(ig.ok, true);
  if (ig.ok) assert.equal(ig.embedUrl, 'https://www.instagram.com/p/Cx12345AbCd/embed');

  const drive = resolveStreamUrl('https://drive.google.com/file/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ/view?usp=sharing');
  assert.equal(drive.ok, true);
  if (drive.ok) assert.equal(drive.embedUrl, 'https://drive.google.com/file/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ/preview');

  const loom = resolveStreamUrl('https://www.loom.com/share/abcdef1234567890abcdef1234567890');
  assert.equal(loom.ok, true);
  if (loom.ok) assert.match(loom.embedUrl || '', /^https:\/\/www\.loom\.com\/embed\/abcdef1234567890abcdef1234567890/);

  const streamable = resolveStreamUrl('https://streamable.com/abc123');
  assert.equal(streamable.ok, true);
  if (streamable.ok) assert.match(streamable.embedUrl || '', /^https:\/\/streamable\.com\/e\/abc123/);
});

test('resolves direct media, HLS/DASH, pasted iframe snippets, and generic web links', () => {
  const mp4 = resolveStreamUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4');
  assert.equal(mp4.ok, true);
  if (mp4.ok) {
    assert.equal(mp4.mode, 'network');
    assert.equal(mp4.isDirectMedia, true);
  }

  const hls = resolveStreamUrl('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
  assert.equal(hls.ok, true);
  if (hls.ok) {
    assert.equal(hls.mode, 'network');
    assert.equal(hls.isHls, true);
  }

  const iframeInput = '<iframe width="560" height="315" src="https://www.youtube.com/embed/dQw4w9WgXcQ" frameborder="0"></iframe>';
  assert.equal(extractUrlFromInput(iframeInput), 'https://www.youtube.com/embed/dQw4w9WgXcQ');
  const fromIframe = resolveStreamUrl(iframeInput);
  assert.equal(fromIframe.ok, true);
  if (fromIframe.ok) {
    assert.equal(fromIframe.platform, 'YouTube');
    assert.match(fromIframe.embedUrl || '', /youtube\.com\/embed\/dQw4w9WgXcQ/);
  }

  const genericWeb = resolveStreamUrl('https://archive.org/embed/BigBuckBunny_124');
  assert.equal(genericWeb.ok, true);
  if (genericWeb.ok) {
    assert.equal(genericWeb.mode, 'embed');
    assert.equal(genericWeb.platform, 'Web Stream');
    assert.equal(genericWeb.embedUrl, 'https://archive.org/embed/BigBuckBunny_124');
  }
});

test('rejects dangerous schemes and malformed inputs', () => {
  for (const bad of [
    '',
    '   ',
    'javascript:alert(1)',
    '  JAVASCRIPT:void(0)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'vbscript:msgbox(1)',
    '<iframe src="javascript:alert(1)"></iframe>',
    'not a valid url at all'
  ]) {
    const res = resolveStreamUrl(bad);
    assert.equal(res.ok, false, `Expected rejection for: ${bad}`);
  }
});

test('parseTimeOffsetSec parses numeric and h/m/s timestamps', () => {
  assert.equal(parseTimeOffsetSec('45'), 45);
  assert.equal(parseTimeOffsetSec('120s'), 120);
  assert.equal(parseTimeOffsetSec('2m15s'), 135);
  assert.equal(parseTimeOffsetSec('1h2m3s'), 3723);
  assert.equal(parseTimeOffsetSec(null), 0);
});

test('strips YouTube Mix/Radio playlists (RD...) and rejects non-video YouTube pages while preserving real playlists', () => {
  const radioUrl =
    'https://www.youtube.com/watch?v=YK5ft2xmyaM&list=RDYK5ft2xmyaM&start_radio=1&pp=ygUPcmVzaGFtIGthIHJ1bWFs';
  const radio = resolveStreamUrl(radioUrl);
  assert.equal(radio.ok, true);
  if (radio.ok) {
    assert.equal(radio.mode, 'embed');
    assert.equal(radio.platform, 'YouTube');
    assert.match(radio.embedUrl || '', /^https:\/\/www\.youtube\.com\/embed\/YK5ft2xmyaM\?/);
    assert.match(radio.embedUrl || '', /iv_load_policy=3/);
    assert.doesNotMatch(radio.embedUrl || '', /[?&]list=/);
    assert.doesNotMatch(radio.embedUrl || '', /enablejsapi=/);
  }

  const realPlaylistVideo = resolveStreamUrl('https://www.youtube.com/watch?v=YK5ft2xmyaM&list=PL1234567890&t=30');
  assert.equal(realPlaylistVideo.ok, true);
  if (realPlaylistVideo.ok) {
    assert.match(realPlaylistVideo.embedUrl || '', /list=PL1234567890/);
    assert.match(realPlaylistVideo.embedUrl || '', /start=30/);
  }

  const attrLink = resolveStreamUrl('https://www.youtube.com/attribution_link?u=%2Fwatch%3Fv%3DYK5ft2xmyaM%26feature%3Dshare');
  assert.equal(attrLink.ok, true);
  if (attrLink.ok) {
    assert.match(attrLink.embedUrl || '', /^https:\/\/www\.youtube\.com\/embed\/YK5ft2xmyaM\?/);
  }

  // Never open full YouTube homepage, channel, or search pages inside the player
  for (const ytPage of [
    'https://www.youtube.com/',
    'https://www.youtube.com/@zeemusiccompany',
    'https://www.youtube.com/results?search_query=music'
  ]) {
    const res = resolveStreamUrl(ytPage);
    assert.equal(res.ok, false, `Expected rejection for non-video YouTube page: ${ytPage}`);
  }

  assert.equal(isEmbeddableYouTubePlaylist('RDYK5ft2xmyaM'), false);
  assert.equal(isEmbeddableYouTubePlaylist('RDMMabc'), false);
  assert.equal(isEmbeddableYouTubePlaylist('LL'), false);
  assert.equal(isEmbeddableYouTubePlaylist('WL'), false);
  assert.equal(isEmbeddableYouTubePlaylist('PLabc123'), true);
});

test('rewriteEmbedRequestHeaders prevents YouTube Error 152-4 self-referer and cleans Electron UA', () => {
  // Self-referer https://www.youtube.com/ on /embed/ triggers Error 152-4 and must be replaced
  const selfRef = rewriteEmbedRequestHeaders(
    'https://www.youtube.com/embed/YK5ft2xmyaM?autoplay=1',
    {
      referer: 'https://www.youtube.com/',
      Origin: 'null',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 adb-video-player/2.0.0 Chrome/126.0.0.0 Electron/31.7.7 Safari/537.36'
    },
    'subFrame'
  );
  assert.equal(selfRef.Referer, APP_EMBED_REFERER);
  assert.equal('referer' in selfRef, false);
  assert.equal('Origin' in selfRef, false);
  assert.doesNotMatch(selfRef['User-Agent'], /Electron\//);
  assert.doesNotMatch(selfRef['User-Agent'], /adb-video-player\//);

  // Missing or localhost referer on /embed/ also receives APP_EMBED_REFERER
  const localRef = rewriteEmbedRequestHeaders(
    'https://www.youtube.com/embed/YK5ft2xmyaM?autoplay=1',
    { Referer: 'http://127.0.0.1:51234/embed-host' },
    'subFrame'
  );
  assert.equal(localRef.Referer, APP_EMBED_REFERER);

  // Inner player API calls keep their legitimate /embed/ Referer
  const innerApi = rewriteEmbedRequestHeaders(
    'https://www.youtube.com/youtubei/v1/player',
    { Referer: 'https://www.youtube.com/embed/YK5ft2xmyaM?autoplay=1' },
    'xhr'
  );
  assert.equal(innerApi.Referer, 'https://www.youtube.com/embed/YK5ft2xmyaM?autoplay=1');
});

test('stripFrameBlockingHeaders removes X-Frame-Options and CSP frame-ancestors for external subFrames', () => {
  const stripped = stripFrameBlockingHeaders(
    'https://www.youtube.com/watch?v=YK5ft2xmyaM',
    {
      'X-Frame-Options': ['SAMEORIGIN'],
      'Content-Security-Policy': ["default-src 'self'; frame-ancestors 'self' https://youtube.com; script-src 'self'"],
      'Content-Type': ['text/html']
    },
    'subFrame'
  );
  assert.equal('X-Frame-Options' in stripped, false);
  assert.doesNotMatch(stripped['Content-Security-Policy'][0], /frame-ancestors/i);
  assert.match(stripped['Content-Security-Policy'][0], /default-src 'self'/);
  assert.deepEqual(stripped['Content-Type'], ['text/html']);

  // Non-subFrame responses remain untouched
  const mainFrame = stripFrameBlockingHeaders(
    'https://www.youtube.com/watch?v=YK5ft2xmyaM',
    { 'X-Frame-Options': ['SAMEORIGIN'] },
    'mainFrame'
  );
  assert.deepEqual(mainFrame['X-Frame-Options'], ['SAMEORIGIN']);
});
