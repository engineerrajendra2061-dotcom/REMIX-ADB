import {
  AppSettings,
  DeleteMediaResult,
  DuplicateGroup,
  ImportJobRecord,
  LibraryFolder,
  MediaItem,
  PlaybackHistoryItem,
  Playlist,
  PlaylistEntry,
  PlaylistFolder,
  SavedQueue,
  VideoBookmark
} from '../types/models';

export interface StoredPlaylistEntry {
  id: string;
  playlistId: string;
  folderId: string | null;
  mediaId: string;
  sortOrder: number;
  addedAt: string;
}

export interface StoredHistoryItem {
  id: string;
  mediaId: string;
  playlistId: string | null;
  playedAt: string;
  positionSec: number;
  durationSec: number;
}

export interface BrowserStoreState {
  version: number;
  playlists: Playlist[];
  folders: PlaylistFolder[];
  entries: StoredPlaylistEntry[];
  media: MediaItem[];
  libraryFolders: LibraryFolder[];
  history: StoredHistoryItem[];
  bookmarks: VideoBookmark[];
  savedQueues: SavedQueue[];
  importJobs: ImportJobRecord[];
  settings: AppSettings;
}

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function createDefaultSettings(): AppSettings {
  return {
    general: {
      language: 'English',
      startOnWindows: false,
      startMinimized: false,
      showNotifications: true,
      resumePlayback: true,
      confirmRemove: true,
      defaultDeleteMode: 'ask',
      defaultScreenshotDir: 'Downloads',
      rememberLastPlaylist: true,
      lastPlaylistId: null,
      lastMediaId: null
    },
    playback: {
      defaultVideoMode: 'fit',
      defaultSpeed: 1,
      defaultVolume: 0.85,
      seekStepSec: 5,
      seekForwardStepSec: 5,
      longSeekStepSec: 30,
      autoPlayNext: true,
      enableSmoothPlayback: true,
      enableAbRepeat: true,
      rememberVolume: true,
      autoHideControls: true,
      controlsAutoHideMs: 2600,
      doubleClickFullscreen: true,
      videoQuality: 'Auto (Best Quality)',
      bufferSizeMb: 5,
      skipIntroSec: 0,
      repeatMode: 'off',
      shuffle: false,
      aspectRatio: 'auto'
    },
    subtitles: {
      enabled: true,
      fontSize: 22,
      color: '#ffffff',
      bgColor: '#000000',
      backgroundOpacity: 0.72,
      delaySec: 0,
      bottomOffsetPx: 68
    },
    audio: {
      outputDeviceId: 'default',
      equalizerEnabled: true,
      equalizerPreset: 'Rock',
      preampDb: 0,
      bands: [6, 4, 2, 1, 0, 1, 3, 5, 4, 2],
      customPresets: [],
      bassBoostEnabled: true,
      bassBoostDb: 6,
      trebleBoostEnabled: true,
      trebleBoostDb: 4,
      surroundEnabled: false,
      surroundDb: 4,
      balance: 0,
      normalizerEnabled: false
    },
    interface: {
      theme: 'crimson-obsidian',
      customAppTitle: 'ADB Video Player',
      customEditionTag: 'ULTIMATE',
      accentColor: '#e50914',
      bgRootColor: '',
      bgPanelColor: '',
      bgElevatedColor: '',
      textPrimaryColor: '',
      textSecondaryColor: '',
      borderGlowAlpha: 0.42,
      fontScale: 1,
      gridColumns: 0,
      transparencyPct: 85,
      cornerRadiusPx: 10,
      leftSidebarWidth: 240,
      rightPanelWidth: 300,
      showThumbnails: true,
      showResolutionBadges: true,
      showDurationBadges: true,
      compactRows: false,
      animationsEnabled: true,
      useFluentDesign: true,
      showTooltips: true,
      layoutStyle: 'modern',
      defaultStartScreen: 'library'
    },
    hardware: {
      hardwareAcceleration: true,
      ffmpegThreads: 0,
      preferDirectPlay: true,
      autoGenerateThumbnails: true,
      performanceMode: 'balanced'
    },
    library: {
      autoScanOnStartup: true,
      minDurationSec: 0,
      excludedFolderKeywords: ['.thumbnails', '$RECYCLE.BIN'],
      supportedExtensions: [
        '.mp4',
        '.mkv',
        '.avi',
        '.mov',
        '.wmv',
        '.flv',
        '.webm',
        '.m4v',
        '.mpg',
        '.mpeg',
        '.ts',
        '.ogv'
      ]
    },
    shortcuts: {
      playPause: 'Space',
      seekBack: 'ArrowLeft',
      seekForward: 'ArrowRight',
      seekBackLong: 'J',
      seekForwardLong: 'L',
      framePrev: ',',
      frameNext: '.',
      volumeUp: 'ArrowUp',
      volumeDown: 'ArrowDown',
      mute: 'M',
      fullscreen: 'F',
      miniPlayer: 'P',
      screenshot: 'S',
      setPointA: '[',
      setPointB: ']',
      clearAB: '\\',
      speedUp: '=',
      speedDown: '-',
      nextTrack: 'N',
      prevTrack: 'B',
      openSearch: 'Ctrl+K'
    }
  };
}

export function mergeSettings(incoming?: Partial<AppSettings> | null): AppSettings {
  const base = createDefaultSettings();
  if (!incoming || typeof incoming !== 'object') return base;
  return {
    general: { ...base.general, ...(incoming.general || {}) },
    playback: { ...base.playback, ...(incoming.playback || {}) },
    subtitles: { ...base.subtitles, ...(incoming.subtitles || {}) },
    audio: {
      ...base.audio,
      ...(incoming.audio || {}),
      bands: Array.isArray(incoming.audio?.bands) && incoming.audio.bands.length === 10
        ? incoming.audio.bands
        : base.audio.bands,
      customPresets: Array.isArray(incoming.audio?.customPresets)
        ? incoming.audio.customPresets
        : base.audio.customPresets
    },
    interface: { ...base.interface, ...(incoming.interface || {}) },
    hardware: { ...base.hardware, ...(incoming.hardware || {}) },
    library: {
      ...base.library,
      ...(incoming.library || {}),
      excludedFolderKeywords: Array.isArray(incoming.library?.excludedFolderKeywords)
        ? incoming.library.excludedFolderKeywords
        : base.library.excludedFolderKeywords,
      supportedExtensions: Array.isArray(incoming.library?.supportedExtensions)
        ? incoming.library.supportedExtensions
        : base.library.supportedExtensions
    },
    shortcuts: { ...base.shortcuts, ...(incoming.shortcuts || {}) }
  };
}

function makePosterDataUri(title: string, subtitle: string, accentA: string, accentB: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0a0c12"/>
        <stop offset="55%" stop-color="${accentA}"/>
        <stop offset="100%" stop-color="#090a0f"/>
      </linearGradient>
      <radialGradient id="glow" cx="72%" cy="28%" r="55%">
        <stop offset="0%" stop-color="${accentB}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="640" height="360" fill="url(#bg)"/>
    <rect width="640" height="360" fill="url(#glow)"/>
    <g opacity="0.16" stroke="#ffffff" stroke-width="1">
      <line x1="0" y1="72" x2="640" y2="72"/>
      <line x1="0" y1="144" x2="640" y2="144"/>
      <line x1="0" y1="216" x2="640" y2="216"/>
      <line x1="0" y1="288" x2="640" y2="288"/>
      <line x1="160" y1="0" x2="160" y2="360"/>
      <line x1="320" y1="0" x2="320" y2="360"/>
      <line x1="480" y1="0" x2="480" y2="360"/>
    </g>
    <circle cx="320" cy="154" r="38" fill="rgba(10,12,18,0.68)" stroke="${accentB}" stroke-width="2.5"/>
    <polygon points="310,137 342,154 310,171" fill="#ffffff"/>
    <text x="320" y="246" text-anchor="middle" fill="#f5f7fb" font-family="Segoe UI, Inter, sans-serif" font-size="22" font-weight="700">${esc(title)}</text>
    <text x="320" y="274" text-anchor="middle" fill="#b4bcd0" font-family="Segoe UI, Inter, sans-serif" font-size="13">${esc(subtitle)}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createSeedState(nowIso = new Date().toISOString()): BrowserStoreState {
  const media1: MediaItem = {
    id: 'media_demo_cinema',
    filePath: 'demo://videos/Crimson_Horizon_4K_Showcase.webm',
    fileName: 'Crimson_Horizon_4K_Showcase.webm',
    fileSize: 48_240_000,
    durationSec: 3,
    width: 3840,
    height: 2160,
    fps: 60,
    videoCodec: 'vp8',
    audioCodec: 'opus',
    bitrate: 14_500_000,
    thumbnailPath: makePosterDataUri('Crimson Horizon 4K', '60 FPS • Cinema HDR Calibration Reel', '#3a0a14', '#e50914'),
    audioTracks: [
      { index: 0, streamIndex: 1, language: 'eng', title: 'Master Stereo', codec: 'opus', channels: 2 }
    ],
    subtitleTracks: [
      {
        id: 'sub_demo_en',
        kind: 'embedded',
        streamIndex: 0,
        language: 'eng',
        title: 'English (Demo Captions)',
        codec: 'webvtt'
      }
    ],
    isFavorite: true,
    lastPositionSec: 0,
    playCount: 3,
    lastPlayedAt: nowIso,
    addedAt: nowIso,
    isMissing: false
  };

  const media2: MediaItem = {
    id: 'media_demo_studio',
    filePath: 'demo://videos/Midnight_Audio_Lab_1080p.webm',
    fileName: 'Midnight_Audio_Lab_1080p.webm',
    fileSize: 22_610_000,
    durationSec: 3,
    width: 1920,
    height: 1080,
    fps: 30,
    videoCodec: 'vp8',
    audioCodec: 'opus',
    bitrate: 8_200_000,
    thumbnailPath: makePosterDataUri('Midnight Audio Lab', '1080p • 10-Band EQ & Spectrum Test', '#10243d', '#38bdf8'),
    audioTracks: [
      { index: 0, streamIndex: 1, language: 'eng', title: 'Studio Reference', codec: 'opus', channels: 2 }
    ],
    subtitleTracks: [],
    isFavorite: false,
    lastPositionSec: 0,
    playCount: 1,
    lastPlayedAt: nowIso,
    addedAt: nowIso,
    isMissing: false
  };

  const media3: MediaItem = {
    id: 'media_demo_motion',
    filePath: 'demo://videos/Obsidian_Motion_Suite_1440p.webm',
    fileName: 'Obsidian_Motion_Suite_1440p.webm',
    fileSize: 31_400_000,
    durationSec: 3,
    width: 2560,
    height: 1440,
    fps: 60,
    videoCodec: 'vp8',
    audioCodec: 'opus',
    bitrate: 11_000_000,
    thumbnailPath: makePosterDataUri('Obsidian Motion Suite', '1440p • Smart Vision & A-B Loop Demo', '#241438', '#f59e0b'),
    audioTracks: [
      { index: 0, streamIndex: 1, language: 'eng', title: 'Ambient Synth', codec: 'opus', channels: 2 }
    ],
    subtitleTracks: [],
    isFavorite: false,
    lastPositionSec: 0,
    playCount: 0,
    lastPlayedAt: null,
    addedAt: nowIso,
    isMissing: false
  };

  const plShowcase: Playlist = {
    id: 'pl_showcase',
    name: 'Cinema Showcase',
    description: 'Built-in playable test clips and imported videos',
    color: '#e50914',
    sortOrder: 0,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const plWatchLater: Playlist = {
    id: 'pl_watch_later',
    name: 'Watch Later',
    description: 'Saved queue and reference clips',
    color: '#38bdf8',
    sortOrder: 1,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const folder4k: PlaylistFolder = {
    id: 'fld_4k_reels',
    playlistId: plShowcase.id,
    parentFolderId: null,
    name: '4K & HDR Reels',
    sortOrder: 0,
    createdAt: nowIso
  };

  const entries: StoredPlaylistEntry[] = [
    {
      id: 'ent_1',
      playlistId: plShowcase.id,
      folderId: null,
      mediaId: media1.id,
      sortOrder: 0,
      addedAt: nowIso
    },
    {
      id: 'ent_2',
      playlistId: plShowcase.id,
      folderId: null,
      mediaId: media2.id,
      sortOrder: 1,
      addedAt: nowIso
    },
    {
      id: 'ent_3',
      playlistId: plShowcase.id,
      folderId: folder4k.id,
      mediaId: media3.id,
      sortOrder: 0,
      addedAt: nowIso
    },
    {
      id: 'ent_4',
      playlistId: plWatchLater.id,
      folderId: null,
      mediaId: media3.id,
      sortOrder: 0,
      addedAt: nowIso
    }
  ];

  const settings = createDefaultSettings();
  settings.general.lastPlaylistId = plShowcase.id;

  return {
    version: 1,
    playlists: [plShowcase, plWatchLater],
    folders: [folder4k],
    entries,
    media: [media1, media2, media3],
    libraryFolders: [
      {
        id: 'lib_demo',
        folderPath: 'demo://videos',
        autoScan: true,
        lastScannedAt: nowIso,
        addedAt: nowIso
      }
    ],
    history: [
      {
        id: 'hist_1',
        mediaId: media1.id,
        playlistId: plShowcase.id,
        playedAt: nowIso,
        positionSec: 1,
        durationSec: 3
      }
    ],
    bookmarks: [
      {
        id: 'bm_1',
        mediaId: media1.id,
        positionSec: 1.5,
        label: 'Opening Sweep',
        createdAt: nowIso
      }
    ],
    savedQueues: [
      {
        id: 'sq_1',
        name: 'Quick Reference Loop',
        mediaIds: [media1.id, media2.id],
        createdAt: nowIso
      }
    ],
    importJobs: [],
    settings
  };
}

export function hydrateEntries(state: BrowserStoreState, playlistId: string): PlaylistEntry[] {
  const mediaById = new Map(state.media.map((m) => [m.id, m]));
  return state.entries
    .filter((e) => e.playlistId === playlistId && mediaById.has(e.mediaId))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((e) => ({
      ...e,
      media: mediaById.get(e.mediaId)!
    }));
}

export function hydrateHistory(state: BrowserStoreState, limit = 100): PlaybackHistoryItem[] {
  const mediaById = new Map(state.media.map((m) => [m.id, m]));
  return state.history
    .filter((h) => mediaById.has(h.mediaId))
    .sort((a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime())
    .slice(0, limit)
    .map((h) => ({
      ...h,
      media: mediaById.get(h.mediaId)!
    }));
}

export function createPlaylist(
  state: BrowserStoreState,
  input: { name: string; description?: string; color?: string },
  nowIso = new Date().toISOString()
): Playlist {
  const pl: Playlist = {
    id: createId('pl'),
    name: input.name.trim() || 'Untitled Playlist',
    description: input.description?.trim() || '',
    color: input.color || '#e50914',
    sortOrder: state.playlists.length,
    createdAt: nowIso,
    updatedAt: nowIso
  };
  state.playlists.push(pl);
  return pl;
}

export function renamePlaylist(
  state: BrowserStoreState,
  id: string,
  name: string,
  description?: string,
  color?: string,
  nowIso = new Date().toISOString()
): Playlist {
  const found = state.playlists.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Playlist not found: ${id}`);
  }
  found.name = name.trim() || found.name;
  if (description !== undefined) found.description = description;
  if (color) found.color = color;
  found.updatedAt = nowIso;
  return found;
}

export function removePlaylist(state: BrowserStoreState, id: string): void {
  state.playlists = state.playlists.filter((p) => p.id !== id);
  state.folders = state.folders.filter((f) => f.playlistId !== id);
  state.entries = state.entries.filter((e) => e.playlistId !== id);
}

export function clearPlaylist(state: BrowserStoreState, playlistId: string): void {
  state.entries = state.entries.filter((e) => e.playlistId !== playlistId);
}

export function createFolder(
  state: BrowserStoreState,
  playlistId: string,
  parentFolderId: string | null,
  name: string,
  nowIso = new Date().toISOString()
): PlaylistFolder {
  const siblings = state.folders.filter(
    (f) => f.playlistId === playlistId && f.parentFolderId === parentFolderId
  );
  const folder: PlaylistFolder = {
    id: createId('fld'),
    playlistId,
    parentFolderId,
    name: name.trim() || 'New Folder',
    sortOrder: siblings.length,
    createdAt: nowIso
  };
  state.folders.push(folder);
  return folder;
}

export function renameFolder(state: BrowserStoreState, folderId: string, name: string): void {
  const found = state.folders.find((f) => f.id === folderId);
  if (found && name.trim()) {
    found.name = name.trim();
  }
}

export function removeFolder(state: BrowserStoreState, folderId: string): void {
  const toRemove = new Set<string>([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of state.folders) {
      if (f.parentFolderId && toRemove.has(f.parentFolderId) && !toRemove.has(f.id)) {
        toRemove.add(f.id);
        grew = true;
      }
    }
  }
  state.folders = state.folders.filter((f) => !toRemove.has(f.id));
  state.entries = state.entries.map((e) =>
    e.folderId && toRemove.has(e.folderId) ? { ...e, folderId: null } : e
  );
}

export function upsertMedia(
  state: BrowserStoreState,
  input: Omit<MediaItem, 'id' | 'isFavorite' | 'lastPositionSec' | 'playCount' | 'lastPlayedAt' | 'addedAt'>,
  nowIso = new Date().toISOString()
): MediaItem {
  const existing = state.media.find((m) => m.filePath === input.filePath);
  if (existing) {
    Object.assign(existing, input);
    return existing;
  }
  const item: MediaItem = {
    ...input,
    id: createId('media'),
    isFavorite: false,
    lastPositionSec: 0,
    playCount: 0,
    lastPlayedAt: null,
    addedAt: nowIso
  };
  state.media.unshift(item);
  return item;
}

export function addEntryToPlaylist(
  state: BrowserStoreState,
  playlistId: string,
  folderId: string | null,
  mediaId: string,
  nowIso = new Date().toISOString()
): PlaylistEntry {
  const media = state.media.find((m) => m.id === mediaId);
  if (!media) throw new Error(`Media not found: ${mediaId}`);
  const count = state.entries.filter(
    (e) => e.playlistId === playlistId && e.folderId === folderId
  ).length;
  const stored: StoredPlaylistEntry = {
    id: createId('ent'),
    playlistId,
    folderId,
    mediaId,
    sortOrder: count,
    addedAt: nowIso
  };
  state.entries.push(stored);
  return { ...stored, media };
}

export function reorderEntries(
  state: BrowserStoreState,
  playlistId: string,
  folderId: string | null,
  orderedEntryIds: string[]
): void {
  const orderMap = new Map(orderedEntryIds.map((id, idx) => [id, idx]));
  for (const entry of state.entries) {
    if (entry.playlistId === playlistId && entry.folderId === folderId && orderMap.has(entry.id)) {
      entry.sortOrder = orderMap.get(entry.id)!;
    }
  }
}

export function moveEntry(
  state: BrowserStoreState,
  entryId: string,
  targetPlaylistId: string,
  targetFolderId: string | null
): void {
  const entry = state.entries.find((e) => e.id === entryId);
  if (!entry) return;
  const count = state.entries.filter(
    (e) => e.playlistId === targetPlaylistId && e.folderId === targetFolderId
  ).length;
  entry.playlistId = targetPlaylistId;
  entry.folderId = targetFolderId;
  entry.sortOrder = count;
}

export function copyEntry(
  state: BrowserStoreState,
  entryId: string,
  targetPlaylistId: string,
  targetFolderId: string | null,
  nowIso = new Date().toISOString()
): PlaylistEntry {
  const orig = state.entries.find((e) => e.id === entryId);
  if (!orig) throw new Error(`Entry not found: ${entryId}`);
  return addEntryToPlaylist(state, targetPlaylistId, targetFolderId, orig.mediaId, nowIso);
}

export function removeEntry(state: BrowserStoreState, entryId: string): void {
  state.entries = state.entries.filter((e) => e.id !== entryId);
}

export function deleteMediaItems(state: BrowserStoreState, mediaIds: string[]): DeleteMediaResult {
  const idSet = new Set(mediaIds);
  const before = state.media.length;
  state.media = state.media.filter((m) => !idSet.has(m.id));
  const deletedCount = before - state.media.length;
  state.entries = state.entries.filter((e) => !idSet.has(e.mediaId));
  state.history = state.history.filter((h) => !idSet.has(h.mediaId));
  state.bookmarks = state.bookmarks.filter((b) => !idSet.has(b.mediaId));
  state.savedQueues = state.savedQueues
    .map((q) => ({ ...q, mediaIds: q.mediaIds.filter((id) => !idSet.has(id)) }))
    .filter((q) => q.mediaIds.length > 0);

  return {
    deletedCount,
    diskDeletedCount: 0,
    failedDiskPaths: []
  };
}

export function toggleFavorite(state: BrowserStoreState, mediaId: string): boolean {
  const media = state.media.find((m) => m.id === mediaId);
  if (!media) return false;
  media.isFavorite = !media.isFavorite;
  return media.isFavorite;
}

export function savePlaybackPosition(
  state: BrowserStoreState,
  mediaId: string,
  positionSec: number,
  durationSec: number,
  recordHistory = false,
  playlistId: string | null = null,
  nowIso = new Date().toISOString()
): void {
  const media = state.media.find((m) => m.id === mediaId);
  if (!media) return;
  media.lastPositionSec = Math.max(0, positionSec);
  if (durationSec > 0 && media.durationSec === 0) {
    media.durationSec = durationSec;
  }
  if (recordHistory) {
    media.playCount += 1;
    media.lastPlayedAt = nowIso;
    state.history.unshift({
      id: createId('hist'),
      mediaId,
      playlistId,
      playedAt: nowIso,
      positionSec: Math.max(0, positionSec),
      durationSec: durationSec || media.durationSec
    });
    if (state.history.length > 250) {
      state.history = state.history.slice(0, 250);
    }
  }
}

export function findDuplicates(state: BrowserStoreState): DuplicateGroup[] {
  const groups = new Map<string, MediaItem[]>();
  for (const item of state.media) {
    const key = `${item.fileSize}:${Math.round(item.durationSec)}`;
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  }
  const result: DuplicateGroup[] = [];
  for (const [key, items] of groups.entries()) {
    if (items.length > 1) {
      result.push({
        key,
        reason: 'Matching file size and duration',
        items
      });
    }
  }
  return result;
}

export function searchLibrary(
  state: BrowserStoreState,
  query: string
): { playlists: Playlist[]; entries: PlaylistEntry[]; media: MediaItem[] } {
  const q = query.trim().toLowerCase();
  if (!q) return { playlists: [], entries: [], media: [] };

  const playlists = state.playlists.filter(
    (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
  );
  const media = state.media.filter(
    (m) => m.fileName.toLowerCase().includes(q) || m.filePath.toLowerCase().includes(q)
  );
  const mediaById = new Map(state.media.map((m) => [m.id, m]));
  const entries: PlaylistEntry[] = state.entries
    .filter((e) => {
      const m = mediaById.get(e.mediaId);
      return m && (m.fileName.toLowerCase().includes(q) || m.filePath.toLowerCase().includes(q));
    })
    .map((e) => ({ ...e, media: mediaById.get(e.mediaId)! }));

  return { playlists, entries, media };
}

export function addBookmark(
  state: BrowserStoreState,
  mediaId: string,
  positionSec: number,
  label: string,
  nowIso = new Date().toISOString()
): VideoBookmark {
  const bm: VideoBookmark = {
    id: createId('bm'),
    mediaId,
    positionSec: Math.max(0, positionSec),
    label: label.trim() || 'Bookmark',
    createdAt: nowIso
  };
  state.bookmarks.push(bm);
  return bm;
}

export function removeBookmark(state: BrowserStoreState, bookmarkId: string): void {
  state.bookmarks = state.bookmarks.filter((b) => b.id !== bookmarkId);
}

export function saveQueue(
  state: BrowserStoreState,
  name: string,
  mediaIds: string[],
  nowIso = new Date().toISOString()
): SavedQueue {
  const sq: SavedQueue = {
    id: createId('sq'),
    name: name.trim() || 'Saved Queue',
    mediaIds: [...mediaIds],
    createdAt: nowIso
  };
  state.savedQueues.unshift(sq);
  return sq;
}

export function deleteSavedQueue(state: BrowserStoreState, id: string): void {
  state.savedQueues = state.savedQueues.filter((q) => q.id !== id);
}

export function serializePlaylistExport(
  state: BrowserStoreState,
  playlistId: string,
  format: 'json' | 'm3u'
): { fileName: string; mimeType: string; content: string } | null {
  const playlist = state.playlists.find((p) => p.id === playlistId);
  if (!playlist) return null;
  const entries = hydrateEntries(state, playlistId);
  const safeName = playlist.name.replace(/[^a-z0-9-_]+/gi, '_');

  if (format === 'm3u') {
    const lines = ['#EXTM3U'];
    for (const e of entries) {
      lines.push(`#EXTINF:${Math.round(e.media.durationSec)},${e.media.fileName}`);
      lines.push(e.media.filePath);
    }
    return {
      fileName: `${safeName}.m3u`,
      mimeType: 'audio/x-mpegurl',
      content: lines.join('\n')
    };
  }

  return {
    fileName: `${safeName}.json`,
    mimeType: 'application/json',
    content: JSON.stringify(
      {
        playlist,
        folders: state.folders.filter((f) => f.playlistId === playlistId),
        items: entries.map((e) => ({
          filePath: e.media.filePath,
          fileName: e.media.fileName,
          durationSec: e.media.durationSec
        }))
      },
      null,
      2
    )
  };
}
