import {
  AdbDesktopApi,
  AppSettings,
  ImportBatchState,
  MediaItem,
  ScanProgressEvent,
  StreamSourceResult,
  SubtitleCue
} from './types/models';
import { resolveStreamUrl } from './utils/streamResolver';
import {
  BrowserStoreState,
  addBookmark,
  addEntryToPlaylist,
  clearPlaylist,
  copyEntry,
  createDefaultSettings,
  createFolder,
  createId,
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
  renameFolder,
  renamePlaylist,
  reorderEntries,
  savePlaybackPosition,
  saveQueue,
  searchLibrary,
  serializePlaylistExport,
  toggleFavorite,
  upsertMedia
} from './utils/browserLibraryStore';
import { parseSubtitleContent } from './utils/subtitles';

const STORAGE_KEY = 'adb_video_player_web_state_v1';

function loadPersistedState(): BrowserStoreState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as Partial<BrowserStoreState>;
    const seed = createSeedState();
    return {
      version: parsed.version || 1,
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : seed.playlists,
      folders: Array.isArray(parsed.folders) ? parsed.folders : seed.folders,
      entries: Array.isArray(parsed.entries) ? parsed.entries : seed.entries,
      media: Array.isArray(parsed.media) ? parsed.media : seed.media,
      libraryFolders: Array.isArray(parsed.libraryFolders) ? parsed.libraryFolders : seed.libraryFolders,
      history: Array.isArray(parsed.history) ? parsed.history : seed.history,
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : seed.bookmarks,
      savedQueues: Array.isArray(parsed.savedQueues) ? parsed.savedQueues : seed.savedQueues,
      importJobs: Array.isArray(parsed.importJobs) ? parsed.importJobs : [],
      settings: mergeSettings(parsed.settings)
    };
  } catch {
    return createSeedState();
  }
}

function savePersistedState(state: BrowserStoreState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted contexts
  }
}

function triggerDownload(fileName: string, content: string | Blob, mimeType?: string): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType || 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function pickBrowserFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => {
      finish(input.files ? Array.from(input.files) : []);
    });
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

async function probeBrowserVideoFile(
  objectUrl: string
): Promise<{ durationSec: number; width: number; height: number; thumbnailPath: string | null }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const timeout = window.setTimeout(() => {
      cleanup();
      resolve({ durationSec: 0, width: 1280, height: 720, thumbnailPath: null });
    }, 3500);

    const cleanup = () => {
      window.clearTimeout(timeout);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const seekTarget = durationSec > 2 ? Math.min(2, durationSec * 0.2) : 0;
      if (seekTarget > 0) {
        video.currentTime = seekTarget;
      } else {
        captureFrame(durationSec, width, height);
      }
    };

    const captureFrame = (durationSec: number, width: number, height: number) => {
      let thumbnailPath: string | null = null;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const ctx = canvas.getContext('2d');
        if (ctx && video.videoWidth > 0) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          thumbnailPath = canvas.toDataURL('image/jpeg', 0.72);
        }
      } catch {
        thumbnailPath = null;
      }
      cleanup();
      resolve({ durationSec, width, height, thumbnailPath });
    };

    video.onseeked = () => {
      captureFrame(
        Number.isFinite(video.duration) ? video.duration : 0,
        video.videoWidth || 1280,
        video.videoHeight || 720
      );
    };

    video.onerror = () => {
      cleanup();
      resolve({ durationSec: 0, width: 1280, height: 720, thumbnailPath: null });
    };

    video.src = objectUrl;
  });
}

async function generateDemoVideoBlobUrl(filePath: string): Promise<string | null> {
  if (typeof MediaRecorder === 'undefined') return null;

  const palette = filePath.includes('Audio_Lab')
    ? { title: 'MIDNIGHT AUDIO LAB', accent: '#38bdf8', freq: 220 }
    : filePath.includes('Obsidian')
      ? { title: 'OBSIDIAN MOTION SUITE', accent: '#f59e0b', freq: 293.66 }
      : { title: 'CRIMSON HORIZON 4K', accent: '#e50914', freq: 196 };

  const tracks: MediaStreamTrack[] = [];
  let audioCtx: AudioContext | null = null;
  let osc1: OscillatorNode | null = null;
  let osc2: OscillatorNode | null = null;

  const cleanupStreams = () => {
    try {
      osc1?.stop();
    } catch {
      // Ignore already-stopped oscillator
    }
    try {
      osc2?.stop();
    } catch {
      // Ignore already-stopped oscillator
    }
    tracks.forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore stop error
      }
    });
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const canvasStream = canvas.captureStream(24);
    tracks.push(...canvasStream.getVideoTracks());

    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtor();
      const dest = audioCtx.createMediaStreamDestination();
      osc1 = audioCtx.createOscillator();
      osc2 = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc1.type = 'triangle';
      osc1.frequency.value = palette.freq;
      osc2.type = 'sine';
      osc2.frequency.value = palette.freq * 1.5;
      gain.gain.value = 0.06;
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(dest);
      osc1.start();
      osc2.start();
      tracks.push(...dest.stream.getAudioTracks());
    } catch {
      // Headless or blocked audio context — video-only clip still works
    }

    const combined = new MediaStream(tracks);
    const mimeCandidates = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const recorder = mimeType ? new MediaRecorder(combined, { mimeType }) : new MediaRecorder(combined);
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const done = new Promise<string>((resolve) => {
      recorder.onstop = () => {
        cleanupStreams();
        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        resolve(URL.createObjectURL(blob));
      };
    });

    recorder.start();
    const totalFrames = 45; // ~2.25s smooth demo playback
    for (let f = 0; f < totalFrames; f++) {
      const t = f / totalFrames;
      ctx.fillStyle = '#090b10';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, '#0c0f18');
      grad.addColorStop(0.5, palette.accent + '44');
      grad.addColorStop(1, '#07080c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Animated equalizer bars
      for (let i = 0; i < 16; i++) {
        const h = 36 + Math.abs(Math.sin(t * Math.PI * 4 + i * 0.55)) * 110;
        ctx.fillStyle = i % 2 === 0 ? palette.accent : '#ffffff66';
        ctx.fillRect(72 + i * 32, 260 - h, 18, h);
      }

      ctx.fillStyle = '#f5f7fb';
      ctx.font = 'bold 24px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(palette.title, 320, 72);

      ctx.fillStyle = '#a5b0c7';
      ctx.font = '14px monospace';
      ctx.fillText(`ADB VIDEO PLAYER WEB DEMO  •  FRAME ${String(f + 1).padStart(2, '0')}/${totalFrames}`, 320, 318);

      await new Promise((r) => window.setTimeout(r, 50));
    }

    recorder.stop();
    return await done;
  } catch {
    cleanupStreams();
    return null;
  }
}

export function createBrowserAdbApi(): AdbDesktopApi {
  let state = loadPersistedState();

  const fileUrlRegistry = new Map<string, { url: string; file: File }>();
  const subtitleFileRegistry = new Map<string, string>();
  const demoBlobCache = new Map<string, string>();
  const inFlightDemoJobs = new Map<string, Promise<string | null>>();

  const maxListeners = new Set<(v: boolean) => void>();
  const fsListeners = new Set<(v: boolean) => void>();
  const extListeners = new Set<(fp: string) => void>();
  const scanListeners = new Set<(ev: ScanProgressEvent) => void>();
  const importListeners = new Set<(st: ImportBatchState) => void>();
  const sleepListeners = new Set<(action: string) => void>();

  let sleepTimerHandle: number | null = null;
  let currentImportState: ImportBatchState = {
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

  const commit = () => savePersistedState(state);

  const registerLocalFile = (file: File): string => {
    const virtualPath = `local://${file.name}`;
    const existing = fileUrlRegistry.get(virtualPath);
    if (!existing) {
      fileUrlRegistry.set(virtualPath, { url: URL.createObjectURL(file), file });
    }
    return virtualPath;
  };

  const enrichBrowserMediaInBackground = (paths: string[]) => {
    void (async () => {
      const concurrency = 4;
      let cursor = 0;
      let updated = false;
      const runWorker = async () => {
        while (cursor < paths.length) {
          const fp = paths[cursor++];
          const reg = fileUrlRegistry.get(fp);
          if (!reg) continue;
          const probed = await probeBrowserVideoFile(reg.url);
          const item = state.media.find((m) => m.filePath === fp);
          if (item) {
            item.durationSec = probed.durationSec || item.durationSec;
            item.width = probed.width || item.width;
            item.height = probed.height || item.height;
            if (probed.thumbnailPath) item.thumbnailPath = probed.thumbnailPath;
            updated = true;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, paths.length) }, runWorker));
      if (updated) {
        commit();
        scanListeners.forEach((cb) => cb({ phase: 'done', processed: paths.length, total: paths.length }));
      }
    })();
  };

  const importLocalPathFast = (filePath: string): { item: MediaItem; needsEnrich: boolean } => {
    const existing = state.media.find((m) => m.filePath === filePath);
    if (existing) return { item: existing, needsEnrich: existing.durationSec <= 0 && fileUrlRegistry.has(filePath) };

    const reg = fileUrlRegistry.get(filePath);
    const fileName = reg ? reg.file.name : filePath.split(/[\\/]/).pop() || filePath;
    const item = upsertMedia(state, {
      filePath,
      fileName,
      fileSize: reg ? reg.file.size : 0,
      durationSec: 0,
      width: 1920,
      height: 1080,
      fps: 30,
      videoCodec: 'h264',
      audioCodec: 'aac',
      bitrate: 0,
      thumbnailPath: null,
      audioTracks: [{ index: 0, streamIndex: 1, language: 'und', title: 'Default Audio', codec: 'aac', channels: 2 }],
      subtitleTracks: [],
      isMissing: false
    });
    return { item, needsEnrich: Boolean(reg) };
  };

  const importLocalPathToMedia = async (filePath: string): Promise<MediaItem> => {
    const { item, needsEnrich } = importLocalPathFast(filePath);
    commit();
    if (needsEnrich) enrichBrowserMediaInBackground([filePath]);
    return item;
  };

  const emitImport = (next: ImportBatchState) => {
    currentImportState = next;
    importListeners.forEach((cb) => cb(next));
  };

  const runStartFiles = async (
    playlistId: string | null,
    folderId: string | null,
    filePaths: string[]
  ): Promise<ImportBatchState> => {
    const jobId = createId('job');
    const toEnrich: string[] = [];
    for (const fp of filePaths) {
      const { item, needsEnrich } = importLocalPathFast(fp);
      if (playlistId) {
        addEntryToPlaylist(state, playlistId, folderId, item.id);
      }
      if (needsEnrich) toEnrich.push(fp);
    }
    const finalState: ImportBatchState = {
      jobId,
      status: 'completed',
      sourceLabel: `${filePaths.length} selected file(s)`,
      processed: filePaths.length,
      total: filePaths.length,
      importedCount: filePaths.length,
      failedCount: 0,
      currentFile: '',
      failedItems: []
    };
    state.importJobs.unshift({
      id: jobId,
      sourcePath: filePaths[0] || 'Browser Import',
      jobType: 'files',
      status: 'completed',
      errorMessage: '',
      totalFiles: filePaths.length,
      importedFiles: filePaths.length,
      createdAt: new Date().toISOString()
    });
    commit();
    emitImport(finalState);
    if (toEnrich.length > 0) enrichBrowserMediaInBackground(toEnrich);
    return finalState;
  };

  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    fsListeners.forEach((cb) => cb(active));
  });

  return {
    utils: {
      getPathForFile: (file: File) => registerLocalFile(file)
    },
    window: {
      minimize: async () => {},
      toggleMaximize: async () => {
        const next = !document.fullscreenElement;
        maxListeners.forEach((cb) => cb(next));
        return next;
      },
      close: async () => {},
      isMaximized: async () => false,
      setFullscreen: async (enabled: boolean) => {
        try {
          if (enabled && !document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
          } else if (!enabled && document.fullscreenElement) {
            await document.exitFullscreen();
          }
          return Boolean(document.fullscreenElement);
        } catch {
          return enabled;
        }
      },
      isFullscreen: async () => Boolean(document.fullscreenElement),
      setMiniPlayer: async () => {},
      setAlwaysOnTop: async () => {},
      onMaximizedChange: (cb) => {
        maxListeners.add(cb);
        return () => maxListeners.delete(cb);
      },
      onFullscreenChange: (cb) => {
        fsListeners.add(cb);
        return () => fsListeners.delete(cb);
      },
      onOpenExternalFile: (cb) => {
        extListeners.add(cb);
        return () => extListeners.delete(cb);
      },
      consumePendingOpenFiles: async () => [],
      onTriggerSleepAction: (cb) => {
        sleepListeners.add(cb);
        return () => sleepListeners.delete(cb);
      }
    },
    dialogs: {
      openFiles: async () => {
        const files = await pickBrowserFiles('video/*,.mp4,.webm,.mkv,.mov,.avi,.m4v,.ogv', true);
        return files.map((f) => registerLocalFile(f));
      },
      openFolder: async () => {
        const files = await pickBrowserFiles('video/*,.mp4,.webm,.mkv,.mov,.avi,.m4v,.ogv', true);
        if (!files.length) return null;
        files.forEach((f) => registerLocalFile(f));
        return `local-folder://${files.map((f) => f.name).join('|')}`;
      },
      openSubtitleFile: async () => {
        const files = await pickBrowserFiles('.srt,.vtt,.ass,.ssa', false);
        if (!files.length) return null;
        const file = files[0];
        const text = await file.text();
        const key = `subtitle://${file.name}`;
        subtitleFileRegistry.set(key, text);
        return key;
      },
      chooseScreenshotFolder: async () => 'Browser Downloads',
      saveFile: async ({ defaultName }) => defaultName,
      openAnyFile: async ({ filters }) => {
        const accept = filters.flatMap((f) => f.extensions.map((ext) => `.${ext}`)).join(',');
        const files = await pickBrowserFiles(accept || '*', false);
        return files.length ? registerLocalFile(files[0]) : null;
      }
    },
    playlists: {
      list: async () => [...state.playlists].sort((a, b) => a.sortOrder - b.sortOrder),
      create: async (input) => {
        const pl = createPlaylist(state, input);
        commit();
        return pl;
      },
      rename: async (id, name, description, color) => {
        const pl = renamePlaylist(state, id, name, description, color);
        commit();
        return pl;
      },
      remove: async (id) => {
        removePlaylist(state, id);
        commit();
      },
      clear: async (playlistId) => {
        clearPlaylist(state, playlistId);
        commit();
      },
      getFolders: async (playlistId) =>
        state.folders
          .filter((f) => f.playlistId === playlistId)
          .sort((a, b) => a.sortOrder - b.sortOrder),
      createFolder: async (playlistId, parentFolderId, name) => {
        const folder = createFolder(state, playlistId, parentFolderId, name);
        commit();
        return folder;
      },
      renameFolder: async (folderId, name) => {
        renameFolder(state, folderId, name);
        commit();
      },
      removeFolder: async (folderId) => {
        removeFolder(state, folderId);
        commit();
      },
      getEntries: async (playlistId) => hydrateEntries(state, playlistId),
      importFilesToPlaylist: async (playlistId, folderId, filePaths) => {
        const added = [];
        const toEnrich: string[] = [];
        for (const fp of filePaths) {
          const { item, needsEnrich } = importLocalPathFast(fp);
          added.push(addEntryToPlaylist(state, playlistId, folderId, item.id));
          if (needsEnrich) toEnrich.push(fp);
        }
        commit();
        if (toEnrich.length > 0) enrichBrowserMediaInBackground(toEnrich);
        return added;
      },
      importFolderToPlaylist: async (playlistId, parentFolderId, folderPath) => {
        const names = folderPath.startsWith('local-folder://')
          ? folderPath.slice('local-folder://'.length).split('|').filter(Boolean)
          : [];
        let importedCount = 0;
        const toEnrich: string[] = [];
        for (const name of names) {
          const fp = `local://${name}`;
          const { item, needsEnrich } = importLocalPathFast(fp);
          addEntryToPlaylist(state, playlistId, parentFolderId, item.id);
          if (needsEnrich) toEnrich.push(fp);
          importedCount++;
        }
        commit();
        if (toEnrich.length > 0) enrichBrowserMediaInBackground(toEnrich);
        return { importedCount, foldersCreated: 0 };
      },
      reorderEntries: async (playlistId, folderId, orderedEntryIds) => {
        reorderEntries(state, playlistId, folderId, orderedEntryIds);
        commit();
      },
      moveEntry: async (entryId, targetPlaylistId, targetFolderId) => {
        moveEntry(state, entryId, targetPlaylistId, targetFolderId);
        commit();
      },
      copyEntry: async (entryId, targetPlaylistId, targetFolderId) => {
        const copied = copyEntry(state, entryId, targetPlaylistId, targetFolderId);
        commit();
        return copied;
      },
      removeEntry: async (entryId) => {
        removeEntry(state, entryId);
        commit();
      },
      exportPlaylist: async (playlistId, format) => {
        const payload = serializePlaylistExport(state, playlistId, format);
        if (!payload) return null;
        triggerDownload(payload.fileName, payload.content, payload.mimeType);
        return { savedPath: payload.fileName };
      },
      importPlaylistFile: async () => {
        const files = await pickBrowserFiles('.json,.m3u,.m3u8', false);
        if (!files.length) return null;
        const file = files[0];
        const text = await file.text();
        let name = file.name.replace(/\.[^.]+$/, '');
        let paths: string[] = [];
        if (file.name.toLowerCase().endsWith('.json')) {
          try {
            const parsed = JSON.parse(text) as { playlist?: { name?: string }; items?: Array<{ filePath: string }> };
            if (parsed.playlist?.name) name = parsed.playlist.name;
            if (Array.isArray(parsed.items)) paths = parsed.items.map((i) => i.filePath).filter(Boolean);
          } catch {
            return null;
          }
        } else {
          paths = text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('#'));
        }
        const playlist = createPlaylist(state, { name });
        const toEnrich: string[] = [];
        for (const fp of paths) {
          const { item, needsEnrich } = importLocalPathFast(fp);
          addEntryToPlaylist(state, playlist.id, null, item.id);
          if (needsEnrich) toEnrich.push(fp);
        }
        commit();
        if (toEnrich.length > 0) enrichBrowserMediaInBackground(toEnrich);
        return { playlist, importedCount: paths.length };
      }
    },
    queues: {
      listSaved: async () => [...state.savedQueues],
      saveQueue: async (name, mediaIds) => {
        const sq = saveQueue(state, name, mediaIds);
        commit();
        return sq;
      },
      deleteSaved: async (id) => {
        deleteSavedQueue(state, id);
        commit();
      }
    },
    imports: {
      startFiles: (playlistId, folderId, filePaths) => runStartFiles(playlistId, folderId, filePaths),
      startFolder: async (playlistId, parentFolderId, folderPath) => {
        const names = folderPath.startsWith('local-folder://')
          ? folderPath.slice('local-folder://'.length).split('|').filter(Boolean)
          : [];
        return runStartFiles(
          playlistId,
          parentFolderId,
          names.map((n) => `local://${n}`)
        );
      },
      pause: async () => currentImportState,
      resume: async () => currentImportState,
      cancel: async () => {
        const next: ImportBatchState = { ...currentImportState, status: 'canceled' };
        emitImport(next);
        return next;
      },
      retryFailed: async () => currentImportState,
      getStatus: async () => currentImportState,
      listHistory: async () => [...state.importJobs],
      clearHistory: async () => {
        state.importJobs = [];
        commit();
      },
      onProgress: (cb) => {
        importListeners.add(cb);
        return () => importListeners.delete(cb);
      }
    },
    backup: {
      backupDatabase: async () => {
        const fileName = `adb-video-player-backup-${new Date().toISOString().slice(0, 10)}.json`;
        triggerDownload(fileName, JSON.stringify(state, null, 2), 'application/json');
        return { savedPath: fileName };
      },
      restoreDatabase: async () => {
        const files = await pickBrowserFiles('.json', false);
        if (!files.length) return false;
        try {
          const parsed = JSON.parse(await files[0].text()) as BrowserStoreState;
          if (!Array.isArray(parsed.playlists) || !Array.isArray(parsed.media)) return false;
          state = {
            ...createSeedState(),
            ...parsed,
            settings: mergeSettings(parsed.settings)
          };
          commit();
          return true;
        } catch {
          return false;
        }
      },
      exportSettingsFile: async () => {
        const fileName = 'adb-video-player-settings.json';
        triggerDownload(fileName, JSON.stringify(state.settings, null, 2), 'application/json');
        return { savedPath: fileName };
      },
      importSettingsFile: async () => {
        const files = await pickBrowserFiles('.json', false);
        if (!files.length) return null;
        try {
          const parsed = JSON.parse(await files[0].text()) as Partial<AppSettings>;
          state.settings = mergeSettings(parsed);
          commit();
          return state.settings;
        } catch {
          return null;
        }
      }
    },
    library: {
      listAll: async () => [...state.media],
      listRecent: async (limit = 20) =>
        [...state.media]
          .filter((m) => m.lastPlayedAt)
          .sort((a, b) => new Date(b.lastPlayedAt!).getTime() - new Date(a.lastPlayedAt!).getTime())
          .slice(0, limit),
      listFavorites: async () => state.media.filter((m) => m.isFavorite),
      listHistory: async (limit = 100) => hydrateHistory(state, limit),
      removeHistoryItem: async (historyId) => {
        state.history = state.history.filter((h) => h.id !== historyId);
        commit();
      },
      clearHistory: async () => {
        state.history = [];
        commit();
      },
      deleteMedia: async (mediaIds) => {
        const res = deleteMediaItems(state, mediaIds);
        commit();
        return res;
      },
      findDuplicates: async () => findDuplicates(state),
      search: async (query) => searchLibrary(state, query),
      toggleFavorite: async (mediaId) => {
        const fav = toggleFavorite(state, mediaId);
        commit();
        return fav;
      },
      savePosition: async (mediaId, positionSec, durationSec, recordHistory = false, playlistId = null) => {
        savePlaybackPosition(state, mediaId, positionSec, durationSec, recordHistory, playlistId);
        commit();
      },
      listFolders: async () => [...state.libraryFolders],
      addLibraryFolder: async (folderPath, autoScan) => {
        const existing = state.libraryFolders.find((f) => f.folderPath === folderPath);
        if (existing) return existing;
        const folder = {
          id: createId('lib'),
          folderPath,
          autoScan,
          lastScannedAt: new Date().toISOString(),
          addedAt: new Date().toISOString()
        };
        state.libraryFolders.push(folder);
        commit();
        return folder;
      },
      removeLibraryFolder: async (id) => {
        state.libraryFolders = state.libraryFolders.filter((f) => f.id !== id);
        commit();
      },
      scanLibraryFolder: async (folderPath) => {
        scanListeners.forEach((cb) => cb({ phase: 'walking', processed: 0, total: 1, currentFile: folderPath }));
        let added = 0;
        const toEnrich: string[] = [];
        if (folderPath.startsWith('local-folder://')) {
          const names = folderPath.slice('local-folder://'.length).split('|').filter(Boolean);
          for (const n of names) {
            const fp = `local://${n}`;
            const { needsEnrich } = importLocalPathFast(fp);
            if (needsEnrich) toEnrich.push(fp);
            added++;
          }
        }
        const lf = state.libraryFolders.find((f) => f.folderPath === folderPath);
        if (lf) lf.lastScannedAt = new Date().toISOString();
        commit();
        scanListeners.forEach((cb) => cb({ phase: 'done', processed: added || 1, total: added || 1 }));
        if (toEnrich.length > 0) enrichBrowserMediaInBackground(toEnrich);
        return { added, updated: 0, missing: 0 };
      },
      scanAllLibraryFolders: async () => {
        scanListeners.forEach((cb) => cb({ phase: 'done', processed: 1, total: 1 }));
        return { added: 0, updated: 0, missing: 0 };
      },
      verifyFilesExist: async () => ({ missingCount: 0 }),
      probeExternalMedia: async (filePath) => importLocalPathToMedia(filePath),
      listBookmarks: async (mediaId) =>
        state.bookmarks.filter((b) => b.mediaId === mediaId).sort((a, b) => a.positionSec - b.positionSec),
      addBookmark: async (mediaId, positionSec, label) => {
        const bm = addBookmark(state, mediaId, positionSec, label);
        commit();
        return bm;
      },
      removeBookmark: async (bookmarkId) => {
        removeBookmark(state, bookmarkId);
        commit();
      },
      onScanProgress: (cb) => {
        scanListeners.add(cb);
        return () => scanListeners.delete(cb);
      }
    },
    playback: {
      getStreamSource: async (input): Promise<StreamSourceResult> => {
        if (input.networkUrl) {
          const hostHint = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
          const resolved = resolveStreamUrl(input.networkUrl, hostHint);
          if (!resolved.ok) {
            throw new Error(resolved.error);
          }
          if (resolved.mode === 'embed' && resolved.embedUrl) {
            return {
              url: resolved.playbackUrl,
              embedUrl: resolved.embedUrl,
              mode: 'embed',
              platform: resolved.platform,
              originalUrl: resolved.originalUrl,
              durationSec: 0,
              startOffsetSec: 0,
              reason: resolved.reason
            };
          }
          return {
            url: resolved.playbackUrl,
            mode: 'network',
            platform: resolved.platform,
            originalUrl: resolved.originalUrl,
            durationSec: 0,
            startOffsetSec: input.startSec || 0,
            reason: resolved.reason
          };
        }
        const fp = input.filePath || '';
        const localReg = fileUrlRegistry.get(fp);
        if (localReg) {
          const media = state.media.find((m) => m.filePath === fp);
          return {
            url: localReg.url,
            mode: 'direct',
            durationSec: media?.durationSec || 0,
            startOffsetSec: 0,
            reason: 'Direct browser File URL'
          };
        }
        if (fp.startsWith('demo://')) {
          let cached = demoBlobCache.get(fp);
          if (!cached) {
            let pending = inFlightDemoJobs.get(fp);
            if (!pending) {
              pending = generateDemoVideoBlobUrl(fp).finally(() => {
                inFlightDemoJobs.delete(fp);
              });
              inFlightDemoJobs.set(fp, pending);
            }
            const generated = await pending;
            if (generated) {
              cached = generated;
              demoBlobCache.set(fp, generated);
            }
          }
          if (cached) {
            return {
              url: cached,
              mode: 'direct',
              durationSec: 1.2,
              startOffsetSec: 0,
              reason: 'Synthesized WebM demo playback'
            };
          }
        }
        return {
          url: fp.startsWith('http://') || fp.startsWith('https://') || fp.startsWith('blob:') ? fp : '',
          mode: 'direct',
          durationSec: 0,
          startOffsetSec: 0,
          reason: 'Browser playback source'
        };
      },
      loadSubtitleCues: async (input): Promise<SubtitleCue[]> => {
        if (input.kind === 'external' && input.subtitlePath) {
          const content = subtitleFileRegistry.get(input.subtitlePath);
          if (content) {
            return parseSubtitleContent(content, input.subtitlePath);
          }
        }
        if (input.kind === 'embedded' && input.videoPath?.startsWith('demo://')) {
          return [
            { start: 0.1, end: 1.2, text: 'ADB Video Player — Browser Web Edition' },
            { start: 1.2, end: 2.5, text: '10-Band Web Audio Equalizer & Subtitle Engine Active' }
          ];
        }
        return [];
      },
      saveScreenshot: async (dataUrl, suggestedName) => {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const fileName = suggestedName.endsWith('.png') ? suggestedName : `${suggestedName}.png`;
        triggerDownload(fileName, blob, 'image/png');
        return { savedPath: fileName };
      },
      revealInExplorer: async () => {},
      openWithVlc: async () => ({ ok: false, message: 'VLC launch is available in the desktop Electron app.' }),
      getCapabilities: async () => ({
        ffmpegPath: 'Browser HTML5 Media Engine',
        ffprobePath: 'Browser Metadata Prober',
        vlcInstalled: false,
        hwAccelEnabled: true
      }),
      scheduleSleepTimer: async (minutes, action) => {
        if (sleepTimerHandle) window.clearTimeout(sleepTimerHandle);
        sleepTimerHandle = window.setTimeout(() => {
          sleepListeners.forEach((cb) => cb(action));
        }, Math.max(1, minutes) * 60 * 1000);
      },
      cancelSleepTimer: async () => {
        if (sleepTimerHandle) {
          window.clearTimeout(sleepTimerHandle);
          sleepTimerHandle = null;
        }
      }
    },
    settings: {
      getAll: async () => mergeSettings(state.settings),
      saveAll: async (next) => {
        state.settings = mergeSettings(next);
        commit();
        return state.settings;
      },
      resetDefaults: async () => {
        state.settings = createDefaultSettings();
        commit();
        return state.settings;
      }
    }
  };
}
