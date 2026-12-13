import React, { useMemo, useState } from 'react';
import {
  Activity,
  BrainCircuit,
  CopyCheck,
  Flame,
  FolderKanban,
  FolderSearch,
  HardDrive,
  Info,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2
} from 'lucide-react';
import { DuplicateGroup, MediaItem, ScanProgressEvent } from '../types/models';
import { formatBytes, formatDateTime, formatDuration, formatResolutionTag } from '../utils/formatters';
import { MediaThumb } from './MediaThumb';

type VisionTab = 'analysis' | 'search' | 'duplicates' | 'categories' | 'statistics' | 'smart-playlists' | 'recommendations';

interface SmartVisionScreenProps {
  leftWidth: number;
  rightWidth: number;
  onStartResize: (side: 'left' | 'right', startX: number) => void;
  allMedia: MediaItem[];
  duplicateGroups: DuplicateGroup[];
  scanProgress: ScanProgressEvent | null;
  onPlayMedia: (media: MediaItem) => void;
  onScanLibrary: () => void;
  onInspectProperties: (media: MediaItem) => void;
  onRevealInExplorer: (filePath: string) => void;
  onDeleteMedia: (media: MediaItem, label: string) => void;
}

function inferCategory(m: MediaItem): 'Movies' | 'Music Videos' | 'Clips & Shorts' | 'Other' {
  const s = (m.fileName + ' ' + m.filePath).toLowerCase();
  if (s.includes('song') || s.includes('music') || s.includes('dance') || s.includes('dj') || s.includes('mv')) return 'Music Videos';
  if (m.durationSec >= 2400 || s.includes('movie') || s.includes('film')) return 'Movies';
  if (m.durationSec > 0 && m.durationSec <= 600) return 'Clips & Shorts';
  return 'Other';
}

export const SmartVisionScreen: React.FC<SmartVisionScreenProps> = ({
  leftWidth,
  rightWidth,
  onStartResize,
  allMedia,
  duplicateGroups,
  scanProgress,
  onPlayMedia,
  onScanLibrary,
  onInspectProperties,
  onRevealInExplorer,
  onDeleteMedia
}) => {
  const [tab, setTab] = useState<VisionTab>('analysis');
  const [smartQuery, setSmartQuery] = useState('');
  const [featuredId, setFeaturedId] = useState<string | null>(null);
  const [dupPct, setDupPct] = useState(100);

  const stats = useMemo(() => {
    const totalSize = allMedia.reduce((a, m) => a + m.fileSize, 0);
    const totalDurSec = allMedia.reduce((a, m) => a + m.durationSec, 0);
    const favorites = allMedia.filter((m) => m.isFavorite).length;
    const cats = { Movies: 0, 'Music Videos': 0, 'Clips & Shorts': 0, Other: 0 };
    const codecs: Record<string, number> = {};
    allMedia.forEach((m) => {
      cats[inferCategory(m)] += 1;
      const c = (m.videoCodec || 'unknown').toUpperCase();
      codecs[c] = (codecs[c] || 0) + 1;
    });
    return { totalVideos: allMedia.length, totalSize, totalDurHours: totalDurSec / 3600, favorites, cats, codecs };
  }, [allMedia]);

  const featured = useMemo(() => {
    return (
      allMedia.find((m) => m.id === featuredId) ||
      [...allMedia].sort((a, b) => b.width - a.width || b.playCount - a.playCount)[0] ||
      null
    );
  }, [allMedia, featuredId]);

  const recommendations = useMemo(() => {
    return [...allMedia]
      .sort((a, b) => (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0) || b.width - a.width || b.playCount - a.playCount)
      .slice(0, 12);
  }, [allMedia]);

  const smartSearchResults = useMemo(() => {
    const q = smartQuery.trim().toLowerCase();
    if (!q) return allMedia;
    return allMedia.filter(
      (m) =>
        m.fileName.toLowerCase().includes(q) ||
        m.filePath.toLowerCase().includes(q) ||
        m.videoCodec.toLowerCase().includes(q) ||
        formatResolutionTag(m.width, m.height).toLowerCase().includes(q)
    );
  }, [allMedia, smartQuery]);

  const runDupScanAnim = () => {
    setTab('duplicates');
    setDupPct(20);
    window.setTimeout(() => setDupPct(65), 140);
    window.setTimeout(() => setDupPct(100), 320);
  };

  return (
    <>
      {/* Left Smart Vision Nav */}
      <aside className="gaming-panel" style={{ width: leftWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div style={{ textAlign: 'center', padding: '6px 4px 10px', borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ width: 46, height: 46, margin: '0 auto 8px', borderRadius: 12, background: 'var(--accent-soft)', border: '1px solid var(--border-crimson)', display: 'grid', placeItems: 'center', color: 'var(--accent-bright)' }}>
              <BrainCircuit size={24} />
            </div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Smart Vision</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Intelligent Media Analysis</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {(
              [
                ['analysis', 'Media Analysis', <Activity size={14} />],
                ['search', 'Smart Search', <Search size={14} />],
                ['duplicates', 'Duplicate Finder', <CopyCheck size={14} />],
                ['categories', 'Video Categories', <FolderKanban size={14} />],
                ['statistics', 'Media Statistics', <HardDrive size={14} />],
                ['smart-playlists', 'Smart Playlists', <Flame size={14} />],
                ['recommendations', 'Recommendations', <Sparkles size={14} />]
              ] as Array<[VisionTab, string, React.ReactNode]>
            ).map(([id, label, icon]) => (
              <button key={id} type="button" className={`nav-item ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {icon} {label}
                </span>
              </button>
            ))}
          </div>

          <div className="info-box" style={{ marginTop: 'auto', textAlign: 'center', borderColor: 'var(--border-crimson)' }}>
            <div style={{ fontWeight: 800, color: 'var(--accent-bright)', fontSize: 13 }}>Smart Vision Engine</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Organize • Analyze • Enjoy</div>
            <button type="button" className="btn btn-primary btn-xs" style={{ marginTop: 4 }} onClick={onScanLibrary}>
              <Search size={12} /> {scanProgress ? 'Scanning...' : 'Scan Library'}
            </button>
          </div>
        </div>
      </aside>

      <div className="resizer" onMouseDown={(e) => onStartResize('left', e.clientX)} />

      {/* Center Analysis & Recommendations */}
      <section className="gaming-panel" style={{ flex: 1, minWidth: 380 }}>
        <div className="panel-scroll">
          {tab === 'analysis' && (
            <>
              <div className="info-box" style={{ borderColor: 'var(--border-crimson)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong style={{ fontSize: 14 }}>Media Analysis Results</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {featured ? `Analyzed: ${formatDateTime(featured.addedAt)}` : 'Library ready'}
                    </span>
                    <button type="button" className="btn btn-primary btn-xs" onClick={onScanLibrary}>
                      <RefreshCw size={12} /> Rescan
                    </button>
                  </div>
                </div>

                {featured ? (
                  <div className="smart-analysis-grid">
                    <div
                      className="inspector-preview"
                      style={{ aspectRatio: '16 / 9', cursor: 'pointer' }}
                      onClick={() => onPlayMedia(featured)}
                      role="button"
                      tabIndex={0}
                      aria-label={`Play ${featured.fileName}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onPlayMedia(featured);
                        }
                      }}
                    >
                      <MediaThumb src={featured.thumbnailPath} iconSize={32} lazy={false} />
                      <div style={{ position: 'absolute', left: 10, top: 10 }} className="uhd-corner-badge">
                        <span>{formatResolutionTag(featured.width, featured.height) || 'HD'}</span>
                      </div>
                      <span className="smart-vision-play-pill">
                        <Play size={12} fill="currentColor" /> Play Preview
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                      <strong style={{ fontSize: 15 }}>{featured.fileName}</strong>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        {featured.fileName.split('.').pop()?.toUpperCase()} • {formatResolutionTag(featured.width, featured.height) || 'HD'}
                      </div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        Duration: {formatDuration(featured.durationSec)} ({formatBytes(featured.fileSize)})
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 11, wordBreak: 'break-all' }}>{featured.filePath}</div>
                      <div style={{ marginTop: 4, borderTop: '1px solid var(--border-subtle)', paddingTop: 6, display: 'grid', gridTemplateColumns: '95px 1fr', gap: 4 }}>
                        <span style={{ color: 'var(--text-muted)' }}>Resolution</span>
                        <span>{featured.width} × {featured.height}</span>
                        <span style={{ color: 'var(--text-muted)' }}>Frame Rate</span>
                        <span>{featured.fps || '—'} FPS</span>
                        <span style={{ color: 'var(--text-muted)' }}>Bitrate</span>
                        <span>{featured.bitrate ? `${Math.round(featured.bitrate / 1000)} kbps` : '—'}</span>
                        <span style={{ color: 'var(--text-muted)' }}>Codec</span>
                        <span>{featured.videoCodec.toUpperCase() || '—'} / {featured.audioCodec.toUpperCase() || '—'}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                        <button type="button" className="btn btn-primary btn-xs" onClick={() => onInspectProperties(featured)}>
                          <Info size={12} /> View Details
                        </button>
                        <button type="button" className="btn btn-secondary btn-xs" onClick={() => onRevealInExplorer(featured.filePath)}>
                          <FolderSearch size={12} /> Open Folder
                        </button>
                        <button type="button" className="btn btn-secondary btn-xs" style={{ color: '#ff5268' }} onClick={() => onDeleteMedia(featured, 'Smart Vision')}>
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                    Import videos or add a watched folder to analyze resolution, codecs, and duplicates.
                  </div>
                )}
              </div>

              <div className="info-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 14 }}>Recommended for You</strong>
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => setTab('recommendations')}>
                    See All →
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10, marginTop: 6 }}>
                  {recommendations.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="media-grid-card"
                      onClick={() => setFeaturedId(item.id)}
                      onDoubleClick={() => onPlayMedia(item)}
                    >
                      <div className="card-thumb-box">
                        <MediaThumb src={item.thumbnailPath} iconSize={20} />
                        <span className="card-dur-pill">{formatDuration(item.durationSec)}</span>
                      </div>
                      <div className="card-meta-body">
                        <div className="card-title">{item.fileName}</div>
                        <div className="card-sub-row">
                          <span style={{ color: 'var(--accent-bright)' }}>{inferCategory(item)}</span>
                          <span className="res-chip uhd">{formatResolutionTag(item.width, item.height) || 'HD'}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'search' && (
            <div className="info-box">
              <div className="info-box-header">Smart Search (Filename, Resolution, Codec, Path)</div>
              <input
                type="search"
                className="text-input"
                placeholder="Search e.g. 4K, vp9, h264, mkv, folder name..."
                value={smartQuery}
                onChange={(e) => setSmartQuery(e.target.value)}
              />
              <div className="media-card-grid" style={{ padding: '6px 0' }}>
                {smartSearchResults.slice(0, 48).map((item) => (
                  <div key={item.id} className="media-grid-card" onClick={() => onPlayMedia(item)}>
                    <div className="card-thumb-box">
                      <MediaThumb src={item.thumbnailPath} iconSize={20} />
                      <span className="card-dur-pill">{formatDuration(item.durationSec)}</span>
                    </div>
                    <div className="card-meta-body">
                      <div className="card-title">{item.fileName}</div>
                      <div className="card-sub-row">
                        <span>{item.videoCodec.toUpperCase()}</span>
                        <span className="res-chip hd">{formatResolutionTag(item.width, item.height) || 'HD'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'duplicates' && (
            <div className="info-box">
              <div className="info-box-header">Duplicate Media Detector ({duplicateGroups.length} groups)</div>
              {duplicateGroups.length === 0 ? (
                <div style={{ padding: 20, color: 'var(--text-muted)' }}>No duplicate videos detected in your library.</div>
              ) : (
                duplicateGroups.map((grp) => (
                  <div key={grp.key} style={{ border: '1px solid var(--border-strong)', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--warning)' }}>{grp.reason}</div>
                    {grp.items.map((item) => (
                      <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{item.fileName}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', wordBreak: 'break-all' }}>{item.filePath}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="btn btn-primary btn-xs" onClick={() => onPlayMedia(item)}>
                            Play
                          </button>
                          <button type="button" className="btn btn-secondary btn-xs" onClick={() => onRevealInExplorer(item.filePath)}>
                            Locate
                          </button>
                          <button type="button" className="btn btn-secondary btn-xs" style={{ color: '#ff5268' }} onClick={() => onDeleteMedia(item, 'Duplicate Finder')}>
                            <Trash2 size={12} /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          )}

          {(tab === 'categories' || tab === 'smart-playlists' || tab === 'recommendations') && (
            <div className="info-box">
              <div className="info-box-header">
                {tab === 'categories' ? 'Smart Categorized Videos' : tab === 'smart-playlists' ? 'Auto-Generated 4K & High-FPS Collection' : 'Top Recommended Videos'}
              </div>
              <div className="media-card-grid" style={{ padding: '6px 0' }}>
                {(tab === 'smart-playlists'
                  ? allMedia.filter((m) => m.width >= 3800 || m.fps >= 50 || m.isFavorite)
                  : recommendations
                ).map((item) => (
                  <div key={item.id} className="media-grid-card" onClick={() => onPlayMedia(item)}>
                    <div className="card-thumb-box">
                      <MediaThumb src={item.thumbnailPath} iconSize={20} />
                      <span className="card-dur-pill">{formatDuration(item.durationSec)}</span>
                    </div>
                    <div className="card-meta-body">
                      <div className="card-title">{item.fileName}</div>
                      <div className="card-sub-row">
                        <span>{inferCategory(item)}</span>
                        <span className="res-chip uhd">{formatResolutionTag(item.width, item.height) || 'HD'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'statistics' && (
            <div className="info-box">
              <div className="info-box-header">Codec &amp; Resolution Breakdown</div>
              {Object.entries(stats.codecs).map(([codec, count]) => (
                <div key={codec} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 90, fontWeight: 700 }}>{codec}</span>
                  <div style={{ flex: 1, height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.round((count / Math.max(1, stats.totalVideos)) * 100)}%`, height: '100%', background: 'var(--accent-bright)' }} />
                  </div>
                  <span style={{ width: 42, textAlign: 'right' }}>{count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="resizer" onMouseDown={(e) => onStartResize('right', e.clientX)} />

      {/* Right Column: Media Statistics, Smart Categories, Duplicate Ring */}
      <aside className="gaming-panel" style={{ width: rightWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div className="info-box">
            <div className="info-box-header">Media Statistics</div>
            <div className="stat-grid-2x2">
              <div className="stat-tile stat-blue">
                <strong>{stats.totalVideos}</strong>
                <span>Total Videos</span>
              </div>
              <div className="stat-tile stat-green">
                <strong>{formatBytes(stats.totalSize)}</strong>
                <span>Total Size</span>
              </div>
              <div className="stat-tile stat-purple">
                <strong>{stats.totalDurHours.toFixed(1)} hrs</strong>
                <span>Total Duration</span>
              </div>
              <div className="stat-tile stat-amber">
                <strong>{stats.favorites}</strong>
                <span>Favorites</span>
              </div>
            </div>
          </div>

          <div className="info-box">
            <div className="info-box-header">Smart Categories</div>
            <div className="stat-grid-2x2">
              {Object.entries(stats.cats).map(([name, count]) => (
                <button
                  key={name}
                  type="button"
                  className="quick-tile-btn"
                  onClick={() => setTab('categories')}
                >
                  <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>{count}</strong>
                  <span>{name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="info-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 12.5 }}>Duplicate Finder</strong>
              <button type="button" className="btn btn-primary btn-xs" onClick={runDupScanAnim}>
                Find Duplicates
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 4px' }}>
              <div
                style={{
                  width: 66,
                  height: 66,
                  borderRadius: '50%',
                  background: `conic-gradient(var(--accent-bright) ${dupPct * 3.6}deg, rgba(255,255,255,0.1) 0deg)`,
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0
                }}
              >
                <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--bg-panel)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 12 }}>
                  {dupPct}%
                </div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>Library Duplicate Check</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                  Found Duplicates: <strong style={{ color: 'var(--accent-bright)' }}>{duplicateGroups.length}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
