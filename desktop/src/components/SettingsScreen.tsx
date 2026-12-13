import React, { useState } from 'react';
import {
  Captions,
  Check,
  Cpu,
  Crown,
  DatabaseBackup,
  FolderOpen,
  Gauge,
  Headphones,
  Home,
  Info,
  Keyboard,
  ListMusic,
  Palette,
  Play,
  RotateCcw,
  Save,
  Settings,
  Upload,
  X
} from 'lucide-react';
import { AppSettings, AspectRatioMode, DeleteMediaMode, LibraryFolder, ScreenId, ShortcutAction, ThemeId } from '../types/models';

type SettingsSection =
  | 'general'
  | 'appearance'
  | 'playback'
  | 'audio'
  | 'subtitle'
  | 'library'
  | 'playlist'
  | 'performance'
  | 'hardware'
  | 'shortcuts'
  | 'backup'
  | 'about';

interface SettingsScreenProps {
  leftWidth: number;
  rightWidth: number;
  onStartResize: (side: 'left' | 'right', startX: number) => void;
  settings: AppSettings;
  libraryFolders: LibraryFolder[];
  audioDevices: MediaDeviceInfo[];
  onSaveSettings: (next: AppSettings) => void;
  onResetDefaults: () => void;
  onImportSettings: () => void;
  onExportSettings: () => void;
  onBackupDatabase: () => void;
  onRestoreDatabase: () => void;
  isBrowserMode?: boolean;
  onAddLibraryFolder: () => void;
  onRemoveLibraryFolder: (id: string) => void;
}

const ACCENT_SWATCHES = ['#e50914', '#2563eb', '#8b5cf6', '#10b981', '#f97316', '#06b6d4'];

const SHORTCUT_LABELS: Record<ShortcutAction, string> = {
  playPause: 'Play / Pause',
  seekBack: 'Skip Backward (5s)',
  seekForward: 'Skip Forward (5s)',
  seekBackLong: 'Long Skip Back',
  seekForwardLong: 'Long Skip Forward',
  framePrev: 'Previous Frame',
  frameNext: 'Next Frame',
  volumeUp: 'Volume Up',
  volumeDown: 'Volume Down',
  mute: 'Mute',
  fullscreen: 'True Fullscreen',
  miniPlayer: 'Mini Player',
  screenshot: 'Capture Screenshot',
  setPointA: 'Set A-B Repeat Start',
  setPointB: 'Set A-B Repeat End',
  clearAB: 'Clear A-B Repeat',
  speedUp: 'Speed Up',
  speedDown: 'Speed Down',
  nextTrack: 'Next Track',
  prevTrack: 'Previous Track',
  openSearch: 'Global Search'
};

const ColorHexField: React.FC<{ label: string; value: string; fallback: string; onChange: (hex: string) => void }> = ({
  label,
  value,
  fallback,
  onChange
}) => (
  <div className="setting-row-inline">
    <span>{label}</span>
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <input
        type="color"
        value={value || fallback}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: 28, height: 22, padding: 0, border: 0, background: 'transparent', cursor: 'pointer' }}
      />
      <input
        type="text"
        className="text-input"
        style={{ width: 82, fontSize: 11.5, padding: '3px 6px' }}
        placeholder={fallback}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => onChange('')} title="Use theme default">
          Reset
        </button>
      )}
    </div>
  </div>
);

const Toggle: React.FC<{ on: boolean; onClick: () => void }> = ({ on, onClick }) => (
  <button type="button" className={`toggle-switch ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on} />
);

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  leftWidth,
  rightWidth,
  onStartResize,
  settings,
  libraryFolders,
  audioDevices,
  onSaveSettings,
  onResetDefaults,
  onImportSettings,
  onExportSettings,
  onBackupDatabase,
  onRestoreDatabase,
  isBrowserMode = false,
  onAddLibraryFolder,
  onRemoveLibraryFolder
}) => {
  const [section, setSection] = useState<SettingsSection>('general');
  const [draft, setDraft] = useState<AppSettings>(() => structuredClone(settings));
  const [isDirty, setIsDirty] = useState(false);
  const [recordingAction, setRecordingAction] = useState<ShortcutAction | null>(null);
  const [searchFilter, setSearchFilter] = useState('');

  React.useEffect(() => {
    if (!isDirty) {
      setDraft(structuredClone(settings));
    }
  }, [settings, isDirty]);

  const patch = <K extends keyof AppSettings>(key: K, val: Partial<AppSettings[K]>) => {
    setIsDirty(true);
    setDraft((prev) => ({ ...prev, [key]: { ...prev[key], ...val } }));
  };

  const recordShortcut = (e: React.KeyboardEvent, action: ShortcutAction) => {
    e.preventDefault();
    e.stopPropagation();
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    const parts: string[] = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    parts.push(e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key);
    patch('shortcuts', { [action]: parts.join('+') } as Partial<AppSettings['shortcuts']>);
    setRecordingAction(null);
  };

  return (
    <>
      {/* Left Settings Navigation */}
      <aside className="gaming-panel" style={{ width: leftWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div style={{ textAlign: 'center', padding: '6px 4px 10px', borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ width: 46, height: 46, margin: '0 auto 8px', borderRadius: 12, background: 'var(--accent-soft)', border: '1px solid var(--border-crimson)', display: 'grid', placeItems: 'center', color: 'var(--accent-bright)' }}>
              <Settings size={24} />
            </div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Settings</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Customize Your Experience</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {(
              [
                ['general', 'General', <Home size={14} />],
                ['appearance', 'Appearance', <Palette size={14} />],
                ['playback', 'Playback', <Play size={14} />],
                ['audio', 'Audio', <Headphones size={14} />],
                ['subtitle', 'Subtitle', <Captions size={14} />],
                ['library', 'Media Library', <FolderOpen size={14} />],
                ['playlist', 'Playlist', <ListMusic size={14} />],
                ['performance', 'Performance', <Gauge size={14} />],
                ['hardware', 'Hardware Acceleration', <Cpu size={14} />],
                ['shortcuts', 'Keyboard Shortcuts', <Keyboard size={14} />],
                ['backup', 'Backup & Restore', <DatabaseBackup size={14} />],
                ['about', 'About', <Info size={14} />]
              ] as Array<[SettingsSection, string, React.ReactNode]>
            ).map(([id, label, icon]) => (
              <button key={id} type="button" className={`nav-item ${section === id ? 'active' : ''}`} onClick={() => setSection(id)}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {icon} {label}
                </span>
              </button>
            ))}
          </div>

          <div className="info-box" style={{ marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Crown size={18} style={{ color: '#f59e0b', flexShrink: 0 }} />
            <div style={{ fontSize: 11 }}>
              <div style={{ fontWeight: 800 }}>ADB Video Player Ultimate v2.0</div>
              <div style={{ color: 'var(--text-muted)' }}>The Ultimate Media Player</div>
            </div>
          </div>
        </div>
      </aside>

      <div className="resizer" onMouseDown={(e) => onStartResize('left', e.clientX)} />

      {/* Center Settings Content */}
      <section className="gaming-panel" style={{ flex: 1, minWidth: 440 }}>
        <div className="panel-scroll">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 8 }}>
            <strong style={{ fontSize: 16, textTransform: 'capitalize' }}>{searchFilter.trim() ? 'Matching Settings' : `${section.replace('-', ' ')} Settings`}</strong>
            <input
              type="search"
              className="text-input"
              style={{ maxWidth: 230, fontSize: 12, padding: '4px 9px' }}
              placeholder="Search all customizable fields..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
            />
          </div>

          {(() => {
            const q = searchFilter.trim().toLowerCase();
            const show = (sec: SettingsSection[], keys: string) =>
              q ? keys.includes(q) : sec.includes(section);
            return (
              <>
          {show(['general', 'appearance'], 'general appearance language theme start windows minimized title edition badge screen') && (
            <div className="setting-card-group">
              <div className="info-box-header">Application &amp; Branding Preferences</div>
              <div className="setting-grid-2">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="setting-row-inline">
                    <span>Custom App Title</span>
                    <input
                      type="text"
                      className="text-input"
                      style={{ width: 155 }}
                      value={draft.interface.customAppTitle}
                      onChange={(e) => patch('interface', { customAppTitle: e.target.value })}
                    />
                  </div>
                  <div className="setting-row-inline">
                    <span>Custom Edition Badge</span>
                    <input
                      type="text"
                      className="text-input"
                      style={{ width: 120 }}
                      value={draft.interface.customEditionTag}
                      onChange={(e) => patch('interface', { customEditionTag: e.target.value })}
                    />
                  </div>
                  <div className="setting-row-inline">
                    <span>Default Launch Screen</span>
                    <select
                      className="compact-select"
                      value={draft.interface.defaultStartScreen}
                      onChange={(e) => patch('interface', { defaultStartScreen: e.target.value as ScreenId })}
                    >
                      <option value="library">Media Library</option>
                      <option value="playlist">Playlist</option>
                      <option value="player">Player</option>
                      <option value="queue">Queue &amp; Import</option>
                      <option value="vision">Smart Vision</option>
                      <option value="equalizer">Equalizer</option>
                      <option value="settings">Settings</option>
                    </select>
                  </div>
                  <div className="setting-row-inline">
                    <span>Language</span>
                    <select className="compact-select" value={draft.general.language} onChange={(e) => patch('general', { language: e.target.value })}>
                      <option value="English">English</option>
                      <option value="Hindi">Hindi</option>
                      <option value="Nepali">Nepali</option>
                      <option value="Spanish">Spanish</option>
                    </select>
                  </div>
                  <div className="setting-row-inline">
                    <span>Theme</span>
                    <select className="compact-select" value={draft.interface.theme} onChange={(e) => patch('interface', { theme: e.target.value as ThemeId })}>
                      <option value="crimson-obsidian">Dark Red (Premium)</option>
                      <option value="pitch-black">Stealth Pitch Black</option>
                      <option value="crimson-ember">Crimson Ember</option>
                      <option value="cyber-slate">Cyber Slate</option>
                    </select>
                  </div>
                  <div className="setting-row-inline">
                    <span>Start on OS Login</span>
                    <Toggle on={draft.general.startOnWindows} onClick={() => patch('general', { startOnWindows: !draft.general.startOnWindows })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Start Minimized</span>
                    <Toggle on={draft.general.startMinimized} onClick={() => patch('general', { startMinimized: !draft.general.startMinimized })} />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="setting-row-inline">
                    <span>Remember Last Position</span>
                    <Toggle on={draft.general.resumePlayback} onClick={() => patch('general', { resumePlayback: !draft.general.resumePlayback })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Remember Last Playlist</span>
                    <Toggle on={draft.general.rememberLastPlaylist} onClick={() => patch('general', { rememberLastPlaylist: !draft.general.rememberLastPlaylist })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Show Notifications</span>
                    <Toggle on={draft.general.showNotifications} onClick={() => patch('general', { showNotifications: !draft.general.showNotifications })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Enable Hardware Acceleration</span>
                    <Toggle on={draft.hardware.hardwareAcceleration} onClick={() => patch('hardware', { hardwareAcceleration: !draft.hardware.hardwareAcceleration })} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {show(['general', 'playback'], 'playback aspect ratio speed skip forward backward long double click fullscreen repeat auto hide controls') && (
            <div className="setting-card-group">
              <div className="info-box-header">Playback &amp; Controls Settings</div>
              <div className="setting-grid-2">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="setting-row-inline">
                    <span>Default Aspect Ratio</span>
                    <select className="compact-select" value={draft.playback.aspectRatio} onChange={(e) => patch('playback', { aspectRatio: e.target.value as AspectRatioMode })}>
                      <option value="auto">Fit to Window (Auto)</option>
                      <option value="16:9">16:9</option>
                      <option value="4:3">4:3</option>
                      <option value="21:9">21:9</option>
                      <option value="1:1">1:1</option>
                      <option value="fill">Fill / Crop</option>
                      <option value="stretch">Stretch</option>
                    </select>
                  </div>
                  <div className="setting-row-inline">
                    <span>Playback Speed</span>
                    <select className="compact-select" value={draft.playback.defaultSpeed} onChange={(e) => patch('playback', { defaultSpeed: Number(e.target.value) })}>
                      {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((s) => (
                        <option key={s} value={s}>{s}x</option>
                      ))}
                    </select>
                  </div>
                  <div className="setting-row-inline">
                    <span>Skip Backward Step (s)</span>
                    <input type="number" className="text-input" style={{ width: 80 }} min={1} max={300} value={draft.playback.seekStepSec} onChange={(e) => patch('playback', { seekStepSec: Math.max(1, Number(e.target.value) || 5) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Skip Forward Step (s)</span>
                    <input type="number" className="text-input" style={{ width: 80 }} min={1} max={300} value={draft.playback.seekForwardStepSec} onChange={(e) => patch('playback', { seekForwardStepSec: Math.max(1, Number(e.target.value) || 5) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Long Skip Step (s)</span>
                    <input type="number" className="text-input" style={{ width: 80 }} min={5} max={600} value={draft.playback.longSeekStepSec} onChange={(e) => patch('playback', { longSeekStepSec: Math.max(5, Number(e.target.value) || 30) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Repeat Mode</span>
                    <select className="compact-select" value={draft.playback.repeatMode} onChange={(e) => patch('playback', { repeatMode: e.target.value as 'off' | 'one' | 'all' })}>
                      <option value="off">None</option>
                      <option value="one">Repeat One</option>
                      <option value="all">Repeat All</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="setting-row-inline">
                    <span>Enable Smooth Playback</span>
                    <Toggle on={draft.playback.enableSmoothPlayback} onClick={() => patch('playback', { enableSmoothPlayback: !draft.playback.enableSmoothPlayback })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Enable A-B Repeat</span>
                    <Toggle on={draft.playback.enableAbRepeat} onClick={() => patch('playback', { enableAbRepeat: !draft.playback.enableAbRepeat })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Auto-Play Next Video</span>
                    <Toggle on={draft.playback.autoPlayNext} onClick={() => patch('playback', { autoPlayNext: !draft.playback.autoPlayNext })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Double-Click for Fullscreen</span>
                    <Toggle on={draft.playback.doubleClickFullscreen} onClick={() => patch('playback', { doubleClickFullscreen: !draft.playback.doubleClickFullscreen })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Auto Hide Fullscreen Controls</span>
                    <Toggle on={draft.playback.autoHideControls} onClick={() => patch('playback', { autoHideControls: !draft.playback.autoHideControls })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Hide Delay ({(draft.playback.controlsAutoHideMs / 1000).toFixed(1)}s)</span>
                    <input type="range" min={1000} max={8000} step={200} value={draft.playback.controlsAutoHideMs} onChange={(e) => patch('playback', { controlsAutoHideMs: Number(e.target.value) })} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {show(['general', 'appearance'], 'interface customization color hex background panel text font scale grid columns radius transparency badges compact animations') && (
            <div className="setting-card-group">
              <div className="info-box-header">Full Colors, Fonts &amp; Interface Customization</div>
              <div className="setting-grid-2">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="setting-row-inline">
                    <span>Accent Swatches + Picker</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      {ACCENT_SWATCHES.map((col) => (
                        <button
                          key={col}
                          type="button"
                          style={{
                            width: 19,
                            height: 19,
                            borderRadius: '50%',
                            background: col,
                            border: draft.interface.accentColor === col ? '2px solid #fff' : '1px solid rgba(255,255,255,0.25)'
                          }}
                          onClick={() => patch('interface', { accentColor: col })}
                          aria-label={`Accent ${col}`}
                        />
                      ))}
                      <input type="color" value={draft.interface.accentColor} onChange={(e) => patch('interface', { accentColor: e.target.value })} style={{ width: 26, height: 22, border: 0, background: 'transparent', padding: 0 }} />
                    </div>
                  </div>
                  <ColorHexField label="Background Color" value={draft.interface.bgRootColor} fallback="#050507" onChange={(v) => patch('interface', { bgRootColor: v })} />
                  <ColorHexField label="Panel Surface Color" value={draft.interface.bgPanelColor} fallback="#0b0c10" onChange={(v) => patch('interface', { bgPanelColor: v })} />
                  <ColorHexField label="Card Surface Color" value={draft.interface.bgElevatedColor} fallback="#12141b" onChange={(v) => patch('interface', { bgElevatedColor: v })} />
                  <ColorHexField label="Primary Text Color" value={draft.interface.textPrimaryColor} fallback="#f5f7fa" onChange={(v) => patch('interface', { textPrimaryColor: v })} />
                  <ColorHexField label="Secondary Text Color" value={draft.interface.textSecondaryColor} fallback="#a8b1c2" onChange={(v) => patch('interface', { textSecondaryColor: v })} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="setting-row-inline">
                    <span>Transparency ({draft.interface.transparencyPct}%)</span>
                    <input type="range" min={60} max={100} value={draft.interface.transparencyPct} onChange={(e) => patch('interface', { transparencyPct: Number(e.target.value) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Corner Radius ({draft.interface.cornerRadiusPx} px)</span>
                    <input type="range" min={0} max={24} value={draft.interface.cornerRadiusPx} onChange={(e) => patch('interface', { cornerRadiusPx: Number(e.target.value) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Border Glow ({Math.round(draft.interface.borderGlowAlpha * 100)}%)</span>
                    <input type="range" min={0.1} max={1} step={0.05} value={draft.interface.borderGlowAlpha} onChange={(e) => patch('interface', { borderGlowAlpha: Number(e.target.value) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Font Scale ({draft.interface.fontScale.toFixed(2)}x)</span>
                    <input type="range" min={0.85} max={1.3} step={0.05} value={draft.interface.fontScale} onChange={(e) => patch('interface', { fontScale: Number(e.target.value) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Grid Columns ({draft.interface.gridColumns === 0 ? 'Auto' : draft.interface.gridColumns})</span>
                    <select className="compact-select" value={draft.interface.gridColumns} onChange={(e) => patch('interface', { gridColumns: Number(e.target.value) })}>
                      <option value={0}>Auto Fit</option>
                      <option value={2}>2 Columns</option>
                      <option value={3}>3 Columns</option>
                      <option value={4}>4 Columns</option>
                      <option value={5}>5 Columns</option>
                      <option value={6}>6 Columns</option>
                    </select>
                  </div>
                  <div className="setting-row-inline">
                    <span>Show Thumbnails / Badges</span>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <label style={{ fontSize: 11 }}><input type="checkbox" checked={draft.interface.showThumbnails} onChange={(e) => patch('interface', { showThumbnails: e.target.checked })} /> Thumb</label>
                      <label style={{ fontSize: 11 }}><input type="checkbox" checked={draft.interface.showResolutionBadges} onChange={(e) => patch('interface', { showResolutionBadges: e.target.checked })} /> Res</label>
                      <label style={{ fontSize: 11 }}><input type="checkbox" checked={draft.interface.showDurationBadges} onChange={(e) => patch('interface', { showDurationBadges: e.target.checked })} /> Time</label>
                    </div>
                  </div>
                  <div className="setting-row-inline">
                    <span>Enable Animations</span>
                    <Toggle on={draft.interface.animationsEnabled} onClick={() => patch('interface', { animationsEnabled: !draft.interface.animationsEnabled })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Compact Rows / Fluent</span>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <Toggle on={draft.interface.compactRows} onClick={() => patch('interface', { compactRows: !draft.interface.compactRows })} />
                      <select className="compact-select" value={draft.interface.layoutStyle} onChange={(e) => patch('interface', { layoutStyle: e.target.value as 'modern' | 'classic' })}>
                        <option value="modern">Modern Gaming</option>
                        <option value="classic">Classic</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {show(['audio'], 'audio output device equalizer normalizer preamp') && (
            <div className="setting-card-group">
              <div className="info-box-header">Audio Settings</div>
              <div className="setting-row-inline">
                <span>Playback Device</span>
                <select className="compact-select" value={draft.audio.outputDeviceId} onChange={(e) => patch('audio', { outputDeviceId: e.target.value })}>
                  <option value="default">Default System Output</option>
                  {audioDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>{d.label || 'Audio Output'}</option>
                  ))}
                </select>
              </div>
              <div className="setting-row-inline">
                <span>Enable 10-Band Equalizer</span>
                <Toggle on={draft.audio.equalizerEnabled} onClick={() => patch('audio', { equalizerEnabled: !draft.audio.equalizerEnabled })} />
              </div>
              <div className="setting-row-inline">
                <span>Volume Normalizer</span>
                <Toggle on={draft.audio.normalizerEnabled} onClick={() => patch('audio', { normalizerEnabled: !draft.audio.normalizerEnabled })} />
              </div>
            </div>
          )}

          {show(['subtitle'], 'subtitle font color background opacity sync offset delay margin') && (
            <div className="setting-card-group">
              <div className="info-box-header">Subtitle Appearance &amp; Sync</div>
              <div className="setting-grid-2">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="setting-row-inline">
                    <span>Enable Subtitles</span>
                    <Toggle on={draft.subtitles.enabled} onClick={() => patch('subtitles', { enabled: !draft.subtitles.enabled })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Font Size ({draft.subtitles.fontSize}px)</span>
                    <input type="range" min={14} max={44} value={draft.subtitles.fontSize} onChange={(e) => patch('subtitles', { fontSize: Number(e.target.value) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Bottom Offset ({draft.subtitles.bottomOffsetPx}px)</span>
                    <input type="range" min={16} max={180} value={draft.subtitles.bottomOffsetPx} onChange={(e) => patch('subtitles', { bottomOffsetPx: Number(e.target.value) })} />
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <ColorHexField label="Text Color" value={draft.subtitles.color} fallback="#ffffff" onChange={(v) => patch('subtitles', { color: v || '#ffffff' })} />
                  <ColorHexField label="Box Background" value={draft.subtitles.bgColor} fallback="#000000" onChange={(v) => patch('subtitles', { bgColor: v || '#000000' })} />
                  <div className="setting-row-inline">
                    <span>Box Opacity ({Math.round(draft.subtitles.backgroundOpacity * 100)}%)</span>
                    <input type="range" min={0} max={1} step={0.05} value={draft.subtitles.backgroundOpacity} onChange={(e) => patch('subtitles', { backgroundOpacity: Number(e.target.value) })} />
                  </div>
                  <div className="setting-row-inline">
                    <span>Sync Delay (s)</span>
                    <input type="number" step={0.1} className="text-input" style={{ width: 90 }} value={draft.subtitles.delaySec} onChange={(e) => patch('subtitles', { delaySec: Number(e.target.value) || 0 })} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {show(['library', 'playlist'], 'library playlist scan delete confirm trash permanent folders extensions exclude duration') && (
            <div className="setting-card-group">
              <div className="info-box-header">Library, Scanning &amp; Delete Preferences</div>
              <div className="setting-row-inline">
                <span>Auto-Scan Watched Folders on Startup</span>
                <Toggle on={draft.library.autoScanOnStartup} onClick={() => patch('library', { autoScanOnStartup: !draft.library.autoScanOnStartup })} />
              </div>
              <div className="setting-row-inline">
                <span>Confirm Before Deleting Videos</span>
                <Toggle on={draft.general.confirmRemove} onClick={() => patch('general', { confirmRemove: !draft.general.confirmRemove })} />
              </div>
              <div className="setting-row-inline">
                <span>Default Delete Behavior</span>
                <select
                  className="compact-select"
                  value={draft.general.defaultDeleteMode}
                  onChange={(e) => patch('general', { defaultDeleteMode: e.target.value as 'ask' | DeleteMediaMode })}
                >
                  <option value="ask">Ask Every Time (App Only / Trash / Disk)</option>
                  <option value="library-only">Remove From App Only</option>
                  <option value="trash">Move File to Recycle Bin / Trash</option>
                  <option value="permanent">Delete File Permanently from Disk</option>
                </select>
              </div>
              <div className="setting-row-inline">
                <span>Ignore Videos Shorter Than (s)</span>
                <input type="number" min={0} max={600} className="text-input" style={{ width: 85 }} value={draft.library.minDurationSec} onChange={(e) => patch('library', { minDurationSec: Math.max(0, Number(e.target.value) || 0) })} />
              </div>
              <div className="setting-row-inline">
                <span>Excluded Folder Keywords</span>
                <input
                  type="text"
                  className="text-input"
                  style={{ width: 250 }}
                  value={(draft.library.excludedFolderKeywords || []).join(', ')}
                  onChange={(e) => patch('library', { excludedFolderKeywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <strong>Watched Folders ({libraryFolders.length})</strong>
                <button type="button" className="btn btn-primary btn-xs" onClick={onAddLibraryFolder}>+ Add Folder</button>
              </div>
              {libraryFolders.map((lf) => (
                <div key={lf.id} className="setting-row-inline">
                  <span style={{ fontSize: 12 }}>{lf.folderPath}</span>
                  <button type="button" className="btn btn-secondary btn-xs" onClick={() => onRemoveLibraryFolder(lf.id)}>Remove</button>
                </div>
              ))}
            </div>
          )}

          {show(['performance', 'hardware'], 'performance hardware acceleration direct play thumbnails ffmpeg threads') && (
            <div className="setting-card-group">
              <div className="info-box-header">Hardware &amp; Performance</div>
              <div className="setting-row-inline">
                <span>Hardware Video Acceleration (Requires Restart)</span>
                <Toggle on={draft.hardware.hardwareAcceleration} onClick={() => patch('hardware', { hardwareAcceleration: !draft.hardware.hardwareAcceleration })} />
              </div>
              <div className="setting-row-inline">
                <span>Prefer Direct HTTP 206 Play (4K / 8K)</span>
                <Toggle on={draft.hardware.preferDirectPlay} onClick={() => patch('hardware', { preferDirectPlay: !draft.hardware.preferDirectPlay })} />
              </div>
              <div className="setting-row-inline">
                <span>Auto-Generate Video Thumbnails</span>
                <Toggle on={draft.hardware.autoGenerateThumbnails} onClick={() => patch('hardware', { autoGenerateThumbnails: !draft.hardware.autoGenerateThumbnails })} />
              </div>
              <div className="setting-row-inline">
                <span>FFmpeg Transcode Threads (0 = Auto)</span>
                <input type="number" min={0} max={32} className="text-input" style={{ width: 80 }} value={draft.hardware.ffmpegThreads} onChange={(e) => patch('hardware', { ffmpegThreads: Number(e.target.value) || 0 })} />
              </div>
            </div>
          )}

          {show(['shortcuts'], 'keyboard shortcuts hotkeys keybindings') && (
            <div className="setting-card-group">
              <div className="info-box-header">Keyboard Shortcuts (Click any key to customize)</div>
              {(Object.keys(SHORTCUT_LABELS) as ShortcutAction[]).map((action) => (
                <div key={action} className="setting-row-inline">
                  <span>{SHORTCUT_LABELS[action]}</span>
                  <button
                    type="button"
                    className={`btn btn-xs ${recordingAction === action ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setRecordingAction(action)}
                    onKeyDown={(e) => recordingAction === action && recordShortcut(e, action)}
                  >
                    {recordingAction === action ? 'Press key...' : draft.shortcuts[action]}
                  </button>
                </div>
              ))}
            </div>
          )}

          {show(['about', 'backup'], 'about version backup restore') && (
            <div className="setting-card-group">
              <div className="info-box-header">About {draft.interface.customAppTitle || 'ADB Video Player'} – {draft.interface.customEditionTag || 'Ultimate'}</div>
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                Version 2.0 Ultimate Edition • Electron + React + TypeScript + FFmpeg/FFprobe + SQLite + Web Audio 10-Band DSP.
              </p>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 12 }}>
                Supports Windows (.exe) and Ubuntu Linux (.deb) with full SQLite playlist persistence, disk/trash deletion, and unlimited theme/control customization.
              </p>
            </div>
          )}
              </>
            );
          })()}

          {/* Bottom 4 Action Cards (matching Reference Image 6) */}
          <div className="settings-action-grid">
            <button
              type="button"
              className="quick-tile-btn"
              onClick={() => {
                setIsDirty(false);
                onResetDefaults();
              }}
            >
              <RotateCcw size={16} style={{ color: 'var(--accent-bright)' }} />
              <strong>Reset Settings</strong>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Reset to Default</span>
            </button>
            <button
              type="button"
              className="quick-tile-btn"
              onClick={() => {
                setIsDirty(false);
                onImportSettings();
              }}
            >
              <Save size={16} style={{ color: 'var(--accent-bright)' }} />
              <strong>Import Settings</strong>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Load from File</span>
            </button>
            <button type="button" className="quick-tile-btn" onClick={onExportSettings}>
              <Upload size={16} style={{ color: 'var(--accent-bright)' }} />
              <strong>Export Settings</strong>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Save to File</span>
            </button>
            <button
              type="button"
              className="quick-tile-btn"
              onClick={section === 'backup' ? onRestoreDatabase : onBackupDatabase}
            >
              <DatabaseBackup size={16} style={{ color: 'var(--accent-bright)' }} />
              <strong>{section === 'backup' ? 'Restore Data' : 'Backup Data'}</strong>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                {section === 'backup'
                  ? isBrowserMode
                    ? 'Load JSON Backup'
                    : 'Load SQLite Backup'
                  : isBrowserMode
                  ? 'Export JSON Backup'
                  : 'Backup SQLite DB'}
              </span>
            </button>
          </div>
        </div>
      </section>

      <div className="resizer" onMouseDown={(e) => onStartResize('right', e.clientX)} />

      {/* Right Preview + Quick Tips + Apply/Cancel */}
      <aside className="gaming-panel" style={{ width: rightWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div className="info-box">
            <div className="info-box-header">Preview</div>
            <div
              style={{
                borderRadius: draft.interface.cornerRadiusPx,
                border: `2px solid ${draft.interface.accentColor}`,
                padding: 16,
                background:
                  draft.interface.bgRootColor ||
                  `radial-gradient(circle at 50% 20%, rgba(229,9,20,${draft.interface.borderGlowAlpha ?? 0.28}), #07080c)`,
                color: draft.interface.textPrimaryColor || 'var(--text-primary)',
                textAlign: 'center'
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 15 }}>
                {(draft.interface.customAppTitle || 'ADB VIDEO PLAYER').toUpperCase()}
              </div>
              <div style={{ fontSize: 10, opacity: 0.8, marginTop: 2 }}>
                {draft.interface.customEditionTag || 'ULTIMATE'}
              </div>
              <div style={{ fontSize: 11, color: draft.interface.accentColor, fontWeight: 700, marginTop: 4 }}>
                {draft.interface.theme.toUpperCase()}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => {
                const order: ThemeId[] = ['crimson-obsidian', 'pitch-black', 'crimson-ember', 'cyber-slate'];
                const next = order[(order.indexOf(draft.interface.theme) + 1) % order.length];
                patch('interface', { theme: next });
              }}
            >
              <Palette size={13} /> Change Theme
            </button>
          </div>

          <div className="info-box">
            <div className="info-box-header">Quick Tips</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div>✓ Use 4K video for best experience</div>
              <div>✓ Enable hardware acceleration</div>
              <div>✓ Back up your {isBrowserMode ? 'library data' : 'SQLite database'} regularly</div>
            </div>
          </div>

          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ height: 38 }}
              onClick={() => {
                setIsDirty(false);
                onSaveSettings(draft);
              }}
            >
              <Check size={15} /> Apply Changes
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 36 }}
              onClick={() => {
                setIsDirty(false);
                setDraft(structuredClone(settings));
              }}
            >
              <X size={15} /> Cancel
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
