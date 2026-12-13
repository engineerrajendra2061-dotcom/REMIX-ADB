import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const execFileAsync = promisify(execFile);

const { AdbDatabase } = require('../dist-electron/electron/database.js');
const {
  FFMPEG_BIN,
  FFPROBE_BIN,
  probeMediaFile,
  generateVideoThumbnail,
  canChromiumDirectPlay
} = require('../dist-electron/electron/ffmpegService.js');
const { LocalMediaServer } = require('../dist-electron/electron/mediaServer.js');
const { parseSubtitleContent, findActiveCues } = require('../dist-electron/src/utils/subtitles.js');

test('SQLite database persists playlists, nested folders, entries, move/copy, duplicates, and settings across restarts', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-db-test-'));
  const diskVideo = path.join(tmpDir, 'sample-keep-on-disk.mp4');
  const dupVideo = path.join(tmpDir, 'sample-copy.mp4');
  fs.writeFileSync(diskVideo, 'fake-mp4-bytes-123456');
  fs.writeFileSync(dupVideo, 'fake-mp4-bytes-123456');

  const db1 = new AdbDatabase(tmpDir);
  await db1.init();

  const plA = db1.createPlaylist({ name: 'Action Movies', color: '#e50914' });
  const plB = db1.createPlaylist({ name: 'Watch Later', color: '#ff2a3c' });

  const rootFolder = db1.createPlaylistFolder(plA.id, null, 'Trilogies');
  const nestedFolder = db1.createPlaylistFolder(plA.id, rootFolder.id, 'Part 1-3');
  assert.equal(nestedFolder.parentFolderId, rootFolder.id);

  const m1 = db1.upsertMediaItem({
    filePath: diskVideo,
    fileName: 'sample-keep-on-disk.mp4',
    fileSize: 21,
    durationSec: 120,
    width: 3840,
    height: 2160,
    fps: 60,
    videoCodec: 'h264',
    audioCodec: 'aac',
    bitrate: 15000000,
    thumbnailPath: null,
    audioTracks: [{ index: 0, streamIndex: 1, language: 'eng', title: 'Main', codec: 'aac', channels: 2 }],
    subtitleTracks: [],
    isMissing: false
  });

  const m2 = db1.upsertMediaItem({
    filePath: dupVideo,
    fileName: 'sample-copy.mp4',
    fileSize: 21,
    durationSec: 120,
    width: 1920,
    height: 1080,
    fps: 30,
    videoCodec: 'h264',
    audioCodec: 'aac',
    bitrate: 5000000,
    thumbnailPath: null,
    audioTracks: [],
    subtitleTracks: [],
    isMissing: false
  });

  const e1 = db1.addEntryToPlaylist(plA.id, nestedFolder.id, m1.id);
  const e2 = db1.addEntryToPlaylist(plA.id, nestedFolder.id, m2.id);

  // Reorder entries
  db1.reorderEntries(plA.id, nestedFolder.id, [e2.id, e1.id]);
  const reordered = db1.getPlaylistEntries(plA.id);
  assert.equal(reordered[0].id, e2.id);
  assert.equal(reordered[0].folderId, nestedFolder.id);

  // Copy & Move between playlists
  const copied = db1.copyEntry(e1.id, plB.id, null);
  assert.equal(copied.playlistId, plB.id);
  db1.moveEntry(e2.id, plB.id, null);
  assert.equal(db1.getPlaylistEntries(plB.id).length, 2);

  // Removing entry MUST NOT delete original disk file
  db1.removeEntry(e1.id);
  assert.equal(fs.existsSync(diskVideo), true);

  // Duplicates detection
  const dups = db1.findDuplicates();
  assert.equal(dups.length, 1);
  assert.equal(dups[0].items.length, 2);

  // Favorites, bookmarks, position & settings persistence
  assert.equal(db1.toggleFavorite(m1.id), true);
  const bm = db1.addBookmark(m1.id, 65.2, 'Key Scene');
  assert.equal(db1.listBookmarks(m1.id).length, 1);
  db1.savePlaybackPosition(m1.id, 42.5, 120, true, plA.id);
  const settings = db1.getSettings();
  settings.interface.theme = 'pitch-black';
  settings.playback.defaultSpeed = 1.5;
  db1.saveSettings(settings);
  db1.flushSync();

  // Re-open SQLite DB from disk simulating app restart
  const db2 = new AdbDatabase(tmpDir);
  await db2.init();
  assert.ok(db2.listPlaylists().some((p) => p.name === 'Action Movies'));
  assert.equal(db2.getPlaylistFolders(plA.id).length, 2);
  assert.equal(db2.getMediaById(m1.id)?.lastPositionSec, 42.5);
  assert.equal(db2.getMediaById(m1.id)?.isFavorite, true);
  assert.equal(db2.listBookmarks(m1.id)[0]?.label, 'Key Scene');
  db2.removeBookmark(bm.id);
  assert.equal(db2.listBookmarks(m1.id).length, 0);
  assert.equal(db2.listHistory(10).length, 1);
  assert.equal(db2.getSettings().interface.theme, 'pitch-black');
  assert.equal(db2.getSettings().playback.defaultSpeed, 1.5);
  db1.close();
  db2.close();

  try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch {}
});

test('SQLite v2 migration backup, saved_queues, import_jobs, clearPlaylistEntries, and restore work safely', async () => {
  const initSqlJs = require('sql.js');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-v2-mig-test-'));
  const diskVideo = path.join(tmpDir, 'keep-video.mp4');
  fs.writeFileSync(diskVideo, 'video-bytes-v1');

  // Create a legacy v0 SQLite database before opening with AdbDatabase
  const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
  const SQL = await initSqlJs({ locateFile: () => wasmPath });
  const legacyDb = new SQL.Database();
  legacyDb.run(`
    PRAGMA user_version = 0;
    CREATE TABLE playlists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#e50914',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO playlists VALUES ('pl_legacy1', 'Legacy Dance List', 'Preserved across v2', '#e50914', 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
  `);
  const dbPath = path.join(tmpDir, 'adb-video-player.sqlite');
  fs.writeFileSync(dbPath, Buffer.from(legacyDb.export()));
  legacyDb.close();

  const db = new AdbDatabase(tmpDir);
  await db.init();

  // Verify pre-migration automatic backup exists and legacy playlist survived
  const backupPath = path.join(tmpDir, 'adb-video-player.v0.backup.sqlite');
  assert.equal(fs.existsSync(backupPath), true);
  assert.ok(db.listPlaylists().some((p) => p.id === 'pl_legacy1' && p.name === 'Legacy Dance List'));
  assert.equal(db.getDatabasePath(), dbPath);

  // Test saved_queues CRUD
  const media = db.upsertMediaItem({
    filePath: diskVideo,
    fileName: 'keep-video.mp4',
    fileSize: 15,
    durationSec: 45,
    width: 1920,
    height: 1080,
    fps: 30,
    videoCodec: 'h264',
    audioCodec: 'aac',
    bitrate: 3000000,
    thumbnailPath: null,
    audioTracks: [],
    subtitleTracks: [],
    isMissing: false
  });
  db.addEntryToPlaylist('pl_legacy1', null, media.id);
  const sq = db.saveQueue('Night Chill Queue', [media.id]);
  assert.equal(sq.name, 'Night Chill Queue');
  assert.deepEqual(db.listSavedQueues()[0]?.mediaIds, [media.id]);
  db.deleteSavedQueue(sq.id);
  assert.equal(db.listSavedQueues().length, 0);

  // Test import_jobs CRUD
  const job = db.recordImportJob({
    sourcePath: 'C:\\Videos\\Batch1',
    jobType: 'folder',
    status: 'failed',
    errorMessage: '1 unreadable file',
    totalFiles: 3,
    importedFiles: 2
  });
  assert.equal(db.listImportJobs(10)[0]?.id, job.id);
  assert.equal(db.listImportJobs(10)[0]?.status, 'failed');
  db.clearImportJobs();
  assert.equal(db.listImportJobs(10).length, 0);

  // Test clearPlaylistEntries preserves disk media file
  db.clearPlaylistEntries('pl_legacy1');
  assert.equal(db.getPlaylistEntries('pl_legacy1').length, 0);
  assert.equal(fs.existsSync(diskVideo), true);

  // Test replaceDatabaseBuffer rejects garbage and accepts valid backup
  assert.equal(db.replaceDatabaseBuffer(Buffer.from('not-a-sqlite-db')), false);
  const backupBytes = fs.readFileSync(backupPath);
  assert.equal(db.replaceDatabaseBuffer(backupBytes), true);
  assert.equal(fs.existsSync(path.join(tmpDir, 'adb-video-player.pre-restore.backup.sqlite')), true);
  assert.ok(db.listPlaylists().some((p) => p.name === 'Legacy Dance List'));

  db.close();
  try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch {}
});

test('Subtitle parser supports SRT, VTT, and ASS with sync offset', () => {
  const srt = `1\n00:00:01,000 --> 00:00:03,500\nHello <b>ADB</b>!\n\n2\n00:00:04,000 --> 00:00:06,000\nLine 1\\NLine 2`;
  const srtCues = parseSubtitleContent(srt, '.srt');
  assert.equal(srtCues.length, 2);
  assert.equal(srtCues[0].text, 'Hello ADB!');
  assert.equal(findActiveCues(srtCues, 2.0, 0).length, 1);
  assert.equal(findActiveCues(srtCues, 2.0, 1.5).length, 0);

  const ass = `[Events]\nDialogue: 0,0:00:02.00,0:00:05.00,Default,,0,0,0,,{\\i1}Gaming Mode{\\i0}`;
  const assCues = parseSubtitleContent(ass, '.ass');
  assert.equal(assCues.length, 1);
  assert.equal(assCues[0].text, 'Gaming Mode');
});

test('FFmpeg probes, generates thumbnail, and streams MP4/MKV via LocalMediaServer', async () => {
  assert.ok(fs.existsSync(FFMPEG_BIN), 'Bundled ffmpeg-static binary should exist');
  assert.ok(fs.existsSync(FFPROBE_BIN), 'Bundled ffprobe-static binary should exist');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-media-test-'));
  const sampleMp4 = path.join(tmpDir, 'test.mp4');
  const sampleMkv = path.join(tmpDir, 'test.mkv');
  const thumbJpg = path.join(tmpDir, 'thumbs', 'test.jpg');

  // Generate 2-second test video with color bars + sine wave audio
  await execFileAsync(FFMPEG_BIN, [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc=duration=2:size=640x360:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    sampleMp4
  ]);
  await execFileAsync(FFMPEG_BIN, ['-y', '-i', sampleMp4, '-c', 'copy', sampleMkv]);

  const probe = await probeMediaFile(sampleMp4);
  assert.equal(probe.width, 640);
  assert.equal(probe.height, 360);
  assert.ok(probe.durationSec >= 1.5);
  assert.equal(probe.audioTracks.length, 1);
  assert.equal(canChromiumDirectPlay(sampleMp4, probe.videoCodec, probe.audioCodec, 0), true);
  assert.equal(canChromiumDirectPlay(sampleMkv, probe.videoCodec, probe.audioCodec, 0), true);
  assert.equal(canChromiumDirectPlay(sampleMkv, probe.videoCodec, 'ac3', 0), false);
  assert.equal(canChromiumDirectPlay(sampleMkv, probe.videoCodec, probe.audioCodec, 1), false);

  const thumbOk = await generateVideoThumbnail(sampleMp4, thumbJpg, probe.durationSec);
  assert.equal(thumbOk, true);
  assert.ok(fs.statSync(thumbJpg).size > 500);

  const server = new LocalMediaServer(path.join(tmpDir, 'thumbs'), () => ({ hwAccel: false, threads: 2 }));
  await server.start();
  try {
    const directRes = await fetch(server.buildDirectUrl(sampleMp4), { headers: { Range: 'bytes=0-1023' } });
    assert.equal(directRes.status, 206);

    const streamRes = await fetch(
      server.buildTranscodeUrl({
        input: sampleMkv,
        videoCodec: probe.videoCodec,
        audioCodec: probe.audioCodec,
        audioStreamIndex: 0,
        startSec: 0,
        forceTranscode: false
      })
    );
    assert.equal(streamRes.status, 200);
    const buf = await streamRes.arrayBuffer();
    assert.ok(buf.byteLength > 1000);
  } finally {
    server.stop();
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch {}
  }
});

test('Debian .deb archive builder preserves UNIX modes, LongLink paths, and ar odd-byte padding', async () => {
  const {
    createTarGzBuffer,
    createDebBuffer,
    parseDebMembers,
    inspectTarGzEntries
  } = await import('../scripts/debArchive.mjs');

  const controlTar = createTarGzBuffer([
    { path: './control', type: 'file', mode: 0o644, content: Buffer.from('Package: adb-video-player\nVersion: 1.0.0\nArchitecture: amd64\n') },
    { path: './postinst', type: 'file', mode: 0o755, content: Buffer.from('#!/bin/bash\necho ok\n') }
  ]);
  const longPath = `./opt/ADB Video Player/resources/${'deep_subdir/'.repeat(9)}ffmpeg-linux-x64-bin`;
  const dataTar = createTarGzBuffer([
    { path: './opt', type: 'dir', mode: 0o755 },
    { path: './opt/ADB Video Player/adb-video-player', type: 'file', mode: 0o755, content: Buffer.from('\x7fELFodd') },
    { path: longPath, type: 'file', mode: 0o755, content: Buffer.from('\x7fELF') }
  ]);

  const deb = createDebBuffer(controlTar, dataTar);
  const members = parseDebMembers(deb);
  assert.equal(members['debian-binary']?.toString('ascii'), '2.0\n');

  const ctl = inspectTarGzEntries(members['control.tar.gz']);
  assert.equal(ctl.find((e) => e.path === './postinst')?.mode, 0o755);

  const dat = inspectTarGzEntries(members['data.tar.gz']);
  const longEnt = dat.find((e) => e.path === longPath);
  assert.ok(longEnt, 'Expected >100-char GNU LongLink path to roundtrip cleanly');
  assert.equal(longEnt.mode, 0o755);
  assert.equal(longEnt.content.subarray(0, 4).toString('hex'), '7f454c46');
});

test('SQLite deleteMediaItems cascades cleanly and customized settings fields persist across restart', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-delete-custom-test-'));
  const v1 = path.join(tmpDir, 'keep.mp4');
  const v2 = path.join(tmpDir, 'remove.mp4');
  fs.writeFileSync(v1, 'video-one');
  fs.writeFileSync(v2, 'video-two');

  const db = new AdbDatabase(tmpDir);
  await db.init();

  const pl = db.createPlaylist({ name: 'Delete Check', color: '#e50914' });
  const m1 = db.upsertMediaItem({
    filePath: v1,
    fileName: 'keep.mp4',
    fileSize: 9,
    durationSec: 30,
    width: 1280,
    height: 720,
    fps: 30,
    videoCodec: 'h264',
    audioCodec: 'aac',
    bitrate: 1000000,
    thumbnailPath: null,
    audioTracks: [],
    subtitleTracks: [],
    isMissing: false
  });
  const m2 = db.upsertMediaItem({
    filePath: v2,
    fileName: 'remove.mp4',
    fileSize: 9,
    durationSec: 40,
    width: 1920,
    height: 1080,
    fps: 60,
    videoCodec: 'h264',
    audioCodec: 'aac',
    bitrate: 2000000,
    thumbnailPath: null,
    audioTracks: [],
    subtitleTracks: [],
    isMissing: false
  });

  db.addEntryToPlaylist(pl.id, null, m1.id);
  db.addEntryToPlaylist(pl.id, null, m2.id);
  db.savePlaybackPosition(m1.id, 5, 30, true, pl.id);
  db.savePlaybackPosition(m2.id, 10, 40, true, pl.id);
  db.addBookmark(m2.id, 12, 'To Be Cascaded');
  const sq = db.saveQueue('Mixed Queue', [m1.id, m2.id]);

  // Remove one history item directly
  const histBefore = db.listHistory(10);
  assert.equal(histBefore.length, 2);
  const h1 = histBefore.find((h) => h.mediaId === m1.id);
  assert.ok(h1);
  db.removeHistoryItem(h1.id);
  assert.equal(db.listHistory(10).some((h) => h.id === h1.id), false);

  // Delete m2 from database and verify cascades + saved_queues cleanup
  const deleted = db.deleteMediaItems([m2.id]);
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].id, m2.id);
  assert.equal(db.getMediaById(m2.id), null);
  assert.equal(db.getPlaylistEntries(pl.id).length, 1);
  assert.equal(db.listBookmarks(m2.id).length, 0);
  assert.equal(db.listHistory(10).some((h) => h.mediaId === m2.id), false);
  const updatedSq = db.listSavedQueues().find((q) => q.id === sq.id);
  assert.deepEqual(updatedSq?.mediaIds, [m1.id]);

  // Customize every new AppSettings section and verify persistence on reopen
  const settings = db.getSettings();
  settings.general.defaultDeleteMode = 'trash';
  settings.playback.seekStepSec = 7;
  settings.playback.seekForwardStepSec = 15;
  settings.playback.controlsAutoHideMs = 4200;
  settings.playback.doubleClickFullscreen = false;
  settings.subtitles.bgColor = '#112233';
  settings.audio.customPresets = [{ name: 'Cinema Punch', preampDb: 2, bands: [5, 4, 2, 0, -1, 1, 3, 4, 5, 4] }];
  settings.interface.customAppTitle = 'TRIBAL PLAYER';
  settings.interface.customEditionTag = 'PRO X';
  settings.interface.bgRootColor = '#040509';
  settings.interface.borderGlowAlpha = 0.75;
  settings.interface.fontScale = 1.1;
  settings.interface.gridColumns = 3;
  settings.interface.defaultStartScreen = 'playlist';
  settings.library.minDurationSec = 12;
  settings.library.excludedFolderKeywords = ['.thumbnails', 'temp-cache'];
  db.saveSettings(settings);
  db.flushSync();
  db.close();

  const dbReopen = new AdbDatabase(tmpDir);
  await dbReopen.init();
  const loaded = dbReopen.getSettings();
  assert.equal(loaded.general.defaultDeleteMode, 'trash');
  assert.equal(loaded.playback.seekStepSec, 7);
  assert.equal(loaded.playback.seekForwardStepSec, 15);
  assert.equal(loaded.playback.controlsAutoHideMs, 4200);
  assert.equal(loaded.playback.doubleClickFullscreen, false);
  assert.equal(loaded.subtitles.bgColor, '#112233');
  assert.equal(loaded.audio.customPresets[0]?.name, 'Cinema Punch');
  assert.equal(loaded.interface.customAppTitle, 'TRIBAL PLAYER');
  assert.equal(loaded.interface.customEditionTag, 'PRO X');
  assert.equal(loaded.interface.bgRootColor, '#040509');
  assert.equal(loaded.interface.gridColumns, 3);
  assert.equal(loaded.interface.defaultStartScreen, 'playlist');
  assert.equal(loaded.library.minDurationSec, 12);
  assert.deepEqual(loaded.library.excludedFolderKeywords, ['.thumbnails', 'temp-cache']);
  dbReopen.close();

  try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch {}
});
