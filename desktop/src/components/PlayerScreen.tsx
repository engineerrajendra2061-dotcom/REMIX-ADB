import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  FlipHorizontal2,
  Gauge,
  Globe,
  Heart,
  ListPlus,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Square,
  Trash2,
  Volume2,
  VolumeX
} from 'lucide-react';
import {
  AppSettings,
  AspectRatioMode,
  MediaItem,
  PlaylistEntry,
  StreamSourceResult,
  SubtitleCue,
  SubtitleTrackInfo,
  VideoAdjustments,
  VideoBookmark
} from '../types/models';
import { clamp, formatDuration, formatResolutionTag } from '../utils/formatters';
import { findActiveCues } from '../utils/subtitles';
import { SpectrumVisualizer } from './SpectrumVisualizer';
import { MediaThumb } from './MediaThumb';

interface PlayerScreenProps {
  visible: boolean;
  rightWidth: number;
  onStartResizeRight: (startX: number) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  analyserRef: React.RefObject<AnalyserNode | null>;
  activeMedia: MediaItem | null;
  networkStreamUrl: string | null;
  streamSource: StreamSourceResult | null;
  playlistEntries: PlaylistEntry[];
  settings: AppSettings;
  isFullscreen: boolean;
  isMiniPlayer: boolean;
  isPlaying: boolean;
  isLoadingMedia?: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  subtitleCues: SubtitleCue[];
  activeSubtitleId: string | null;
  externalSubtitles: SubtitleTrackInfo[];
  selectedAudioTrack: number;
  audioDevices: MediaDeviceInfo[];
  bookmarks: VideoBookmark[];
  hwAccelEnabled: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeekTo: (targetSec: number, osdPrefix?: string) => void;
  onSkipSeconds: (deltaSec: number) => void;
  onStepFrame: (dir: -1 | 1) => void;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  onChangeSpeed: (rate: number) => void;
  onToggleFullscreen: () => void;
  onToggleMiniPlayer: () => void;
  onToggleFavorite: (mediaId: string) => void;
  onPlayEntry: (media: MediaItem, entryId?: string) => void;
  onNext: () => void;
  onPrev: () => void;
  onSelectAudioTrack: (idx: number) => void;
  onSelectSubtitle: (subId: string | null) => void;
  onLoadExternalSubtitle: () => void;
  onChangeSubtitleDelay: (delta: number) => void;
  onUpdateSubtitleStyle: (patch: Partial<AppSettings['subtitles']>) => void;
  onChangeOutputDevice: (deviceId: string) => void;
  onChangeAspectRatio: (ratio: AspectRatioMode) => void;
  onChangeRepeatMode: (mode: 'off' | 'one' | 'all') => void;
  onToggleShuffle: () => void;
  onOpenEqualizerScreen: () => void;
  onCaptureScreenshot: () => void;
  onAddBookmark: (sec: number) => void;
  onAddToPlaylist: (media: MediaItem) => void;
  onOpenFiles: () => void;
  onOpenStream: () => void;
  onDeleteMedia?: (media: MediaItem, label: string) => void;
  onDropFiles: (files: FileList) => void;
  // Shared adjustments & A-B loop state
  pointA: number | null;
  pointB: number | null;
  onSetPointA: (sec: number | null) => void;
  onSetPointB: (sec: number | null) => void;
  osdText: string | null;
  onShowOsd: (msg: string) => void;
  resumedFromSec: number | null;
  onDismissResume: () => void;
  videoAdjustments: VideoAdjustments;
  onChangeAdjustments: (adj: VideoAdjustments) => void;
  zoom: number;
  onChangeZoom: (z: number) => void;
  pan: { x: number; y: number };
  onChangePan: (p: { x: number; y: number }) => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

const DEFAULT_ADJ: VideoAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  rotation: 0,
  flipHorizontal: false
};

export const PlayerScreen: React.FC<PlayerScreenProps> = ({
  visible,
  rightWidth,
  onStartResizeRight,
  videoRef,
  analyserRef,
  activeMedia,
  networkStreamUrl,
  streamSource,
  playlistEntries,
  settings,
  isFullscreen,
  isMiniPlayer,
  isPlaying,
  isLoadingMedia = false,
  currentTime,
  duration,
  volume,
  muted,
  playbackRate,
  subtitleCues,
  activeSubtitleId,
  externalSubtitles,
  selectedAudioTrack,
  audioDevices,
  bookmarks,
  hwAccelEnabled,
  onTogglePlay,
  onStop,
  onSeekTo,
  onSkipSeconds,
  onStepFrame,
  onChangeVolume,
  onToggleMute,
  onChangeSpeed,
  onToggleFullscreen,
  onToggleMiniPlayer,
  onToggleFavorite,
  onPlayEntry,
  onNext,
  onPrev,
  onSelectAudioTrack,
  onSelectSubtitle,
  onLoadExternalSubtitle,
  onChangeSubtitleDelay,
  onUpdateSubtitleStyle,
  onChangeOutputDevice,
  onChangeAspectRatio,
  onChangeRepeatMode,
  onToggleShuffle,
  onOpenEqualizerScreen,
  onCaptureScreenshot,
  onAddBookmark,
  onAddToPlaylist,
  onOpenFiles,
  onOpenStream,
  onDeleteMedia,
  onDropFiles,
  pointA,
  pointB,
  onSetPointA,
  onSetPointB,
  osdText,
  onShowOsd,
  resumedFromSec,
  onDismissResume,
  videoAdjustments,
  onChangeAdjustments,
  zoom,
  onChangeZoom,
  pan,
  onChangePan
}) => {
  const [rightTab, setRightTab] = useState<'subtitle' | 'audio' | 'video'>('video');
  const [draftAdj, setDraftAdj] = useState<VideoAdjustments>(videoAdjustments);
  const [idleHidden, setIdleHidden] = useState(false);
  const [dragHover, setDragHover] = useState(false);
  const [showRemaining, setShowRemaining] = useState(false);
  const [hoverSeek, setHoverSeek] = useState<{ xPct: number; timeSec: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [embedNonce, setEmbedNonce] = useState(0);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const panDragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0
  });

  useEffect(() => {
    const el = shellRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (el) {
      el.inert = !visible;
    }
  }, [visible]);

  useEffect(() => {
    setDraftAdj(videoAdjustments);
  }, [videoAdjustments]);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const resetIdleTimer = () => {
    setIdleHidden(false);
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    if (isPlaying && !contextMenu && settings.playback.autoHideControls) {
      idleTimerRef.current = window.setTimeout(() => {
        setIdleHidden(true);
      }, settings.playback.controlsAutoHideMs || (isFullscreen ? 2000 : 3200));
    }
  };

  useEffect(() => {
    resetIdleTimer();
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [isPlaying, isFullscreen, contextMenu, settings.playback.autoHideControls, settings.playback.controlsAutoHideMs]);

  const skipBackStep = settings.playback.seekStepSec || 5;
  const skipForwardStep = settings.playback.seekForwardStepSec || skipBackStep;
  const isEmbedStream = streamSource?.mode === 'embed' && Boolean(streamSource.embedUrl);
  const hasMediaLoaded = Boolean(streamSource?.url) || isEmbedStream;
  const resTag = activeMedia ? formatResolutionTag(activeMedia.width, activeMedia.height) : '';
  const allSubtitles = useMemo(() => [...(activeMedia?.subtitleTracks || []), ...externalSubtitles], [activeMedia, externalSubtitles]);

  const activeCues = useMemo(() => {
    if (!settings.subtitles.enabled || !activeSubtitleId) return [];
    return findActiveCues(subtitleCues, currentTime, settings.subtitles.delaySec);
  }, [subtitleCues, currentTime, settings.subtitles.enabled, settings.subtitles.delaySec, activeSubtitleId]);

  const videoStyle = useMemo((): React.CSSProperties => {
    const ratio = settings.playback.aspectRatio;
    const scaleX = videoAdjustments.flipHorizontal ? -zoom : zoom;
    const transform = `translate(${pan.x}px, ${pan.y}px) rotate(${videoAdjustments.rotation}deg) scale(${scaleX}, ${zoom})`;
    const filter = `brightness(${videoAdjustments.brightness}%) contrast(${videoAdjustments.contrast}%) saturate(${videoAdjustments.saturation}%) hue-rotate(${videoAdjustments.hue}deg)`;
    const base: React.CSSProperties = { transform, filter };

    if (ratio === 'fill') return { ...base, objectFit: 'cover' };
    if (ratio === 'stretch') return { ...base, objectFit: 'fill' };
    if (ratio === 'auto') return { ...base, objectFit: 'contain' };
    const ratioMap: Record<string, string> = { '16:9': '16 / 9', '4:3': '4 / 3', '21:9': '21 / 9', '1:1': '1 / 1' };
    return {
      ...base,
      objectFit: 'fill',
      aspectRatio: ratioMap[ratio],
      width: 'auto',
      height: 'auto',
      maxWidth: '100%',
      maxHeight: '100%'
    };
  }, [settings.playback.aspectRatio, zoom, pan, videoAdjustments]);

  const togglePictureInPicture = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await el.requestPictureInPicture();
      }
    } catch {
      onShowOsd('PiP unavailable');
    }
  };

  // Keep <video> mounted seamlessly across screen switches without leaking controls into accessibility/tab order
  const hiddenShellStyle: React.CSSProperties = visible
    ? { display: 'flex', flex: 1, minHeight: 0, width: '100%', flexDirection: 'column' }
    : {
        position: 'fixed',
        left: -9999,
        top: -9999,
        width: 2,
        height: 2,
        opacity: 0,
        visibility: 'hidden',
        pointerEvents: 'none',
        overflow: 'hidden'
      };

  return (
    <div ref={shellRef} style={hiddenShellStyle} aria-hidden={!visible}>
      <div className="player-main-row">
        {/* Left/Center Main Stage */}
        <section
          className="stage-pane"
          onMouseMove={resetIdleTimer}
          onWheel={(e) => {
            if (!hasMediaLoaded) return;
            if (e.ctrlKey) {
              e.preventDefault();
              const nextZ = clamp(Math.round((zoom + (e.deltaY < 0 ? 0.15 : -0.15)) * 100) / 100, 1, 3);
              onChangeZoom(nextZ);
              if (nextZ === 1) onChangePan({ x: 0, y: 0 });
              onShowOsd(`Zoom ${Math.round(nextZ * 100)}%`);
            } else if (e.shiftKey) {
              e.preventDefault();
              onSkipSeconds(e.deltaY < 0 ? skipForwardStep : -skipBackStep);
            } else if (e.target === videoRef.current) {
              const nv = clamp(Math.round((volume + (e.deltaY < 0 ? 0.05 : -0.05)) * 100) / 100, 0, 1);
              onChangeVolume(nv);
              onShowOsd(`Volume ${Math.round(nv * 100)}%`);
            }
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setDragHover(true);
            }
          }}
          onDragLeave={() => setDragHover(false)}
          onDrop={(e) => {
            setDragHover(false);
            if (e.dataTransfer.files?.length) {
              e.preventDefault();
              onDropFiles(e.dataTransfer.files);
            }
          }}
        >
          <div
            className={`video-viewport ${hasMediaLoaded && idleHidden && isFullscreen ? 'cursor-hidden' : ''}`}
            onClick={(e) => {
              setContextMenu(null);
              if (!hasMediaLoaded || e.target !== videoRef.current || zoom > 1) return;
              if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
              clickTimerRef.current = window.setTimeout(() => {
                clickTimerRef.current = null;
                onTogglePlay();
              }, 210);
            }}
            onDoubleClick={(e) => {
              if (!settings.playback.doubleClickFullscreen) return;
              if (!hasMediaLoaded && e.target !== e.currentTarget) return;
              if (clickTimerRef.current) {
                window.clearTimeout(clickTimerRef.current);
                clickTimerRef.current = null;
              }
              onToggleFullscreen();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu({
                x: Math.min(e.clientX, window.innerWidth - 238),
                y: Math.min(e.clientY, window.innerHeight - 380)
              });
            }}
            onMouseDown={(e) => {
              if (e.button !== 0 || zoom <= 1) return;
              panDragRef.current = { active: true, startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
            }}
            onMouseMove={(e) => {
              if (!panDragRef.current.active) return;
              onChangePan({
                x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
                y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY)
              });
            }}
            onMouseUp={() => {
              panDragRef.current.active = false;
            }}
          >
            {/* Top Corner Badge & Info HUD (hidden during web embed so platform player controls stay clear) */}
            {!isEmbedStream && (
              <div className={`stage-top-hud ${hasMediaLoaded && isFullscreen && idleHidden ? 'idle-hidden' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {resTag && (
                    <div className="uhd-corner-badge">
                      <span>{resTag}</span>
                      <small>{resTag === '4K' || resTag === '8K' ? 'ULTRA HD' : 'VIDEO'}</small>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {activeMedia ? activeMedia.fileName : networkStreamUrl || 'ADB Video Player – Ultimate Stage'}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {activeMedia?.videoCodec && <span className="tech-badge">{activeMedia.videoCodec.toUpperCase()}</span>}
                      {activeMedia?.fps ? <span className="tech-badge">{activeMedia.fps} fps</span> : null}
                      {streamSource?.platform && <span className="tech-badge tech-badge-red">{streamSource.platform}</span>}
                      {streamSource && <span className="tech-badge">{streamSource.reason}</span>}
                      {isFullscreen && <span className="tech-badge tech-badge-red">FULLSCREEN (ESC to exit)</span>}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {osdText && <div className="osd-pill">{osdText}</div>}

            {!hasMediaLoaded && isLoadingMedia && (
              <div className="video-stage-loading" role="status" aria-live="polite">
                <div className="loading-spinner" aria-hidden="true" />
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  Preparing {activeMedia ? activeMedia.fileName : networkStreamUrl || 'media stream'}...
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Initializing video &amp; 10-band audio DSP pipeline
                </div>
              </div>
            )}

            {!hasMediaLoaded && !isLoadingMedia && (
              <div className="video-stage-empty">
                <div className="empty-emblem">
                  <Play size={34} fill="currentColor" />
                </div>
                <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>ADB Video Player – Ultimate</h2>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
                  Drop any MP4, MKV, AVI, MOV, WMV, FLV, or WebM video here — or paste any YouTube, Facebook, Vimeo, Dailymotion, Twitch, TikTok, or website video link to stream instantly.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary" onClick={onOpenFiles}>
                    Open Video Files
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={onOpenStream}>
                    <Globe size={14} /> Open Network Stream
                  </button>
                </div>
              </div>
            )}

            {isEmbedStream && streamSource?.embedUrl && (() => {
              const isGenericWebStream = !streamSource.platform || streamSource.platform === 'Web Stream';
              const embedFilter = `brightness(${videoAdjustments.brightness}%) contrast(${videoAdjustments.contrast}%) saturate(${videoAdjustments.saturation}%) hue-rotate(${videoAdjustments.hue}deg)`;
              return (
              <div className="embed-stream-stage" data-testid="embed-stream-stage">
                <div className="stream-embed-toolbar">
                  <div className="stream-embed-meta">
                    <span className="stream-platform-pill">
                      <Globe size={12} /> {streamSource.platform || 'Web Stream'}
                    </span>
                    <span className="stream-embed-url" title={streamSource.originalUrl || streamSource.embedUrl}>
                      {streamSource.originalUrl || streamSource.embedUrl}
                    </span>
                  </div>
                  <div className="stream-embed-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={onOpenStream}
                      title="Open another YouTube, Facebook, or web stream URL"
                    >
                      <Globe size={12} /> Change Stream
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => setEmbedNonce((n) => n + 1)}
                      title="Reload stream player"
                      aria-label="Reload Stream"
                    >
                      <RefreshCw size={12} /> Reload
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={onToggleFullscreen}
                      title="Toggle Fullscreen (F / F11)"
                      aria-label="Fullscreen Stream"
                    >
                      {isFullscreen ? <Minimize size={12} /> : <Maximize size={12} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-xs"
                      onClick={onStop}
                      title="Close active web stream"
                      aria-label="Stop Stream"
                    >
                      <Square size={11} /> Stop
                    </button>
                  </div>
                </div>
                <iframe
                  key={`${streamSource.embedUrl}-${embedNonce}`}
                  className="embed-stream-iframe"
                  style={{ filter: embedFilter }}
                  data-testid="stream-embed-iframe"
                  data-platform={streamSource.platform || 'Web Stream'}
                  src={streamSource.embedUrl}
                  title={`${streamSource.platform || 'Web'} Video Player`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  sandbox={isGenericWebStream ? 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox allow-forms' : undefined}
                />
              </div>
              );
            })()}

            <video
              ref={videoRef}
              className="video-element"
              style={{ ...videoStyle, display: hasMediaLoaded && !isEmbedStream ? 'block' : 'none' }}
              crossOrigin={streamSource?.mode === 'network' ? undefined : 'anonymous'}
            />

            {activeCues.length > 0 && (
              <div className="subtitle-overlay" style={{ bottom: settings.subtitles.bottomOffsetPx + (isFullscreen ? 16 : 0) }}>
                <div
                  className="subtitle-box"
                  style={{
                    fontSize: settings.subtitles.fontSize,
                    color: settings.subtitles.color,
                    background: `color-mix(in srgb, ${settings.subtitles.bgColor || '#000000'} ${Math.round((settings.subtitles.backgroundOpacity ?? 0.72) * 100)}%, transparent)`
                  }}
                >
                  {activeCues.map((c) => c.text).join('\n')}
                </div>
              </div>
            )}

            {resumedFromSec !== null && (
              <div className="resume-pill" onClick={(e) => e.stopPropagation()}>
                <span style={{ fontSize: 12 }}>Resumed at {formatDuration(resumedFromSec)}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => {
                    onSeekTo(0);
                    onDismissResume();
                  }}
                >
                  <RotateCcw size={12} /> Restart
                </button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={onDismissResume}>
                  Dismiss
                </button>
              </div>
            )}

            {dragHover && <div className="drop-overlay">Drop videos or folders to import &amp; play</div>}
          </div>

          {/* Control Bar (hidden for embedded web players that provide native platform controls) */}
          {!isEmbedStream && (
          <div className={`stage-controls-wrap ${hasMediaLoaded && isFullscreen && idleHidden ? 'idle-hidden' : ''}`}>
            <div className="seek-container">
              <span className="time-code">{formatDuration(currentTime)}</span>
              <div
                className="seek-track-wrap"
                onMouseMove={(e) => {
                  if (!duration) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pct = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                  setHoverSeek({ xPct: pct * 100, timeSec: pct * duration });
                }}
                onMouseLeave={() => setHoverSeek(null)}
              >
                <input
                  type="range"
                  className="seek-range"
                  min={0}
                  max={Math.max(1, Math.round(duration * 10))}
                  value={Math.min(Math.round(duration * 10), Math.round(currentTime * 10))}
                  disabled={!hasMediaLoaded || duration <= 0}
                  onChange={(e) => {
                    onSeekTo(Number(e.target.value) / 10);
                    e.currentTarget.blur();
                  }}
                  aria-label="Seek timeline"
                />
                {pointA !== null && duration > 0 && (
                  <div className="ab-marker" style={{ left: `${(pointA / duration) * 100}%` }} />
                )}
                {pointB !== null && duration > 0 && (
                  <div className="ab-marker" style={{ left: `${(pointB / duration) * 100}%` }} />
                )}
                {bookmarks.map((bm) =>
                  duration > 0 ? (
                    <div
                      key={bm.id}
                      className="ab-marker"
                      style={{ left: `${(bm.positionSec / duration) * 100}%`, background: '#38bdf8' }}
                      title={`${bm.label} (${formatDuration(bm.positionSec)})`}
                    />
                  ) : null
                )}
                {hoverSeek && (
                  <div className="seek-tooltip" style={{ left: `${hoverSeek.xPct}%` }}>
                    {formatDuration(hoverSeek.timeSec)}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="time-code"
                style={{ background: 'none', border: 0, padding: 0, textAlign: 'right' }}
                onClick={() => setShowRemaining((r) => !r)}
                title="Toggle remaining / total duration"
              >
                {showRemaining && duration > 0 ? `-${formatDuration(Math.max(0, duration - currentTime))}` : formatDuration(duration)}
              </button>
            </div>

            <div className="controls-bar">
              <div className="controls-group">
                <button type="button" className="icon-btn" onClick={(e) => { e.currentTarget.blur(); onToggleMute(); }} title="Mute (M)">
                  {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <input
                  type="range"
                  className="volume-slider"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    onChangeVolume(Number(e.target.value));
                    e.currentTarget.blur();
                  }}
                  aria-label="Volume"
                />
              </div>

              <div className="controls-group">
                <button type="button" className="icon-btn" onClick={(e) => { e.currentTarget.blur(); onPrev(); }} title="Previous">
                  <SkipBack size={16} />
                </button>
                <button type="button" className="skip-btn" disabled={!hasMediaLoaded} onClick={(e) => { e.currentTarget.blur(); onSkipSeconds(-skipBackStep); }} title={`-${skipBackStep}s`}>
                  <RotateCcw size={12} /> -{skipBackStep}s
                </button>
                <button type="button" className="icon-btn" disabled={!hasMediaLoaded} onClick={(e) => { e.currentTarget.blur(); onStepFrame(-1); }} title="Previous Frame (,)">
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="bottom-play-btn"
                  disabled={!hasMediaLoaded}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePlay();
                  }}
                  title="Play / Pause (Space)"
                >
                  {isPlaying ? <Pause size={17} /> : <Play size={17} fill="currentColor" style={{ marginLeft: 2 }} />}
                </button>
                <button type="button" className="icon-btn" disabled={!hasMediaLoaded} onClick={(e) => { e.currentTarget.blur(); onStepFrame(1); }} title="Next Frame (.)">
                  <ChevronRight size={16} />
                </button>
                <button type="button" className="skip-btn" disabled={!hasMediaLoaded} onClick={(e) => { e.currentTarget.blur(); onSkipSeconds(skipForwardStep); }} title={`+${skipForwardStep}s`}>
                  +{skipForwardStep}s <RotateCw size={12} />
                </button>
                <button type="button" className="icon-btn" onClick={(e) => { e.currentTarget.blur(); onNext(); }} title="Next">
                  <SkipForward size={16} />
                </button>
                <button type="button" className="icon-btn" disabled={!hasMediaLoaded} onClick={(e) => { e.currentTarget.blur(); onStop(); }} title="Stop">
                  <Square size={14} />
                </button>
              </div>

              {!isMiniPlayer && (
                <div className="controls-group">
                  <button
                    type="button"
                    className={`btn btn-ghost btn-xs ${pointA !== null ? 'active' : ''}`}
                    disabled={!hasMediaLoaded}
                    onClick={() => {
                      if (pointA === null) {
                        onSetPointA(currentTime);
                        onShowOsd(`Point A: ${formatDuration(currentTime)}`);
                      } else if (pointB === null && currentTime > pointA + 0.3) {
                        onSetPointB(currentTime);
                        onSeekTo(pointA);
                        onShowOsd(`A-B Loop Active`);
                      } else {
                        onSetPointA(null);
                        onSetPointB(null);
                        onShowOsd('A-B Loop Cleared');
                      }
                    }}
                    title="A-B Repeat ([ / ] / \)"
                  >
                    A-B
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${settings.playback.repeatMode !== 'off' ? 'active' : ''}`}
                    onClick={() => {
                      const next = settings.playback.repeatMode === 'off' ? 'all' : settings.playback.repeatMode === 'all' ? 'one' : 'off';
                      onChangeRepeatMode(next);
                    }}
                    title={`Repeat: ${settings.playback.repeatMode}`}
                  >
                    {settings.playback.repeatMode === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${settings.playback.shuffle ? 'active' : ''}`}
                    onClick={onToggleShuffle}
                    title="Shuffle"
                  >
                    <Shuffle size={15} />
                  </button>
                  {activeMedia && (
                    <button type="button" className="icon-btn" disabled={!hasMediaLoaded} onClick={() => onAddBookmark(currentTime)} title="Bookmark Timestamp">
                      <BookmarkPlus size={15} />
                    </button>
                  )}
                  <button type="button" className="icon-btn" disabled={!hasMediaLoaded} onClick={togglePictureInPicture} title="Picture-in-Picture">
                    <PictureInPicture2 size={15} />
                  </button>
                  <button type="button" className="icon-btn" disabled={!hasMediaLoaded} onClick={onCaptureScreenshot} title="Screenshot (S)">
                    <Camera size={15} />
                  </button>
                  <button type="button" className={`icon-btn ${isFullscreen ? 'active' : ''}`} onClick={onToggleFullscreen} title="True OS Fullscreen (F / F11)">
                    {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
                  </button>
                </div>
              )}
            </div>
          </div>
          )}

          {/* Horizontal Thumbnail Playlist Strip */}
          {playlistEntries.length > 0 && !isMiniPlayer && !isFullscreen && (
            <div className="filmstrip-row">
              {playlistEntries.slice(0, 24).map((entry) => {
                const isAct = activeMedia?.id === entry.media.id;
                return (
                  <div
                    key={entry.id}
                    className={`filmstrip-card ${isAct ? 'active' : ''}`}
                    onClick={() => onPlayEntry(entry.media, entry.id)}
                    title={entry.media.fileName}
                  >
                    <MediaThumb src={entry.media.thumbnailPath} iconSize={20} />
                    <span className="filmstrip-dur">{formatDuration(entry.media.durationSec)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {!isMiniPlayer && !isFullscreen && (
          <>
            <div className="resizer player-right-inspector" onMouseDown={(e) => onStartResizeRight(e.clientX)} />
            <aside className="gaming-panel player-right-inspector" style={{ width: rightWidth, flexShrink: 0 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-input)' }}>
                {(['subtitle', 'audio', 'video'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`top-nav-tab ${rightTab === t ? 'active' : ''}`}
                    style={{ borderRadius: 0, justifyContent: 'center', height: 36, textTransform: 'capitalize' }}
                    onClick={() => setRightTab(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="panel-scroll">
                {rightTab === 'video' && (
                  <>
                    <div className="info-box">
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span>Brightness</span>
                        <span>{draftAdj.brightness - 100 >= 0 ? '+' : ''}{draftAdj.brightness - 100}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={160}
                        value={draftAdj.brightness}
                        onChange={(e) => {
                          const next = { ...draftAdj, brightness: Number(e.target.value) };
                          setDraftAdj(next);
                          onChangeAdjustments(next);
                        }}
                      />

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span>Contrast</span>
                        <span>{draftAdj.contrast - 100 >= 0 ? '+' : ''}{draftAdj.contrast - 100}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={160}
                        value={draftAdj.contrast}
                        onChange={(e) => {
                          const next = { ...draftAdj, contrast: Number(e.target.value) };
                          setDraftAdj(next);
                          onChangeAdjustments(next);
                        }}
                      />

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span>Saturation</span>
                        <span>{draftAdj.saturation - 100 >= 0 ? '+' : ''}{draftAdj.saturation - 100}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        value={draftAdj.saturation}
                        onChange={(e) => {
                          const next = { ...draftAdj, saturation: Number(e.target.value) };
                          setDraftAdj(next);
                          onChangeAdjustments(next);
                        }}
                      />

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span>Hue</span>
                        <span>{draftAdj.hue}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={draftAdj.hue}
                        onChange={(e) => {
                          const next = { ...draftAdj, hue: Number(e.target.value) };
                          setDraftAdj(next);
                          onChangeAdjustments(next);
                        }}
                      />

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                        <span style={{ fontSize: 12 }}>Aspect Ratio</span>
                        <select
                          className="compact-select"
                          value={settings.playback.aspectRatio}
                          onChange={(e) => onChangeAspectRatio(e.target.value as AspectRatioMode)}
                        >
                          <option value="auto">Auto (Original)</option>
                          <option value="16:9">16:9</option>
                          <option value="4:3">4:3</option>
                          <option value="21:9">21:9</option>
                          <option value="1:1">1:1</option>
                          <option value="fill">Fill / Crop</option>
                          <option value="stretch">Stretch</option>
                        </select>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 12 }}>Zoom</span>
                        <select
                          className="compact-select"
                          value={zoom}
                          onChange={(e) => {
                            const z = Number(e.target.value);
                            onChangeZoom(z);
                            if (z === 1) onChangePan({ x: 0, y: 0 });
                          }}
                        >
                          {[1, 1.25, 1.5, 2, 2.5, 3].map((z) => (
                            <option key={z} value={z}>
                              {Math.round(z * 100)}%
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 12 }}>Rotate / Flip</span>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => {
                              const next = { ...draftAdj, rotation: (((draftAdj.rotation + 90) % 360) as 0 | 90 | 180 | 270) };
                              setDraftAdj(next);
                              onChangeAdjustments(next);
                            }}
                          >
                            {draftAdj.rotation}°
                          </button>
                          <button
                            type="button"
                            className={`btn btn-xs ${draftAdj.flipHorizontal ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => {
                              const next = { ...draftAdj, flipHorizontal: !draftAdj.flipHorizontal };
                              setDraftAdj(next);
                              onChangeAdjustments(next);
                            }}
                          >
                            <FlipHorizontal2 size={12} />
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => {
                            setDraftAdj(DEFAULT_ADJ);
                            onChangeAdjustments(DEFAULT_ADJ);
                            onChangeZoom(1);
                            onChangePan({ x: 0, y: 0 });
                            onChangeAspectRatio('auto');
                          }}
                        >
                          <RotateCcw size={12} /> Reset
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          onClick={() => {
                            onChangeAdjustments(draftAdj);
                            onShowOsd('Video Adjustments Applied');
                          }}
                        >
                          <Check size={12} /> Apply
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {rightTab === 'subtitle' && (
                  <div className="info-box">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 12 }}>Subtitle Track</strong>
                      <button type="button" className="btn btn-primary btn-xs" onClick={onLoadExternalSubtitle}>
                        + Load File
                      </button>
                    </div>
                    <select className="text-input" value={activeSubtitleId || ''} onChange={(e) => onSelectSubtitle(e.target.value || null)}>
                      <option value="">Off</option>
                      {allSubtitles.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.language})
                        </option>
                      ))}
                    </select>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12 }}>Sync Delay ({settings.subtitles.delaySec.toFixed(1)}s)</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button type="button" className="btn btn-secondary btn-xs" onClick={() => onChangeSubtitleDelay(-0.2)}>
                          -0.2s
                        </button>
                        <button type="button" className="btn btn-secondary btn-xs" onClick={() => onChangeSubtitleDelay(0.2)}>
                          +0.2s
                        </button>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span>Font Size</span>
                      <span>{settings.subtitles.fontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={42}
                      value={settings.subtitles.fontSize}
                      onChange={(e) => onUpdateSubtitleStyle({ fontSize: Number(e.target.value) })}
                    />
                  </div>
                )}

                {rightTab === 'audio' && (
                  <div className="info-box">
                    {activeMedia && activeMedia.audioTracks.length > 0 && (
                      <>
                        <span style={{ fontSize: 12, fontWeight: 700 }}>Audio Track</span>
                        <select className="text-input" value={selectedAudioTrack} onChange={(e) => onSelectAudioTrack(Number(e.target.value))}>
                          {activeMedia.audioTracks.map((t) => (
                            <option key={t.index} value={t.index}>
                              Track {t.index + 1}: {t.language.toUpperCase()} ({t.codec})
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Output Device</span>
                    <select className="text-input" value={settings.audio.outputDeviceId} onChange={(e) => onChangeOutputDevice(e.target.value)}>
                      <option value="default">Default System Audio</option>
                      {audioDevices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || 'Audio Device'}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="btn btn-primary btn-xs" onClick={onOpenEqualizerScreen}>
                      <Sliders size={13} /> Open 10-Band Audio Equalizer
                    </button>
                  </div>
                )}

                {/* Quick Features 2x3 Grid */}
                <div className="info-box">
                  <div className="info-box-header">Quick Features</div>
                  <div className="quick-actions-grid">
                    <button
                      type="button"
                      className="quick-tile-btn"
                      onClick={() => {
                        const idx = SPEED_OPTIONS.findIndex((s) => s >= playbackRate);
                        const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
                        onChangeSpeed(next);
                        onShowOsd(`Speed ${next}x`);
                      }}
                    >
                      <Gauge size={15} style={{ color: 'var(--accent-bright)' }} />
                      Speed {playbackRate}x
                    </button>
                    <button
                      type="button"
                      className={`quick-tile-btn ${pointA !== null ? 'primary' : ''}`}
                      disabled={!hasMediaLoaded}
                      onClick={() => {
                        if (pointA === null) onSetPointA(currentTime);
                        else if (pointB === null && currentTime > pointA + 0.3) {
                          onSetPointB(currentTime);
                          onSeekTo(pointA);
                        } else {
                          onSetPointA(null);
                          onSetPointB(null);
                        }
                      }}
                    >
                      <Repeat size={15} /> A-B Loop
                    </button>
                    <button type="button" className="quick-tile-btn" disabled={!hasMediaLoaded} onClick={togglePictureInPicture}>
                      <PictureInPicture2 size={15} /> Picture-in-Picture
                    </button>
                    <button type="button" className="quick-tile-btn" onClick={onToggleMiniPlayer}>
                      <Minimize size={15} /> Mini Player
                    </button>
                    <button
                      type="button"
                      className="quick-tile-btn"
                      disabled={!activeMedia}
                      onClick={() => activeMedia && onToggleFavorite(activeMedia.id)}
                    >
                      <Heart size={15} fill={activeMedia?.isFavorite ? 'var(--accent-bright)' : 'none'} />
                      Favorites
                    </button>
                    <button
                      type="button"
                      className="quick-tile-btn"
                      disabled={!activeMedia}
                      onClick={() => activeMedia && onAddToPlaylist(activeMedia)}
                    >
                      <ListPlus size={15} /> Add to Playlist
                    </button>
                    {onDeleteMedia && (
                      <button
                        type="button"
                        className="quick-tile-btn"
                        style={{ color: '#ff5268' }}
                        disabled={!activeMedia}
                        onClick={() => activeMedia && onDeleteMedia(activeMedia, 'Player')}
                      >
                        <Trash2 size={15} /> Delete Video
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </aside>
          </>
        )}
      </div>

      {/* Player Status Footer */}
      {!isFullscreen && !isMiniPlayer && (
        <footer className="bottom-player-bar player-status-footer" style={{ height: 42 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
            <Crown size={16} style={{ color: '#f59e0b' }} />
            <strong>ADB Video Player Ultimate v2.0</strong>
            {activeMedia && (
              <>
                <span style={{ opacity: 0.4 }}>|</span>
                <span>{activeMedia.fileName.split('.').pop()?.toUpperCase()}</span>
                <span style={{ opacity: 0.4 }}>|</span>
                <span>{resTag || 'SD'}</span>
                <span style={{ opacity: 0.4 }}>|</span>
                <span>{activeMedia.audioCodec.toUpperCase() || 'STEREO'}</span>
              </>
            )}
          </div>

          <SpectrumVisualizer analyserRef={analyserRef} isPlaying={isPlaying} accentColor={settings.interface.accentColor} width={150} height={24} />

          <div style={{ fontSize: 11.5, color: 'var(--success)', fontWeight: 600 }}>
            Smooth Playback • Hardware Acceleration {hwAccelEnabled ? 'ON' : 'OFF'}
          </div>
        </footer>
      )}

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={(e) => e.stopPropagation()}>
          <button type="button" className="context-menu-item" disabled={!hasMediaLoaded} onClick={() => { setContextMenu(null); onTogglePlay(); }}>
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
            <span className="context-menu-kbd">Space</span>
          </button>
          <button type="button" className="context-menu-item" disabled={!hasMediaLoaded} onClick={() => { setContextMenu(null); onStop(); }}>
            <span>Stop</span>
          </button>
          <button type="button" className="context-menu-item" disabled={!hasMediaLoaded} onClick={() => { setContextMenu(null); onSkipSeconds(-skipBackStep); }}>
            <span>Skip Back {skipBackStep}s</span>
            <span className="context-menu-kbd">←</span>
          </button>
          <button type="button" className="context-menu-item" disabled={!hasMediaLoaded} onClick={() => { setContextMenu(null); onSkipSeconds(skipForwardStep); }}>
            <span>Skip Forward {skipForwardStep}s</span>
            <span className="context-menu-kbd">→</span>
          </button>
          <div className="context-menu-sep" />
          <button type="button" className="context-menu-item" onClick={() => { setContextMenu(null); onToggleFullscreen(); }}>
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            <span className="context-menu-kbd">F11</span>
          </button>
          <button type="button" className="context-menu-item" onClick={() => { setContextMenu(null); onToggleMiniPlayer(); }}>
            <span>Mini Player</span>
            <span className="context-menu-kbd">P</span>
          </button>
          <button type="button" className="context-menu-item" disabled={!hasMediaLoaded} onClick={() => { setContextMenu(null); togglePictureInPicture(); }}>
            <span>Picture-in-Picture</span>
          </button>
          <button type="button" className="context-menu-item" disabled={!hasMediaLoaded} onClick={() => { setContextMenu(null); onCaptureScreenshot(); }}>
            <span>Screenshot</span>
            <span className="context-menu-kbd">S</span>
          </button>
          <div className="context-menu-sep" />
          <button type="button" className="context-menu-item" onClick={() => { setContextMenu(null); onOpenFiles(); }}>
            <span>Open Video Files...</span>
            <span className="context-menu-kbd">Ctrl+O</span>
          </button>
        </div>
      )}
    </div>
  );
};
