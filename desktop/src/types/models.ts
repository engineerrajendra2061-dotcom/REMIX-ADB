export type ThemeId = 'crimson-obsidian' | 'pitch-black' | 'crimson-ember' | 'cyber-slate';

export type ScreenId = 'library' | 'playlist' | 'player' | 'queue' | 'vision' | 'equalizer' | 'settings';

export type AspectRatioMode = 'auto' | '16:9' | '4:3' | '21:9' | '1:1' | 'fill' | 'stretch';

export type LibraryViewMode =
  | 'playlist'
  | 'all-media'
  | 'folders'
  | 'recent'
  | 'favorites'
  | 'history'
  | 'duplicates';

export interface AudioTrackInfo {
  index: number;
  streamIndex: number;
  language: string;
  title: string;
  codec: string;
  channels: number;
}

export interface SubtitleTrackInfo {
  id: string;
  kind: 'embedded' | 'external';
  streamIndex?: number;
  filePath?: string;
  language: string;
  title: string;
  codec: string;
}

export interface VideoBookmark {
  id: string;
  mediaId: string;
  positionSec: number;
  label: string;
  createdAt: string;
}

export interface VideoAdjustments {
  brightness: number; // 50..150 (100 default)
  contrast: number; // 50..150 (100 default)
  saturation: number; // 0..200 (100 default)
  hue: number; // -180..180 (0 default)
  rotation: 0 | 90 | 180 | 270;
  flipHorizontal: boolean;
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface MediaItem {
  id: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  bitrate: number;
  thumbnailPath: string | null;
  audioTracks: AudioTrackInfo[];
  subtitleTracks: SubtitleTrackInfo[];
  isFavorite: boolean;
  lastPositionSec: number;
  playCount: number;
  lastPlayedAt: string | null;
  addedAt: string;
  isMissing: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  color: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlaylistFolder {
  id: string;
  playlistId: string;
  parentFolderId: string | null;
  name: string;
  sortOrder: number;
  createdAt: string;
}

export interface PlaylistEntry {
  id: string;
  playlistId: string;
  folderId: string | null;
  mediaId: string;
  sortOrder: number;
  addedAt: string;
  media: MediaItem;
}

export interface LibraryFolder {
  id: string;
  folderPath: string;
  autoScan: boolean;
  lastScannedAt: string | null;
  addedAt: string;
}

export interface PlaybackHistoryItem {
  id: string;
  mediaId: string;
  playlistId: string | null;
  playedAt: string;
  positionSec: number;
  durationSec: number;
  media: MediaItem;
}

export interface DuplicateGroup {
  key: string;
  reason: string;
  items: MediaItem[];
}

export interface SavedQueue {
  id: string;
  name: string;
  mediaIds: string[];
  createdAt: string;
}

export interface ImportJobRecord {
  id: string;
  sourcePath: string;
  jobType: 'files' | 'folder' | 'scan';
  status: 'completed' | 'failed' | 'canceled';
  errorMessage: string;
  totalFiles: number;
  importedFiles: number;
  createdAt: string;
}

export interface ImportBatchState {
  jobId: string;
  status: 'idle' | 'running' | 'paused' | 'canceled' | 'completed' | 'failed';
  sourceLabel: string;
  processed: number;
  total: number;
  importedCount: number;
  failedCount: number;
  currentFile: string;
  failedItems: Array<{ path: string; reason: string }>;
}

export type ShortcutAction =
  | 'playPause'
  | 'seekBack'
  | 'seekForward'
  | 'seekBackLong'
  | 'seekForwardLong'
  | 'framePrev'
  | 'frameNext'
  | 'volumeUp'
  | 'volumeDown'
  | 'mute'
  | 'fullscreen'
  | 'miniPlayer'
  | 'screenshot'
  | 'setPointA'
  | 'setPointB'
  | 'clearAB'
  | 'speedUp'
  | 'speedDown'
  | 'nextTrack'
  | 'prevTrack'
  | 'openSearch';

export type ShortcutMap = Record<ShortcutAction, string>;

export interface CustomEqPreset {
  name: string;
  bands: number[];
  bassBoostDb: number;
  trebleBoostDb: number;
  surroundDb: number;
}

export type DeleteMediaMode = 'library-only' | 'trash' | 'permanent';

export interface DeleteMediaResult {
  deletedCount: number;
  diskDeletedCount: number;
  failedDiskPaths: Array<{ path: string; reason: string }>;
}

export interface ScreenPanelVisibility {
  showLeftPanel: boolean;
  showRightPanel: boolean;
  showBottomBar: boolean;
  showWindowNavBar: boolean;
}

export interface NavigationLayoutState {
  hiddenScreens: ScreenId[];
  showTopNav: boolean;
  panelsByScreen: Record<ScreenId, ScreenPanelVisibility>;
}

export interface AppSettings {
  general: {
    language: string;
    startOnWindows: boolean;
    startMinimized: boolean;
    showNotifications: boolean;
    resumePlayback: boolean;
    confirmRemove: boolean;
    defaultDeleteMode: 'ask' | DeleteMediaMode;
    defaultScreenshotDir: string;
    rememberLastPlaylist: boolean;
    lastPlaylistId: string | null;
    lastMediaId: string | null;
  };
  playback: {
    defaultVideoMode: 'fit' | 'fill' | 'stretch' | 'original';
    defaultSpeed: number;
    defaultVolume: number;
    seekStepSec: number;
    seekForwardStepSec: number;
    longSeekStepSec: number;
    autoPlayNext: boolean;
    enableSmoothPlayback: boolean;
    enableAbRepeat: boolean;
    rememberVolume: boolean;
    autoHideControls: boolean;
    controlsAutoHideMs: number;
    doubleClickFullscreen: boolean;
    videoQuality: string;
    bufferSizeMb: number;
    skipIntroSec: number;
    repeatMode: 'off' | 'one' | 'all';
    shuffle: boolean;
    aspectRatio: AspectRatioMode;
  };
  subtitles: {
    enabled: boolean;
    fontSize: number;
    color: string;
    bgColor: string;
    backgroundOpacity: number;
    delaySec: number;
    bottomOffsetPx: number;
  };
  audio: {
    outputDeviceId: string;
    equalizerEnabled: boolean;
    equalizerPreset: string;
    preampDb: number;
    bands: number[]; // 10 bands: 60, 170, 310, 600, 1k, 3k, 6k, 12k, 14k, 16k
    customPresets: CustomEqPreset[];
    bassBoostEnabled: boolean;
    bassBoostDb: number;
    trebleBoostEnabled: boolean;
    trebleBoostDb: number;
    surroundEnabled: boolean;
    surroundDb: number;
    balance: number; // -1..1
    normalizerEnabled: boolean;
  };
  interface: {
    theme: ThemeId;
    customAppTitle: string;
    customEditionTag: string;
    accentColor: string;
    bgRootColor: string;
    bgPanelColor: string;
    bgElevatedColor: string;
    textPrimaryColor: string;
    textSecondaryColor: string;
    borderGlowAlpha: number;
    fontScale: number;
    gridColumns: number; // 0 = auto, 2..6 manual
    transparencyPct: number;
    cornerRadiusPx: number;
    leftSidebarWidth: number;
    rightPanelWidth: number;
    showThumbnails: boolean;
    showResolutionBadges: boolean;
    showDurationBadges: boolean;
    compactRows: boolean;
    animationsEnabled: boolean;
    useFluentDesign: boolean;
    showTooltips: boolean;
    layoutStyle: 'modern' | 'classic';
    defaultStartScreen: ScreenId;
    navigationLayout?: NavigationLayoutState;
  };
  hardware: {
    hardwareAcceleration: boolean;
    ffmpegThreads: number;
    preferDirectPlay: boolean;
    autoGenerateThumbnails: boolean;
    performanceMode: 'balanced' | 'quality' | 'low-power';
  };
  library: {
    autoScanOnStartup: boolean;
    minDurationSec: number;
    excludedFolderKeywords: string[];
    supportedExtensions: string[];
  };
  shortcuts: ShortcutMap;
}

export interface ScanProgressEvent {
  phase: 'walking' | 'probing' | 'thumbnails' | 'done';
  processed: number;
  total: number;
  currentFile?: string;
}

export interface StreamSourceResult {
  url: string;
  mode: 'direct' | 'remux' | 'transcode' | 'network' | 'embed';
  durationSec: number;
  startOffsetSec: number;
  reason: string;
  embedUrl?: string;
  platform?: string;
  originalUrl?: string;
}

export interface AdbDesktopApi {
  utils: {
    getPathForFile: (file: File) => string;
  };
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    setFullscreen: (enabled: boolean) => Promise<boolean>;
    isFullscreen: () => Promise<boolean>;
    setMiniPlayer: (enabled: boolean) => Promise<void>;
    setAlwaysOnTop: (enabled: boolean) => Promise<void>;
    onMaximizedChange: (cb: (maximized: boolean) => void) => () => void;
    onFullscreenChange: (cb: (fullscreen: boolean) => void) => () => void;
    onOpenExternalFile: (cb: (filePath: string) => void) => () => void;
    consumePendingOpenFiles: () => Promise<string[]>;
    onTriggerSleepAction: (cb: (action: string) => void) => () => void;
  };
  dialogs: {
    openFiles: () => Promise<string[]>;
    openFolder: () => Promise<string | null>;
    openSubtitleFile: () => Promise<string | null>;
    chooseScreenshotFolder: () => Promise<string | null>;
    saveFile: (options: { title: string; defaultName: string; filters: Array<{ name: string; extensions: string[] }> }) => Promise<string | null>;
    openAnyFile: (options: { title: string; filters: Array<{ name: string; extensions: string[] }> }) => Promise<string | null>;
  };
  playlists: {
    list: () => Promise<Playlist[]>;
    create: (input: { name: string; description?: string; color?: string }) => Promise<Playlist>;
    rename: (id: string, name: string, description?: string, color?: string) => Promise<Playlist>;
    remove: (id: string) => Promise<void>;
    clear: (playlistId: string) => Promise<void>;
    getFolders: (playlistId: string) => Promise<PlaylistFolder[]>;
    createFolder: (playlistId: string, parentFolderId: string | null, name: string) => Promise<PlaylistFolder>;
    renameFolder: (folderId: string, name: string) => Promise<void>;
    removeFolder: (folderId: string) => Promise<void>;
    getEntries: (playlistId: string) => Promise<PlaylistEntry[]>;
    importFilesToPlaylist: (playlistId: string, folderId: string | null, filePaths: string[]) => Promise<PlaylistEntry[]>;
    importFolderToPlaylist: (playlistId: string, parentFolderId: string | null, folderPath: string) => Promise<{ importedCount: number; foldersCreated: number }>;
    reorderEntries: (playlistId: string, folderId: string | null, orderedEntryIds: string[]) => Promise<void>;
    moveEntry: (entryId: string, targetPlaylistId: string, targetFolderId: string | null) => Promise<void>;
    copyEntry: (entryId: string, targetPlaylistId: string, targetFolderId: string | null) => Promise<PlaylistEntry>;
    removeEntry: (entryId: string) => Promise<void>;
    exportPlaylist: (playlistId: string, format: 'json' | 'm3u') => Promise<{ savedPath: string } | null>;
    importPlaylistFile: () => Promise<{ playlist: Playlist; importedCount: number } | null>;
  };
  queues: {
    listSaved: () => Promise<SavedQueue[]>;
    saveQueue: (name: string, mediaIds: string[]) => Promise<SavedQueue>;
    deleteSaved: (id: string) => Promise<void>;
  };
  imports: {
    startFiles: (playlistId: string | null, folderId: string | null, filePaths: string[]) => Promise<ImportBatchState>;
    startFolder: (playlistId: string | null, parentFolderId: string | null, folderPath: string) => Promise<ImportBatchState>;
    pause: () => Promise<ImportBatchState>;
    resume: () => Promise<ImportBatchState>;
    cancel: () => Promise<ImportBatchState>;
    retryFailed: (playlistId: string | null) => Promise<ImportBatchState>;
    getStatus: () => Promise<ImportBatchState>;
    listHistory: () => Promise<ImportJobRecord[]>;
    clearHistory: () => Promise<void>;
    onProgress: (cb: (state: ImportBatchState) => void) => () => void;
  };
  backup: {
    backupDatabase: () => Promise<{ savedPath: string } | null>;
    restoreDatabase: () => Promise<boolean>;
    exportSettingsFile: () => Promise<{ savedPath: string } | null>;
    importSettingsFile: () => Promise<AppSettings | null>;
  };
  library: {
    listAll: () => Promise<MediaItem[]>;
    listRecent: (limit?: number) => Promise<MediaItem[]>;
    listFavorites: () => Promise<MediaItem[]>;
    listHistory: (limit?: number) => Promise<PlaybackHistoryItem[]>;
    removeHistoryItem: (historyId: string) => Promise<void>;
    clearHistory: () => Promise<void>;
    deleteMedia: (mediaIds: string[], mode: DeleteMediaMode) => Promise<DeleteMediaResult>;
    findDuplicates: () => Promise<DuplicateGroup[]>;
    search: (query: string) => Promise<{ playlists: Playlist[]; entries: PlaylistEntry[]; media: MediaItem[] }>;
    toggleFavorite: (mediaId: string) => Promise<boolean>;
    savePosition: (mediaId: string, positionSec: number, durationSec: number, recordHistory?: boolean, playlistId?: string | null) => Promise<void>;
    listFolders: () => Promise<LibraryFolder[]>;
    addLibraryFolder: (folderPath: string, autoScan: boolean) => Promise<LibraryFolder>;
    removeLibraryFolder: (id: string) => Promise<void>;
    scanLibraryFolder: (folderPath: string) => Promise<{ added: number; updated: number; missing: number }>;
    scanAllLibraryFolders: () => Promise<{ added: number; updated: number; missing: number }>;
    verifyFilesExist: () => Promise<{ missingCount: number }>;
    probeExternalMedia: (filePath: string) => Promise<MediaItem | null>;
    listBookmarks: (mediaId: string) => Promise<VideoBookmark[]>;
    addBookmark: (mediaId: string, positionSec: number, label: string) => Promise<VideoBookmark>;
    removeBookmark: (bookmarkId: string) => Promise<void>;
    onScanProgress: (cb: (ev: ScanProgressEvent) => void) => () => void;
  };
  playback: {
    getStreamSource: (input: {
      filePath?: string;
      networkUrl?: string;
      audioStreamIndex?: number;
      startSec?: number;
      forceTranscode?: boolean;
    }) => Promise<StreamSourceResult>;
    loadSubtitleCues: (input: {
      kind: 'embedded' | 'external';
      videoPath?: string;
      streamIndex?: number;
      subtitlePath?: string;
    }) => Promise<SubtitleCue[]>;
    saveScreenshot: (dataUrl: string, suggestedName: string, targetDir?: string) => Promise<{ savedPath: string }>;
    revealInExplorer: (filePath: string) => Promise<void>;
    openWithVlc: (filePath: string) => Promise<{ ok: boolean; message?: string }>;
    getCapabilities: () => Promise<{ ffmpegPath: string; ffprobePath: string; vlcInstalled: boolean; hwAccelEnabled: boolean }>;
    scheduleSleepTimer: (minutes: number, action: 'pause' | 'quit') => Promise<void>;
    cancelSleepTimer: () => Promise<void>;
  };
  settings: {
    getAll: () => Promise<AppSettings>;
    saveAll: (settings: AppSettings) => Promise<AppSettings>;
    resetDefaults: () => Promise<AppSettings>;
  };
}
