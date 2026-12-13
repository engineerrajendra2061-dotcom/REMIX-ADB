import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  DatabaseBackup,
  Edit2,
  FileUp,
  Flame,
  Folder,
  FolderOpen,
  FolderPlus,
  Heart,
  History,
  Info,
  LayoutGrid,
  List,
  ListMusic,
  ListPlus,
  Play,
  Plus,
  Save,
  Scissors,
  Shuffle,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react';
import { MediaItem, Playlist, PlaylistEntry, PlaylistFolder } from '../types/models';
import { formatBytes, formatDateTime, formatDuration, formatResolutionTag } from '../utils/formatters';
import { MediaThumb } from './MediaThumb';

type SmartMode = null | 'all-playlists' | 'favorites' | 'history' | 'recent-added' | 'most-played' | 'recently-played' | 'top-rated' | 'random';

interface PlaylistManagerScreenProps {
  leftWidth: number;
  rightWidth: number;
  onStartResize: (side: 'left' | 'right', startX: number) => void;
  playlists: Playlist[];
  playlistCounts: Record<string, number>;
  activePlaylistId: string | null;
  activeFolderId: string | null;
  folders: PlaylistFolder[];
  entries: PlaylistEntry[];
  allMedia: MediaItem[];
  historyMediaIds: string[];
  activeMedia: MediaItem | null;
  onSelectPlaylist: (id: string) => void;
  onSelectFolder: (folderId: string | null) => void;
  onCreatePlaylist: () => void;
  onRenamePlaylist: (pl: Playlist) => void;
  onDeletePlaylist: (pl: Playlist) => void;
  onClearPlaylist: (playlistId: string) => void;
  onCreateFolder: (parentFolderId: string | null) => void;
  onRenameFolder: (folder: PlaylistFolder) => void;
  onDeleteFolder: (folder: PlaylistFolder) => void;
  onImportFiles: () => void;
  onImportFolder: () => void;
  onImportPlaylistFile: () => void;
  onExportPlaylist: (playlistId: string, format: 'json' | 'm3u') => void;
  onBackupDatabase: () => void;
  onPlayMedia: (media: MediaItem, entryId?: string) => void;
  onReorderEntries: (orderedEntryIds: string[]) => void;
  onRemoveEntries: (entryIds: string[]) => void;
  onRequestDeleteMedia: (mediaList: MediaItem[], entryIds: string[], label: string) => void;
  onOpenMoveCopy: (entry: PlaylistEntry, mode: 'move' | 'copy') => void;
  onDropEntryToTarget: (entryId: string, targetPlaylistId: string, targetFolderId: string | null) => void;
  onAddMediaToQueue: (media: MediaItem) => void;
  onToggleFavorite: (mediaId: string) => void;
  onRevealInExplorer: (filePath: string) => void;
  onInspectProperties: (media: MediaItem) => void;
}

export const PlaylistManagerScreen: React.FC<PlaylistManagerScreenProps> = ({
  leftWidth,
  rightWidth,
  onStartResize,
  playlists,
  playlistCounts,
  activePlaylistId,
  activeFolderId,
  folders,
  entries,
  allMedia,
  historyMediaIds,
  activeMedia,
  onSelectPlaylist,
  onSelectFolder,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onClearPlaylist,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onImportFiles,
  onImportFolder,
  onImportPlaylistFile,
  onExportPlaylist,
  onBackupDatabase,
  onPlayMedia,
  onReorderEntries,
  onRemoveEntries,
  onRequestDeleteMedia,
  onOpenMoveCopy,
  onDropEntryToTarget,
  onAddMediaToQueue,
  onToggleFavorite,
  onRevealInExplorer,
  onInspectProperties
}) => {
  const [smartMode, setSmartMode] = useState<SmartMode>(null);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [selectedEntryIds, setSelectedEntryIds] = useState<Record<string, boolean>>({});
  const [focusedEntryId, setFocusedEntryId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'custom' | 'title' | 'duration' | 'size' | 'added'>('custom');
  const [viewType, setViewType] = useState<'table' | 'grid'>('table');
  const [draggedEntryId, setDraggedEntryId] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [rowLimit, setRowLimit] = useState(150);

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) || playlists[0] || null,
    [playlists, activePlaylistId]
  );

  // Filtered entries (playlist/folder OR smart playlist mode)
  const displayRows = useMemo((): Array<{ entryId?: string; media: MediaItem; addedAt: string }> => {
    if (smartMode) {
      let items: MediaItem[] = [];
      if (smartMode === 'favorites' || smartMode === 'top-rated') {
        items = allMedia.filter((m) => m.isFavorite);
      } else if (smartMode === 'most-played') {
        items = [...allMedia].filter((m) => m.playCount > 0).sort((a, b) => b.playCount - a.playCount);
      } else if (smartMode === 'recently-played' || smartMode === 'history') {
        const idxMap = new Map<string, number>();
        historyMediaIds.forEach((id, i) => {
          if (!idxMap.has(id)) idxMap.set(id, i);
        });
        items = allMedia.filter((m) => idxMap.has(m.id)).sort((a, b) => (idxMap.get(a.id) ?? 0) - (idxMap.get(b.id) ?? 0));
      } else if (smartMode === 'recent-added') {
        items = [...allMedia].sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());
      } else if (smartMode === 'random') {
        items = [...allMedia].sort((a, b) => a.fileName.length - b.fileName.length + (a.fileSize % 7) - (b.fileSize % 7));
      } else {
        items = [...allMedia];
      }
      return items.map((m) => ({ media: m, addedAt: m.addedAt }));
    }

    const base = activeFolderId ? entries.filter((e) => e.folderId === activeFolderId) : entries;
    const rows = base.map((e) => ({ entryId: e.id, media: e.media, addedAt: e.addedAt }));
    if (sortBy === 'title') rows.sort((a, b) => a.media.fileName.localeCompare(b.media.fileName));
    else if (sortBy === 'duration') rows.sort((a, b) => b.media.durationSec - a.media.durationSec);
    else if (sortBy === 'size') rows.sort((a, b) => b.media.fileSize - a.media.fileSize);
    else if (sortBy === 'added') rows.sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());
    return rows;
  }, [smartMode, allMedia, historyMediaIds, entries, activeFolderId, sortBy]);

  const selectedIdsList = useMemo(
    () => Object.keys(selectedEntryIds).filter((id) => selectedEntryIds[id]),
    [selectedEntryIds]
  );

  const selectedStats = useMemo(() => {
    const selectedSet = new Set(selectedIdsList);
    const matching = displayRows.filter((r) => selectedSet.has(r.entryId || r.media.id));
    return {
      count: matching.length,
      bytes: matching.reduce((acc, r) => acc + r.media.fileSize, 0)
    };
  }, [displayRows, selectedIdsList]);

  const totalBytes = useMemo(() => displayRows.reduce((acc, r) => acc + r.media.fileSize, 0), [displayRows]);

  const previewItem = useMemo(() => {
    const byFocus = displayRows.find((r) => (r.entryId || r.media.id) === focusedEntryId)?.media;
    return byFocus || activeMedia || displayRows[0]?.media || null;
  }, [displayRows, focusedEntryId, activeMedia]);

  const renderFolderTree = (parentId: string | null, depth: number): React.ReactNode => {
    const branch = folders.filter((f) => f.parentFolderId === parentId);
    if (!branch.length) return null;

    return branch.map((f) => {
      const hasChildren = folders.some((c) => c.parentFolderId === f.id);
      const expanded = expandedFolders[f.id] ?? true;
      const isActive = !smartMode && activeFolderId === f.id;
      const count = entries.filter((e) => e.folderId === f.id).length;
      const key = `folder:${f.id}`;

      return (
        <div key={f.id}>
          <div
            className={`nav-item ${isActive ? 'active' : ''} ${dropKey === key ? 'drop-target' : ''}`}
            style={{ paddingLeft: 8 + depth * 12, paddingTop: 5, paddingBottom: 5 }}
            onDragOver={(e) => {
              e.preventDefault();
              setDropKey(key);
            }}
            onDragLeave={() => setDropKey(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDropKey(null);
              const eid = e.dataTransfer.getData('application/x-adb-entry-id');
              if (eid) onDropEntryToTarget(eid, f.playlistId, f.id);
            }}
          >
            <div
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1, cursor: 'pointer' }}
              onClick={() => {
                setSmartMode(null);
                onSelectFolder(f.id);
              }}
            >
              {hasChildren ? (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 16, height: 16 }}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setExpandedFolders((p) => ({ ...p, [f.id]: !expanded }));
                  }}
                >
                  {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                </button>
              ) : (
                <span style={{ width: 16 }} />
              )}
              <Folder size={13} style={{ color: '#f59e0b', flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>{f.name}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <span className="count-pill" style={{ fontSize: 10 }}>{count}</span>
              <button type="button" className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => onCreateFolder(f.id)} title="Add nested subfolder" aria-label={`Add subfolder inside ${f.name}`}>
                <FolderPlus size={11} />
              </button>
              <button type="button" className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => onRenameFolder(f)} title="Rename folder" aria-label={`Rename folder ${f.name}`}>
                <Edit2 size={10} />
              </button>
              <button type="button" className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => onDeleteFolder(f)} title="Remove folder" aria-label={`Remove folder ${f.name}`}>
                <Trash2 size={10} />
              </button>
            </div>
          </div>
          {hasChildren && expanded && renderFolderTree(f.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <>
      {/* Left Navigation + Nested Playlist Folders */}
      <aside className="gaming-panel" style={{ width: leftWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div>
            <div className="section-cap">
              <span>Playlists</span>
              <button type="button" className="btn btn-primary btn-xs" onClick={onCreatePlaylist}>
                <Plus size={11} /> New
              </button>
            </div>
            {(
              [
                ['all-playlists', 'All Library Media', <ListMusic size={14} />, allMedia.length],
                ['favorites', 'Favorites', <Heart size={14} />, allMedia.filter((m) => m.isFavorite).length],
                ['history', 'Watch History', <History size={14} />, new Set(historyMediaIds).size],
                ['recent-added', 'Recent Added', <Clock size={14} />, allMedia.length]
              ] as Array<[SmartMode, string, React.ReactNode, number]>
            ).map(([mode, label, icon, count]) => (
              <button
                key={String(mode)}
                type="button"
                className={`nav-item ${smartMode === mode ? 'active' : ''}`}
                onClick={() => setSmartMode(mode)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  {icon} {label}
                </span>
                <span className="count-pill">{count}</span>
              </button>
            ))}
          </div>

          <div>
            <div className="section-cap">
              <span>My Playlists</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {playlists.map((pl) => {
                const active = !smartMode && activePlaylist?.id === pl.id && activeFolderId === null;
                const key = `pl:${pl.id}`;
                return (
                  <div
                    key={pl.id}
                    className={`nav-item ${active ? 'active' : ''} ${dropKey === key ? 'drop-target' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropKey(key);
                    }}
                    onDragLeave={() => setDropKey(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDropKey(null);
                      const eid = e.dataTransfer.getData('application/x-adb-entry-id');
                      if (eid) onDropEntryToTarget(eid, pl.id, null);
                    }}
                  >
                    <button
                      type="button"
                      style={{
                        background: 'none',
                        border: 0,
                        color: 'inherit',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                        minWidth: 0,
                        flex: 1,
                        padding: 0,
                        textAlign: 'left'
                      }}
                      onClick={() => {
                        setSmartMode(null);
                        onSelectPlaylist(pl.id);
                        onSelectFolder(null);
                      }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: pl.color, flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pl.name}</span>
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <span className="count-pill">{playlistCounts[pl.id] ?? 0}</span>
                      <button type="button" className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => onRenamePlaylist(pl)} title={`Rename ${pl.name}`} aria-label={`Rename playlist ${pl.name}`}>
                        <Edit2 size={10} />
                      </button>
                      <button type="button" className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => onDeletePlaylist(pl)} title={`Delete ${pl.name}`} aria-label={`Delete playlist ${pl.name}`}>
                        <Trash2 size={10} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {activePlaylist && (
            <div>
              <div className="section-cap">
                <span>Playlist Folders</span>
                <button type="button" className="btn btn-primary btn-xs" onClick={() => onCreateFolder(null)}>
                  + New Folder
                </button>
              </div>
              {folders.length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: '2px 4px' }}>
                  No subfolders in {activePlaylist.name}.
                </div>
              ) : (
                renderFolderTree(null, 0)
              )}
            </div>
          )}

          <div>
            <div className="section-cap">
              <span>Smart Playlists</span>
            </div>
            {(
              [
                ['most-played', 'Most Played', <Flame size={13} />],
                ['recently-played', 'Recently Played', <Clock size={13} />],
                ['top-rated', 'Top Rated (Favorites)', <Sparkles size={13} />],
                ['random', 'Random Videos', <Shuffle size={13} />]
              ] as Array<[SmartMode, string, React.ReactNode]>
            ).map(([mode, label, icon]) => (
              <button
                key={String(mode)}
                type="button"
                className={`nav-item ${smartMode === mode ? 'active' : ''}`}
                onClick={() => setSmartMode(mode)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  {icon} {label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </aside>

      <div className="resizer" onMouseDown={(e) => onStartResize('left', e.clientX)} />

      {/* Center Table & Toolbar */}
      <section className="gaming-panel" style={{ flex: 1, minWidth: 400 }}>
        <div className="library-toolbar">
          <button type="button" className="btn btn-primary btn-xs" onClick={onImportFiles} disabled={Boolean(smartMode)}>
            <Plus size={13} /> Add Videos
          </button>
          <button type="button" className="btn btn-secondary btn-xs" onClick={onImportFolder} disabled={Boolean(smartMode)}>
            <FolderPlus size={13} /> Add Folder
          </button>
          <button type="button" className="btn btn-secondary btn-xs" onClick={onImportPlaylistFile}>
            <FileUp size={13} /> Import
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={Boolean(smartMode) || selectedIdsList.length === 0}
            onClick={() => {
              onRemoveEntries(selectedIdsList);
              setSelectedEntryIds({});
            }}
          >
            <Scissors size={13} /> Remove ({selectedIdsList.length})
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={Boolean(smartMode) || !activePlaylist || entries.length === 0}
            onClick={() => activePlaylist && onClearPlaylist(activePlaylist.id)}
          >
            <Trash2 size={13} /> Clear
          </button>
          <select className="compact-select" value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
            <option value="custom">Sort: Custom Order</option>
            <option value="title">Sort: Title</option>
            <option value="duration">Sort: Duration</option>
            <option value="size">Sort: Size</option>
            <option value="added">Sort: Date Added</option>
          </select>

          <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
            <button type="button" className={`icon-btn ${viewType === 'grid' ? 'active' : ''}`} onClick={() => setViewType('grid')} title="Grid View" aria-label="Grid View">
              <LayoutGrid size={14} />
            </button>
            <button type="button" className={`icon-btn ${viewType === 'table' ? 'active' : ''}`} onClick={() => setViewType('table')} title="Table View" aria-label="Table View">
              <List size={14} />
            </button>
          </div>
        </div>

        {viewType === 'table' ? (
          <div
            className="playlist-table-wrap"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollTop + el.clientHeight >= el.scrollHeight - 200 && rowLimit < displayRows.length) {
                setRowLimit((n) => n + 150);
              }
            }}
          >
            <table className="playlist-table">
              <thead>
                <tr>
                  <th style={{ width: 28 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all entries"
                      checked={displayRows.length > 0 && selectedIdsList.length === displayRows.length}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const map: Record<string, boolean> = {};
                        if (checked) {
                          displayRows.forEach((r) => {
                            if (r.entryId) map[r.entryId] = true;
                          });
                        }
                        setSelectedEntryIds(map);
                      }}
                    />
                  </th>
                  <th style={{ width: 32 }}>#</th>
                  <th style={{ width: 76 }}>Thumbnail</th>
                  <th>Title</th>
                  <th>Duration</th>
                  <th>Resolution</th>
                  <th>Size</th>
                  <th>Added On</th>
                  <th style={{ width: 78 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {displayRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                      No videos in this playlist/folder. Click "+ Add Videos" or "Add Folder" above!
                    </td>
                  </tr>
                ) : (
                  displayRows.slice(0, rowLimit).map((row, idx) => {
                    const rowKey = row.entryId || row.media.id;
                    const resTag = formatResolutionTag(row.media.width, row.media.height) || 'SD';
                    const isFocused = focusedEntryId === rowKey || activeMedia?.id === row.media.id;
                    const entryObj = row.entryId ? entries.find((e) => e.id === row.entryId) : undefined;

                    return (
                      <tr
                        key={rowKey}
                        className={isFocused ? 'active-row' : ''}
                        draggable={Boolean(row.entryId && sortBy === 'custom' && !smartMode)}
                        onDragStart={(e) => {
                          if (!row.entryId) return;
                          setDraggedEntryId(row.entryId);
                          e.dataTransfer.setData('application/x-adb-entry-id', row.entryId);
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (!draggedEntryId || !row.entryId || draggedEntryId === row.entryId) return;
                          const ids = entries.map((e) => e.id);
                          const from = ids.indexOf(draggedEntryId);
                          const to = ids.indexOf(row.entryId);
                          if (from !== -1 && to !== -1) {
                            ids.splice(from, 1);
                            ids.splice(to, 0, draggedEntryId);
                            onReorderEntries(ids);
                          }
                          setDraggedEntryId(null);
                        }}
                        onClick={() => setFocusedEntryId(rowKey)}
                        onDoubleClick={() => onPlayMedia(row.media, row.entryId)}
                      >
                        <td onClick={(e) => e.stopPropagation()}>
                          {row.entryId && (
                            <input
                              type="checkbox"
                              checked={Boolean(selectedEntryIds[row.entryId])}
                              onChange={(e) =>
                                setSelectedEntryIds((prev) => ({ ...prev, [row.entryId!]: e.target.checked }))
                              }
                            />
                          )}
                        </td>
                        <td>{idx + 1}</td>
                        <td>
                          <div style={{ width: 62, height: 35, borderRadius: 4, overflow: 'hidden', background: '#050507', display: 'grid', placeItems: 'center' }}>
                            <MediaThumb src={row.media.thumbnailPath} iconSize={14} />
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontWeight: 600 }}>{row.media.fileName}</span>
                            <span className={`res-chip ${resTag === '4K' || resTag === '8K' ? 'uhd' : 'hd'}`}>{resTag}</span>
                          </div>
                        </td>
                        <td style={{ fontFamily: 'Cascadia Code, Consolas, monospace' }}>{formatDuration(row.media.durationSec)}</td>
                        <td>{row.media.width ? `${row.media.width}×${row.media.height}` : resTag}</td>
                        <td>{formatBytes(row.media.fileSize)}</td>
                        <td>{formatDateTime(row.addedAt)}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          {entryObj && (
                            <div style={{ display: 'flex', gap: 2 }}>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="Move to playlist / folder"
                                onClick={() => onOpenMoveCopy(entryObj, 'move')}
                              >
                                <ArrowRightLeft size={12} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="Copy to playlist / folder"
                                onClick={() => onOpenMoveCopy(entryObj, 'copy')}
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 22, height: 22, color: '#ff5268' }}
                                title="Delete (from playlist or disk)"
                                onClick={() => onRequestDeleteMedia([row.media], [entryObj.id], 'Playlist')}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="media-card-grid">
            {displayRows.slice(0, rowLimit).map((row) => (
              <div
                key={row.entryId || row.media.id}
                className={`media-grid-card ${focusedEntryId === (row.entryId || row.media.id) ? 'selected' : ''}`}
                onClick={() => setFocusedEntryId(row.entryId || row.media.id)}
                onDoubleClick={() => onPlayMedia(row.media, row.entryId)}
              >
                <div className="card-thumb-box">
                  <MediaThumb src={row.media.thumbnailPath} iconSize={22} />
                  <span className="card-dur-pill">{formatDuration(row.media.durationSec)}</span>
                </div>
                <div className="card-meta-body">
                  <div className="card-title">{row.media.fileName}</div>
                  <div className="card-sub-row">
                    <span>{formatBytes(row.media.fileSize)}</span>
                    <span className="res-chip hd">{formatResolutionTag(row.media.width, row.media.height) || 'HD'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="table-footer">
          <span>
            Selected: {selectedStats.count} item(s) ({formatBytes(selectedStats.bytes)})
          </span>
          <span>
            Total: {displayRows.length} Videos | Size: {formatBytes(totalBytes)}
          </span>
        </div>
      </section>

      <div className="resizer" onMouseDown={(e) => onStartResize('right', e.clientX)} />

      {/* Right Now Playing Preview + Quick Actions + Playlist Tools */}
      <aside className="gaming-panel" style={{ width: rightWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div className="section-cap" style={{ paddingBottom: 0 }}>
            <span>Now Playing Preview</span>
          </div>
          <div className="inspector-preview">
            <MediaThumb src={previewItem?.thumbnailPath} iconSize={28} lazy={false} />
          </div>
          {previewItem && (
            <div className="info-box">
              <div style={{ fontWeight: 700, fontSize: 13 }}>{previewItem.fileName}</div>
              <div className="info-kv">
                <span className="info-kv-label">Duration</span>
                <span className="info-kv-val">{formatDuration(previewItem.durationSec)}</span>
              </div>
              <div className="info-kv">
                <span className="info-kv-label">Resolution</span>
                <span className="info-kv-val">
                  {previewItem.width ? `${previewItem.width} × ${previewItem.height}` : '—'}
                </span>
              </div>
              <div className="info-kv">
                <span className="info-kv-label">Size</span>
                <span className="info-kv-val">{formatBytes(previewItem.fileSize)}</span>
              </div>
            </div>
          )}

          <div className="info-box">
            <div className="info-box-header">
              <Play size={13} /> Quick Actions
            </div>
            <div className="quick-actions-grid">
              <button
                type="button"
                className="quick-tile-btn primary"
                disabled={!previewItem}
                onClick={() => previewItem && onPlayMedia(previewItem)}
              >
                <Play size={15} fill="currentColor" /> Play
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!previewItem}
                onClick={() => previewItem && onAddMediaToQueue(previewItem)}
              >
                <ListPlus size={15} /> Add to Queue
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!previewItem}
                onClick={() => previewItem && onToggleFavorite(previewItem.id)}
              >
                <Heart size={15} fill={previewItem?.isFavorite ? 'var(--accent-bright)' : 'none'} />
                Favorites
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!previewItem}
                onClick={() => previewItem && onRevealInExplorer(previewItem.filePath)}
              >
                <FolderOpen size={15} /> Open Folder
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!previewItem}
                onClick={() => previewItem && onInspectProperties(previewItem)}
              >
                <Info size={15} /> Properties
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                style={{ color: '#ff5268' }}
                disabled={!previewItem}
                onClick={() => {
                  if (!previewItem) return;
                  onRequestDeleteMedia([previewItem], focusedEntryId && !smartMode ? [focusedEntryId] : [], smartMode ? 'Playlist Smart View' : 'Playlist');
                }}
              >
                <Trash2 size={15} /> Delete
              </button>
            </div>
          </div>

          <div className="info-box">
            <div className="info-box-header">
              <Save size={13} /> Playlist Tools
            </div>
            <div className="quick-actions-grid">
              <button
                type="button"
                className="quick-tile-btn"
                onClick={() => (activePlaylist ? onRenamePlaylist(activePlaylist) : onCreatePlaylist())}
              >
                <Save size={15} /> Save Playlist
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!activePlaylist}
                onClick={() => activePlaylist && onExportPlaylist(activePlaylist.id, 'json')}
              >
                <Upload size={15} /> Export JSON
              </button>
              <button type="button" className="quick-tile-btn" onClick={onBackupDatabase}>
                <DatabaseBackup size={15} /> Backup DB
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
