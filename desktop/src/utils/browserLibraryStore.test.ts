import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addBookmark,
  addEntryToPlaylist,
  clearPlaylist,
  copyEntry,
  createFolder,
  createPlaylist,
  createSeedState,
  deleteMediaItems,
  deleteSavedQueue,
  findDuplicates,
  hydrateEntries,
  hydrateHistory,
  mergeSettings,
  moveEntry,
  removeBookmark,
  removeEntry,
  removeFolder,
  removePlaylist,
  renamePlaylist,
  reorderEntries,
  savePlaybackPosition,
  saveQueue,
  searchLibrary,
  serializePlaylistExport,
  toggleFavorite,
  upsertMedia
} from './browserLibraryStore';
import { findActiveCues, parseSubtitleContent } from './subtitles';

test('playlist, nested folder, entry reorder, move/copy, and non-destructive removal work cleanly', () => {
  const state = createSeedState('2026-03-01T12:00:00.000Z');
  const plA = createPlaylist(state, { name: 'Action Reels', color: '#e50914' });
  const plB = createPlaylist(state, { name: 'Archive', color: '#38bdf8' });
  renamePlaylist(state, plA.id, 'Action Cinema', 'Updated desc');
  assert.equal(state.playlists.find((p) => p.id === plA.id)?.name, 'Action Cinema');

  const rootFolder = createFolder(state, plA.id, null, 'Trilogies');
  const subFolder = createFolder(state, plA.id, rootFolder.id, 'Part 1');
  assert.equal(subFolder.parentFolderId, rootFolder.id);

  const m1 = upsertMedia(state, {
    filePath: 'local://clip1.mp4',
    fileName: 'clip1.mp4',
    fileSize: 5000,
    durationSec: 60,
    width: 1920,
    height: 1080,
    fps: 60,
    videoCodec: 'h264',
    audioCodec: 'aac',
    bitrate: 4000000,
    thumbnailPath: null,
    audioTracks: [],
    subtitleTracks: [],
    isMissing: false
  });
  const m2 = upsertMedia(state, {
    filePath: 'local://clip2.mp4',
    fileName: 'clip2.mp4',
    fileSize: 5000,
    durationSec: 60,
    width: 1920,
    height: 1080,
    fps: 60,
    videoCodec: 'h264',
    audioCodec: 'aac',
    bitrate: 4000000,
    thumbnailPath: null,
    audioTracks: [],
    subtitleTracks: [],
    isMissing: false
  });

  const e1 = addEntryToPlaylist(state, plA.id, subFolder.id, m1.id);
  const e2 = addEntryToPlaylist(state, plA.id, subFolder.id, m2.id);
  reorderEntries(state, plA.id, subFolder.id, [e2.id, e1.id]);
  const entriesA = hydrateEntries(state, plA.id);
  assert.equal(entriesA[0].id, e2.id);

  const copied = copyEntry(state, e1.id, plB.id, null);
  assert.equal(copied.playlistId, plB.id);
  moveEntry(state, e2.id, plB.id, null);
  assert.equal(hydrateEntries(state, plB.id).length, 2);

  // Duplicates detection matches m1 and m2
  const dups = findDuplicates(state);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].items.length, 2);

  // Removing folder moves entries up to root instead of losing them
  removeFolder(state, rootFolder.id);
  assert.equal(state.folders.some((f) => f.id === subFolder.id), false);
  assert.equal(hydrateEntries(state, plA.id)[0].folderId, null);

  removeEntry(state, e1.id);
  assert.equal(hydrateEntries(state, plA.id).length, 0);
  clearPlaylist(state, plB.id);
  assert.equal(hydrateEntries(state, plB.id).length, 0);
  removePlaylist(state, plB.id);
  assert.equal(state.playlists.some((p) => p.id === plB.id), false);
});

test('favorites, bookmarks, history, search, queues, cascade deletion, export, and settings merge work', () => {
  const state = createSeedState();
  const target = state.media[1];

  assert.equal(toggleFavorite(state, target.id), true);
  const bm = addBookmark(state, target.id, 6.5, 'Bass Drop');
  assert.equal(state.bookmarks.some((b) => b.id === bm.id), true);
  removeBookmark(state, bm.id);
  assert.equal(state.bookmarks.some((b) => b.id === bm.id), false);

  savePlaybackPosition(state, target.id, 4.2, 12, true, state.playlists[0].id);
  assert.equal(hydrateHistory(state, 10)[0].mediaId, target.id);

  const search = searchLibrary(state, 'Midnight');
  assert.equal(search.media.length, 1);
  assert.equal(search.media[0].id, target.id);

  const sq = saveQueue(state, 'Focus Queue', [target.id]);
  assert.equal(state.savedQueues[0].id, sq.id);

  const m3u = serializePlaylistExport(state, state.playlists[0].id, 'm3u');
  assert.ok(m3u?.content.startsWith('#EXTM3U'));

  const del = deleteMediaItems(state, [target.id]);
  assert.equal(del.deletedCount, 1);
  assert.equal(state.savedQueues.some((q) => q.id === sq.id), false);
  deleteSavedQueue(state, 'nonexistent');

  const merged = mergeSettings({
    interface: { ...state.settings.interface, theme: 'pitch-black' }
  });
  assert.equal(merged.interface.theme, 'pitch-black');
  assert.equal(merged.audio.bands.length, 10);
});

test('subtitle parser parses SRT and ASS with sync offset', () => {
  const srt = `1\n00:00:01,000 --> 00:00:03,500\nHello <b>ADB</b>!\n\n2\n00:00:04,000 --> 00:00:06,000\nLine 1\\NLine 2`;
  const cues = parseSubtitleContent(srt, '.srt');
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'Hello ADB!');
  assert.equal(findActiveCues(cues, 2.0, 0).length, 1);
  assert.equal(findActiveCues(cues, 2.0, 1.5).length, 0);

  const ass = `[Events]\nDialogue: 0,0:00:02.00,0:00:05.00,Default,,0,0,0,,{\\i1}Gaming Mode{\\i0}`;
  const assCues = parseSubtitleContent(ass, '.ass');
  assert.equal(assCues.length, 1);
  assert.equal(assCues[0].text, 'Gaming Mode');
});
