import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Clock,
  CopyCheck,
  Film,
  FolderOpen,
  FolderPlus,
  GripVertical,
  History,
  ListVideo,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shuffle,
  Trash2,
  Upload
} from 'lucide-react';
import {
  DuplicateGroup,
  ImportBatchState,
  ImportJobRecord,
  MediaItem,
  PlaylistEntry,
  SavedQueue
} from '../types/models';
import { formatBytes, formatDateTime, formatDuration, formatResolutionTag } from '../utils/formatters';
import { MediaThumb } from './MediaThumb';

type QueueNavTab = 'main-queue' | 'saved-queues' | 'current-playlist' | 'recent-added' | 'import-history' | 'failed-imports' | 'duplicates';

interface QueueImportScreenProps {
  leftWidth: number;
  rightWidth: number;
  onStartResize: (side: 'left' | 'right', startX: number) => void;
  mainQueue: MediaItem[];
  savedQueues: SavedQueue[];
  playlistEntries: PlaylistEntry[];
  allMedia: MediaItem[];
  importJobs: ImportJobRecord[];
  importState: ImportBatchState;
  duplicateGroups: DuplicateGroup[];
  activeMedia: MediaItem | null;
  onPlayMedia: (media: MediaItem) => void;
  onReorderQueue: (fromIdx: number, toIdx: number) => void;
  onRemoveFromQueue: (idx: number) => void;
  onClearQueue: () => void;
  onShuffleQueue: () => void;
  onDeduplicateQueue: () => void;
  onSaveQueueSnapshot: (name: string) => void;
  onLoadSavedQueue: (sq: SavedQueue) => void;
  onDeleteSavedQueue: (id: string) => void;
  onEnqueueMedia: (media: MediaItem) => void;
  onStartImportFiles: () => void;
  onStartImportFolder: () => void;
  onDropFiles: (files: FileList) => void;
  onPauseImport: () => void;
  onResumeImport: () => void;
  onCancelImport: () => void;
  onRetryFailedImport: () => void;
  onClearImportHistory: () => void;
  onScanBackgroundFolders: () => void;
  onDeleteMedia: (media: MediaItem, label: string) => void;
}

export const QueueImportScreen: React.FC<QueueImportScreenProps> = ({
  leftWidth,
  rightWidth,
  onStartResize,
  mainQueue,
  savedQueues,
  playlistEntries,
  allMedia,
  importJobs,
  importState,
  duplicateGroups,
  activeMedia,
  onPlayMedia,
  onReorderQueue,
  onRemoveFromQueue,
  onClearQueue,
  onShuffleQueue,
  onDeduplicateQueue,
  onSaveQueueSnapshot,
  onLoadSavedQueue,
  onDeleteSavedQueue,
  onEnqueueMedia,
  onStartImportFiles,
  onStartImportFolder,
  onDropFiles,
  onPauseImport,
  onResumeImport,
  onCancelImport,
  onRetryFailedImport,
  onClearImportHistory,
  onScanBackgroundFolders,
  onDeleteMedia
}) => {
  const [tab, setTab] = useState<QueueNavTab>('main-queue');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [queueNameInput, setQueueNameInput] = useState('');

  const failedJobs = useMemo(
    () => importJobs.filter((j) => j.status === 'failed' || j.errorMessage),
    [importJobs]
  );

  const recentlyAdded = useMemo(
    () => [...allMedia].sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime()).slice(0, 50),
    [allMedia]
  );

  const totalQueueSec = useMemo(() => mainQueue.reduce((acc, m) => acc + m.durationSec, 0), [mainQueue]);
  const pct = importState.total > 0 ? Math.round((importState.processed / importState.total) * 100) : 0;

  return (
    <>
      {/* Left Rail */}
      <aside className="gaming-panel" style={{ width: leftWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div className="section-cap">
            <span>Queue &amp; Import Manager</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {(
              [
                ['main-queue', 'Main Queue', <ListVideo size={14} />, mainQueue.length],
                ['saved-queues', 'Saved Queues', <Bookmark size={14} />, savedQueues.length],
                ['current-playlist', 'Current Playlist', <Film size={14} />, playlistEntries.length],
                ['recent-added', 'Recently Added', <Clock size={14} />, recentlyAdded.length],
                ['import-history', 'Import History', <History size={14} />, importJobs.length],
                ['failed-imports', 'Failed Imports', <AlertTriangle size={14} />, importState.failedItems.length + failedJobs.length],
                ['duplicates', 'Duplicate Detection', <CopyCheck size={14} />, duplicateGroups.length]
              ] as Array<[QueueNavTab, string, React.ReactNode, number]>
            ).map(([id, label, icon, count]) => (
              <button key={id} type="button" className={`nav-item ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {icon} {label}
                </span>
                <span className="count-pill">{count}</span>
              </button>
            ))}
          </div>

          <div className="info-box" style={{ marginTop: 'auto', borderColor: 'var(--border-crimson)' }}>
            <div className="info-box-header">Background Scanner</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Scan watched folders in the background for new videos and missing files.
            </div>
            <button type="button" className="btn btn-primary btn-xs" onClick={onScanBackgroundFolders}>
              <RefreshCw size={12} /> Scan Background Folders
            </button>
          </div>
        </div>
      </aside>

      <div className="resizer" onMouseDown={(e) => onStartResize('left', e.clientX)} />

      {/* Center Queue + Import Progress + Dropzone */}
      <section className="gaming-panel" style={{ flex: 1, minWidth: 420 }}>
        <div className="panel-scroll">
          {/* Drag-and-Drop Multi-File & Folder Importer */}
          <div
            className={`import-dropzone ${dropActive ? 'dragging' : ''}`}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setDropActive(true);
              }
            }}
            onDragLeave={() => setDropActive(false)}
            onDrop={(e) => {
              setDropActive(false);
              if (e.dataTransfer.files?.length) {
                e.preventDefault();
                onDropFiles(e.dataTransfer.files);
              }
            }}
          >
            <div>
              <strong style={{ fontSize: 13.5 }}>Drag &amp; Drop Videos or Folders Here</strong>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Batch-imports files, extracts metadata/thumbnails, detects duplicates, and queues playback without UI freeze.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary btn-xs" onClick={onStartImportFiles}>
                <Plus size={12} /> Import Files
              </button>
              <button type="button" className="btn btn-secondary btn-xs" onClick={onStartImportFolder}>
                <FolderPlus size={12} /> Import Folder
              </button>
            </div>
          </div>

          {/* Live Import Progress & Pause/Resume/Cancel/Retry Controls */}
          {importState.status !== 'idle' && (
            <div className="info-box" style={{ borderColor: 'var(--border-crimson)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 12.5 }}>
                    Import Job ({importState.status.toUpperCase()}): {importState.sourceLabel}
                  </strong>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {importState.processed} / {importState.total} processed • {importState.importedCount} imported • {importState.failedCount} failed
                    {importState.currentFile ? ` • ${importState.currentFile}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 5 }}>
                  {importState.status === 'running' && (
                    <button type="button" className="btn btn-secondary btn-xs" onClick={onPauseImport}>
                      <Pause size={12} /> Pause
                    </button>
                  )}
                  {importState.status === 'paused' && (
                    <button type="button" className="btn btn-primary btn-xs" onClick={onResumeImport}>
                      <Play size={12} /> Resume
                    </button>
                  )}
                  {(importState.status === 'running' || importState.status === 'paused') && (
                    <button type="button" className="btn btn-secondary btn-xs" onClick={onCancelImport}>
                      Cancel
                    </button>
                  )}
                  {importState.failedItems.length > 0 && importState.status !== 'running' && (
                    <button type="button" className="btn btn-primary btn-xs" onClick={onRetryFailedImport}>
                      <RotateCcw size={12} /> Retry Failed ({importState.failedItems.length})
                    </button>
                  )}
                </div>
              </div>
              <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent-bright)', transition: 'width 0.15s ease' }} />
              </div>
            </div>
          )}

          {/* Tab Views */}
          {tab === 'main-queue' && (
            <div className="info-box" style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 13 }}>Main Playback Queue ({mainQueue.length})</strong>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button type="button" className="btn btn-secondary btn-xs" onClick={onShuffleQueue} disabled={mainQueue.length < 2}>
                    <Shuffle size={12} /> Shuffle
                  </button>
                  <button type="button" className="btn btn-secondary btn-xs" onClick={onDeduplicateQueue} disabled={mainQueue.length < 2}>
                    <CopyCheck size={12} /> Deduplicate
                  </button>
                  <button type="button" className="btn btn-secondary btn-xs" onClick={onClearQueue} disabled={mainQueue.length === 0}>
                    <Trash2 size={12} /> Clear Queue
                  </button>
                </div>
              </div>

              {mainQueue.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
                  Main Queue is empty. Import files above or enqueue videos from Current Playlist / Recently Added.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {mainQueue.map((item, idx) => (
                    <div
                      key={`${item.id}_${idx}`}
                      className={`setting-row-inline ${activeMedia?.id === item.id ? 'active-row' : ''}`}
                      style={{
                        padding: '7px 10px',
                        borderRadius: 8,
                        background: activeMedia?.id === item.id ? 'var(--accent-soft)' : 'var(--bg-input)',
                        border: '1px solid var(--border-subtle)'
                      }}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIdx !== null && dragIdx !== idx) onReorderQueue(dragIdx, idx);
                        setDragIdx(null);
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
                        <GripVertical size={14} style={{ color: 'var(--text-muted)', cursor: 'grab', flexShrink: 0 }} />
                        <div style={{ width: 64, height: 36, borderRadius: 5, overflow: 'hidden', background: '#040406', flexShrink: 0, display: 'grid', placeItems: 'center' }}>
                          <MediaThumb src={item.thumbnailPath} iconSize={14} />
                        </div>
                        <div style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => onPlayMedia(item)}>
                          <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {item.fileName}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {formatDuration(item.durationSec)} • {formatResolutionTag(item.width, item.height) || 'SD'} • {formatBytes(item.fileSize)}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button type="button" className="btn btn-primary btn-xs" onClick={() => onPlayMedia(item)}>
                          <Play size={11} /> Play
                        </button>
                        <button type="button" className="icon-btn" onClick={() => onRemoveFromQueue(idx)} title="Remove from queue">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'saved-queues' && (
            <div className="info-box">
              <div className="info-box-header">Saved Queues ({savedQueues.length})</div>
              <form
                style={{ display: 'flex', gap: 8 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (queueNameInput.trim()) {
                    onSaveQueueSnapshot(queueNameInput.trim());
                    setQueueNameInput('');
                  }
                }}
              >
                <input
                  type="text"
                  className="text-input"
                  placeholder="Save current Main Queue as..."
                  value={queueNameInput}
                  onChange={(e) => setQueueNameInput(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-xs" disabled={mainQueue.length === 0}>
                  <Save size={12} /> Save Queue
                </button>
              </form>
              {savedQueues.length === 0 ? (
                <div style={{ padding: 20, color: 'var(--text-muted)' }}>No saved queues yet.</div>
              ) : (
                savedQueues.map((sq) => (
                  <div key={sq.id} className="setting-row-inline" style={{ padding: '8px 10px', background: 'var(--bg-input)', borderRadius: 8 }}>
                    <div>
                      <strong>{sq.name}</strong>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {sq.mediaIds.length} videos • {formatDateTime(sq.createdAt)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-primary btn-xs" onClick={() => onLoadSavedQueue(sq)}>
                        Load Queue
                      </button>
                      <button type="button" className="icon-btn" onClick={() => onDeleteSavedQueue(sq.id)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'current-playlist' && (
            <div className="info-box">
              <div className="info-box-header">Current Playlist Items ({playlistEntries.length})</div>
              {playlistEntries.map((entry) => (
                <div key={entry.id} className="setting-row-inline" style={{ padding: '6px 8px', background: 'var(--bg-input)', borderRadius: 7 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{entry.media.fileName}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatDuration(entry.media.durationSec)} • {formatBytes(entry.media.fileSize)}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button type="button" className="btn btn-secondary btn-xs" onClick={() => onEnqueueMedia(entry.media)}>
                      + Enqueue
                    </button>
                    <button type="button" className="btn btn-primary btn-xs" onClick={() => onPlayMedia(entry.media)}>
                      Play
                    </button>
                    <button type="button" className="icon-btn" style={{ color: '#ff5268' }} onClick={() => onDeleteMedia(entry.media, 'Playlist')} title="Delete video">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'recent-added' && (
            <div className="info-box">
              <div className="info-box-header">Recently Added Videos ({recentlyAdded.length})</div>
              {recentlyAdded.map((m) => (
                <div key={m.id} className="setting-row-inline" style={{ padding: '6px 8px', background: 'var(--bg-input)', borderRadius: 7 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{m.fileName}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatDateTime(m.addedAt)} • {formatBytes(m.fileSize)}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button type="button" className="btn btn-secondary btn-xs" onClick={() => onEnqueueMedia(m)}>+ Enqueue</button>
                    <button type="button" className="btn btn-primary btn-xs" onClick={() => onPlayMedia(m)}>Play</button>
                    <button type="button" className="icon-btn" style={{ color: '#ff5268' }} onClick={() => onDeleteMedia(m, 'Recently Added')} title="Delete video">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'import-history' && (
            <div className="info-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>Import History ({importJobs.length})</strong>
                <button type="button" className="btn btn-secondary btn-xs" onClick={onClearImportHistory}>
                  Clear History
                </button>
              </div>
              {importJobs.length === 0 ? (
                <div style={{ padding: 20, color: 'var(--text-muted)' }}>No import history logged yet.</div>
              ) : (
                importJobs.map((job) => (
                  <div key={job.id} className="setting-row-inline" style={{ padding: '8px 10px', background: 'var(--bg-input)', borderRadius: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{job.sourcePath}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {job.jobType.toUpperCase()} • {job.importedFiles}/{job.totalFiles} imported • {formatDateTime(job.createdAt)}
                      </div>
                      {job.errorMessage && <div style={{ fontSize: 11, color: 'var(--danger)' }}>{job.errorMessage}</div>}
                    </div>
                    <span className="res-chip" style={{ color: job.status === 'completed' ? 'var(--success)' : 'var(--danger)' }}>
                      {job.status.toUpperCase()}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'failed-imports' && (
            <div className="info-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>Failed Imports</strong>
                {importState.failedItems.length > 0 && (
                  <button type="button" className="btn btn-primary btn-xs" onClick={onRetryFailedImport}>
                    <RotateCcw size={12} /> Retry All
                  </button>
                )}
              </div>
              {importState.failedItems.length === 0 && failedJobs.length === 0 ? (
                <div style={{ padding: 20, color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircle2 size={16} /> No failed imports.
                </div>
              ) : (
                <>
                  {importState.failedItems.map((fi) => (
                    <div key={fi.path} className="setting-row-inline" style={{ padding: '8px 10px', background: 'var(--bg-input)', borderRadius: 8 }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{fi.path}</div>
                        <div style={{ fontSize: 11, color: 'var(--danger)' }}>{fi.reason}</div>
                      </div>
                      <button type="button" className="btn btn-primary btn-xs" onClick={onRetryFailedImport}>Retry</button>
                    </div>
                  ))}
                  {failedJobs.map((j) => (
                    <div key={j.id} className="setting-row-inline" style={{ padding: '8px 10px', background: 'var(--bg-input)', borderRadius: 8 }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{j.sourcePath}</div>
                        <div style={{ fontSize: 11, color: 'var(--danger)' }}>{j.errorMessage || 'Import failed'}</div>
                      </div>
                      <span className="res-chip">{j.status}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {tab === 'duplicates' && (
            <div className="info-box">
              <div className="info-box-header">Duplicate Detection ({duplicateGroups.length} groups)</div>
              {duplicateGroups.length === 0 ? (
                <div style={{ padding: 20, color: 'var(--text-muted)' }}>No duplicate files detected across your library.</div>
              ) : (
                duplicateGroups.map((g) => (
                  <div key={g.key} style={{ border: '1px solid var(--border-strong)', borderRadius: 8, padding: 8 }}>
                    <div style={{ fontSize: 11.5, color: 'var(--warning)', fontWeight: 700 }}>{g.reason}</div>
                    {g.items.map((item) => (
                      <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, marginTop: 4 }}>
                        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.filePath}</span>
                        <button type="button" className="icon-btn" style={{ color: '#ff5268' }} onClick={() => onDeleteMedia(item, 'Duplicate Detection')} title="Delete duplicate">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </section>

      <div className="resizer" onMouseDown={(e) => onStartResize('right', e.clientX)} />

      {/* Right Queue Summary & Quick Actions */}
      <aside className="gaming-panel" style={{ width: rightWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div className="info-box">
            <div className="info-box-header">Queue Statistics</div>
            <div className="stat-grid-2x2">
              <div className="stat-tile stat-blue">
                <strong>{mainQueue.length}</strong>
                <span>In Queue</span>
              </div>
              <div className="stat-tile stat-purple">
                <strong>{formatDuration(totalQueueSec)}</strong>
                <span>Queue Runtime</span>
              </div>
              <div className="stat-tile stat-green">
                <strong>{savedQueues.length}</strong>
                <span>Saved Queues</span>
              </div>
              <div className="stat-tile stat-amber">
                <strong>{importState.failedItems.length + failedJobs.length}</strong>
                <span>Failed Items</span>
              </div>
            </div>
          </div>

          <div className="info-box">
            <div className="info-box-header">Up Next</div>
            {mainQueue[0] ? (
              <>
                <div className="inspector-preview" style={{ maxHeight: 112 }}>
                  <MediaThumb src={mainQueue[0].thumbnailPath} iconSize={24} lazy={false} />
                </div>
                <div style={{ fontWeight: 700, fontSize: 12.5 }}>{mainQueue[0].fileName}</div>
                <button type="button" className="btn btn-primary btn-xs" onClick={() => onPlayMedia(mainQueue[0])}>
                  <Play size={12} /> Play Next Now
                </button>
              </>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No upcoming item queued.</div>
            )}
          </div>

          <div className="info-box">
            <div className="info-box-header">Import Controls</div>
            <button type="button" className="btn btn-secondary btn-xs" onClick={onStartImportFiles}>
              <Upload size={12} /> Import Video Files
            </button>
            <button type="button" className="btn btn-secondary btn-xs" onClick={onStartImportFolder}>
              <FolderOpen size={12} /> Import Folder Recursively
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
