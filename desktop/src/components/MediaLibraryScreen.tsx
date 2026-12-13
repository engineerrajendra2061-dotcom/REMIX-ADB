import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Film,
  Flame,
  Folder,
  FolderOpen,
  FolderPlus,
  Heart,
  History,
  Info,
  LayoutGrid,
  List,
  ListPlus,
  Play,
  Plus,
  RefreshCw,
  Trash2
} from 'lucide-react';
import { AppSettings, LibraryFolder, MediaItem, Playlist } from '../types/models';
import { formatBytes, formatDateTime, formatDuration, formatResolutionTag } from '../utils/formatters';
import { MediaThumb } from './MediaThumb';

type LibraryFilterTab = 'all' | 'recent-added' | 'most-played' | 'favorites' | 'history';

interface MediaLibraryScreenProps {
  leftWidth: number;
  rightWidth: number;
  onStartResize: (side: 'left' | 'right', startX: number) => void;
  allMedia: MediaItem[];
  playlists: Playlist[];
  playlistCounts: Record<string, number>;
  libraryFolders: LibraryFolder[];
  historyMediaIds: string[];
  activeMedia: MediaItem | null;
  interfaceSettings: AppSettings['interface'];
  onPlayMedia: (media: MediaItem) => void;
  onAddToPlaylist: (media: MediaItem, playlistId: string) => void;
  onToggleFavorite: (mediaId: string) => void;
  onOpenPlaylistScreen: (playlistId: string) => void;
  onCreatePlaylist: () => void;
  onAddLibraryFolder: () => void;
  onScanFolder: (folderPath: string) => void;
  onScanAllFolders: () => void;
  onRevealInExplorer: (filePath: string) => void;
  onInspectProperties: (media: MediaItem) => void;
  onImportFiles: () => void;
  onDeleteMedia: (mediaList: MediaItem[], label: string) => void;
}

export const MediaLibraryScreen: React.FC<MediaLibraryScreenProps> = ({
  leftWidth,
  rightWidth,
  onStartResize,
  allMedia,
  playlists,
  playlistCounts,
  libraryFolders,
  historyMediaIds,
  activeMedia,
  interfaceSettings,
  onPlayMedia,
  onAddToPlaylist,
  onToggleFavorite,
  onOpenPlaylistScreen,
  onCreatePlaylist,
  onAddLibraryFolder,
  onScanFolder,
  onScanAllFolders,
  onRevealInExplorer,
  onInspectProperties,
  onImportFiles,
  onDeleteMedia
}) => {
  const [navTab, setNavTab] = useState<LibraryFilterTab>('all');
  const [selectedFolderPath, setSelectedFolderPath] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState('all');
  const [resFilter, setResFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'added' | 'name' | 'duration' | 'size' | 'plays'>('added');
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>('grid');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [pickPlaylistFor, setPickPlaylistFor] = useState<MediaItem | null>(null);
  const [renderLimit, setRenderLimit] = useState(120);

  useEffect(() => {
    if (!pickPlaylistFor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickPlaylistFor(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickPlaylistFor]);

  const counts = useMemo(() => {
    const recentThreshold = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return {
      all: allMedia.length,
      recentAdded: allMedia.filter((m) => new Date(m.addedAt).getTime() >= recentThreshold).length,
      mostPlayed: allMedia.filter((m) => m.playCount > 0).length,
      favorites: allMedia.filter((m) => m.isFavorite).length,
      history: new Set(historyMediaIds).size
    };
  }, [allMedia, historyMediaIds]);

  const filteredMedia = useMemo(() => {
    let list = [...allMedia];
    if (selectedFolderPath) {
      const lowerDir = selectedFolderPath.toLowerCase();
      list = list.filter((m) => m.filePath.toLowerCase().startsWith(lowerDir));
    }
    if (navTab === 'recent-added') {
      list.sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());
    } else if (navTab === 'most-played') {
      list = list.filter((m) => m.playCount > 0).sort((a, b) => b.playCount - a.playCount);
    } else if (navTab === 'favorites') {
      list = list.filter((m) => m.isFavorite);
    } else if (navTab === 'history') {
      const idxMap = new Map<string, number>();
      historyMediaIds.forEach((id, i) => {
        if (!idxMap.has(id)) idxMap.set(id, i);
      });
      list = list.filter((m) => idxMap.has(m.id)).sort((a, b) => (idxMap.get(a.id) ?? 0) - (idxMap.get(b.id) ?? 0));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((m) => m.fileName.toLowerCase().includes(q) || m.filePath.toLowerCase().includes(q));
    }

    if (formatFilter !== 'all') {
      list = list.filter((m) => m.fileName.toLowerCase().endsWith(`.${formatFilter}`));
    }

    if (resFilter === 'uhd') list = list.filter((m) => m.width >= 3800 || m.height >= 2100);
    else if (resFilter === '1080p') list = list.filter((m) => m.height >= 1000 && m.height < 2100);
    else if (resFilter === '720p') list = list.filter((m) => m.height >= 700 && m.height < 1000);
    else if (resFilter === 'sd') list = list.filter((m) => m.height > 0 && m.height < 700);

    if (navTab !== 'history') {
      list.sort((a, b) => {
        if (sortBy === 'name') return a.fileName.localeCompare(b.fileName);
        if (sortBy === 'duration') return b.durationSec - a.durationSec;
        if (sortBy === 'size') return b.fileSize - a.fileSize;
        if (sortBy === 'plays') return b.playCount - a.playCount;
        return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
      });
    }

    return list;
  }, [allMedia, selectedFolderPath, navTab, historyMediaIds, searchQuery, formatFilter, resFilter, sortBy]);

  const inspected = useMemo(() => {
    return (
      filteredMedia.find((m) => m.id === selectedId) ||
      allMedia.find((m) => m.id === selectedId) ||
      activeMedia ||
      filteredMedia[0] ||
      null
    );
  }, [filteredMedia, allMedia, selectedId, activeMedia]);

  const getExt = (name: string) => (name.split('.').pop() || 'MP4').toUpperCase();

  return (
    <>
      {/* Left Navigation Sidebar */}
      <aside className="gaming-panel" style={{ width: leftWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div>
            <div className="section-cap">
              <span>Media Library</span>
            </div>
            {(
              [
                ['all', 'All Videos', <Film size={14} />, counts.all],
                ['recent-added', 'Recently Added', <Clock size={14} />, counts.recentAdded],
                ['most-played', 'Most Played', <Flame size={14} />, counts.mostPlayed],
                ['favorites', 'Favorites', <Heart size={14} />, counts.favorites],
                ['history', 'Watch History', <History size={14} />, counts.history]
              ] as Array<[LibraryFilterTab, string, React.ReactNode, number]>
            ).map(([id, label, icon, count]) => (
              <button
                key={id}
                type="button"
                className={`nav-item ${!selectedFolderPath && navTab === id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedFolderPath(null);
                  setNavTab(id);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  {icon}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                </span>
                <span className="count-pill">{count}</span>
              </button>
            ))}
          </div>

          <div>
            <div className="section-cap">
              <span>Playlists</span>
              <button type="button" className="btn btn-primary btn-xs" onClick={onCreatePlaylist}>
                <Plus size={11} /> New
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {playlists.map((pl) => (
                <button key={pl.id} type="button" className="nav-item" onClick={() => onOpenPlaylistScreen(pl.id)}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <Folder size={14} style={{ color: pl.color || '#f59e0b', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pl.name}</span>
                  </span>
                  <span className="count-pill">{playlistCounts[pl.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="section-cap">
              <span>Folders</span>
              <button type="button" className="btn btn-secondary btn-xs" onClick={onAddLibraryFolder} title="Add Watched Folder" aria-label="Add Watched Folder">
                <FolderPlus size={11} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {libraryFolders.length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: '4px 6px' }}>
                  No watched folders yet.
                </div>
              ) : (
                libraryFolders.map((lf) => {
                  const name = lf.folderPath.split(/[\\/]/).filter(Boolean).pop() || lf.folderPath;
                  const active = selectedFolderPath === lf.folderPath;
                  return (
                    <button
                      key={lf.id}
                      type="button"
                      className={`nav-item ${active ? 'active' : ''}`}
                      onClick={() => setSelectedFolderPath(active ? null : lf.folderPath)}
                      title={lf.folderPath}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <Folder size={14} style={{ color: '#f59e0b', flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </aside>

      <div className="resizer" onMouseDown={(e) => onStartResize('left', e.clientX)} />

      {/* Center Media Grid / List */}
      <section className="gaming-panel" style={{ flex: 1, minWidth: 360 }}>
        <div className="library-toolbar">
          <input
            type="search"
            className="text-input"
            style={{ flex: '1 1 180px', minWidth: 150 }}
            placeholder="Search videos..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <select className="compact-select" value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)}>
            <option value="all">All Formats</option>
            <option value="mp4">MP4</option>
            <option value="mkv">MKV</option>
            <option value="avi">AVI</option>
            <option value="mov">MOV</option>
            <option value="wmv">WMV</option>
            <option value="flv">FLV</option>
            <option value="webm">WebM</option>
          </select>
          <select className="compact-select" value={resFilter} onChange={(e) => setResFilter(e.target.value)}>
            <option value="all">All Resolutions</option>
            <option value="uhd">4K / 8K UHD</option>
            <option value="1080p">1080p FHD</option>
            <option value="720p">720p HD</option>
            <option value="sd">SD (&lt;720p)</option>
          </select>
          <select className="compact-select" value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
            <option value="added">Sort by: Date Added</option>
            <option value="name">Sort by: Name</option>
            <option value="duration">Sort by: Duration</option>
            <option value="size">Sort by: Size</option>
            <option value="plays">Sort by: Most Played</option>
          </select>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className={`icon-btn ${viewLayout === 'grid' ? 'active' : ''}`}
              onClick={() => setViewLayout('grid')}
              title="Grid View"
              aria-label="Grid View"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn ${viewLayout === 'list' ? 'active' : ''}`}
              onClick={() => setViewLayout('list')}
              title="List View"
              aria-label="List View"
            >
              <List size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => (selectedFolderPath ? onScanFolder(selectedFolderPath) : onScanAllFolders())}
              title="Rescan Library Folders"
              aria-label="Rescan Library Folders"
            >
              <RefreshCw size={14} />
            </button>
            {Object.values(checkedIds).some(Boolean) && (
              <button
                type="button"
                className="btn btn-primary btn-xs"
                style={{ background: '#b91c1c' }}
                onClick={() => {
                  const chosen = filteredMedia.filter((m) => checkedIds[m.id]);
                  if (chosen.length) {
                    onDeleteMedia(chosen, 'Media Library');
                    setCheckedIds({});
                  }
                }}
              >
                <Trash2 size={12} /> Delete ({Object.values(checkedIds).filter(Boolean).length})
              </button>
            )}
            <button type="button" className="btn btn-primary btn-xs" onClick={onImportFiles}>
              <Plus size={12} /> Import
            </button>
          </div>
        </div>

        {filteredMedia.length === 0 ? (
          <div style={{ flex: 1, display: 'grid', placeItems: 'center', padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
            <div>
              <Film size={38} style={{ color: 'var(--accent-bright)', marginBottom: 8 }} />
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>No videos in this view yet</div>
              <p style={{ margin: '6px 0 14px' }}>Import local video files or add a watched library folder to populate your Smart Media Library.</p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary" onClick={onImportFiles}>
                  Import Video Files
                </button>
                <button type="button" className="btn btn-secondary" onClick={onAddLibraryFolder}>
                  Add Watched Folder
                </button>
              </div>
            </div>
          </div>
        ) : viewLayout === 'grid' ? (
          <div
            className="media-card-grid"
            style={
              interfaceSettings.gridColumns > 0
                ? { gridTemplateColumns: `repeat(${interfaceSettings.gridColumns}, minmax(0, 1fr))` }
                : undefined
            }
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollTop + el.clientHeight >= el.scrollHeight - 220 && renderLimit < filteredMedia.length) {
                setRenderLimit((n) => n + 100);
              }
            }}
          >
            {filteredMedia.slice(0, renderLimit).map((item) => {
              const isSelected = inspected?.id === item.id;
              const isChecked = Boolean(checkedIds[item.id]);
              const resTag = formatResolutionTag(item.width, item.height) || 'HD';
              const isUhd = resTag === '4K' || resTag === '8K';

              return (
                <div
                  key={item.id}
                  className={`media-grid-card ${isSelected || isChecked ? 'selected' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                  onDoubleClick={() => onPlayMedia(item)}
                >
                  <div className="card-thumb-box">
                    <MediaThumb src={interfaceSettings.showThumbnails ? item.thumbnailPath : null} iconSize={24} />
                    <input
                      type="checkbox"
                      className="card-batch-checkbox"
                      checked={isChecked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setCheckedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                      title="Select for batch delete"
                      aria-label={`Select ${item.fileName}`}
                    />
                    {isSelected && (
                      <span className="card-select-dot" aria-hidden="true">
                        <Check size={12} />
                      </span>
                    )}
                    {interfaceSettings.showDurationBadges && <span className="card-dur-pill">{formatDuration(item.durationSec)}</span>}
                  </div>
                  <div className="card-meta-body">
                    <div className="card-title" style={{ color: isSelected ? 'var(--accent-bright)' : undefined }} title={item.fileName}>
                      {item.fileName}
                    </div>
                    <div className="card-sub-row">
                      <span>
                        {resTag} • {getExt(item.fileName)} • {formatBytes(item.fileSize)}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {interfaceSettings.showResolutionBadges && <span className={`res-chip ${isUhd ? 'uhd' : 'hd'}`}>{resTag}</span>}
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 20, height: 20, color: '#ff5268' }}
                          title="Delete video"
                          aria-label={`Delete ${item.fileName}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteMedia([item], 'Media Library');
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="playlist-table-wrap">
            <table className="playlist-table">
              <thead>
                <tr>
                  <th style={{ width: 28 }}>
                    <input
                      type="checkbox"
                      checked={filteredMedia.length > 0 && filteredMedia.every((m) => checkedIds[m.id])}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const map: Record<string, boolean> = {};
                        if (checked) filteredMedia.forEach((m) => { map[m.id] = true; });
                        setCheckedIds(map);
                      }}
                    />
                  </th>
                  <th>Title</th>
                  <th>Duration</th>
                  <th>Resolution</th>
                  <th>Format</th>
                  <th>Size</th>
                  <th>Delete</th>
                </tr>
              </thead>
              <tbody>
                {filteredMedia.slice(0, renderLimit).map((item) => {
                  const resTag = formatResolutionTag(item.width, item.height) || 'HD';
                  return (
                    <tr
                      key={item.id}
                      className={inspected?.id === item.id ? 'active-row' : ''}
                      onClick={() => setSelectedId(item.id)}
                      onDoubleClick={() => onPlayMedia(item)}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={Boolean(checkedIds[item.id])}
                          onChange={(e) => setCheckedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                        />
                      </td>
                      <td style={{ fontWeight: 600 }}>{item.fileName}</td>
                      <td>{formatDuration(item.durationSec)}</td>
                      <td>{item.width && item.height ? `${item.width}×${item.height}` : resTag}</td>
                      <td>{getExt(item.fileName)}</td>
                      <td>{formatBytes(item.fileSize)}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 24, height: 24, color: '#ff5268' }}
                          title="Delete video"
                          onClick={() => onDeleteMedia([item], 'Media Library')}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="resizer" onMouseDown={(e) => onStartResize('right', e.clientX)} />

      {/* Right Video Information & Quick Actions Inspector */}
      <aside className="gaming-panel" style={{ width: rightWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div className="inspector-preview">
            <MediaThumb src={inspected?.thumbnailPath} iconSize={32} lazy={false} />
          </div>

          <div className="info-box">
            <div className="info-box-header">
              <Info size={13} /> Video Information
            </div>
            {inspected ? (
              <>
                <div className="info-kv">
                  <span className="info-kv-label">Name</span>
                  <span className="info-kv-val" title={inspected.fileName}>{inspected.fileName}</span>
                </div>
                <div className="info-kv">
                  <span className="info-kv-label">Duration</span>
                  <span className="info-kv-val">{formatDuration(inspected.durationSec)}</span>
                </div>
                <div className="info-kv">
                  <span className="info-kv-label">Resolution</span>
                  <span className="info-kv-val">
                    {inspected.width ? `${inspected.width}×${inspected.height}` : 'Unknown'} ({formatResolutionTag(inspected.width, inspected.height) || 'SD'})
                  </span>
                </div>
                <div className="info-kv">
                  <span className="info-kv-label">Format</span>
                  <span className="info-kv-val">{getExt(inspected.fileName)} ({inspected.videoCodec || 'auto'})</span>
                </div>
                <div className="info-kv">
                  <span className="info-kv-label">Size</span>
                  <span className="info-kv-val">{formatBytes(inspected.fileSize)}</span>
                </div>
                <div className="info-kv">
                  <span className="info-kv-label">Added On</span>
                  <span className="info-kv-val">{formatDateTime(inspected.addedAt)}</span>
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Select a video to inspect details.</div>
            )}
          </div>

          <div className="info-box">
            <div className="info-box-header">
              <Play size={13} /> Quick Actions
            </div>
            <div className="quick-actions-grid">
              <button
                type="button"
                className="quick-tile-btn primary"
                disabled={!inspected}
                onClick={() => inspected && onPlayMedia(inspected)}
              >
                <Play size={15} fill="currentColor" /> Play
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!inspected || !playlists.length}
                onClick={() => inspected && setPickPlaylistFor(inspected)}
              >
                <ListPlus size={15} /> Add to Playlist
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!inspected}
                onClick={() => inspected && onToggleFavorite(inspected.id)}
              >
                <Heart size={15} fill={inspected?.isFavorite ? 'var(--accent-bright)' : 'none'} />
                {inspected?.isFavorite ? 'Favorited' : 'Favorite'}
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!inspected}
                onClick={() => inspected && onRevealInExplorer(inspected.filePath)}
              >
                <FolderOpen size={15} /> Open Folder
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                disabled={!inspected}
                onClick={() => inspected && onInspectProperties(inspected)}
              >
                <Info size={15} /> Properties
              </button>
              <button
                type="button"
                className="quick-tile-btn"
                style={{ color: '#ff5268' }}
                disabled={!inspected}
                onClick={() => inspected && onDeleteMedia([inspected], 'Media Library')}
                title="Remove from library or delete video file from disk"
              >
                <Trash2 size={15} /> Delete
              </button>
            </div>
          </div>
        </div>
      </aside>

      {pickPlaylistFor && (
        <div className="modal-backdrop" onClick={() => setPickPlaylistFor(null)}>
          <div className="modal-window modal-window-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Add to Playlist</h2>
              <button type="button" className="icon-btn" onClick={() => setPickPlaylistFor(null)} aria-label="Close">
                ×
              </button>
            </div>
            <div className="modal-body">
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{pickPlaylistFor.fileName}</div>
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  className="nav-item"
                  onClick={() => {
                    onAddToPlaylist(pickPlaylistFor, pl.id);
                    setPickPlaylistFor(null);
                  }}
                >
                  <span>{pl.name}</span>
                  <span className="count-pill">{playlistCounts[pl.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
