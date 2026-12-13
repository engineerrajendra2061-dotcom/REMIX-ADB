import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardPaste, Clock, Globe, Moon, Play, Search, Trash2, X } from 'lucide-react';
import { DeleteMediaMode, MediaItem, Playlist, PlaylistEntry, PlaylistFolder } from '../types/models';
import { formatBytes, formatDateTime, formatDuration, formatResolutionTag } from '../utils/formatters';
import { resolveStreamUrl } from '../utils/streamResolver';

function useEscapeKey(onClose: () => void) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);
}

/* 1. Simple Text Prompt Modal (for Playlists & Folders) */
export const TextPromptModal: React.FC<{
  title: string;
  label: string;
  initialValue: string;
  initialColor?: string;
  showColorPicker?: boolean;
  onCancel: () => void;
  onSubmit: (value: string, color?: string) => void;
}> = ({ title, label, initialValue, initialColor = '#e50914', showColorPicker, onCancel, onSubmit }) => {
  const [val, setVal] = useState(initialValue);
  const [color, setColor] = useState(initialColor);
  useEscapeKey(onCancel);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-window modal-window-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <form
          className="modal-body"
          onSubmit={(e) => {
            e.preventDefault();
            if (val.trim()) onSubmit(val.trim(), color);
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{label}</span>
            <input type="text" className="text-input" autoFocus required value={val} onChange={(e) => setVal(e.target.value)} />
          </label>
          {showColorPicker && (
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Accent Color</span>
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </label>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 2. Move / Copy Entry Modal */
export const MoveCopyModal: React.FC<{
  mode: 'move' | 'copy';
  entry: PlaylistEntry;
  playlists: Playlist[];
  loadFoldersForPlaylist: (playlistId: string) => Promise<PlaylistFolder[]>;
  onCancel: () => void;
  onConfirm: (targetPlaylistId: string, targetFolderId: string | null) => void;
}> = ({ mode, entry, playlists, loadFoldersForPlaylist, onCancel, onConfirm }) => {
  const [targetPlaylistId, setTargetPlaylistId] = useState(entry.playlistId);
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [folders, setFolders] = useState<PlaylistFolder[]>([]);
  useEscapeKey(onCancel);

  useEffect(() => {
    loadFoldersForPlaylist(targetPlaylistId).then((f) => {
      setFolders(f);
      setTargetFolderId('');
    });
  }, [targetPlaylistId]);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-window modal-window-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={mode === 'move' ? 'Move Video to Playlist' : 'Copy Video to Playlist'}>
        <div className="modal-header">
          <h2>{mode === 'move' ? 'Move Video to Playlist' : 'Copy Video to Playlist'}</h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            File: <strong style={{ color: 'var(--text-primary)' }}>{entry.media.fileName}</strong>
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12 }}>Target Playlist</span>
            <select className="text-input" value={targetPlaylistId} onChange={(e) => setTargetPlaylistId(e.target.value)}>
              {playlists.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12 }}>Target Folder (Optional)</span>
            <select className="text-input" value={targetFolderId} onChange={(e) => setTargetFolderId(e.target.value)}>
              <option value="">Playlist Root</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={() => onConfirm(targetPlaylistId, targetFolderId || null)}>
              {mode === 'move' ? 'Move Video' : 'Copy Video'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 3. Universal Network & Web Stream Modal (YouTube, Facebook, Vimeo, Direct MP4/HLS, Any Website) */
const RECENT_STREAMS_KEY = 'adb_recent_streams_v1';

interface RecentStreamEntry {
  url: string;
  platform: string;
  playedAt: string;
}

function loadRecentStreams(): RecentStreamEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STREAMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is RecentStreamEntry => x && typeof x.url === 'string' && typeof x.platform === 'string')
      .slice(0, 6);
  } catch {
    return [];
  }
}

function saveRecentStream(url: string, platform: string): RecentStreamEntry[] {
  const next: RecentStreamEntry[] = [
    { url, platform, playedAt: new Date().toISOString() },
    ...loadRecentStreams().filter((item) => item.url !== url)
  ].slice(0, 6);
  try {
    window.localStorage.setItem(RECENT_STREAMS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export const NetworkStreamModal: React.FC<{
  initialUrl?: string;
  onCancel: () => void;
  onPlayUrl: (url: string) => void | Promise<void>;
}> = ({ initialUrl = '', onCancel, onPlayUrl }) => {
  const [url, setUrl] = useState(initialUrl);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [recentStreams, setRecentStreams] = useState<RecentStreamEntry[]>(() => loadRecentStreams());
  useEscapeKey(onCancel);

  const preview = useMemo(() => {
    const trimmed = url.trim();
    if (!trimmed) return null;
    const hostHint = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
    return resolveStreamUrl(trimmed, hostHint);
  }, [url]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setUrl(text.trim());
        setSubmitError(null);
      }
    } catch {
      setSubmitError('Clipboard paste was blocked. Press Ctrl+V inside the URL box.');
    }
  };

  const handleStartStream = (rawUrl: string) => {
    const hostHint = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
    const resolved = resolveStreamUrl(rawUrl, hostHint);
    if (!resolved.ok) {
      setSubmitError(resolved.error);
      return;
    }
    setSubmitError(null);
    setRecentStreams(saveRecentStream(resolved.originalUrl, resolved.platform));
    void onPlayUrl(resolved.originalUrl);
  };

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-window" style={{ width: 'min(560px, 100%)' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Open Network Stream">
        <div className="modal-header">
          <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Globe size={16} /> Open Web / Network Stream
          </h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close stream dialog">
            <X size={16} />
          </button>
        </div>
        <form
          className="modal-body"
          onSubmit={(e) => {
            e.preventDefault();
            handleStartStream(url);
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Paste YouTube, Facebook, Vimeo, Dailymotion, Twitch, TikTok, Instagram, Drive, MP4/HLS, or any video link
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="text-input"
                style={{ flex: 1 }}
                autoFocus
                placeholder="https://www.youtube.com/watch?v=... or https://www.facebook.com/watch/?v=..."
                aria-label="Stream URL"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={handlePaste}
                title="Paste link from clipboard"
                aria-label="Paste URL"
              >
                <ClipboardPaste size={14} /> Paste
              </button>
            </div>
          </label>

          {preview && preview.ok && (
            <div className="stream-detect-banner" data-testid="stream-detect-banner">
              <CheckCircle2 size={14} />
              <span>
                Detected: <strong>{preview.platform}</strong> — {preview.reason}
              </span>
            </div>
          )}

          {(submitError || (preview && !preview.ok)) && (
            <div className="stream-error-banner" role="alert" data-testid="stream-error-banner">
              <AlertCircle size={14} />
              <span>{submitError || (!preview?.ok ? preview?.error : '')}</span>
            </div>
          )}

          <div className="stream-platform-hints">
            {['YouTube', 'Facebook', 'Vimeo', 'Dailymotion', 'Twitch', 'TikTok', 'Instagram', 'Google Drive', 'MP4 / WebM / HLS', 'Any Website'].map(
              (plat) => (
                <span key={plat} className="stream-platform-tag">
                  {plat}
                </span>
              )
            )}
          </div>

          {recentStreams.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Clock size={12} /> Recent Streams
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => {
                    setRecentStreams([]);
                    try {
                      window.localStorage.removeItem(RECENT_STREAMS_KEY);
                    } catch {}
                  }}
                >
                  Clear
                </button>
              </div>
              <div className="stream-recent-list">
                {recentStreams.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    className="stream-recent-item"
                    onClick={() => handleStartStream(item.url)}
                    title={item.url}
                  >
                    <span className="stream-recent-badge">{item.platform}</span>
                    <span className="stream-recent-url">{item.url}</span>
                    <Play size={12} />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              <Play size={13} fill="currentColor" /> Play Stream
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 4. Sleep Timer Modal */
export const SleepTimerModal: React.FC<{
  activeRemainingSec: number | null;
  onCancel: () => void;
  onSchedule: (minutes: number, action: 'pause' | 'quit') => void;
  onStopTimer: () => void;
}> = ({ activeRemainingSec, onCancel, onSchedule, onStopTimer }) => {
  const [minutes, setMinutes] = useState(30);
  const [action, setAction] = useState<'pause' | 'quit'>('pause');
  useEscapeKey(onCancel);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-window modal-window-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Sleep Timer">
        <div className="modal-header">
          <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Moon size={16} /> Sleep Timer
          </h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          {activeRemainingSec !== null && activeRemainingSec > 0 && (
            <div className="setting-row">
              <span>Active Timer: {Math.ceil(activeRemainingSec / 60)} min remaining</span>
              <button type="button" className="btn btn-secondary btn-xs" onClick={onStopTimer}>
                Cancel Timer
              </button>
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[15, 30, 45, 60, 90].map((m) => (
              <button key={m} type="button" className={`btn btn-xs ${minutes === m ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMinutes(m)}>
                {m} min
              </button>
            ))}
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12 }}>Custom Minutes</span>
            <input type="number" className="text-input" min={1} max={720} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 15)} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12 }}>When Timer Expires</span>
            <select className="text-input" value={action} onChange={(e) => setAction(e.target.value as 'pause' | 'quit')}>
              <option value="pause">Pause Video Playback</option>
              <option value="quit">Close ADB Video Player</option>
            </select>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Close
            </button>
            <button type="button" className="btn btn-primary" onClick={() => onSchedule(minutes, action)}>
              Start Sleep Timer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 5. Global Search Modal (Ctrl+K) */
export const GlobalSearchModal: React.FC<{
  onClose: () => void;
  onSelectPlaylist: (playlistId: string) => void;
  onPlayMedia: (media: MediaItem) => void;
}> = ({ onClose, onSelectPlaylist, onPlayMedia }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ playlists: Playlist[]; media: MediaItem[] }>({ playlists: [], media: [] });
  useEscapeKey(onClose);

  useEffect(() => {
    let active = true;
    const t = window.setTimeout(async () => {
      if (!query.trim()) {
        if (active) setResults({ playlists: [], media: [] });
        return;
      }
      const res = await window.adbApi.library.search(query);
      if (active) setResults({ playlists: res.playlists, media: res.media });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [query]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Search Videos and Playlists">
        <div className="modal-header">
          <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Search size={16} /> Search Videos &amp; Playlists
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <input
            type="search"
            className="text-input"
            autoFocus
            placeholder="Type playlist name, video filename, or folder path..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {results.playlists.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>PLAYLISTS</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {results.playlists.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="nav-item"
                    onClick={() => {
                      onSelectPlaylist(p.id);
                      onClose();
                    }}
                  >
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.media.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>MEDIA FILES</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 300, overflowY: 'auto' }}>
                {results.media.map((m) => (
                  <div key={m.id} className="media-row" style={{ cursor: 'pointer' }} onClick={() => { onPlayMedia(m); onClose(); }}>
                    <div className="media-info">
                      <div className="media-title">{m.fileName}</div>
                      <div className="media-meta">
                        <span>{formatDuration(m.durationSec)}</span>
                        <span>{m.filePath}</span>
                      </div>
                    </div>
                    <Play size={14} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {query.trim() && results.playlists.length === 0 && results.media.length === 0 && (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 16 }}>No matches found.</div>
          )}
        </div>
      </div>
    </div>
  );
};

/* 6. Media Properties Modal */
export const MediaPropertiesModal: React.FC<{
  media: MediaItem;
  onClose: () => void;
  onPlay: () => void;
  onReveal: () => void;
  onDelete?: () => void;
}> = ({ media, onClose, onPlay, onReveal, onDelete }) => {
  useEscapeKey(onClose);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window modal-window-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Media Properties">
        <div className="modal-header">
          <h2>Media Properties</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ fontSize: 12.5 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{media.fileName}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', wordBreak: 'break-all' }}>{media.filePath}</div>
          <div className="info-box">
            <div className="info-kv"><span className="info-kv-label">Duration</span><span>{formatDuration(media.durationSec)}</span></div>
            <div className="info-kv"><span className="info-kv-label">Size</span><span>{formatBytes(media.fileSize)}</span></div>
            <div className="info-kv"><span className="info-kv-label">Resolution</span><span>{media.width} × {media.height} ({formatResolutionTag(media.width, media.height) || 'SD'})</span></div>
            <div className="info-kv"><span className="info-kv-label">Frame Rate</span><span>{media.fps || '—'} FPS</span></div>
            <div className="info-kv"><span className="info-kv-label">Bitrate</span><span>{media.bitrate ? `${Math.round(media.bitrate / 1000)} kbps` : '—'}</span></div>
            <div className="info-kv"><span className="info-kv-label">Video Codec</span><span>{media.videoCodec.toUpperCase() || '—'}</span></div>
            <div className="info-kv"><span className="info-kv-label">Audio Codec</span><span>{media.audioCodec.toUpperCase() || '—'} ({media.audioTracks.length} track(s))</span></div>
            <div className="info-kv"><span className="info-kv-label">Subtitles</span><span>{media.subtitleTracks.length} embedded track(s)</span></div>
            <div className="info-kv"><span className="info-kv-label">Plays</span><span>{media.playCount} • Last: {formatDateTime(media.lastPlayedAt)}</span></div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            {onDelete && (
              <button type="button" className="btn btn-secondary btn-xs" style={{ color: '#ff5268' }} onClick={() => { onClose(); onDelete(); }}>
                <Trash2 size={12} /> Delete
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-xs" onClick={onReveal}>Open Folder</button>
            <button type="button" className="btn btn-primary btn-xs" onClick={() => { onPlay(); onClose(); }}>Play Now</button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 7. Delete Videos Modal (App Only vs Recycle Bin/Trash vs Permanent Disk Delete) */
export const DeleteMediaModal: React.FC<{
  mediaList: MediaItem[];
  sourceLabel: string;
  onChoose: (mode: DeleteMediaMode) => void;
  onCancel: () => void;
}> = ({ mediaList, sourceLabel, onChoose, onCancel }) => {
  const count = mediaList.length;
  const first = mediaList[0];
  useEscapeKey(onCancel);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-window modal-window-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Delete Media">
        <div className="modal-header">
          <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#ff4d67' }}>
            <Trash2 size={16} /> Delete {count > 1 ? `${count} Videos` : 'Video'}?
          </h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>
            {count === 1 && first ? first.fileName : `${count} selected videos from ${sourceLabel}`}
          </div>
          {count === 1 && first && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', wordBreak: 'break-all' }}>{first.filePath}</div>
          )}
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Choose whether to remove from ADB Video Player ({sourceLabel}) only, move file(s) to your OS Trash / Recycle Bin, or permanently delete from disk.
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 4 }}>
            <button type="button" className="btn btn-secondary" onClick={() => onChoose('library-only')}>
              Remove from {sourceLabel} Only (Keep Disk File)
            </button>
            <button type="button" className="btn btn-secondary" style={{ borderColor: 'rgba(245,158,11,0.55)', color: '#fbbf24' }} onClick={() => onChoose('trash')}>
              Move Video File(s) to Recycle Bin / Trash
            </button>
            <button type="button" className="btn btn-primary" style={{ background: '#b91c1c' }} onClick={() => onChoose('permanent')}>
              Delete Permanently from Disk
            </button>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 8. Reusable Confirmation Modal (replaces native window.confirm) */
export const ConfirmModal: React.FC<{
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ title, message, confirmLabel = 'Confirm', danger = true, onConfirm, onCancel }) => {
  useEscapeKey(onCancel);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-window modal-window-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h2 style={{ color: danger ? '#ff4d67' : undefined }}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ gap: 14 }}>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{message}</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
            <button
              type="button"
              className={danger ? 'btn btn-danger' : 'btn btn-primary'}
              onClick={onConfirm}
              autoFocus
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
