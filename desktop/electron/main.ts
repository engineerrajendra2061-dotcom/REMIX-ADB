import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AdbDatabase } from './database';
import { DEFAULT_SUPPORTED_EXTENSIONS } from './defaultSettings';
import {
  canChromiumDirectPlay,
  extractEmbeddedSubtitles,
  FFMPEG_BIN,
  FFPROBE_BIN,
  findVlcExecutable,
  generateVideoThumbnail,
  probeMediaFile,
  resolveDirectStreamWithYtDlp
} from './ffmpegService';
import { LocalMediaServer } from './mediaServer';
import { AppSettings, DeleteMediaMode, DeleteMediaResult, ImportBatchState, MediaItem, ScanProgressEvent } from '../src/types/models';
import { resolveStreamUrl, rewriteEmbedRequestHeaders } from '../src/utils/streamResolver';
import { parseSubtitleContent } from '../src/utils/subtitles';

const USER_DATA_DIR = app.getPath('userData');
const HW_FLAG_PATH = path.join(USER_DATA_DIR, 'hwaccel.json');

// Apply hardware acceleration & Linux stability switches before Electron app becomes ready
if (process.platform === 'linux') {
  // Prevent /dev/shm exhaustion crashes on Linux systems with small shared memory
  app.commandLine.appendSwitch('disable-dev-shm-usage');
}

try {
  if (fs.existsSync(HW_FLAG_PATH)) {
    const raw = JSON.parse(fs.readFileSync(HW_FLAG_PATH, 'utf8'));
    if (raw && raw.hardwareAcceleration === false) {
      app.disableHardwareAcceleration();
    }
  } else if (process.platform !== 'linux') {
    // Avoid forcing GPU rasterization on Linux where Mesa/NVIDIA/VM drivers may crash on startup
    app.commandLine.appendSwitch('enable-gpu-rasterization');
    if (process.platform === 'win32') {
      app.commandLine.appendSwitch('enable-zero-copy');
    }
  }
} catch {
  // Ignore startup flag read failure
}

let mainWindow: BrowserWindow | null = null;
let db: AdbDatabase;
let mediaServer: LocalMediaServer;
let thumbnailsDir: string;
let savedNormalBounds: Electron.Rectangle | null = null;
let sleepTimerHandle: NodeJS.Timeout | null = null;
const pendingOpenFiles: string[] = [];

/* Real Import Job Controller (Pause / Resume / Cancel / Retry) */
let importState: ImportBatchState = {
  jobId: '',
  status: 'idle',
  sourceLabel: '',
  processed: 0,
  total: 0,
  importedCount: 0,
  failedCount: 0,
  currentFile: '',
  failedItems: []
};
let importPaused = false;
let importCancelled = false;
let importResumeWaiters: Array<() => void> = [];

function emitImportProgress(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('imports:progress', { ...importState });
  }
}

async function waitIfImportPaused(): Promise<void> {
  if (!importPaused || importCancelled) return;
  await new Promise<void>((resolve) => {
    importResumeWaiters.push(resolve);
  });
}

function wakeImportWaiters(): void {
  const waiters = [...importResumeWaiters];
  importResumeWaiters = [];
  waiters.forEach((fn) => fn());
}

function collectMediaArgs(argv: string[]): string[] {
  const exts = new Set(DEFAULT_SUPPORTED_EXTENSIONS.map((e) => e.toLowerCase()));
  const found: string[] = [];
  for (const arg of argv) {
    if (!arg || arg.startsWith('-')) continue;
    const ext = path.extname(arg).toLowerCase();
    if (exts.has(ext) && fs.existsSync(arg)) {
      found.push(path.resolve(arg));
    }
  }
  return found;
}

pendingOpenFiles.push(...collectMediaArgs(process.argv.slice(1)));

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock && !process.argv.some((a) => a.startsWith('--remote-debugging-port'))) {
  app.quit();
} else {
  app.on('second-instance', (_ev, commandLine) => {
    const files = collectMediaArgs(commandLine.slice(1));
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
      for (const f of files) {
        mainWindow.webContents.send('window:openExternalFile', f);
      }
    }
  });
}

function emitScanProgress(ev: ScanProgressEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('library:scanProgress', ev);
  }
}

function hydrateMediaItem(item: MediaItem): MediaItem {
  if (item.thumbnailPath) {
    const resolvedRoot = path.resolve(thumbnailsDir);
    const localFallback = path.join(resolvedRoot, path.basename(item.thumbnailPath));
    try {
      const candidate =
        fs.existsSync(localFallback) && fs.statSync(localFallback).size > 100
          ? localFallback
          : fs.existsSync(item.thumbnailPath) &&
            path.resolve(item.thumbnailPath).startsWith(resolvedRoot) &&
            fs.statSync(item.thumbnailPath).size > 100
          ? item.thumbnailPath
          : null;
      if (candidate) {
        return {
          ...item,
          thumbnailPath: mediaServer.buildThumbnailUrl(candidate)
        };
      }
    } catch {}
  }
  return { ...item, thumbnailPath: null };
}

function getSupportedExts(): Set<string> {
  const settings = db.getSettings();
  const list = settings.library.supportedExtensions.length
    ? settings.library.supportedExtensions
    : DEFAULT_SUPPORTED_EXTENSIONS;
  return new Set(list.map((e) => e.toLowerCase()));
}

async function runPool<T>(items: T[], concurrency: number, worker: (item: T, index: number) => Promise<void>): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

const backgroundEnrichQueue = new Set<string>();
let backgroundEnrichRunning = false;

function scheduleBackgroundEnrich(filePaths: string[], generateThumbs = true): void {
  for (const fp of filePaths) {
    backgroundEnrichQueue.add(path.resolve(fp));
  }
  if (backgroundEnrichRunning || backgroundEnrichQueue.size === 0) return;
  backgroundEnrichRunning = true;

  void (async () => {
    try {
      while (backgroundEnrichQueue.size > 0) {
        const batch = Array.from(backgroundEnrichQueue);
        backgroundEnrichQueue.clear();
        const total = batch.length;
        let processed = 0;

        emitScanProgress({ phase: 'probing', processed: 0, total });
        await runPool(batch, 6, async (filePath) => {
          try {
            const stat = await fs.promises.stat(filePath);
            if (!stat.isFile()) return;
            const existing = db.getMediaByPath(filePath);
            if (
              existing &&
              existing.fileSize === stat.size &&
              existing.durationSec > 0 &&
              (!generateThumbs || (existing.thumbnailPath && fs.existsSync(existing.thumbnailPath)))
            ) {
              return;
            }
            const probe = await probeMediaFile(filePath);
            let thumbOut: string | null = existing?.thumbnailPath || null;
            if (generateThumbs && (!thumbOut || !fs.existsSync(thumbOut))) {
              const hash = crypto.createHash('md5').update(filePath.toLowerCase()).digest('hex');
              const candidate = path.join(thumbnailsDir, `${hash}.jpg`);
              const ok = await generateVideoThumbnail(filePath, candidate, probe.durationSec);
              if (ok) thumbOut = candidate;
            }
            db.upsertMediaItem({
              filePath,
              fileName: path.basename(filePath),
              fileSize: stat.size,
              durationSec: probe.durationSec,
              width: probe.width,
              height: probe.height,
              fps: probe.fps,
              videoCodec: probe.videoCodec,
              audioCodec: probe.audioCodec,
              bitrate: probe.bitrate,
              thumbnailPath: thumbOut,
              audioTracks: probe.audioTracks,
              subtitleTracks: probe.subtitleTracks,
              isMissing: false
            });
          } catch {
            // Skip unreadable media during background enrichment
          } finally {
            processed++;
            if (processed === total || processed % 4 === 0) {
              emitScanProgress({ phase: 'probing', processed, total, currentFile: path.basename(filePath) });
            }
          }
        });
        db.flushSync();
        emitScanProgress({ phase: 'done', processed: total, total });
      }
    } finally {
      backgroundEnrichRunning = false;
    }
  })();
}

async function fastIngestVideoFiles(filePaths: string[], generateThumbs = true): Promise<MediaItem[]> {
  const exts = getSupportedExts();
  const uniquePaths = Array.from(new Set(filePaths.map((p) => path.resolve(p))));
  if (!uniquePaths.length) return [];

  const statResults: Array<{ filePath: string; size: number }> = [];
  await runPool(uniquePaths, 16, async (filePath) => {
    try {
      if (!exts.has(path.extname(filePath).toLowerCase())) return;
      const stat = await fs.promises.stat(filePath);
      if (stat.isFile()) {
        statResults.push({ filePath, size: stat.size });
      }
    } catch {
      // Skip missing or inaccessible files
    }
  });

  if (!statResults.length) return [];

  const toEnrich: string[] = [];
  const results = db.withTransaction(() => {
    const out: MediaItem[] = [];
    for (const { filePath, size } of statResults) {
      const existing = db.getMediaByPath(filePath);
      if (existing && existing.fileSize === size && !existing.isMissing) {
        out.push(existing);
        if (existing.durationSec <= 0 || (generateThumbs && (!existing.thumbnailPath || !fs.existsSync(existing.thumbnailPath)))) {
          toEnrich.push(filePath);
        }
        continue;
      }
      const saved = db.upsertMediaItem({
        filePath,
        fileName: path.basename(filePath),
        fileSize: size,
        durationSec: existing?.durationSec || 0,
        width: existing?.width || 0,
        height: existing?.height || 0,
        fps: existing?.fps || 0,
        videoCodec: existing?.videoCodec || '',
        audioCodec: existing?.audioCodec || '',
        bitrate: existing?.bitrate || 0,
        thumbnailPath: existing?.thumbnailPath || null,
        audioTracks: existing?.audioTracks || [],
        subtitleTracks: existing?.subtitleTracks || [],
        isMissing: false
      });
      out.push(saved);
      toEnrich.push(filePath);
    }
    return out;
  });

  if (toEnrich.length > 0) {
    scheduleBackgroundEnrich(toEnrich, generateThumbs);
  }
  return results;
}

async function ingestVideoFiles(filePaths: string[], generateThumbs = true, minDurationSec = 0): Promise<MediaItem[]> {
  if (minDurationSec <= 0) {
    return fastIngestVideoFiles(filePaths, generateThumbs);
  }
  const exts = getSupportedExts();
  const validPaths = Array.from(new Set(filePaths))
    .map((p) => path.resolve(p))
    .filter((p) => {
      try {
        const stat = fs.statSync(p);
        return stat.isFile() && exts.has(path.extname(p).toLowerCase());
      } catch {
        return false;
      }
    });

  if (!validPaths.length) return [];

  const results: MediaItem[] = [];
  const total = validPaths.length;
  let processed = 0;

  emitScanProgress({ phase: 'probing', processed: 0, total });

  await runPool(validPaths, 6, async (filePath) => {
    const stat = await fs.promises.stat(filePath);
    const existing = db.getMediaByPath(filePath);

    if (existing && existing.fileSize === stat.size && existing.durationSec > 0 && !existing.isMissing) {
      if (existing.durationSec >= minDurationSec) {
        results.push(existing);
      }
      processed++;
      emitScanProgress({ phase: 'probing', processed, total, currentFile: path.basename(filePath) });
      return;
    }

    const probe = await probeMediaFile(filePath);
    if (probe.durationSec > 0 && probe.durationSec < minDurationSec) {
      processed++;
      emitScanProgress({ phase: 'probing', processed, total, currentFile: path.basename(filePath) });
      return;
    }
    let thumbOut: string | null = existing?.thumbnailPath || null;

    if (generateThumbs && (!thumbOut || !fs.existsSync(thumbOut))) {
      const hash = crypto.createHash('md5').update(filePath.toLowerCase()).digest('hex');
      const candidate = path.join(thumbnailsDir, `${hash}.jpg`);
      const ok = await generateVideoThumbnail(filePath, candidate, probe.durationSec);
      if (ok) thumbOut = candidate;
    }

    const saved = db.upsertMediaItem({
      filePath,
      fileName: path.basename(filePath),
      fileSize: stat.size,
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
      fps: probe.fps,
      videoCodec: probe.videoCodec,
      audioCodec: probe.audioCodec,
      bitrate: probe.bitrate,
      thumbnailPath: thumbOut,
      audioTracks: probe.audioTracks,
      subtitleTracks: probe.subtitleTracks,
      isMissing: false
    });
    results.push(saved);
    processed++;
    emitScanProgress({ phase: 'probing', processed, total, currentFile: path.basename(filePath) });
  });

  emitScanProgress({ phase: 'done', processed: total, total });
  return results;
}

async function walkFolderForVideos(rootDir: string, exts: Set<string>, excludedKeywords: string[] = []): Promise<string[]> {
  const found: string[] = [];
  const normKeywords = excludedKeywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
  async function walk(dir: string): Promise<void> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        const lowerName = ent.name.toLowerCase();
        if (normKeywords.some((kw) => lowerName.includes(kw))) continue;
        await walk(full);
      } else if (ent.isFile() && exts.has(path.extname(ent.name).toLowerCase())) {
        found.push(full);
      }
    }
  }
  await walk(rootDir);
  return found;
}

function resolveAppIcon(): string | undefined {
  const file = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const candidates = [
    path.join(process.resourcesPath || '', file),
    path.join(__dirname, '..', '..', 'build', file),
    path.join(process.cwd(), 'build', file)
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function createMainWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 940,
    minHeight: 620,
    frame: false,
    fullscreenable: true,
    backgroundColor: '#060608',
    icon: resolveAppIcon(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  mainWindow.setMenuBarVisibility(false);

  // Open popups from embedded video players (e.g. "Watch on YouTube") safely in OS browser only for HTTP/HTTPS
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  let windowShown = false;
  const showWindowSafely = () => {
    if (windowShown || !mainWindow || mainWindow.isDestroyed()) return;
    windowShown = true;
    mainWindow.show();
    mainWindow.focus();
  };

  mainWindow.once('ready-to-show', showWindowSafely);
  mainWindow.webContents.once('did-finish-load', showWindowSafely);
  mainWindow.webContents.on('did-fail-load', (_ev, errorCode, errorDesc) => {
    console.error(`[ADB Video Player] Renderer failed to load (${errorCode}): ${errorDesc}`);
    showWindowSafely();
  });
  mainWindow.webContents.on('render-process-gone', (_ev, details) => {
    console.error('[ADB Video Player] Renderer process exited unexpectedly:', details);
  });

  // Safety fallback for Linux GNOME/Wayland/XWayland where frameless ready-to-show can be delayed
  const showFallbackTimer = setTimeout(showWindowSafely, 1500);
  mainWindow.once('closed', () => {
    clearTimeout(showFallbackTimer);
    mainWindow = null;
  });

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximizedChanged', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximizedChanged', false));
  mainWindow.on('enter-full-screen', () => mainWindow?.webContents.send('window:fullscreenChanged', true));
  mainWindow.on('leave-full-screen', () => mainWindow?.webContents.send('window:fullscreenChanged', false));

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }
}

function registerIpcHandlers(): void {
  /* Window controls */
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('window:setFullscreen', (_ev, enabled: boolean) => {
    if (!mainWindow) return false;
    const target = Boolean(enabled);
    mainWindow.setFullScreen(target);
    return mainWindow.isFullScreen();
  });
  ipcMain.handle('window:isFullscreen', () => mainWindow?.isFullScreen() ?? false);
  ipcMain.handle('window:consumePendingOpenFiles', () => {
    const items = [...pendingOpenFiles];
    pendingOpenFiles.length = 0;
    return items;
  });
  ipcMain.handle('window:setAlwaysOnTop', (_ev, enabled: boolean) => {
    mainWindow?.setAlwaysOnTop(Boolean(enabled), 'floating');
  });
  ipcMain.handle('window:setMiniPlayer', (_ev, enabled: boolean) => {
    if (!mainWindow) return;
    if (enabled) {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      savedNormalBounds = mainWindow.getBounds();
      mainWindow.setMinimumSize(360, 220);
      mainWindow.setSize(460, 290);
      mainWindow.setAlwaysOnTop(true, 'floating');
    } else {
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setMinimumSize(940, 620);
      if (savedNormalBounds) {
        mainWindow.setBounds(savedNormalBounds);
        savedNormalBounds = null;
      } else {
        mainWindow.setSize(1420, 880);
      }
    }
  });

  /* Dialogs */
  ipcMain.handle('dialogs:openFiles', async () => {
    const exts = Array.from(getSupportedExts()).map((e) => e.replace(/^\./, ''));
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Video Files',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Video Files', extensions: exts },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('dialogs:openFolder', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select Video Folder',
      properties: ['openDirectory']
    });
    return res.canceled ? null : res.filePaths[0] || null;
  });

  ipcMain.handle('dialogs:openSubtitleFile', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Load Subtitle File',
      properties: ['openFile'],
      filters: [{ name: 'Subtitles', extensions: ['srt', 'vtt', 'ass', 'ssa'] }]
    });
    return res.canceled ? null : res.filePaths[0] || null;
  });

  ipcMain.handle('dialogs:chooseScreenshotFolder', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Choose Screenshot Save Folder',
      properties: ['openDirectory']
    });
    return res.canceled ? null : res.filePaths[0] || null;
  });

  ipcMain.handle('dialogs:saveFile', async (_ev, options) => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: options.title,
      defaultPath: options.defaultName,
      filters: options.filters
    });
    return res.canceled ? null : res.filePath || null;
  });

  ipcMain.handle('dialogs:openAnyFile', async (_ev, options) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: options.title,
      properties: ['openFile'],
      filters: options.filters
    });
    return res.canceled ? null : res.filePaths[0] || null;
  });

  /* Playlists & Folders */
  ipcMain.handle('playlists:list', () => db.listPlaylists());
  ipcMain.handle('playlists:create', (_ev, input) => db.createPlaylist(input));
  ipcMain.handle('playlists:rename', (_ev, id, name, description, color) => db.renamePlaylist(id, name, description, color));
  ipcMain.handle('playlists:remove', (_ev, id) => db.removePlaylist(id));
  ipcMain.handle('playlists:clear', (_ev, playlistId: string) => db.clearPlaylistEntries(playlistId));
  ipcMain.handle('playlists:getFolders', (_ev, playlistId) => db.getPlaylistFolders(playlistId));
  ipcMain.handle('playlists:createFolder', (_ev, playlistId, parentFolderId, name) =>
    db.createPlaylistFolder(playlistId, parentFolderId, name)
  );
  ipcMain.handle('playlists:renameFolder', (_ev, folderId, name) => db.renamePlaylistFolder(folderId, name));
  ipcMain.handle('playlists:removeFolder', (_ev, folderId) => db.removePlaylistFolder(folderId));
  ipcMain.handle('playlists:getEntries', (_ev, playlistId) =>
    db.getPlaylistEntries(playlistId).map((entry) => ({
      ...entry,
      media: hydrateMediaItem(entry.media)
    }))
  );

  ipcMain.handle('playlists:importFilesToPlaylist', async (_ev, playlistId: string, folderId: string | null, filePaths: string[]) => {
    const settings = db.getSettings();
    const expandedPaths: string[] = [];
    const exts = getSupportedExts();
    for (const p of filePaths) {
      try {
        const stat = fs.statSync(p);
        if (stat.isDirectory()) {
          const inner = await walkFolderForVideos(p, exts);
          expandedPaths.push(...inner);
        } else {
          expandedPaths.push(p);
        }
      } catch {
        // Skip unreadable paths
      }
    }

    const mediaItems = await fastIngestVideoFiles(expandedPaths, settings.hardware.autoGenerateThumbnails);
    const created = db.withTransaction(() => mediaItems.map((m) => db.addEntryToPlaylist(playlistId, folderId, m.id)));
    return created.map((entry) => ({ ...entry, media: hydrateMediaItem(entry.media) }));
  });

  ipcMain.handle(
    'playlists:importFolderToPlaylist',
    async (_ev, playlistId: string, parentFolderId: string | null, rootFolderPath: string) => {
      const settings = db.getSettings();
      const exts = getSupportedExts();
      let importedCount = 0;
      let foldersCreated = 0;

      const folderQueue: Array<{ diskPath: string; targetFolderId: string | null }> = [];
      const rootFolder = db.createPlaylistFolder(playlistId, parentFolderId, path.basename(rootFolderPath) || rootFolderPath);
      foldersCreated++;
      folderQueue.push({ diskPath: rootFolderPath, targetFolderId: rootFolder.id });

      const folderFilePairs: Array<{ filePath: string; targetFolderId: string | null }> = [];

      while (folderQueue.length > 0) {
        const current = folderQueue.shift()!;
        let entries: fs.Dirent[] = [];
        try {
          entries = await fs.promises.readdir(current.diskPath, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const ent of entries) {
          const full = path.join(current.diskPath, ent.name);
          if (ent.isDirectory()) {
            const subFolder = db.createPlaylistFolder(playlistId, current.targetFolderId, ent.name);
            foldersCreated++;
            folderQueue.push({ diskPath: full, targetFolderId: subFolder.id });
          } else if (ent.isFile() && exts.has(path.extname(ent.name).toLowerCase())) {
            folderFilePairs.push({ filePath: full, targetFolderId: current.targetFolderId });
          }
        }
      }

      const ingested = await fastIngestVideoFiles(
        folderFilePairs.map((p) => p.filePath),
        settings.hardware.autoGenerateThumbnails
      );
      const mediaByPath = new Map(ingested.map((m) => [m.filePath.toLowerCase(), m]));

      db.withTransaction(() => {
        for (const pair of folderFilePairs) {
          const media = mediaByPath.get(path.resolve(pair.filePath).toLowerCase());
          if (media) {
            db.addEntryToPlaylist(playlistId, pair.targetFolderId, media.id);
            importedCount++;
          }
        }
      });

      return { importedCount, foldersCreated };
    }
  );

  ipcMain.handle('playlists:reorderEntries', (_ev, playlistId, folderId, orderedEntryIds) =>
    db.reorderEntries(playlistId, folderId, orderedEntryIds)
  );
  ipcMain.handle('playlists:moveEntry', (_ev, entryId, targetPlaylistId, targetFolderId) =>
    db.moveEntry(entryId, targetPlaylistId, targetFolderId)
  );
  ipcMain.handle('playlists:copyEntry', (_ev, entryId, targetPlaylistId, targetFolderId) => {
    const entry = db.copyEntry(entryId, targetPlaylistId, targetFolderId);
    return { ...entry, media: hydrateMediaItem(entry.media) };
  });
  ipcMain.handle('playlists:removeEntry', (_ev, entryId) => db.removeEntry(entryId));

  ipcMain.handle('playlists:exportPlaylist', async (_ev, playlistId: string, format: 'json' | 'm3u') => {
    const pl = db.listPlaylists().find((p) => p.id === playlistId);
    if (!pl) return null;
    const entries = db.getPlaylistEntries(playlistId);
    const folders = db.getPlaylistFolders(playlistId);
    const safeName = pl.name.replace(/[<>:"/\\|?*]+/g, '_');
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: `Export Playlist (${format.toUpperCase()})`,
      defaultPath: `${safeName}.${format}`,
      filters: [
        format === 'm3u'
          ? { name: 'M3U Playlist', extensions: ['m3u', 'm3u8'] }
          : { name: 'ADB Playlist JSON', extensions: ['json'] }
      ]
    });
    if (res.canceled || !res.filePath) return null;

    if (format === 'm3u') {
      const lines = ['#EXTM3U', `#PLAYLIST:${pl.name}`];
      for (const e of entries) {
        lines.push(`#EXTINF:${Math.round(e.media.durationSec || 0)},${e.media.fileName}`);
        lines.push(e.media.filePath);
      }
      await fs.promises.writeFile(res.filePath, lines.join('\r\n'), 'utf8');
    } else {
      const payload = {
        exportedAt: new Date().toISOString(),
        playlist: pl,
        folders,
        items: entries.map((e) => ({ filePath: e.media.filePath, folderId: e.folderId }))
      };
      await fs.promises.writeFile(res.filePath, JSON.stringify(payload, null, 2), 'utf8');
    }
    return { savedPath: res.filePath };
  });

  ipcMain.handle('playlists:importPlaylistFile', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Playlist (.json or .m3u)',
      properties: ['openFile'],
      filters: [{ name: 'Playlists', extensions: ['json', 'm3u', 'm3u8'] }]
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const filePath = res.filePaths[0];
    const content = await fs.promises.readFile(filePath, 'utf8');
    const settings = db.getSettings();

    if (filePath.toLowerCase().endsWith('.json')) {
      const parsed = JSON.parse(content);
      const plName = parsed?.playlist?.name || path.basename(filePath, path.extname(filePath));
      const pl = db.createPlaylist({
        name: plName,
        description: parsed?.playlist?.description || 'Imported playlist',
        color: parsed?.playlist?.color || '#e50914'
      });
      const fileItems: string[] = Array.isArray(parsed?.items)
        ? parsed.items.map((x: { filePath?: string }) => x.filePath).filter((x: unknown): x is string => typeof x === 'string')
        : [];
      const ingested = await ingestVideoFiles(fileItems, settings.hardware.autoGenerateThumbnails);
      db.withTransaction(() => {
        ingested.forEach((m) => db.addEntryToPlaylist(pl.id, null, m.id));
      });
      return { playlist: pl, importedCount: ingested.length };
    }

    // Parse M3U / M3U8
    const baseDir = path.dirname(filePath);
    const paths = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((p) => (path.isAbsolute(p) ? p : path.resolve(baseDir, p)));
    const pl = db.createPlaylist({
      name: path.basename(filePath, path.extname(filePath)),
      description: 'Imported M3U playlist',
      color: '#e50914'
    });
    const ingested = await ingestVideoFiles(paths, settings.hardware.autoGenerateThumbnails);
    db.withTransaction(() => {
      ingested.forEach((m) => db.addEntryToPlaylist(pl.id, null, m.id));
    });
    return { playlist: pl, importedCount: ingested.length };
  });

  /* Saved Queues */
  ipcMain.handle('queues:listSaved', () => db.listSavedQueues());
  ipcMain.handle('queues:saveQueue', (_ev, name: string, mediaIds: string[]) => db.saveQueue(name, mediaIds));
  ipcMain.handle('queues:deleteSaved', (_ev, id: string) => db.deleteSavedQueue(id));

  /* Advanced Batch Import Manager */
  async function runManagedImport(
    items: Array<{ filePath: string; folderId: string | null }>,
    playlistId: string | null,
    sourceLabel: string,
    jobType: 'files' | 'folder'
  ): Promise<ImportBatchState> {
    const settings = db.getSettings();
    const exts = getSupportedExts();
    importPaused = false;
    importCancelled = false;
    wakeImportWaiters();

    importState = {
      jobId: crypto.randomUUID().slice(0, 12),
      status: 'running',
      sourceLabel,
      processed: 0,
      total: items.length,
      importedCount: 0,
      failedCount: 0,
      currentFile: '',
      failedItems: []
    };
    emitImportProgress();

    const validItems: Array<{ resolved: string; folderId: string | null; size: number }> = [];
    for (const item of items) {
      if (importCancelled) break;
      await waitIfImportPaused();
      if (importCancelled) break;
      const resolved = path.resolve(item.filePath);
      try {
        const stat = await fs.promises.stat(resolved);
        if (!stat.isFile()) throw new Error('File does not exist or is unreadable');
        const ext = path.extname(resolved).toLowerCase();
        if (!exts.has(ext)) throw new Error(`Unsupported format (${ext || 'unknown'})`);
        validItems.push({ resolved, folderId: item.folderId, size: stat.size });
      } catch (err) {
        importState.failedCount += 1;
        importState.processed += 1;
        importState.failedItems.push({
          path: resolved,
          reason: err instanceof Error ? err.message : 'Import error'
        });
      }
    }

    if (validItems.length > 0 && !importCancelled) {
      const toEnrich: string[] = [];
      db.withTransaction(() => {
        for (const vi of validItems) {
          const existing = db.getMediaByPath(vi.resolved);
          const media =
            existing && existing.fileSize === vi.size && !existing.isMissing
              ? existing
              : db.upsertMediaItem({
                  filePath: vi.resolved,
                  fileName: path.basename(vi.resolved),
                  fileSize: vi.size,
                  durationSec: existing?.durationSec || 0,
                  width: existing?.width || 0,
                  height: existing?.height || 0,
                  fps: existing?.fps || 0,
                  videoCodec: existing?.videoCodec || '',
                  audioCodec: existing?.audioCodec || '',
                  bitrate: existing?.bitrate || 0,
                  thumbnailPath: existing?.thumbnailPath || null,
                  audioTracks: existing?.audioTracks || [],
                  subtitleTracks: existing?.subtitleTracks || [],
                  isMissing: false
                });
          if (playlistId) {
            db.addEntryToPlaylist(playlistId, vi.folderId, media.id);
          }
          if (
            media.durationSec <= 0 ||
            (settings.hardware.autoGenerateThumbnails && (!media.thumbnailPath || !fs.existsSync(media.thumbnailPath)))
          ) {
            toEnrich.push(vi.resolved);
          }
          importState.importedCount += 1;
          importState.processed += 1;
        }
      });
      emitImportProgress();
      if (toEnrich.length > 0) {
        scheduleBackgroundEnrich(toEnrich, settings.hardware.autoGenerateThumbnails);
      }
    }

    const finalStatus: 'completed' | 'failed' | 'canceled' = importCancelled
      ? 'canceled'
      : importState.importedCount === 0 && importState.failedCount > 0
      ? 'failed'
      : 'completed';
    importState.status = finalStatus;
    importState.currentFile = '';

    db.recordImportJob({
      sourcePath: sourceLabel,
      jobType,
      status: finalStatus,
      errorMessage:
        importState.failedItems.length > 0
          ? importState.failedItems.map((f) => `${path.basename(f.path)}: ${f.reason}`).join('; ').slice(0, 400)
          : '',
      totalFiles: importState.total,
      importedFiles: importState.importedCount
    });
    db.flushSync();
    emitImportProgress();
    return { ...importState };
  }

  ipcMain.handle('imports:startFiles', async (_ev, playlistId: string | null, folderId: string | null, filePaths: string[]) => {
    const exts = getSupportedExts();
    const settings = db.getSettings();
    const excluded = settings.library.excludedFolderKeywords || [];
    const expanded: Array<{ filePath: string; folderId: string | null }> = [];
    for (const p of filePaths) {
      try {
        if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
          const inner = await walkFolderForVideos(p, exts, excluded);
          inner.forEach((f) => expanded.push({ filePath: f, folderId }));
        } else {
          expanded.push({ filePath: p, folderId });
        }
      } catch {
        expanded.push({ filePath: p, folderId });
      }
    }
    return runManagedImport(expanded, playlistId, filePaths[0] || 'Selected Files', 'files');
  });

  ipcMain.handle('imports:startFolder', async (_ev, playlistId: string | null, parentFolderId: string | null, rootFolderPath: string) => {
    const exts = getSupportedExts();
    const settings = db.getSettings();
    const excluded = (settings.library.excludedFolderKeywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean);
    const pairs: Array<{ filePath: string; folderId: string | null }> = [];
    if (playlistId) {
      const rootFolder = db.createPlaylistFolder(playlistId, parentFolderId, path.basename(rootFolderPath) || rootFolderPath);
      const queue: Array<{ diskPath: string; folderId: string }> = [{ diskPath: rootFolderPath, folderId: rootFolder.id }];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        let entries: fs.Dirent[] = [];
        try {
          entries = await fs.promises.readdir(cur.diskPath, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const ent of entries) {
          const full = path.join(cur.diskPath, ent.name);
          if (ent.isDirectory()) {
            const lowerName = ent.name.toLowerCase();
            if (excluded.some((kw) => lowerName.includes(kw))) continue;
            const sub = db.createPlaylistFolder(playlistId, cur.folderId, ent.name);
            queue.push({ diskPath: full, folderId: sub.id });
          } else if (ent.isFile() && exts.has(path.extname(ent.name).toLowerCase())) {
            pairs.push({ filePath: full, folderId: cur.folderId });
          }
        }
      }
    } else {
      const files = await walkFolderForVideos(rootFolderPath, exts, settings.library.excludedFolderKeywords || []);
      files.forEach((f) => pairs.push({ filePath: f, folderId: null }));
    }
    return runManagedImport(pairs, playlistId, rootFolderPath, 'folder');
  });

  ipcMain.handle('imports:pause', () => {
    if (importState.status === 'running') {
      importPaused = true;
      importState.status = 'paused';
      emitImportProgress();
    }
    return { ...importState };
  });

  ipcMain.handle('imports:resume', () => {
    if (importState.status === 'paused') {
      importPaused = false;
      importState.status = 'running';
      wakeImportWaiters();
      emitImportProgress();
    }
    return { ...importState };
  });

  ipcMain.handle('imports:cancel', () => {
    importCancelled = true;
    importPaused = false;
    wakeImportWaiters();
    importState.status = 'canceled';
    emitImportProgress();
    return { ...importState };
  });

  ipcMain.handle('imports:retryFailed', async (_ev, playlistId: string | null) => {
    const failed = [...importState.failedItems];
    if (!failed.length) return { ...importState };
    return runManagedImport(
      failed.map((f) => ({ filePath: f.path, folderId: null })),
      playlistId,
      'Retry Failed Imports',
      'files'
    );
  });

  ipcMain.handle('imports:getStatus', () => ({ ...importState }));
  ipcMain.handle('imports:listHistory', () => db.listImportJobs(120));
  ipcMain.handle('imports:clearHistory', () => db.clearImportJobs());

  /* Backup & Restore */
  ipcMain.handle('backup:backupDatabase', async () => {
    db.flushSync();
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'Backup ADB Video Player Database',
      defaultPath: `adb-video-player-backup-${new Date().toISOString().slice(0, 10)}.sqlite`,
      filters: [{ name: 'SQLite Database', extensions: ['sqlite', 'db'] }]
    });
    if (res.canceled || !res.filePath) return null;
    await fs.promises.copyFile(db.getDatabasePath(), res.filePath);
    return { savedPath: res.filePath };
  });

  ipcMain.handle('backup:restoreDatabase', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Restore ADB Video Player Database Backup',
      properties: ['openFile'],
      filters: [{ name: 'SQLite Database', extensions: ['sqlite', 'db'] }]
    });
    if (res.canceled || !res.filePaths[0]) return false;
    const buf = await fs.promises.readFile(res.filePaths[0]);
    return db.replaceDatabaseBuffer(buf);
  });

  ipcMain.handle('backup:exportSettingsFile', async () => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'Export Settings JSON',
      defaultPath: 'adb-settings.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) return null;
    await fs.promises.writeFile(res.filePath, JSON.stringify(db.getSettings(), null, 2), 'utf8');
    return { savedPath: res.filePath };
  });

  ipcMain.handle('backup:importSettingsFile', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Settings JSON',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const raw = JSON.parse(await fs.promises.readFile(res.filePaths[0], 'utf8'));
    const current = db.getSettings();
    const merged: AppSettings = {
      general: { ...current.general, ...(raw.general || {}) },
      playback: { ...current.playback, ...(raw.playback || {}) },
      subtitles: { ...current.subtitles, ...(raw.subtitles || {}) },
      audio: { ...current.audio, ...(raw.audio || {}) },
      interface: { ...current.interface, ...(raw.interface || {}) },
      hardware: { ...current.hardware, ...(raw.hardware || {}) },
      library: { ...current.library, ...(raw.library || {}) },
      shortcuts: { ...current.shortcuts, ...(raw.shortcuts || {}) }
    };
    return db.saveSettings(merged);
  });

  /* Library */
  ipcMain.handle('library:listAll', () => db.listAllMedia().map(hydrateMediaItem));
  ipcMain.handle('library:listRecent', (_ev, limit) => db.listRecentMedia(limit).map(hydrateMediaItem));
  ipcMain.handle('library:listFavorites', () => db.listFavoriteMedia().map(hydrateMediaItem));
  ipcMain.handle('library:listHistory', (_ev, limit) =>
    db.listHistory(limit).map((h) => ({ ...h, media: hydrateMediaItem(h.media) }))
  );
  ipcMain.handle('library:removeHistoryItem', (_ev, historyId: string) => db.removeHistoryItem(historyId));
  ipcMain.handle('library:clearHistory', () => db.clearHistory());
  ipcMain.handle('library:deleteMedia', async (_ev, mediaIds: string[], mode: DeleteMediaMode): Promise<DeleteMediaResult> => {
    const targets = mediaIds.map((id) => db.getMediaById(id)).filter((m): m is MediaItem => Boolean(m));
    let diskDeletedCount = 0;
    const failedDiskPaths: Array<{ path: string; reason: string }> = [];
    const removableDbIds: string[] = [];

    for (const item of targets) {
      if (mode === 'library-only') {
        removableDbIds.push(item.id);
        continue;
      }
      if (!item.filePath || !fs.existsSync(item.filePath)) {
        removableDbIds.push(item.id);
        continue;
      }
      try {
        if (mode === 'trash') {
          await shell.trashItem(item.filePath);
        } else {
          await fs.promises.unlink(item.filePath);
        }
        diskDeletedCount += 1;
        removableDbIds.push(item.id);
      } catch (err) {
        failedDiskPaths.push({
          path: item.filePath,
          reason: err instanceof Error ? err.message : 'Unable to delete file from disk'
        });
      }
    }

    const deletedRows = db.deleteMediaItems(removableDbIds);
    for (const row of deletedRows) {
      if (row.thumbnailPath && fs.existsSync(row.thumbnailPath)) {
        try {
          if (path.resolve(row.thumbnailPath).startsWith(path.resolve(thumbnailsDir))) {
            fs.unlinkSync(row.thumbnailPath);
          }
        } catch {}
      }
    }
    db.flushSync();
    return {
      deletedCount: deletedRows.length,
      diskDeletedCount,
      failedDiskPaths
    };
  });
  ipcMain.handle('library:findDuplicates', () =>
    db.findDuplicates().map((grp) => ({
      ...grp,
      items: grp.items.map(hydrateMediaItem)
    }))
  );
  ipcMain.handle('library:search', (_ev, query: string) => {
    const res = db.searchAll(query);
    return {
      playlists: res.playlists,
      entries: res.entries.map((e) => ({ ...e, media: hydrateMediaItem(e.media) })),
      media: res.media.map(hydrateMediaItem)
    };
  });
  ipcMain.handle('library:toggleFavorite', (_ev, mediaId: string) => db.toggleFavorite(mediaId));
  ipcMain.handle('library:savePosition', (_ev, mediaId, positionSec, durationSec, recordHistory, playlistId) =>
    db.savePlaybackPosition(mediaId, positionSec, durationSec, Boolean(recordHistory), playlistId || null)
  );
  ipcMain.handle('library:listFolders', () => db.listLibraryFolders());
  ipcMain.handle('library:addLibraryFolder', (_ev, folderPath: string, autoScan: boolean) =>
    db.addLibraryFolder(folderPath, autoScan)
  );
  ipcMain.handle('library:removeLibraryFolder', (_ev, id: string) => db.removeLibraryFolder(id));

  ipcMain.handle('library:scanLibraryFolder', async (_ev, folderPath: string) => {
    const settings = db.getSettings();
    const exts = getSupportedExts();
    emitScanProgress({ phase: 'walking', processed: 0, total: 0, currentFile: folderPath });
    const files = await walkFolderForVideos(folderPath, exts, settings.library.excludedFolderKeywords || []);
    const beforeSet = new Set(db.listAllMedia().map((m) => m.filePath.toLowerCase()));
    const ingested = await ingestVideoFiles(files, settings.hardware.autoGenerateThumbnails, settings.library.minDurationSec || 0);
    db.markLibraryFolderScanned(folderPath);
    let added = 0;
    let updated = 0;
    for (const m of ingested) {
      if (beforeSet.has(m.filePath.toLowerCase())) updated++;
      else added++;
    }
    return { added, updated, missing: 0 };
  });

  ipcMain.handle('library:scanAllLibraryFolders', async () => {
    const settings = db.getSettings();
    const exts = getSupportedExts();
    const folders = db.listLibraryFolders();
    let totalAdded = 0;
    let totalUpdated = 0;
    const beforeSet = new Set(db.listAllMedia().map((m) => m.filePath.toLowerCase()));

    for (const f of folders) {
      if (!fs.existsSync(f.folderPath)) continue;
      const files = await walkFolderForVideos(f.folderPath, exts, settings.library.excludedFolderKeywords || []);
      const ingested = await ingestVideoFiles(files, settings.hardware.autoGenerateThumbnails, settings.library.minDurationSec || 0);
      db.markLibraryFolderScanned(f.folderPath);
      for (const m of ingested) {
        if (beforeSet.has(m.filePath.toLowerCase())) totalUpdated++;
        else {
          totalAdded++;
          beforeSet.add(m.filePath.toLowerCase());
        }
      }
    }
    const missing = verifyAllMediaFilesExist();
    return { added: totalAdded, updated: totalUpdated, missing };
  });

  ipcMain.handle('library:verifyFilesExist', () => ({ missingCount: verifyAllMediaFilesExist() }));

  ipcMain.handle('library:probeExternalMedia', async (_ev, filePath: string) => {
    const settings = db.getSettings();
    const items = await ingestVideoFiles([filePath], settings.hardware.autoGenerateThumbnails);
    return items[0] ? hydrateMediaItem(items[0]) : null;
  });
  ipcMain.handle('library:listBookmarks', (_ev, mediaId: string) => db.listBookmarks(mediaId));
  ipcMain.handle('library:addBookmark', (_ev, mediaId: string, positionSec: number, label: string) =>
    db.addBookmark(mediaId, positionSec, label)
  );
  ipcMain.handle('library:removeBookmark', (_ev, bookmarkId: string) => db.removeBookmark(bookmarkId));

  /* Playback, FFmpeg Streams, Subtitles, Screenshots */
  ipcMain.handle(
    'playback:getStreamSource',
    async (
      _ev,
      input: {
        filePath?: string;
        networkUrl?: string;
        audioStreamIndex?: number;
        startSec?: number;
        forceTranscode?: boolean;
      }
    ) => {
      const settings = db.getSettings();
      const audioIdx = Number(input.audioStreamIndex || 0);
      const startSec = Number(input.startSec || 0);

      if (input.networkUrl) {
        const resolved = resolveStreamUrl(input.networkUrl, 'localhost');
        if (!resolved.ok) {
          throw new Error(resolved.error);
        }
        if (resolved.mode === 'embed' && resolved.embedUrl) {
          // Prefer pure native <video> playback via yt-dlp when installed on the system (zero webpage chrome)
          const nativeMediaUrl = await resolveDirectStreamWithYtDlp(resolved.originalUrl);
          if (nativeMediaUrl) {
            return {
              url: nativeMediaUrl,
              embedUrl: mediaServer.buildEmbedHostUrl(resolved.embedUrl),
              mode: 'network',
              platform: resolved.platform,
              originalUrl: resolved.originalUrl,
              durationSec: 0,
              startOffsetSec: 0,
              reason: `${resolved.platform} Direct Video Stream`
            };
          }
          return {
            url: resolved.playbackUrl,
            embedUrl: mediaServer.buildEmbedHostUrl(resolved.embedUrl),
            mode: 'embed',
            platform: resolved.platform,
            originalUrl: resolved.originalUrl,
            durationSec: 0,
            startOffsetSec: 0,
            reason: resolved.reason
          };
        }
        if (resolved.mode === 'network') {
          return {
            url: resolved.playbackUrl,
            mode: 'network',
            platform: resolved.platform,
            originalUrl: resolved.originalUrl,
            durationSec: 0,
            startOffsetSec: 0,
            reason: resolved.reason
          };
        }
        return {
          url: mediaServer.buildTranscodeUrl({
            input: resolved.playbackUrl,
            videoCodec: '',
            audioCodec: '',
            audioStreamIndex: audioIdx,
            startSec,
            forceTranscode: true
          }),
          mode: 'transcode',
          platform: resolved.platform,
          originalUrl: resolved.originalUrl,
          durationSec: 0,
          startOffsetSec: startSec,
          reason: resolved.reason
        };
      }

      const filePath = input.filePath || '';
      if (!filePath || !fs.existsSync(filePath)) {
        throw new Error('Media file not found on disk: ' + filePath);
      }

      const existing = db.getMediaByPath(filePath);
      const videoCodec = existing?.videoCodec || '';
      const audioCodec = existing?.audioCodec || '';
      const durationSec = existing?.durationSec || 0;

      const directOk =
        !input.forceTranscode &&
        settings.hardware.preferDirectPlay &&
        canChromiumDirectPlay(filePath, videoCodec, audioCodec, audioIdx);

      if (directOk) {
        return {
          url: mediaServer.buildDirectUrl(filePath),
          mode: 'direct',
          durationSec,
          startOffsetSec: 0,
          reason: 'Direct hardware-accelerated playback'
        };
      }

      const copyVideo = !input.forceTranscode && ['h264', 'avc1', 'vp8', 'vp9', 'av1'].includes(videoCodec.toLowerCase());
      return {
        url: mediaServer.buildTranscodeUrl({
          input: filePath,
          videoCodec,
          audioCodec,
          audioStreamIndex: audioIdx,
          startSec,
          forceTranscode: Boolean(input.forceTranscode)
        }),
        mode: copyVideo ? 'remux' : 'transcode',
        durationSec,
        startOffsetSec: startSec,
        reason: copyVideo ? 'FFmpeg lossless video remux' : 'FFmpeg live codec transcode'
      };
    }
  );

  ipcMain.handle(
    'playback:loadSubtitleCues',
    async (_ev, input: { kind: 'embedded' | 'external'; videoPath?: string; streamIndex?: number; subtitlePath?: string }) => {
      if (input.kind === 'external' && input.subtitlePath) {
        if (!fs.existsSync(input.subtitlePath)) return [];
        const raw = await fs.promises.readFile(input.subtitlePath, 'utf8');
        return parseSubtitleContent(raw, path.extname(input.subtitlePath));
      }
      if (input.kind === 'embedded' && input.videoPath && input.streamIndex !== undefined) {
        return extractEmbeddedSubtitles(input.videoPath, input.streamIndex);
      }
      return [];
    }
  );

  ipcMain.handle('playback:saveScreenshot', async (_ev, dataUrl: string, suggestedName: string, targetDir?: string) => {
    const settings = db.getSettings();
    const outDir =
      targetDir ||
      settings.general.defaultScreenshotDir ||
      path.join(app.getPath('pictures'), 'ADB Video Player');
    fs.mkdirSync(outDir, { recursive: true });
    const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
    const safeName = suggestedName.replace(/[<>:"/\\|?*]+/g, '_');
    const outPath = path.join(outDir, safeName);
    await fs.promises.writeFile(outPath, Buffer.from(base64, 'base64'));
    return { savedPath: outPath };
  });

  ipcMain.handle('playback:revealInExplorer', (_ev, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });

  ipcMain.handle('playback:openWithVlc', (_ev, filePath: string) => {
    const vlc = findVlcExecutable();
    if (!vlc) {
      return { ok: false, message: 'VLC is not installed on this machine.' };
    }
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, message: 'Media file not found on disk.' };
    }
    spawn(vlc, [filePath], { detached: true, stdio: 'ignore' }).unref();
    return { ok: true };
  });

  ipcMain.handle('playback:getCapabilities', () => {
    const settings = db.getSettings();
    return {
      ffmpegPath: FFMPEG_BIN,
      ffprobePath: FFPROBE_BIN,
      vlcInstalled: Boolean(findVlcExecutable()),
      hwAccelEnabled: settings.hardware.hardwareAcceleration
    };
  });

  ipcMain.handle('playback:scheduleSleepTimer', (_ev, minutes: number, action: 'pause' | 'quit') => {
    if (sleepTimerHandle) {
      clearTimeout(sleepTimerHandle);
      sleepTimerHandle = null;
    }
    const ms = Math.max(1000, Math.round(minutes * 60 * 1000));
    sleepTimerHandle = setTimeout(() => {
      sleepTimerHandle = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('window:sleepAction', action);
      }
      if (action === 'quit') {
        setTimeout(() => app.quit(), 400);
      }
    }, ms);
  });

  ipcMain.handle('playback:cancelSleepTimer', () => {
    if (sleepTimerHandle) {
      clearTimeout(sleepTimerHandle);
      sleepTimerHandle = null;
    }
  });

  /* Settings */
  ipcMain.handle('settings:getAll', () => db.getSettings());
  ipcMain.handle('settings:saveAll', (_ev, settings: AppSettings) => {
    const saved = db.saveSettings(settings);
    try {
      fs.writeFileSync(HW_FLAG_PATH, JSON.stringify({ hardwareAcceleration: saved.hardware.hardwareAcceleration }));
      if (app.isPackaged && (process.platform === 'win32' || process.platform === 'darwin')) {
        app.setLoginItemSettings({
          openAtLogin: Boolean(saved.general.startOnWindows),
          openAsHidden: Boolean(saved.general.startMinimized)
        });
      }
    } catch {
      // Ignore flag write failure
    }
    return saved;
  });
  ipcMain.handle('settings:resetDefaults', () => {
    const reset = db.resetSettings();
    try {
      fs.writeFileSync(HW_FLAG_PATH, JSON.stringify({ hardwareAcceleration: reset.hardware.hardwareAcceleration }));
    } catch {}
    return reset;
  });
}

function verifyAllMediaFilesExist(): number {
  const all = db.listAllMedia();
  let missingCount = 0;
  for (const item of all) {
    const exists = fs.existsSync(item.filePath);
    if (!exists) missingCount++;
    if (item.isMissing !== !exists) {
      db.setMediaMissing(item.id, !exists);
    }
  }
  return missingCount;
}

app.whenReady().then(async () => {
  try {
    thumbnailsDir = path.join(USER_DATA_DIR, 'thumbnails');
    fs.mkdirSync(thumbnailsDir, { recursive: true });

    db = new AdbDatabase(USER_DATA_DIR);
    await db.init();

    mediaServer = new LocalMediaServer(thumbnailsDir, () => {
      const s = db.getSettings();
      return { hwAccel: s.hardware.hardwareAcceleration, threads: s.hardware.ffmpegThreads };
    });
    await mediaServer.start();

    // Ensure embedded YouTube / video players receive a valid non-YouTube HTTPS app Referer
    // (preventing YouTube Error 152-4 from self-referer spoofing & Error 153 from file://)
    try {
      session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: ['http://*/*', 'https://*/*'] },
        (details, callback) => {
          const nextHeaders = rewriteEmbedRequestHeaders(details.url, details.requestHeaders, details.resourceType);
          callback({ requestHeaders: nextHeaders });
        }
      );
    } catch {
      // Ignore header hook failure
    }

    registerIpcHandlers();
    await createMainWindow();

    // Background startup verification & auto-scan
    setTimeout(async () => {
      try {
        verifyAllMediaFilesExist();
        const settings = db.getSettings();
        if (settings.library.autoScanOnStartup) {
          const folders = db.listLibraryFolders().filter((f) => f.autoScan && fs.existsSync(f.folderPath));
          const exts = getSupportedExts();
          for (const f of folders) {
            const files = await walkFolderForVideos(f.folderPath, exts);
            await ingestVideoFiles(files, settings.hardware.autoGenerateThumbnails);
            db.markLibraryFolderScanned(f.folderPath);
          }
        }
      } catch {
        // Ignore startup background scan error
      }
    }, 1500);
  } catch (err) {
    const message = err instanceof Error ? `${err.message}\n\n${err.stack || ''}` : String(err);
    console.error('[ADB Video Player] Fatal startup error:', message);
    try {
      fs.mkdirSync(USER_DATA_DIR, { recursive: true });
      fs.writeFileSync(path.join(USER_DATA_DIR, 'startup-error.log'), `[${new Date().toISOString()}]\n${message}\n`, 'utf8');
    } catch {
      // Ignore log write failure
    }
    try {
      dialog.showErrorBox('ADB Video Player — Startup Error', err instanceof Error ? err.message : String(err));
    } catch {
      // Ignore headless dialog failure
    }
    app.exit(1);
  }
});

app.on('before-quit', () => {
  if (sleepTimerHandle) clearTimeout(sleepTimerHandle);
  mediaServer?.stop();
  db?.flushSync();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
