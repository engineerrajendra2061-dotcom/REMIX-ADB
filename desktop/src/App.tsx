import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TitleBar } from './components/TitleBar';
import { WindowNavBar } from './components/WindowNavBar';
import { BottomPlayerBar } from './components/BottomPlayerBar';
import { MediaLibraryScreen } from './components/MediaLibraryScreen';
import { PlaylistManagerScreen } from './components/PlaylistManagerScreen';
import { PlayerScreen } from './components/PlayerScreen';
import { QueueImportScreen } from './components/QueueImportScreen';
import { SmartVisionScreen } from './components/SmartVisionScreen';
import { EqualizerScreen } from './components/EqualizerScreen';
import { SettingsScreen } from './components/SettingsScreen';
import {
  ConfirmModal,
  DeleteMediaModal,
  GlobalSearchModal,
  MediaPropertiesModal,
  MoveCopyModal,
  NetworkStreamModal,
  SleepTimerModal,
  TextPromptModal
} from './components/Modals';
import { useAudioEqualizer } from './hooks/useAudioEqualizer';
import { clamp, formatDuration } from './utils/formatters';
import { isEditableTarget, resolveVlcShortcutAction } from './utils/shortcuts';
import { resolveStreamUrl } from './utils/streamResolver';
import {
  getScreenPanels,
  getVisibleScreens,
  normalizeNavigationLayout,
  revealAndSelectScreen,
  showAllScreensAndPanels,
  stepVisibleScreen,
  toggleScreenPanel,
  toggleScreenVisibility
} from './utils/windowNavigation';
import {
  AppSettings,
  AspectRatioMode,
  DeleteMediaMode,
  DuplicateGroup,
  ImportBatchState,
  ImportJobRecord,
  LibraryFolder,
  MediaItem,
  NavigationLayoutState,
  PlaybackHistoryItem,
  Playlist,
  PlaylistEntry,
  PlaylistFolder,
  SavedQueue,
  ScanProgressEvent,
  ScreenId,
  ScreenPanelVisibility,
  StreamSourceResult,
  SubtitleCue,
  SubtitleTrackInfo,
  VideoAdjustments,
  VideoBookmark
} from './types/models';

const FALLBACK_SETTINGS: AppSettings = {
  general: {
    language: 'English',
    startOnWindows: false,
    startMinimized: false,
    showNotifications: true,
    resumePlayback: true,
    confirmRemove: true,
    defaultDeleteMode: 'ask',
    defaultScreenshotDir: '',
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
    accentColor: '#e50914',
    customAppTitle: 'ADB Video Player',
    customEditionTag: 'ULTIMATE',
    bgRootColor: '',
    bgPanelColor: '',
    bgElevatedColor: '',
    textPrimaryColor: '',
    textSecondaryColor: '',
    borderGlowAlpha: 0.42,
    fontScale: 1,
    transparencyPct: 85,
    cornerRadiusPx: 10,
    leftSidebarWidth: 240,
    rightPanelWidth: 300,
    gridColumns: 0,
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
    supportedExtensions: ['.mp4', '.mkv', '.avi', '.mov', '.wmv', '.flv', '.webm']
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

const DEFAULT_ADJ: VideoAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  rotation: 0,
  flipHorizontal: false
};

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const ASPECT_RATIO_CYCLE: AspectRatioMode[] = ['auto', '16:9', '4:3', '21:9', '1:1', 'fill', 'stretch'];
const ZOOM_CYCLE = [1, 1.25, 1.5, 2];

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#e50914').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(229, 9, 20, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const App: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const transcodeSeekTimerRef = useRef<number | null>(null);
  const pendingTranscodeTargetRef = useRef<number | null>(null);
  const pendingResumeRef = useRef<number | null>(null);
  const lastSavedPosRef = useRef<number>(0);
  const activePlaylistIdRef = useRef<string | null>(null);
  const playRequestIdRef = useRef<number>(0);
  const isBrowserMode = Boolean(typeof window !== 'undefined' && window.__ADB_BROWSER_MODE__);

  const [activeScreen, setActiveScreen] = useState<ScreenId>('library');
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMiniPlayer, setIsMiniPlayer] = useState(false);

  const [leftWidth, setLeftWidth] = useState(240);
  const [rightWidth, setRightWidth] = useState(300);

  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  useEffect(() => {
    activePlaylistIdRef.current = activePlaylistId;
  }, [activePlaylistId]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [folders, setFolders] = useState<PlaylistFolder[]>([]);
  const [entries, setEntries] = useState<PlaylistEntry[]>([]);
  const [entryCountByPlaylist, setEntryCountByPlaylist] = useState<Record<string, number>>({});

  const [allMedia, setAllMedia] = useState<MediaItem[]>([]);
  const [historyItems, setHistoryItems] = useState<PlaybackHistoryItem[]>([]);
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [libraryFolders, setLibraryFolders] = useState<LibraryFolder[]>([]);
  const [bookmarks, setBookmarks] = useState<VideoBookmark[]>([]);

  const [mainQueue, setMainQueue] = useState<MediaItem[]>([]);
  const [savedQueues, setSavedQueues] = useState<SavedQueue[]>([]);
  const [importJobs, setImportJobs] = useState<ImportJobRecord[]>([]);
  const [importState, setImportState] = useState<ImportBatchState>({
    jobId: '',
    status: 'idle',
    sourceLabel: '',
    processed: 0,
    total: 0,
    importedCount: 0,
    failedCount: 0,
    currentFile: '',
    failedItems: []
  });

  const [capabilities, setCapabilities] = useState<{
    ffmpegPath: string;
    ffprobePath: string;
    vlcInstalled: boolean;
    hwAccelEnabled: boolean;
  } | null>(null);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);

  // Shared live playback state
  const [activeMedia, setActiveMedia] = useState<MediaItem | null>(null);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [networkStreamUrl, setNetworkStreamUrl] = useState<string | null>(null);
  const [streamSource, setStreamSource] = useState<StreamSourceResult | null>(null);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingMedia, setIsLoadingMedia] = useState(false);
  const [rawCurrentTime, setRawCurrentTime] = useState(0);
  const [rawDuration, setRawDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  const [externalSubtitles, setExternalSubtitles] = useState<SubtitleTrackInfo[]>([]);
  const [activeSubtitleId, setActiveSubtitleId] = useState<string | null>(null);
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);

  const [pointA, setPointA] = useState<number | null>(null);
  const [pointB, setPointB] = useState<number | null>(null);
  const [osdText, setOsdText] = useState<string | null>(null);
  const [resumedFromSec, setResumedFromSec] = useState<number | null>(null);
  const [videoAdjustments, setVideoAdjustments] = useState<VideoAdjustments>(DEFAULT_ADJ);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const [scanProgress, setScanProgress] = useState<ScanProgressEvent | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; text: string }>>([]);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  // Modals
  const [promptModal, setPromptModal] = useState<{
    kind: 'create-playlist' | 'rename-playlist' | 'create-folder' | 'rename-folder';
    targetPlaylist?: Playlist;
    targetFolder?: PlaylistFolder;
    parentFolderId?: string | null;
  } | null>(null);
  const [moveCopyModal, setMoveCopyModal] = useState<{ entry: PlaylistEntry; mode: 'move' | 'copy' } | null>(null);
  const [propertiesMedia, setPropertiesMedia] = useState<MediaItem | null>(null);
  const [deletePrompt, setDeletePrompt] = useState<{
    mediaList: MediaItem[];
    entryIds?: string[];
    sourceLabel: string;
  } | null>(null);
  const [showStreamModal, setShowStreamModal] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showSleepModal, setShowSleepModal] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  const addToast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const handleRevealInExplorer = useCallback(
    async (filePath: string) => {
      if (isBrowserMode) {
        addToast(`Source path: ${filePath} (File Explorer is available in the desktop app)`);
        return;
      }
      await window.adbApi.playback.revealInExplorer(filePath);
    },
    [isBrowserMode, addToast]
  );

  const showOsd = useCallback((msg: string) => {
    setOsdText(msg);
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => setOsdText(null), 1250);
  }, []);

  // Connect real 10-band Web Audio DSP + Bass/Treble/Surround/Balance/Normalizer + FFT Analyser
  const analyserRef = useAudioEqualizer(videoRef, settings.audio, isPlaying);

  const startOffset = streamSource?.startOffsetSec || 0;
  const isTranscodeMode = streamSource?.mode === 'remux' || streamSource?.mode === 'transcode';
  const effectiveDuration =
    rawDuration > 0 && !isTranscodeMode
      ? rawDuration
      : Math.max(rawDuration, activeMedia?.durationSec || 0, streamSource?.durationSec || 0);
  const liveTime = pendingTranscodeTargetRef.current !== null ? pendingTranscodeTargetRef.current : startOffset + rawCurrentTime;

  // Sync dynamic CSS theme, custom colors, typography, and border glow variables
  useEffect(() => {
    const root = document.documentElement;
    const ui = settings.interface;
    const accent = ui.accentColor || '#e50914';
    const glowAlpha = clamp(ui.borderGlowAlpha ?? 0.42, 0.05, 1);

    root.setAttribute('data-theme', ui.theme);
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-bright', accent);
    root.style.setProperty('--accent-soft', hexToRgba(accent, 0.17));
    root.style.setProperty('--border-crimson', hexToRgba(accent, glowAlpha));
    root.style.setProperty('--accent-glow', `0 0 18px ${hexToRgba(accent, glowAlpha)}`);
    root.style.setProperty('--radius-panel', `${ui.cornerRadiusPx ?? 10}px`);
    root.style.fontSize = `${Math.round(13 * clamp(ui.fontScale ?? 1, 0.85, 1.3) * 10) / 10}px`;

    const applyOrClear = (prop: string, val: string) => {
      if (val && val.trim()) root.style.setProperty(prop, val.trim());
      else root.style.removeProperty(prop);
    };
    applyOrClear('--bg-root', ui.bgRootColor);
    applyOrClear('--bg-panel', ui.bgPanelColor);
    applyOrClear('--bg-elevated', ui.bgElevatedColor);
    applyOrClear('--text-primary', ui.textPrimaryColor);
    applyOrClear('--text-secondary', ui.textSecondaryColor);
  }, [settings.interface]);

  const refreshLibraryData = useCallback(async () => {
    const [all, hist, dups, lfolders, sq, impHist] = await Promise.all([
      window.adbApi.library.listAll(),
      window.adbApi.library.listHistory(120),
      window.adbApi.library.findDuplicates(),
      window.adbApi.library.listFolders(),
      window.adbApi.queues.listSaved(),
      window.adbApi.imports.listHistory()
    ]);
    setAllMedia(all);
    setHistoryItems(hist);
    setDuplicateGroups(dups);
    setLibraryFolders(lfolders);
    setSavedQueues(sq);
    setImportJobs(impHist);
  }, []);

  const refreshPlaylists = useCallback(async (preferredPlaylistId?: string | null) => {
    const list = await window.adbApi.playlists.list();
    setPlaylists(list);
    const counts: Record<string, number> = {};
    await Promise.all(
      list.map(async (pl) => {
        const ent = await window.adbApi.playlists.getEntries(pl.id);
        counts[pl.id] = ent.length;
      })
    );
    setEntryCountByPlaylist(counts);

    const targetId =
      preferredPlaylistId && list.some((p) => p.id === preferredPlaylistId)
        ? preferredPlaylistId
        : list[0]?.id || null;
    setActivePlaylistId(targetId);
    return targetId;
  }, []);

  const refreshPlaylistContents = useCallback(async (playlistId: string | null) => {
    if (!playlistId) {
      setFolders([]);
      setEntries([]);
      return;
    }
    const [fList, eList] = await Promise.all([
      window.adbApi.playlists.getFolders(playlistId),
      window.adbApi.playlists.getEntries(playlistId)
    ]);
    setFolders(fList);
    setEntries(eList);
    setEntryCountByPlaylist((prev) => ({ ...prev, [playlistId]: eList.length }));
    setMainQueue((prev) => (prev.length === 0 ? eList.map((e) => e.media) : prev));
  }, []);

  const persistSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await window.adbApi.settings.saveAll(next);
  }, []);

  const playMediaItem = useCallback(
    async (
      media: MediaItem,
      entryId?: string,
      startSec = 0,
      audioIdx = 0,
      forceTranscode = false,
      switchToPlayer = false
    ) => {
      if (media.isMissing) {
        addToast(`File missing on disk: ${media.filePath}`);
      }
      if (switchToPlayer) {
        setActiveScreen('player');
      }

      const requestId = ++playRequestIdRef.current;
      const isNewMedia = activeMedia?.id !== media.id;
      setNetworkStreamUrl(null);
      setActiveMedia(media);
      setActiveEntryId(entryId || null);
      setSelectedAudioTrack(audioIdx);
      setIsLoadingMedia(true);

      if (isNewMedia) {
        setStreamSource(null);
        setPointA(null);
        setPointB(null);
        setZoom(1);
        setPan({ x: 0, y: 0 });
        setVideoAdjustments(DEFAULT_ADJ);
        setExternalSubtitles([]);
        setActiveSubtitleId(null);
        setSubtitleCues([]);
        lastSavedPosRef.current = 0;

        if (
          startSec === 0 &&
          settings.general.resumePlayback &&
          media.lastPositionSec > 5 &&
          media.durationSec > 15 &&
          media.lastPositionSec < media.durationSec - 10
        ) {
          pendingResumeRef.current = media.lastPositionSec;
          setResumedFromSec(media.lastPositionSec);
        } else {
          pendingResumeRef.current = null;
          setResumedFromSec(null);
        }
      }

      try {
        const [src, bms] = await Promise.all([
          window.adbApi.playback.getStreamSource({
            filePath: media.filePath,
            audioStreamIndex: audioIdx,
            startSec,
            forceTranscode
          }),
          window.adbApi.library.listBookmarks(media.id)
        ]);
        if (playRequestIdRef.current !== requestId) return;
        setStreamSource(src);
        setBookmarks(bms);
        setIsLoadingMedia(false);

        if (isNewMedia && settings.subtitles.enabled && media.subtitleTracks.length > 0 && !forceTranscode) {
          const firstSub = media.subtitleTracks[0];
          const cues = await window.adbApi.playback.loadSubtitleCues({
            kind: 'embedded',
            videoPath: media.filePath,
            streamIndex: firstSub.streamIndex
          });
          if (playRequestIdRef.current !== requestId) return;
          if (cues.length > 0) {
            setActiveSubtitleId(firstSub.id);
            setSubtitleCues(cues);
          }
        }
      } catch (err) {
        if (playRequestIdRef.current !== requestId) return;
        setIsLoadingMedia(false);
        addToast(err instanceof Error ? err.message : 'Unable to play video');
      }
    },
    [activeMedia?.id, addToast, settings.general.resumePlayback, settings.subtitles.enabled]
  );

  const videoHandlersRef = useRef({
    onLoadedMeta: () => {},
    onTimeUpdate: () => {},
    onSeeked: () => {},
    onPlay: () => {},
    onPause: () => {},
    onEnded: () => {},
    onError: () => {}
  });

  videoHandlersRef.current = {
    onLoadedMeta: () => {
      const el = videoRef.current;
      if (!el) return;
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setRawDuration(el.duration);
      }
      if (pendingResumeRef.current !== null) {
        const pos = pendingResumeRef.current;
        pendingResumeRef.current = null;
        if (isTranscodeMode && activeMedia) {
          playMediaItem(activeMedia, activeEntryId || undefined, pos, selectedAudioTrack, streamSource?.mode === 'transcode', false);
        } else {
          el.currentTime = pos;
          setRawCurrentTime(pos);
        }
      }
    },
    onTimeUpdate: () => {
      const el = videoRef.current;
      if (!el) return;
      const cur = el.currentTime || 0;
      setRawCurrentTime(cur);
      const totalPos = startOffset + cur;

      if (pointA !== null && pointB !== null && pointB > pointA && totalPos >= pointB) {
        el.currentTime = Math.max(0, pointA - startOffset);
        return;
      }

      if (activeMedia && Math.abs(totalPos - lastSavedPosRef.current) >= 4) {
        lastSavedPosRef.current = totalPos;
        window.adbApi.library.savePosition(activeMedia.id, totalPos, effectiveDuration, false, activePlaylistId);
      }
    },
    onSeeked: () => {
      const el = videoRef.current;
      if (el) setRawCurrentTime(el.currentTime || 0);
    },
    onPlay: () => {
      const el = videoRef.current;
      setIsPlaying(true);
      if (activeMedia && el) {
        window.adbApi.library.savePosition(activeMedia.id, startOffset + el.currentTime, effectiveDuration, true, activePlaylistId);
      }
    },
    onPause: () => {
      const el = videoRef.current;
      setIsPlaying(false);
      if (activeMedia && el && startOffset + el.currentTime > 0) {
        window.adbApi.library.savePosition(activeMedia.id, startOffset + el.currentTime, effectiveDuration, false, activePlaylistId);
      }
    },
    onEnded: () => {
      const el = videoRef.current;
      setIsPlaying(false);
      if (isTranscodeMode && effectiveDuration > 0 && el && startOffset + el.currentTime < effectiveDuration - 4) {
        return;
      }
      if (settings.playback.repeatMode === 'one' && el) {
        el.currentTime = 0;
        el.play().catch(() => {});
      } else if (settings.playback.autoPlayNext) {
        playStep(1);
      }
    },
    onError: () => {
      if (streamSource?.mode === 'direct' && activeMedia) {
        addToast('Switching to compatibility playback stream...');
        playMediaItem(activeMedia, activeEntryId || undefined, 0, selectedAudioTrack, true, false);
      } else if (streamSource?.mode === 'network' && networkStreamUrl && /^https?:\/\//i.test(networkStreamUrl)) {
        const hostHint = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
        const resolvedFallback = resolveStreamUrl(networkStreamUrl, hostHint);
        const fallbackEmbedUrl =
          streamSource.embedUrl ||
          (resolvedFallback.ok && resolvedFallback.embedUrl ? resolvedFallback.embedUrl : networkStreamUrl);
        setStreamSource({
          url: fallbackEmbedUrl,
          embedUrl: fallbackEmbedUrl,
          mode: 'embed',
          platform: streamSource.platform || (resolvedFallback.ok ? resolvedFallback.platform : 'Web Stream'),
          originalUrl: networkStreamUrl,
          durationSec: 0,
          startOffsetSec: 0,
          reason: 'Video Player Fallback'
        });
        addToast('Switched to Video Stream Player');
      }
    }
  };

  // Attach <video> events once on mount (delegating to latest handlers ref)
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const onLoadedMeta = () => videoHandlersRef.current.onLoadedMeta();
    const onTimeUpdate = () => videoHandlersRef.current.onTimeUpdate();
    const onSeeked = () => videoHandlersRef.current.onSeeked();
    const onPlay = () => videoHandlersRef.current.onPlay();
    const onPause = () => videoHandlersRef.current.onPause();
    const onEnded = () => videoHandlersRef.current.onEnded();
    const onError = () => videoHandlersRef.current.onError();

    el.addEventListener('loadedmetadata', onLoadedMeta);
    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('seeked', onSeeked);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);
    return () => {
      el.removeEventListener('loadedmetadata', onLoadedMeta);
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('seeked', onSeeked);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('error', onError);
    };
  }, []);

  // Load new streamSource into <video> (skip HTML5 <video> when rendering an embedded web player)
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    pendingTranscodeTargetRef.current = null;
    setRawCurrentTime(0);

    if (!streamSource?.url || streamSource.mode === 'embed') {
      el.pause();
      el.removeAttribute('src');
      el.load();
      setIsPlaying(false);
      setRawDuration(0);
      return;
    }

    el.src = streamSource.url;
    el.playbackRate = playbackRate;
    el.volume = volume;
    el.muted = muted;
    el.play().catch(() => {});
  }, [streamSource?.url, streamSource?.mode]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = muted;
    }
  }, [volume, muted]);

  // Boot app
  useEffect(() => {
    let unsubMax = () => {};
    let unsubFs = () => {};
    let unsubExt = () => {};
    let unsubScan = () => {};
    let unsubImport = () => {};
    let unsubSleep = () => {};

    async function boot() {
      const [loadedSettings, maxState, fsState, caps, pendingFiles] = await Promise.all([
        window.adbApi.settings.getAll(),
        window.adbApi.window.isMaximized(),
        window.adbApi.window.isFullscreen(),
        window.adbApi.playback.getCapabilities(),
        window.adbApi.window.consumePendingOpenFiles()
      ]);

      setSettings(loadedSettings);
      setVolume(loadedSettings.playback.defaultVolume);
      setPlaybackRate(loadedSettings.playback.defaultSpeed);
      setLeftWidth(loadedSettings.interface.leftSidebarWidth || 240);
      setRightWidth(loadedSettings.interface.rightPanelWidth || 300);
      setIsMaximized(maxState);
      setIsFullscreen(fsState);
      setCapabilities(caps);
      if (
        pendingFiles.length === 0 &&
        loadedSettings.interface.defaultStartScreen &&
        ['library', 'playlist', 'player', 'queue', 'vision', 'equalizer', 'settings'].includes(
          loadedSettings.interface.defaultStartScreen
        )
      ) {
        setActiveScreen(loadedSettings.interface.defaultStartScreen);
      }

      const initialPlId = await refreshPlaylists(
        loadedSettings.general.rememberLastPlaylist ? loadedSettings.general.lastPlaylistId : null
      );
      await refreshPlaylistContents(initialPlId);
      await refreshLibraryData();

      if (pendingFiles.length > 0 && initialPlId) {
        const added = await window.adbApi.playlists.importFilesToPlaylist(initialPlId, null, pendingFiles);
        await refreshPlaylistContents(initialPlId);
        await refreshLibraryData();
        if (added[0]) {
          playMediaItem(added[0].media, added[0].id, 0, 0, false, true);
        }
      }

      if (navigator.mediaDevices?.enumerateDevices) {
        try {
          const devs = await navigator.mediaDevices.enumerateDevices();
          setAudioDevices(devs.filter((d) => d.kind === 'audiooutput'));
        } catch {}
      }

      unsubMax = window.adbApi.window.onMaximizedChange((m) => setIsMaximized(m));
      unsubFs = window.adbApi.window.onFullscreenChange((fs) => setIsFullscreen(fs));
      unsubExt = window.adbApi.window.onOpenExternalFile(async (fp) => {
        const probed = await window.adbApi.library.probeExternalMedia(fp);
        if (probed) playMediaItem(probed, undefined, 0, 0, false, true);
      });
      unsubScan = window.adbApi.library.onScanProgress((ev) => {
        setScanProgress(ev.phase === 'done' ? null : ev);
        if (ev.phase === 'done') {
          const curPl = activePlaylistIdRef.current;
          refreshLibraryData();
          if (curPl) refreshPlaylistContents(curPl);
        }
      });
      unsubImport = window.adbApi.imports.onProgress((st) => {
        setImportState(st);
        if (st.status === 'completed' || st.status === 'canceled' || st.status === 'failed') {
          const curPl = activePlaylistIdRef.current;
          refreshPlaylists(curPl);
          refreshPlaylistContents(curPl);
          refreshLibraryData();
        }
      });
      unsubSleep = window.adbApi.window.onTriggerSleepAction((action) => {
        setSleepRemainingSec(null);
        if (action === 'pause') {
          videoRef.current?.pause();
          addToast('Sleep timer expired — playback paused');
        }
      });
    }

    boot();
    return () => {
      unsubMax();
      unsubFs();
      unsubExt();
      unsubScan();
      unsubImport();
      unsubSleep();
    };
  }, []);

  useEffect(() => {
    refreshPlaylistContents(activePlaylistId);
    setActiveFolderId(null);
  }, [activePlaylistId, refreshPlaylistContents]);

  useEffect(() => {
    if (sleepRemainingSec === null || sleepRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => (prev !== null && prev > 1 ? prev - 1 : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec !== null]);

  const toggleFullscreen = useCallback(async () => {
    if (isMiniPlayer) {
      setIsMiniPlayer(false);
      await window.adbApi.window.setMiniPlayer(false);
    }
    if (!isFullscreen) {
      setActiveScreen('player');
    }
    const nextState = await window.adbApi.window.setFullscreen(!isFullscreen);
    setIsFullscreen(nextState);
  }, [isFullscreen, isMiniPlayer]);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || !streamSource?.url) {
      const firstCandidate = mainQueue[0] || entries[0]?.media || allMedia[0];
      if (firstCandidate) {
        playMediaItem(firstCandidate, undefined, 0, 0, false, activeScreen === 'player');
      }
      return;
    }
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [streamSource?.url, mainQueue, entries, allMedia, playMediaItem, activeScreen]);

  const seekTo = useCallback(
    (targetSec: number, osdPrefix?: string) => {
      const el = videoRef.current;
      if (!el || !streamSource?.url) return;
      const bounded = clamp(targetSec, 0, effectiveDuration > 0 ? effectiveDuration : 999999);
      if (osdPrefix) showOsd(`${osdPrefix} • ${formatDuration(bounded)}`);

      if (isTranscodeMode && Math.abs(bounded - (startOffset + el.currentTime)) > 1.2) {
        const relative = bounded - startOffset;
        let inBuf = false;
        for (let i = 0; i < el.buffered.length; i++) {
          if (relative >= el.buffered.start(i) && relative <= el.buffered.end(i) - 0.5) {
            inBuf = true;
            break;
          }
        }
        if (inBuf) {
          el.currentTime = relative;
          setRawCurrentTime(relative);
          return;
        }
        pendingTranscodeTargetRef.current = bounded;
        if (transcodeSeekTimerRef.current) window.clearTimeout(transcodeSeekTimerRef.current);
        transcodeSeekTimerRef.current = window.setTimeout(() => {
          const finalTarget = pendingTranscodeTargetRef.current;
          if (finalTarget !== null && activeMedia) {
            playMediaItem(activeMedia, activeEntryId || undefined, finalTarget, selectedAudioTrack, streamSource.mode === 'transcode', false);
          }
        }, 180);
        return;
      }

      pendingTranscodeTargetRef.current = null;
      el.currentTime = bounded;
      setRawCurrentTime(bounded);
    },
    [streamSource, effectiveDuration, isTranscodeMode, startOffset, activeMedia, activeEntryId, selectedAudioTrack, playMediaItem, showOsd]
  );

  const skipSeconds = useCallback(
    (deltaSec: number) => {
      const domTime = videoRef.current ? videoRef.current.currentTime : 0;
      const base =
        pendingTranscodeTargetRef.current !== null
          ? pendingTranscodeTargetRef.current
          : isTranscodeMode
          ? startOffset + domTime
          : domTime;
      // Silent VLC-style seek: update playback position immediately without any top OSD badge
      seekTo(base + deltaSec);
    },
    [isTranscodeMode, startOffset, seekTo]
  );

  const stepFrame = useCallback(
    (dir: -1 | 1) => {
      const el = videoRef.current;
      if (!el || !streamSource?.url) return;
      el.pause();
      const fps = activeMedia?.fps && activeMedia.fps > 1 ? activeMedia.fps : 24;
      seekTo(liveTime + dir * (1 / fps), dir < 0 ? '⏮ Frame -1' : '⏭ Frame +1');
    },
    [streamSource?.url, activeMedia?.fps, liveTime, seekTo]
  );

  const playStep = useCallback(
    (delta: -1 | 1) => {
      const list = mainQueue.length > 0 ? mainQueue : entries.map((e) => e.media);
      if (!list.length) return;
      if (settings.playback.shuffle && list.length > 1) {
        const rand = list[Math.floor(Math.random() * list.length)];
        playMediaItem(rand);
        return;
      }
      const idx = list.findIndex((m) => m.id === activeMedia?.id);
      let nextIdx = (idx === -1 ? 0 : idx) + delta;
      if (nextIdx >= list.length) {
        if (settings.playback.repeatMode === 'all') nextIdx = 0;
        else return;
      } else if (nextIdx < 0) {
        nextIdx = settings.playback.repeatMode === 'all' ? list.length - 1 : 0;
      }
      playMediaItem(list[nextIdx]);
    },
    [mainQueue, entries, settings.playback.shuffle, settings.playback.repeatMode, activeMedia?.id, playMediaItem]
  );

  const handleCaptureScreenshot = useCallback(async () => {
    const el = videoRef.current;
    if (!el || !el.videoWidth || !el.videoHeight) {
      addToast('Play a video frame before taking a screenshot');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    const baseName = (activeMedia?.fileName || 'stream').replace(/\.[^.]+$/, '');
    const res = await window.adbApi.playback.saveScreenshot(
      dataUrl,
      `${baseName}_${Date.now()}.png`,
      settings.general.defaultScreenshotDir || undefined
    );
    showOsd('📸 Screenshot Saved');
    addToast(`Saved screenshot: ${res.savedPath}`);
  }, [activeMedia?.fileName, settings.general.defaultScreenshotDir, showOsd, addToast]);

  const handleImportFiles = useCallback(
    async (targetPlaylistId = activePlaylistId, targetFolderId = activeFolderId, autoPlay = true) => {
      const paths = await window.adbApi.dialogs.openFiles();
      if (!paths.length) return;
      if (targetPlaylistId) {
        const added = await window.adbApi.playlists.importFilesToPlaylist(targetPlaylistId, targetFolderId, paths);
        await refreshPlaylistContents(targetPlaylistId);
        await refreshLibraryData();
        if (added[0]) {
          setMainQueue((q) => [...q, ...added.map((a) => a.media)]);
          if (autoPlay) playMediaItem(added[0].media, added[0].id, 0, 0, false, true);
          addToast(`Imported ${added.length} video(s)`);
        }
      }
    },
    [activePlaylistId, activeFolderId, refreshPlaylistContents, refreshLibraryData, playMediaItem, addToast]
  );

  const handleImportFolder = useCallback(
    async (targetPlaylistId = activePlaylistId, targetFolderId = activeFolderId) => {
      if (!targetPlaylistId) return;
      const folder = await window.adbApi.dialogs.openFolder();
      if (!folder) return;
      const res = await window.adbApi.playlists.importFolderToPlaylist(targetPlaylistId, targetFolderId, folder);
      await refreshPlaylistContents(targetPlaylistId);
      await refreshLibraryData();
      addToast(`Imported ${res.importedCount} videos across ${res.foldersCreated} folder(s)`);
    },
    [activePlaylistId, activeFolderId, refreshPlaylistContents, refreshLibraryData, addToast]
  );

  const handleDropFiles = useCallback(
    async (files: FileList, targetPlaylistId = activePlaylistId, targetFolderId = activeFolderId) => {
      const paths: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const p = window.adbApi.utils.getPathForFile(files[i]);
        if (p) paths.push(p);
      }
      if (!paths.length) return;
      await window.adbApi.imports.startFiles(targetPlaylistId, targetFolderId, paths);
      await refreshPlaylistContents(targetPlaylistId);
      await refreshLibraryData();
    },
    [activePlaylistId, activeFolderId, refreshPlaylistContents, refreshLibraryData]
  );

  const executeDeleteMedia = useCallback(
    async (mediaList: MediaItem[], mode: DeleteMediaMode, entryIds?: string[], sourceLabel = 'Library') => {
      const uniqueIds = Array.from(new Set(mediaList.map((m) => m.id)));
      if (!uniqueIds.length) return;

      if (entryIds && entryIds.length > 0 && mode === 'library-only') {
        await Promise.all(entryIds.map((id) => window.adbApi.playlists.removeEntry(id)));
        await refreshPlaylists(activePlaylistId);
        await refreshPlaylistContents(activePlaylistId);
        addToast(`Removed ${entryIds.length} video(s) from ${sourceLabel} (kept in Library & disk)`);
        return;
      }

      const res = await window.adbApi.library.deleteMedia(uniqueIds, mode);
      const failedSet = new Set(res.failedDiskPaths.map((f) => f.path.toLowerCase()));
      const removedIds = new Set(
        mediaList.filter((m) => mode === 'library-only' || !failedSet.has(m.filePath.toLowerCase())).map((m) => m.id)
      );

      setMainQueue((q) => q.filter((m) => !removedIds.has(m.id)));
      if (activeMedia && removedIds.has(activeMedia.id)) {
        if (videoRef.current) videoRef.current.pause();
        setStreamSource(null);
        setActiveMedia(null);
        setActiveEntryId(null);
        setIsPlaying(false);
      }
      if (propertiesMedia && removedIds.has(propertiesMedia.id)) {
        setPropertiesMedia(null);
      }

      await Promise.all([
        refreshPlaylists(activePlaylistId),
        refreshPlaylistContents(activePlaylistId),
        refreshLibraryData()
      ]);

      if (res.failedDiskPaths.length > 0) {
        addToast(`Failed to delete ${res.failedDiskPaths.length} file(s): ${res.failedDiskPaths[0].reason}`);
      } else if (mode === 'library-only') {
        addToast(`Removed ${res.deletedCount} video(s) from app library (disk files kept)`);
      } else if (mode === 'trash') {
        addToast(`Moved ${res.diskDeletedCount} video(s) to Recycle Bin / Trash`);
      } else {
        addToast(`Permanently deleted ${res.diskDeletedCount} video(s) from disk`);
      }
    },
    [activeMedia, activePlaylistId, propertiesMedia, refreshLibraryData, refreshPlaylistContents, refreshPlaylists, addToast]
  );

  const requestDeleteMedia = useCallback(
    async (mediaList: MediaItem[], sourceLabel: string, entryIds?: string[]) => {
      if (!mediaList.length) return;
      const defaultMode = settings.general.defaultDeleteMode || 'ask';
      if (defaultMode === 'ask') {
        setDeletePrompt({ mediaList, entryIds, sourceLabel });
        return;
      }
      if (defaultMode === 'permanent' && settings.general.confirmRemove) {
        const label = mediaList.length === 1 ? mediaList[0].fileName : `${mediaList.length} videos`;
        setConfirmModal({
          title: 'Permanent Delete',
          message: `Permanently delete ${label} from disk? This action cannot be undone.`,
          confirmLabel: 'Delete Permanently',
          danger: true,
          onConfirm: async () => {
            setConfirmModal(null);
            await executeDeleteMedia(mediaList, defaultMode, entryIds, sourceLabel);
          }
        });
        return;
      }
      await executeDeleteMedia(mediaList, defaultMode, entryIds, sourceLabel);
    },
    [settings.general.defaultDeleteMode, settings.general.confirmRemove, executeDeleteMedia]
  );

  const selectSubtitleById = useCallback(
    async (subId: string | null) => {
      setActiveSubtitleId(subId);
      if (!subId) {
        setSubtitleCues([]);
        return;
      }
      const track = [...(activeMedia?.subtitleTracks || []), ...externalSubtitles].find((s) => s.id === subId);
      if (!track) return;
      const cues = await window.adbApi.playback.loadSubtitleCues({
        kind: track.kind,
        videoPath: activeMedia?.filePath,
        streamIndex: track.streamIndex,
        subtitlePath: track.filePath
      });
      setSubtitleCues(cues);
    },
    [activeMedia?.filePath, activeMedia?.subtitleTracks, externalSubtitles]
  );

  // Global VLC-compatible keyboard shortcuts across all screens (capture phase)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const hasModalOpen = Boolean(
        showSearchModal || showStreamModal || showSleepModal || promptModal || moveCopyModal || propertiesMedia || deletePrompt || confirmModal
      );
      if (hasModalOpen) return;

      const activeEl = document.activeElement as HTMLElement | null;
      const targetEl = e.target as HTMLElement | null;
      const editable = isEditableTarget(activeEl) || isEditableTarget(targetEl);

      // Allow Ctrl+K / Ctrl+O / Ctrl+N / F11 / Escape even if a search input has focus, except Escape inside inputs
      const action = resolveVlcShortcutAction(e, settings.shortcuts, settings.playback, isFullscreen);
      if (!action) return;

      const isGlobalCommand =
        action.type === 'openSearch' ||
        action.type === 'openFiles' ||
        action.type === 'openStream' ||
        action.type === 'toggleFullscreen' ||
        action.type === 'exitFullscreen';

      if (editable && !isGlobalCommand) return;

      e.preventDefault();
      e.stopPropagation();

      switch (action.type) {
        case 'exitFullscreen':
        case 'toggleFullscreen':
          toggleFullscreen();
          break;
        case 'openSearch':
          setShowSearchModal(true);
          break;
        case 'openFiles':
          handleImportFiles();
          break;
        case 'openStream':
          setShowStreamModal(true);
          break;
        case 'togglePlay':
          togglePlay();
          break;
        case 'stop':
          if (streamSource?.mode === 'embed' || networkStreamUrl) {
            setStreamSource(null);
            setNetworkStreamUrl(null);
          }
          if (videoRef.current) {
            videoRef.current.pause();
            seekTo(0);
          }
          break;
        case 'seekDelta':
          skipSeconds(action.deltaSec);
          break;
        case 'seekPercent':
          if (effectiveDuration > 0) {
            seekTo(effectiveDuration * action.percent);
          }
          break;
        case 'seekStart':
          seekTo(0);
          break;
        case 'seekEnd':
          if (effectiveDuration > 0) {
            seekTo(Math.max(0, effectiveDuration - 1));
          }
          break;
        case 'frameStep':
          stepFrame(action.dir);
          break;
        case 'volumeDelta': {
          const nv = clamp(Math.round((volume + action.delta) * 100) / 100, 0, 1);
          setVolume(nv);
          if (action.delta > 0) setMuted(false);
          showOsd(`Volume ${Math.round(nv * 100)}%`);
          break;
        }
        case 'toggleMute':
          setMuted((m) => !m);
          break;
        case 'speedStep': {
          const idx = SPEED_OPTIONS.findIndex((s) => s >= playbackRate);
          const nextIdx =
            action.dir > 0
              ? Math.min(SPEED_OPTIONS.length - 1, (idx === -1 ? 3 : idx) + 1)
              : Math.max(0, (idx === -1 ? 3 : idx) - 1);
          const nextRate = SPEED_OPTIONS[nextIdx];
          setPlaybackRate(nextRate);
          showOsd(`Speed ${nextRate}x`);
          break;
        }
        case 'speedReset':
          setPlaybackRate(1);
          showOsd('Speed 1x');
          break;
        case 'nextTrack':
          playStep(1);
          break;
        case 'prevTrack':
          playStep(-1);
          break;
        case 'toggleMiniPlayer': {
          const next = !isMiniPlayer;
          setIsMiniPlayer(next);
          if (next) setActiveScreen('player');
          window.adbApi.window.setMiniPlayer(next);
          break;
        }
        case 'screenshot':
          handleCaptureScreenshot();
          break;
        case 'setPointA':
          setPointA(liveTime);
          showOsd(`Point A (${formatDuration(liveTime)})`);
          break;
        case 'setPointB': {
          const a = pointA ?? 0;
          if (pointA === null) setPointA(0);
          if (liveTime > a + 0.3) {
            setPointB(liveTime);
            seekTo(a);
            showOsd('A-B Loop Active');
          }
          break;
        }
        case 'clearAB':
          setPointA(null);
          setPointB(null);
          showOsd('A-B Loop Cleared');
          break;
        case 'cycleAspectRatio': {
          const curIdx = ASPECT_RATIO_CYCLE.indexOf(settings.playback.aspectRatio);
          const nextRatio = ASPECT_RATIO_CYCLE[(curIdx + 1) % ASPECT_RATIO_CYCLE.length];
          persistSettings({ ...settings, playback: { ...settings.playback, aspectRatio: nextRatio } });
          showOsd(`Aspect ${nextRatio.toUpperCase()}`);
          break;
        }
        case 'cycleZoom': {
          const curIdx = ZOOM_CYCLE.findIndex((z) => Math.abs(z - zoom) < 0.05);
          const nextZoom = ZOOM_CYCLE[(curIdx + 1) % ZOOM_CYCLE.length];
          setZoom(nextZoom);
          if (nextZoom === 1) setPan({ x: 0, y: 0 });
          showOsd(`Zoom ${Math.round(nextZoom * 100)}%`);
          break;
        }
        case 'cycleSubtitle': {
          const allSubs = [...(activeMedia?.subtitleTracks || []), ...externalSubtitles];
          if (!allSubs.length) {
            showOsd('No Subtitles');
            break;
          }
          const curIdx = activeSubtitleId ? allSubs.findIndex((s) => s.id === activeSubtitleId) : -1;
          const nextTrack = curIdx + 1 < allSubs.length ? allSubs[curIdx + 1] : null;
          void selectSubtitleById(nextTrack ? nextTrack.id : null);
          showOsd(nextTrack ? `Subtitle: ${nextTrack.title || nextTrack.language}` : 'Subtitles Off');
          break;
        }
        case 'subtitleDelay': {
          const nextDelay = Math.round((settings.subtitles.delaySec + action.deltaSec) * 100) / 100;
          persistSettings({ ...settings, subtitles: { ...settings.subtitles, delaySec: nextDelay } });
          showOsd(`Sub Delay ${nextDelay >= 0 ? '+' : ''}${Math.round(nextDelay * 1000)}ms`);
          break;
        }
        case 'cycleAudioTrack': {
          const tracks = activeMedia?.audioTracks || [];
          if (tracks.length > 1 && activeMedia) {
            const nextIdx = (selectedAudioTrack + 1) % tracks.length;
            playMediaItem(activeMedia, activeEntryId || undefined, liveTime, nextIdx, false, false);
            showOsd(`Audio: ${tracks[nextIdx].title || tracks[nextIdx].language || `Track ${nextIdx + 1}`}`);
          }
          break;
        }
        case 'cycleRepeat': {
          const order: Array<'off' | 'all' | 'one'> = ['off', 'all', 'one'];
          const nextMode = order[(order.indexOf(settings.playback.repeatMode) + 1) % order.length];
          persistSettings({ ...settings, playback: { ...settings.playback, repeatMode: nextMode } });
          showOsd(`Repeat: ${nextMode.toUpperCase()}`);
          break;
        }
        case 'toggleShuffle': {
          const nextShuffle = !settings.playback.shuffle;
          persistSettings({ ...settings, playback: { ...settings.playback, shuffle: nextShuffle } });
          showOsd(nextShuffle ? 'Shuffle On' : 'Shuffle Off');
          break;
        }
        case 'addBookmark':
          if (activeMedia) {
            void window.adbApi.library
              .addBookmark(activeMedia.id, liveTime, `Moment @ ${formatDuration(liveTime)}`)
              .then((bm) => {
                setBookmarks((prev) => [...prev, bm].sort((a, b) => a.positionSec - b.positionSec));
                showOsd(`Bookmarked ${formatDuration(liveTime)}`);
              });
          }
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    isFullscreen,
    isMiniPlayer,
    toggleFullscreen,
    settings,
    persistSettings,
    showSearchModal,
    showStreamModal,
    showSleepModal,
    promptModal,
    moveCopyModal,
    propertiesMedia,
    deletePrompt,
    confirmModal,
    handleImportFiles,
    togglePlay,
    skipSeconds,
    effectiveDuration,
    stepFrame,
    volume,
    showOsd,
    handleCaptureScreenshot,
    liveTime,
    pointA,
    seekTo,
    playbackRate,
    playStep,
    zoom,
    activeMedia,
    activeEntryId,
    externalSubtitles,
    activeSubtitleId,
    selectSubtitleById,
    selectedAudioTrack,
    playMediaItem
  ]);

  const startResize = useCallback(
    (side: 'left' | 'right', startX: number) => {
      const startW = side === 'left' ? leftWidth : rightWidth;
      let latestW = startW;

      const onMove = (ev: MouseEvent) => {
        const delta = ev.clientX - startX;
        latestW = side === 'left' ? Math.max(195, Math.min(400, startW + delta)) : Math.max(240, Math.min(480, startW - delta));
        if (side === 'left') setLeftWidth(latestW);
        else setRightWidth(latestW);
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        persistSettings({
          ...settings,
          interface: {
            ...settings.interface,
            leftSidebarWidth: side === 'left' ? latestW : leftWidth,
            rightPanelWidth: side === 'right' ? latestW : rightWidth
          }
        });
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [leftWidth, rightWidth, settings, persistSettings]
  );

  const historyMediaIds = useMemo(() => historyItems.map((h) => h.mediaId), [historyItems]);
  const totalBytesAll = useMemo(() => allMedia.reduce((acc, m) => acc + m.fileSize, 0), [allMedia]);

  const navigationLayout = useMemo(
    () => normalizeNavigationLayout(settings.interface.navigationLayout),
    [settings.interface.navigationLayout]
  );
  const activePanels = useMemo(() => getScreenPanels(navigationLayout, activeScreen), [navigationLayout, activeScreen]);

  const updateNavigationLayout = useCallback(
    (updater: (current: NavigationLayoutState) => NavigationLayoutState) => {
      setSettings((prev) => {
        const currentLayout = normalizeNavigationLayout(prev.interface.navigationLayout);
        const nextLayout = updater(currentLayout);
        const nextSettings: AppSettings = {
          ...prev,
          interface: {
            ...prev.interface,
            navigationLayout: nextLayout
          }
        };
        void window.adbApi.settings.saveAll(nextSettings);
        return nextSettings;
      });
    },
    []
  );

  const handleSelectScreen = useCallback(
    (scr: ScreenId) => {
      if (isFullscreen && scr !== 'player') toggleFullscreen();
      updateNavigationLayout((cur) => (cur.hiddenScreens.includes(scr) ? revealAndSelectScreen(cur, scr).layout : cur));
      setActiveScreen(scr);
    },
    [isFullscreen, toggleFullscreen, updateNavigationLayout]
  );

  const handleToggleScreenVisibility = useCallback(
    (screenId: ScreenId) => {
      let blocked = false;
      let nextScreen: ScreenId | null = null;
      updateNavigationLayout((cur) => {
        const res = toggleScreenVisibility(cur, screenId, activeScreen);
        if (!res.changed) {
          blocked = true;
          return cur;
        }
        if (res.nextActiveScreen !== activeScreen) {
          nextScreen = res.nextActiveScreen;
        }
        return res.layout;
      });
      if (blocked) {
        addToast('Keep at least 1 window visible');
      } else if (nextScreen) {
        setActiveScreen(nextScreen);
      }
    },
    [activeScreen, updateNavigationLayout, addToast]
  );

  const handleToggleTopNav = useCallback(() => {
    updateNavigationLayout((cur) => ({
      ...cur,
      showTopNav: !cur.showTopNav
    }));
  }, [updateNavigationLayout]);

  const handleToggleScreenPanel = useCallback(
    (screenId: ScreenId, panelKey: keyof ScreenPanelVisibility) => {
      updateNavigationLayout((cur) => toggleScreenPanel(cur, screenId, panelKey));
    },
    [updateNavigationLayout]
  );

  const handleShowAllWindows = useCallback(() => {
    updateNavigationLayout(() => showAllScreensAndPanels());
  }, [updateNavigationLayout]);

  const handleStepVisibleScreen = useCallback(
    (delta: -1 | 1) => {
      const next = stepVisibleScreen(navigationLayout, activeScreen, delta);
      handleSelectScreen(next);
    },
    [navigationLayout, activeScreen, handleSelectScreen]
  );

  // If the current screen was hidden externally (e.g. restored settings), jump to first visible screen
  useEffect(() => {
    if (navigationLayout.hiddenScreens.includes(activeScreen)) {
      const visible = getVisibleScreens(navigationLayout);
      if (visible[0]) setActiveScreen(visible[0].id);
    }
  }, [navigationLayout, activeScreen]);

  return (
    <div
      className={`adb-shell ${isMiniPlayer ? 'mini-player' : ''} ${isFullscreen ? 'true-fullscreen' : ''} ${
        !settings.interface.animationsEnabled ? 'no-animations' : ''
      }`}
    >
      <TitleBar
        activeScreen={activeScreen}
        navigationLayout={navigationLayout}
        onSelectScreen={handleSelectScreen}
        onRevealAndSelectScreen={handleSelectScreen}
        onToggleScreenVisibility={handleToggleScreenVisibility}
        onToggleTopNav={handleToggleTopNav}
        onToggleScreenPanel={handleToggleScreenPanel}
        onShowAllWindows={handleShowAllWindows}
        isMaximized={isMaximized}
        isMiniPlayer={isMiniPlayer}
        sleepRemainingSec={sleepRemainingSec}
        customAppTitle={settings.interface.customAppTitle || 'ADB Video Player'}
        customEditionTag={settings.interface.customEditionTag || 'ULTIMATE'}
        onOpenStream={() => setShowStreamModal(true)}
        onOpenSearch={() => setShowSearchModal(true)}
        onOpenSleepTimer={() => setShowSleepModal(true)}
        onToggleMiniPlayer={() => {
          const next = !isMiniPlayer;
          setIsMiniPlayer(next);
          if (next) setActiveScreen('player');
          window.adbApi.window.setMiniPlayer(next);
        }}
        onToggleFullscreen={toggleFullscreen}
        isBrowserMode={isBrowserMode}
        onMinimize={() => window.adbApi.window.minimize()}
        onToggleMaximize={async () => setIsMaximized(await window.adbApi.window.toggleMaximize())}
        onClose={() => window.adbApi.window.close()}
      />

      {!isFullscreen && !isMiniPlayer && (
        <WindowNavBar
          activeScreen={activeScreen}
          navigationLayout={navigationLayout}
          onSelectScreen={handleSelectScreen}
          onStepScreen={handleStepVisibleScreen}
          onTogglePanel={handleToggleScreenPanel}
          onToggleTopNav={handleToggleTopNav}
          onHideCurrentScreen={() => handleToggleScreenVisibility(activeScreen)}
          onShowAll={handleShowAllWindows}
        />
      )}

      {scanProgress && (
        <div className="scan-strip">
          <span>
            Scanning media ({scanProgress.phase}): {scanProgress.processed} / {scanProgress.total || '...'}
          </span>
          <span style={{ opacity: 0.75 }}>{scanProgress.currentFile || ''}</span>
        </div>
      )}

      <main
        className={`screen-workspace ${activeScreen === 'player' ? 'player-screen-pad' : ''}`}
        data-hide-left={String(!activePanels.showLeftPanel)}
        data-hide-right={String(!activePanels.showRightPanel)}
      >
        {activeScreen === 'library' && (
          <MediaLibraryScreen
            leftWidth={leftWidth}
            rightWidth={rightWidth}
            onStartResize={startResize}
            allMedia={allMedia}
            playlists={playlists}
            playlistCounts={entryCountByPlaylist}
            libraryFolders={libraryFolders}
            historyMediaIds={historyMediaIds}
            activeMedia={activeMedia}
            interfaceSettings={settings.interface}
            onPlayMedia={(m) => playMediaItem(m, undefined, 0, 0, false, true)}
            onDeleteMedia={(mediaList, label) => requestDeleteMedia(mediaList, label)}
            onAddToPlaylist={async (m, plId) => {
              await window.adbApi.playlists.importFilesToPlaylist(plId, null, [m.filePath]);
              await refreshPlaylistContents(plId);
              await refreshPlaylists(activePlaylistId);
              addToast(`Added "${m.fileName}" to playlist`);
            }}
            onToggleFavorite={async (id) => {
              await window.adbApi.library.toggleFavorite(id);
              await refreshLibraryData();
              await refreshPlaylistContents(activePlaylistId);
            }}
            onOpenPlaylistScreen={(plId) => {
              setActivePlaylistId(plId);
              setActiveScreen('playlist');
            }}
            onCreatePlaylist={() => setPromptModal({ kind: 'create-playlist' })}
            onAddLibraryFolder={async () => {
              const f = await window.adbApi.dialogs.openFolder();
              if (!f) return;
              await window.adbApi.library.addLibraryFolder(f, true);
              await window.adbApi.library.scanLibraryFolder(f);
              await refreshLibraryData();
            }}
            onScanFolder={async (fp) => {
              const r = await window.adbApi.library.scanLibraryFolder(fp);
              await refreshLibraryData();
              addToast(`Scanned: +${r.added} new`);
            }}
            onScanAllFolders={async () => {
              const r = await window.adbApi.library.scanAllLibraryFolders();
              await refreshLibraryData();
              addToast(`Scanned folders: +${r.added} new`);
            }}
            onRevealInExplorer={handleRevealInExplorer}
            onInspectProperties={(m) => setPropertiesMedia(m)}
            onImportFiles={() => handleImportFiles()}
          />
        )}

        {activeScreen === 'playlist' && (
          <PlaylistManagerScreen
            leftWidth={leftWidth}
            rightWidth={rightWidth}
            onStartResize={startResize}
            playlists={playlists}
            playlistCounts={entryCountByPlaylist}
            activePlaylistId={activePlaylistId}
            activeFolderId={activeFolderId}
            folders={folders}
            entries={entries}
            allMedia={allMedia}
            historyMediaIds={historyMediaIds}
            activeMedia={activeMedia}
            onSelectPlaylist={(plId) => {
              setActivePlaylistId(plId);
              persistSettings({ ...settings, general: { ...settings.general, lastPlaylistId: plId } });
            }}
            onSelectFolder={(fid) => setActiveFolderId(fid)}
            onCreatePlaylist={() => setPromptModal({ kind: 'create-playlist' })}
            onRenamePlaylist={(pl) => setPromptModal({ kind: 'rename-playlist', targetPlaylist: pl })}
            onDeletePlaylist={async (pl) => {
              const doRemove = async () => {
                await window.adbApi.playlists.remove(pl.id);
                const nextId = await refreshPlaylists(activePlaylistId === pl.id ? null : activePlaylistId);
                await refreshPlaylistContents(nextId);
                addToast(`Deleted playlist "${pl.name}"`);
              };
              if (settings.general.confirmRemove) {
                setConfirmModal({
                  title: 'Delete Playlist',
                  message: `Delete playlist "${pl.name}"? Media files remain untouched.`,
                  confirmLabel: 'Delete Playlist',
                  danger: true,
                  onConfirm: async () => {
                    setConfirmModal(null);
                    await doRemove();
                  }
                });
                return;
              }
              await doRemove();
            }}
            onClearPlaylist={async (plId) => {
              const doClear = async () => {
                await window.adbApi.playlists.clear(plId);
                await refreshPlaylistContents(plId);
                addToast('Cleared playlist entries');
              };
              if (settings.general.confirmRemove) {
                setConfirmModal({
                  title: 'Clear Playlist',
                  message: 'Clear all entries from this playlist? Media files remain untouched.',
                  confirmLabel: 'Clear Entries',
                  danger: true,
                  onConfirm: async () => {
                    setConfirmModal(null);
                    await doClear();
                  }
                });
                return;
              }
              await doClear();
            }}
            onCreateFolder={(parentFolderId) => setPromptModal({ kind: 'create-folder', parentFolderId })}
            onRenameFolder={(folder) => setPromptModal({ kind: 'rename-folder', targetFolder: folder })}
            onDeleteFolder={async (folder) => {
              const doRemoveFolder = async () => {
                await window.adbApi.playlists.removeFolder(folder.id);
                if (activeFolderId === folder.id) setActiveFolderId(null);
                await refreshPlaylistContents(activePlaylistId);
                addToast(`Removed folder "${folder.name}"`);
              };
              if (settings.general.confirmRemove) {
                setConfirmModal({
                  title: 'Remove Folder',
                  message: `Remove folder "${folder.name}"? Media files remain untouched.`,
                  confirmLabel: 'Remove Folder',
                  danger: true,
                  onConfirm: async () => {
                    setConfirmModal(null);
                    await doRemoveFolder();
                  }
                });
                return;
              }
              await doRemoveFolder();
            }}
            onImportFiles={() => handleImportFiles(activePlaylistId, activeFolderId, false)}
            onImportFolder={() => handleImportFolder()}
            onImportPlaylistFile={async () => {
              const res = await window.adbApi.playlists.importPlaylistFile();
              if (res) {
                await refreshPlaylists(res.playlist.id);
                await refreshPlaylistContents(res.playlist.id);
                await refreshLibraryData();
                addToast(`Imported playlist "${res.playlist.name}" (${res.importedCount} videos)`);
              }
            }}
            onExportPlaylist={async (plId, format) => {
              const res = await window.adbApi.playlists.exportPlaylist(plId, format);
              if (res) addToast(`Exported playlist to ${res.savedPath}`);
            }}
            onBackupDatabase={async () => {
              const res = await window.adbApi.backup.backupDatabase();
              if (res) addToast(`Database backed up: ${res.savedPath}`);
            }}
            onPlayMedia={(m, eId) => playMediaItem(m, eId, 0, 0, false, true)}
            onReorderEntries={async (orderedIds) => {
              if (!activePlaylistId) return;
              await window.adbApi.playlists.reorderEntries(activePlaylistId, activeFolderId, orderedIds);
              await refreshPlaylistContents(activePlaylistId);
            }}
            onRemoveEntries={async (entryIds) => {
              await Promise.all(entryIds.map((id) => window.adbApi.playlists.removeEntry(id)));
              await refreshPlaylistContents(activePlaylistId);
              addToast(`Removed ${entryIds.length} entry(s) (original files kept)`);
            }}
            onOpenMoveCopy={(entry, mode) => setMoveCopyModal({ entry, mode })}
            onDropEntryToTarget={async (entryId, targetPlId, targetFolderId) => {
              await window.adbApi.playlists.moveEntry(entryId, targetPlId, targetFolderId);
              await refreshPlaylists(activePlaylistId);
              await refreshPlaylistContents(activePlaylistId);
              addToast('Moved video');
            }}
            onAddMediaToQueue={(m) => {
              setMainQueue((q) => [...q, m]);
              addToast(`Added "${m.fileName}" to Queue`);
            }}
            onToggleFavorite={async (id) => {
              await window.adbApi.library.toggleFavorite(id);
              await refreshLibraryData();
              await refreshPlaylistContents(activePlaylistId);
            }}
            onRevealInExplorer={handleRevealInExplorer}
            onInspectProperties={(m) => setPropertiesMedia(m)}
            onRequestDeleteMedia={(mediaList, entryIds, label) => requestDeleteMedia(mediaList, label, entryIds)}
          />
        )}

        {/* Persistent Video Player Screen (kept mounted across screen switches for uninterrupted playback) */}
        <PlayerScreen
          visible={activeScreen === 'player'}
          rightWidth={rightWidth}
          onStartResizeRight={(x) => startResize('right', x)}
          videoRef={videoRef}
          analyserRef={analyserRef}
          activeMedia={activeMedia}
          networkStreamUrl={networkStreamUrl}
          streamSource={streamSource}
          playlistEntries={entries}
          settings={settings}
          isFullscreen={isFullscreen}
          isMiniPlayer={isMiniPlayer}
          isPlaying={isPlaying}
          isLoadingMedia={isLoadingMedia}
          currentTime={liveTime}
          duration={effectiveDuration}
          volume={volume}
          muted={muted}
          playbackRate={playbackRate}
          subtitleCues={subtitleCues}
          activeSubtitleId={activeSubtitleId}
          externalSubtitles={externalSubtitles}
          selectedAudioTrack={selectedAudioTrack}
          audioDevices={audioDevices}
          bookmarks={bookmarks}
          hwAccelEnabled={Boolean(capabilities?.hwAccelEnabled)}
          onTogglePlay={togglePlay}
          onStop={() => {
            if (streamSource?.mode === 'embed' || networkStreamUrl) {
              setStreamSource(null);
              setNetworkStreamUrl(null);
              showOsd('⏹ Stream Closed');
              return;
            }
            if (videoRef.current) {
              videoRef.current.pause();
              seekTo(0, '⏹ Stopped');
            }
          }}
          onSeekTo={seekTo}
          onSkipSeconds={skipSeconds}
          onStepFrame={stepFrame}
          onChangeVolume={(nv) => {
            setVolume(nv);
            setMuted(false);
          }}
          onToggleMute={() => setMuted((m) => !m)}
          onChangeSpeed={setPlaybackRate}
          onToggleFullscreen={toggleFullscreen}
          onToggleMiniPlayer={() => {
            const next = !isMiniPlayer;
            setIsMiniPlayer(next);
            window.adbApi.window.setMiniPlayer(next);
          }}
          onToggleFavorite={async (id) => {
            const fav = await window.adbApi.library.toggleFavorite(id);
            if (activeMedia && activeMedia.id === id) setActiveMedia({ ...activeMedia, isFavorite: fav });
            await refreshLibraryData();
            await refreshPlaylistContents(activePlaylistId);
          }}
          onPlayEntry={(m, eId) => playMediaItem(m, eId, 0, 0, false, false)}
          onNext={() => playStep(1)}
          onPrev={() => playStep(-1)}
          onSelectAudioTrack={(idx) => {
            if (activeMedia) playMediaItem(activeMedia, activeEntryId || undefined, liveTime, idx, false, false);
          }}
          onSelectSubtitle={async (subId) => {
            setActiveSubtitleId(subId);
            if (!subId) {
              setSubtitleCues([]);
              return;
            }
            const track = [...(activeMedia?.subtitleTracks || []), ...externalSubtitles].find((s) => s.id === subId);
            if (!track) return;
            const cues = await window.adbApi.playback.loadSubtitleCues({
              kind: track.kind,
              videoPath: activeMedia?.filePath,
              streamIndex: track.streamIndex,
              subtitlePath: track.filePath
            });
            setSubtitleCues(cues);
          }}
          onLoadExternalSubtitle={async () => {
            const subPath = await window.adbApi.dialogs.openSubtitleFile();
            if (!subPath) return;
            const cues = await window.adbApi.playback.loadSubtitleCues({ kind: 'external', subtitlePath: subPath });
            const name = subPath.split(/[\\/]/).pop() || 'External Subtitles';
            const extTrack: SubtitleTrackInfo = {
              id: `ext_${Date.now()}`,
              kind: 'external',
              filePath: subPath,
              language: 'ext',
              title: name,
              codec: 'external'
            };
            setExternalSubtitles((prev) => [...prev, extTrack]);
            setActiveSubtitleId(extTrack.id);
            setSubtitleCues(cues);
            addToast(`Loaded subtitle: ${name}`);
          }}
          onChangeSubtitleDelay={(delta) => {
            const nextDelay = Math.round((settings.subtitles.delaySec + delta) * 10) / 10;
            persistSettings({ ...settings, subtitles: { ...settings.subtitles, delaySec: nextDelay } });
          }}
          onUpdateSubtitleStyle={(patch) => {
            persistSettings({ ...settings, subtitles: { ...settings.subtitles, ...patch } });
          }}
          onChangeOutputDevice={(id) => persistSettings({ ...settings, audio: { ...settings.audio, outputDeviceId: id } })}
          onChangeAspectRatio={(aspectRatio: AspectRatioMode) =>
            persistSettings({ ...settings, playback: { ...settings.playback, aspectRatio } })
          }
          onChangeRepeatMode={(repeatMode) => persistSettings({ ...settings, playback: { ...settings.playback, repeatMode } })}
          onToggleShuffle={() => persistSettings({ ...settings, playback: { ...settings.playback, shuffle: !settings.playback.shuffle } })}
          onOpenEqualizerScreen={() => setActiveScreen('equalizer')}
          onCaptureScreenshot={handleCaptureScreenshot}
          onAddBookmark={async (sec) => {
            if (!activeMedia) return;
            const bm = await window.adbApi.library.addBookmark(activeMedia.id, sec, `Moment @ ${formatDuration(sec)}`);
            setBookmarks((prev) => [...prev, bm].sort((a, b) => a.positionSec - b.positionSec));
            showOsd(`🔖 Bookmarked ${formatDuration(sec)}`);
          }}
          onAddToPlaylist={async (m) => {
            if (!activePlaylistId) return;
            await window.adbApi.playlists.importFilesToPlaylist(activePlaylistId, activeFolderId, [m.filePath]);
            await refreshPlaylistContents(activePlaylistId);
            addToast(`Added "${m.fileName}" to playlist`);
          }}
          onDeleteMedia={(m, label) => requestDeleteMedia([m], label)}
          onOpenFiles={() => handleImportFiles()}
          onOpenStream={() => setShowStreamModal(true)}
          onDropFiles={(files) => handleDropFiles(files)}
          pointA={pointA}
          pointB={pointB}
          onSetPointA={setPointA}
          onSetPointB={setPointB}
          osdText={osdText}
          onShowOsd={showOsd}
          resumedFromSec={resumedFromSec}
          onDismissResume={() => setResumedFromSec(null)}
          videoAdjustments={videoAdjustments}
          onChangeAdjustments={setVideoAdjustments}
          zoom={zoom}
          onChangeZoom={setZoom}
          pan={pan}
          onChangePan={setPan}
        />

        {activeScreen === 'queue' && (
          <QueueImportScreen
            leftWidth={leftWidth}
            rightWidth={rightWidth}
            onStartResize={startResize}
            mainQueue={mainQueue}
            savedQueues={savedQueues}
            playlistEntries={entries}
            allMedia={allMedia}
            importJobs={importJobs}
            importState={importState}
            duplicateGroups={duplicateGroups}
            activeMedia={activeMedia}
            onPlayMedia={(m) => playMediaItem(m, undefined, 0, 0, false, true)}
            onReorderQueue={(from, to) => {
              setMainQueue((prev) => {
                const next = [...prev];
                const [moved] = next.splice(from, 1);
                next.splice(to, 0, moved);
                return next;
              });
            }}
            onRemoveFromQueue={(idx) => setMainQueue((prev) => prev.filter((_, i) => i !== idx))}
            onClearQueue={() => setMainQueue([])}
            onShuffleQueue={() =>
              setMainQueue((prev) => [...prev].sort(() => Math.random() - 0.5))
            }
            onDeduplicateQueue={() =>
              setMainQueue((prev) => {
                const seen = new Set<string>();
                return prev.filter((m) => {
                  if (seen.has(m.id)) return false;
                  seen.add(m.id);
                  return true;
                });
              })
            }
            onSaveQueueSnapshot={async (name) => {
              await window.adbApi.queues.saveQueue(name, mainQueue.map((m) => m.id));
              await refreshLibraryData();
              addToast(`Saved queue "${name}"`);
            }}
            onLoadSavedQueue={(sq) => {
              const map = new Map(allMedia.map((m) => [m.id, m]));
              const items = sq.mediaIds.map((id) => map.get(id)).filter((m): m is MediaItem => Boolean(m));
              setMainQueue(items);
              addToast(`Loaded "${sq.name}" (${items.length} videos)`);
            }}
            onDeleteSavedQueue={async (id) => {
              await window.adbApi.queues.deleteSaved(id);
              await refreshLibraryData();
            }}
            onEnqueueMedia={(m) => {
              setMainQueue((q) => [...q, m]);
              addToast(`Added "${m.fileName}" to Main Queue`);
            }}
            onStartImportFiles={async () => {
              const paths = await window.adbApi.dialogs.openFiles();
              if (!paths.length) return;
              await window.adbApi.imports.startFiles(activePlaylistId, activeFolderId, paths);
            }}
            onStartImportFolder={async () => {
              const folder = await window.adbApi.dialogs.openFolder();
              if (!folder) return;
              await window.adbApi.imports.startFolder(activePlaylistId, activeFolderId, folder);
            }}
            onDropFiles={(files) => handleDropFiles(files)}
            onPauseImport={() => window.adbApi.imports.pause()}
            onResumeImport={() => window.adbApi.imports.resume()}
            onCancelImport={() => window.adbApi.imports.cancel()}
            onRetryFailedImport={() => window.adbApi.imports.retryFailed(activePlaylistId)}
            onClearImportHistory={async () => {
              await window.adbApi.imports.clearHistory();
              await refreshLibraryData();
            }}
            onScanBackgroundFolders={async () => {
              const r = await window.adbApi.library.scanAllLibraryFolders();
              await refreshLibraryData();
              addToast(`Background scan: +${r.added} new, ${r.missing} missing`);
            }}
            onDeleteMedia={(m, label) => requestDeleteMedia([m], label)}
          />
        )}

        {activeScreen === 'vision' && (
          <SmartVisionScreen
            leftWidth={leftWidth}
            rightWidth={rightWidth}
            onStartResize={startResize}
            allMedia={allMedia}
            duplicateGroups={duplicateGroups}
            scanProgress={scanProgress}
            onPlayMedia={(m) => playMediaItem(m, undefined, 0, 0, false, true)}
            onScanLibrary={async () => {
              const r = await window.adbApi.library.scanAllLibraryFolders();
              await refreshLibraryData();
              addToast(`Smart Vision scan complete (+${r.added} new)`);
            }}
            onInspectProperties={(m) => setPropertiesMedia(m)}
            onRevealInExplorer={handleRevealInExplorer}
            onDeleteMedia={(m, label) => requestDeleteMedia([m], label)}
          />
        )}

        {activeScreen === 'equalizer' && (
          <EqualizerScreen
            leftWidth={leftWidth}
            rightWidth={rightWidth}
            onStartResize={startResize}
            audioSettings={settings.audio}
            accentColor={settings.interface.accentColor}
            activeMedia={activeMedia}
            analyserRef={analyserRef}
            isPlaying={isPlaying}
            volume={volume}
            muted={muted}
            audioDevices={audioDevices}
            onChangeVolume={(nv) => {
              setVolume(nv);
              setMuted(false);
            }}
            onToggleMute={() => setMuted((m) => !m)}
            onUpdateAudio={(patch) => persistSettings({ ...settings, audio: { ...settings.audio, ...patch } })}
          />
        )}

        {activeScreen === 'settings' && (
          <SettingsScreen
            leftWidth={leftWidth}
            rightWidth={rightWidth}
            onStartResize={startResize}
            settings={settings}
            libraryFolders={libraryFolders}
            audioDevices={audioDevices}
            isBrowserMode={isBrowserMode}
            onSaveSettings={async (next) => {
              await persistSettings(next);
              addToast(isBrowserMode ? 'Settings applied and saved' : 'Settings applied and saved to SQLite');
            }}
            onResetDefaults={async () => {
              const reset = await window.adbApi.settings.resetDefaults();
              setSettings(reset);
              addToast('Restored default settings');
            }}
            onImportSettings={async () => {
              const loaded = await window.adbApi.backup.importSettingsFile();
              if (loaded) {
                setSettings(loaded);
                addToast('Imported settings JSON');
              }
            }}
            onExportSettings={async () => {
              const res = await window.adbApi.backup.exportSettingsFile();
              if (res) addToast(`Exported settings to ${res.savedPath}`);
            }}
            onBackupDatabase={async () => {
              const res = await window.adbApi.backup.backupDatabase();
              if (res) addToast(`Backed up library data: ${res.savedPath}`);
            }}
            onRestoreDatabase={async () => {
              const ok = await window.adbApi.backup.restoreDatabase();
              if (ok) {
                await refreshPlaylists();
                await refreshPlaylistContents(activePlaylistId);
                await refreshLibraryData();
                addToast('Restored library backup');
              }
            }}
            onAddLibraryFolder={async () => {
              const folder = await window.adbApi.dialogs.openFolder();
              if (!folder) return;
              await window.adbApi.library.addLibraryFolder(folder, true);
              await window.adbApi.library.scanLibraryFolder(folder);
              await refreshLibraryData();
            }}
            onRemoveLibraryFolder={async (id) => {
              await window.adbApi.library.removeLibraryFolder(id);
              await refreshLibraryData();
            }}
          />
        )}
      </main>

      {activeScreen !== 'player' && !isFullscreen && !isMiniPlayer && activePanels.showBottomBar && (
        <BottomPlayerBar
          activeMedia={activeMedia}
          totalVideos={allMedia.length}
          totalBytes={totalBytesAll}
          isPlaying={isPlaying}
          currentTime={liveTime}
          duration={effectiveDuration}
          volume={volume}
          muted={muted}
          shuffle={settings.playback.shuffle}
          customAppTitle={settings.interface.customAppTitle || 'ADB Video Player'}
          skipBackSec={settings.playback.seekStepSec || 5}
          skipForwardSec={settings.playback.seekForwardStepSec || settings.playback.seekStepSec || 5}
          accentColor={settings.interface.accentColor}
          analyserRef={analyserRef}
          onTogglePlay={togglePlay}
          onStop={() => {
            if (streamSource?.mode === 'embed' || networkStreamUrl) {
              setStreamSource(null);
              setNetworkStreamUrl(null);
            }
            if (videoRef.current) {
              videoRef.current.pause();
              seekTo(0);
            }
          }}
          onPrev={() => playStep(-1)}
          onNext={() => playStep(1)}
          onSkip={skipSeconds}
          onSeek={(sec) => seekTo(sec)}
          onToggleMute={() => setMuted((m) => !m)}
          onChangeVolume={(nv) => {
            setVolume(nv);
            setMuted(false);
          }}
          onToggleShuffle={() => persistSettings({ ...settings, playback: { ...settings.playback, shuffle: !settings.playback.shuffle } })}
          onOpenQueue={() => setActiveScreen('queue')}
          onEnterFullscreen={toggleFullscreen}
        />
      )}

      {/* Modals */}
      {promptModal && (
        <TextPromptModal
          title={
            promptModal.kind === 'create-playlist'
              ? 'New Playlist'
              : promptModal.kind === 'rename-playlist'
              ? 'Rename Playlist'
              : promptModal.kind === 'create-folder'
              ? 'New Playlist Folder'
              : 'Rename Folder'
          }
          label="Name"
          initialValue={promptModal.targetPlaylist?.name || promptModal.targetFolder?.name || ''}
          initialColor={promptModal.targetPlaylist?.color || '#e50914'}
          showColorPicker={promptModal.kind === 'create-playlist' || promptModal.kind === 'rename-playlist'}
          onCancel={() => setPromptModal(null)}
          onSubmit={async (name, color) => {
            if (promptModal.kind === 'create-playlist') {
              const created = await window.adbApi.playlists.create({ name, color });
              await refreshPlaylists(created.id);
              setActiveScreen('playlist');
            } else if (promptModal.kind === 'rename-playlist' && promptModal.targetPlaylist) {
              await window.adbApi.playlists.rename(promptModal.targetPlaylist.id, name, undefined, color);
              await refreshPlaylists(activePlaylistId);
            } else if (promptModal.kind === 'create-folder' && activePlaylistId) {
              await window.adbApi.playlists.createFolder(activePlaylistId, promptModal.parentFolderId ?? null, name);
              await refreshPlaylistContents(activePlaylistId);
            } else if (promptModal.kind === 'rename-folder' && promptModal.targetFolder) {
              await window.adbApi.playlists.renameFolder(promptModal.targetFolder.id, name);
              await refreshPlaylistContents(activePlaylistId);
            }
            setPromptModal(null);
          }}
        />
      )}

      {moveCopyModal && (
        <MoveCopyModal
          mode={moveCopyModal.mode}
          entry={moveCopyModal.entry}
          playlists={playlists}
          loadFoldersForPlaylist={(plId) => window.adbApi.playlists.getFolders(plId)}
          onCancel={() => setMoveCopyModal(null)}
          onConfirm={async (targetPlId, targetFolderId) => {
            if (moveCopyModal.mode === 'move') {
              await window.adbApi.playlists.moveEntry(moveCopyModal.entry.id, targetPlId, targetFolderId);
              addToast('Moved video');
            } else {
              await window.adbApi.playlists.copyEntry(moveCopyModal.entry.id, targetPlId, targetFolderId);
              addToast('Copied video');
            }
            setMoveCopyModal(null);
            await refreshPlaylists(activePlaylistId);
            await refreshPlaylistContents(activePlaylistId);
          }}
        />
      )}

      {propertiesMedia && (
        <MediaPropertiesModal
          media={propertiesMedia}
          onClose={() => setPropertiesMedia(null)}
          onPlay={() => playMediaItem(propertiesMedia, undefined, 0, 0, false, true)}
          onReveal={() => handleRevealInExplorer(propertiesMedia.filePath)}
          onDelete={() => requestDeleteMedia([propertiesMedia], 'Media Properties')}
        />
      )}

      {deletePrompt && (
        <DeleteMediaModal
          mediaList={deletePrompt.mediaList}
          sourceLabel={deletePrompt.sourceLabel}
          onCancel={() => setDeletePrompt(null)}
          onChoose={async (mode) => {
            const payload = deletePrompt;
            setDeletePrompt(null);
            await executeDeleteMedia(payload.mediaList, mode, payload.entryIds, payload.sourceLabel);
          }}
        />
      )}

      {confirmModal && (
        <ConfirmModal
          title={confirmModal.title}
          message={confirmModal.message}
          confirmLabel={confirmModal.confirmLabel}
          danger={confirmModal.danger}
          onCancel={() => setConfirmModal(null)}
          onConfirm={() => void confirmModal.onConfirm()}
        />
      )}

      {showStreamModal && (
        <NetworkStreamModal
          initialUrl={networkStreamUrl || ''}
          onCancel={() => setShowStreamModal(false)}
          onPlayUrl={async (url) => {
            const hostHint = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
            const resolved = resolveStreamUrl(url, hostHint);
            if (!resolved.ok) {
              addToast(resolved.error);
              return;
            }
            const requestId = ++playRequestIdRef.current;
            try {
              if (videoRef.current) videoRef.current.pause();
              setActiveMedia(null);
              setActiveEntryId(null);
              setStreamSource(null);
              setNetworkStreamUrl(resolved.originalUrl);
              setIsLoadingMedia(true);
              const src = await window.adbApi.playback.getStreamSource({ networkUrl: resolved.originalUrl });
              if (playRequestIdRef.current !== requestId) return;
              setStreamSource(src);
              setIsLoadingMedia(false);
              setShowStreamModal(false);
              handleSelectScreen('player');
              addToast(`Streaming ${src.platform || resolved.platform}`);
            } catch (err) {
              if (playRequestIdRef.current !== requestId) return;
              setIsLoadingMedia(false);
              addToast(err instanceof Error ? err.message : 'Unable to open stream URL');
            }
          }}
        />
      )}

      {showSleepModal && (
        <SleepTimerModal
          activeRemainingSec={sleepRemainingSec}
          onCancel={() => setShowSleepModal(false)}
          onSchedule={async (minutes, action) => {
            await window.adbApi.playback.scheduleSleepTimer(minutes, action);
            setSleepRemainingSec(minutes * 60);
            setShowSleepModal(false);
            addToast(`Sleep timer set for ${minutes} min (${action})`);
          }}
          onStopTimer={async () => {
            await window.adbApi.playback.cancelSleepTimer();
            setSleepRemainingSec(null);
            addToast('Sleep timer canceled');
          }}
        />
      )}

      {showSearchModal && (
        <GlobalSearchModal
          onClose={() => setShowSearchModal(false)}
          onSelectPlaylist={(plId) => {
            setActivePlaylistId(plId);
            setActiveScreen('playlist');
          }}
          onPlayMedia={(m) => playMediaItem(m, undefined, 0, 0, false, true)}
        />
      )}

      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className="toast-item">
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};
