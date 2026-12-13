import React, { useState } from 'react';
import {
  Disc3,
  Headphones,
  Plus,
  Scale,
  Settings2,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  VolumeX
} from 'lucide-react';
import { AppSettings, MediaItem } from '../types/models';
import { EQ_LABELS, EQ_PRESETS } from '../hooks/useAudioEqualizer';
import { formatResolutionTag } from '../utils/formatters';
import { SpectrumVisualizer } from './SpectrumVisualizer';
import { MediaThumb } from './MediaThumb';

type EqSubTab = 'bands' | 'effects' | 'presets' | 'balance' | 'normalizer' | 'advanced';

interface EqualizerScreenProps {
  leftWidth: number;
  rightWidth: number;
  onStartResize: (side: 'left' | 'right', startX: number) => void;
  audioSettings: AppSettings['audio'];
  accentColor: string;
  activeMedia: MediaItem | null;
  analyserRef: React.RefObject<AnalyserNode | null>;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  audioDevices: MediaDeviceInfo[];
  onChangeVolume: (v: number) => void;
  onToggleMute: () => void;
  onUpdateAudio: (patch: Partial<AppSettings['audio']>) => void;
}

const RotaryGauge: React.FC<{
  label: string;
  valueText: string;
  pct: number;
  enabled?: boolean;
  onToggle?: () => void;
  min: number;
  max: number;
  value: number;
  step?: number;
  onChange: (val: number) => void;
}> = ({ label, valueText, pct, enabled, onToggle, min, max, value, step = 1, onChange }) => {
  const angle = -135 + pct * 270;
  return (
    <div className="knob-card">
      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)' }}>{label}</div>
      <div
        style={{
          width: 58,
          height: 58,
          borderRadius: '50%',
          background: `conic-gradient(from 225deg, var(--accent-bright) ${Math.round(pct * 270)}deg, rgba(255,255,255,0.12) 0deg)`,
          display: 'grid',
          placeItems: 'center'
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: '#11131a',
            border: '1px solid rgba(255,255,255,0.16)',
            position: 'relative',
            display: 'grid',
            placeItems: 'center'
          }}
        >
          <div
            style={{
              width: 3,
              height: 16,
              background: 'var(--accent-bright)',
              borderRadius: 2,
              transform: `rotate(${angle}deg) translateY(-9px)`
            }}
          />
        </div>
      </div>
      <input
        type="range"
        style={{ width: '100%' }}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 6 }}>
        <span style={{ fontSize: 11.5, fontWeight: 700 }}>{valueText}</span>
        {onToggle && (
          <button
            type="button"
            className={`btn btn-xs ${enabled ? 'btn-primary' : 'btn-secondary'}`}
            onClick={onToggle}
          >
            {enabled ? 'ON' : 'OFF'}
          </button>
        )}
      </div>
    </div>
  );
};

export const EqualizerScreen: React.FC<EqualizerScreenProps> = ({
  leftWidth,
  rightWidth,
  onStartResize,
  audioSettings,
  accentColor,
  activeMedia,
  analyserRef,
  isPlaying,
  volume,
  muted,
  audioDevices,
  onChangeVolume,
  onToggleMute,
  onUpdateAudio
}) => {
  const [subTab, setSubTab] = useState<EqSubTab>('bands');
  const [customPresetName, setCustomPresetName] = useState('');

  const applyPreset = (name: string) => {
    const custom = (audioSettings.customPresets || []).find((c) => c.name === name);
    if (custom) {
      onUpdateAudio({
        equalizerEnabled: true,
        equalizerPreset: custom.name,
        bands: [...custom.bands],
        bassBoostDb: custom.bassBoostDb,
        trebleBoostDb: custom.trebleBoostDb,
        surroundDb: custom.surroundDb
      });
      return;
    }
    const p = EQ_PRESETS[name];
    if (!p) return;
    onUpdateAudio({
      equalizerEnabled: true,
      equalizerPreset: name,
      preampDb: p.preamp,
      bands: [...p.bands]
    });
  };

  const saveCustomPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customPresetName.trim();
    if (!clean) return;
    const entry = {
      name: clean,
      bands: [...audioSettings.bands],
      bassBoostDb: audioSettings.bassBoostDb,
      trebleBoostDb: audioSettings.trebleBoostDb,
      surroundDb: audioSettings.surroundDb
    };
    const nextList = [...(audioSettings.customPresets || []).filter((p) => p.name !== clean), entry];
    onUpdateAudio({ customPresets: nextList, equalizerPreset: clean, equalizerEnabled: true });
    setCustomPresetName('');
  };

  const deleteCustomPreset = (name: string) => {
    const nextList = (audioSettings.customPresets || []).filter((p) => p.name !== name);
    onUpdateAudio({
      customPresets: nextList,
      equalizerPreset: audioSettings.equalizerPreset === name ? 'Custom' : audioSettings.equalizerPreset
    });
  };

  return (
    <>
      {/* Left Audio Console Sidebar */}
      <aside className="gaming-panel" style={{ width: leftWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div style={{ textAlign: 'center', padding: '6px 4px 10px', borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ width: 48, height: 48, margin: '0 auto 8px', borderRadius: 12, background: 'var(--accent-soft)', border: '1px solid var(--border-crimson)', display: 'grid', placeItems: 'center', color: 'var(--accent-bright)' }}>
              <Headphones size={25} />
            </div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>Audio Equalizer</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Enhance Your Sound Experience</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {(
              [
                ['bands', '10-Band Equalizer', <Sliders size={14} />],
                ['effects', 'Audio Effects', <Sparkles size={14} />],
                ['presets', 'Presets', <Star size={14} />],
                ['balance', 'Balance & Fade', <Scale size={14} />],
                ['normalizer', 'Volume Normalizer', <Disc3 size={14} />],
                ['advanced', 'Advanced Audio', <Settings2 size={14} />]
              ] as Array<[EqSubTab, string, React.ReactNode]>
            ).map(([id, label, icon]) => (
              <button key={id} type="button" className={`nav-item ${subTab === id ? 'active' : ''}`} onClick={() => setSubTab(id)}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {icon} {label}
                </span>
              </button>
            ))}
          </div>

          <div className="info-box" style={{ marginTop: 'auto' }}>
            <div className="info-box-header">Now Playing</div>
            {activeMedia ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ width: 54, height: 38, borderRadius: 6, overflow: 'hidden', background: '#050507', flexShrink: 0, display: 'grid', placeItems: 'center' }}>
                  <MediaThumb src={activeMedia.thumbnailPath} iconSize={15} lazy={false} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {activeMedia.fileName}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {activeMedia.fileName.split('.').pop()?.toUpperCase()} • {formatResolutionTag(activeMedia.width, activeMedia.height) || 'HD'}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Play a video to process live DSP audio.</div>
            )}
          </div>
        </div>
      </aside>

      <div className="resizer" onMouseDown={(e) => onStartResize('left', e.clientX)} />

      {/* Center 10-Band Rack + Bottom DSP Knobs */}
      <section className="gaming-panel" style={{ flex: 1, minWidth: 440 }}>
        <div className="panel-scroll">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Sliders size={18} style={{ color: 'var(--accent-bright)' }} />
              <strong style={{ fontSize: 15 }}>
                {subTab === 'bands'
                  ? '10-Band Equalizer'
                  : subTab === 'effects'
                  ? 'Audio Effects Studio'
                  : subTab === 'presets'
                  ? 'EQ Presets Gallery'
                  : subTab === 'balance'
                  ? 'Stereo Balance & Output'
                  : subTab === 'normalizer'
                  ? 'Volume Normalizer'
                  : 'Advanced Audio DSP'}
              </strong>
            </div>
            <SpectrumVisualizer analyserRef={analyserRef} isPlaying={isPlaying} accentColor={accentColor} width={220} height={28} />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5, fontWeight: 700 }}>
              <span>Enable Equalizer</span>
              <button
                type="button"
                className={`toggle-switch ${audioSettings.equalizerEnabled ? 'on' : ''}`}
                onClick={() => onUpdateAudio({ equalizerEnabled: !audioSettings.equalizerEnabled })}
                aria-label="Toggle Equalizer"
                aria-pressed={audioSettings.equalizerEnabled}
              />
            </label>
          </div>

          {subTab === 'normalizer' || subTab === 'advanced' ? (
            <div className="info-box" style={{ flex: 1 }}>
              <div className="info-box-header">{subTab === 'normalizer' ? 'Dynamic Volume Normalizer' : 'Advanced DSP & Output Device'}</div>
              <div className="setting-row-inline">
                <div>
                  <div style={{ fontWeight: 600 }}>Volume Normalizer (Dynamics Compressor)</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Automatically balances quiet dialogue and loud action peaks.</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${audioSettings.normalizerEnabled ? 'on' : ''}`}
                  onClick={() => onUpdateAudio({ normalizerEnabled: !audioSettings.normalizerEnabled })}
                  aria-label="Toggle Volume Normalizer"
                  aria-pressed={audioSettings.normalizerEnabled}
                />
              </div>
              <div className="setting-row-inline">
                <span>Preamp Gain ({audioSettings.preampDb >= 0 ? '+' : ''}{audioSettings.preampDb} dB)</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={audioSettings.preampDb}
                  onChange={(e) => onUpdateAudio({ preampDb: Number(e.target.value) })}
                  aria-label="Preamp Gain"
                />
              </div>
              <div className="setting-row-inline">
                <span>Output Audio Device</span>
                <select
                  className="compact-select"
                  value={audioSettings.outputDeviceId}
                  onChange={(e) => onUpdateAudio({ outputDeviceId: e.target.value })}
                  aria-label="Output Audio Device"
                >
                  <option value="default">Default System Output</option>
                  {audioDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || 'Audio Device'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : subTab === 'effects' ? (
            <div className="info-box" style={{ flex: 1, gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div className="info-box-header" style={{ borderBottom: 0, paddingBottom: 0 }}>DSP Enhancement Modules</div>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() =>
                    onUpdateAudio({
                      bassBoostEnabled: false,
                      bassBoostDb: 0,
                      trebleBoostEnabled: false,
                      trebleBoostDb: 0,
                      surroundEnabled: false,
                      surroundDb: 0
                    })
                  }
                >
                  Reset Effects
                </button>
              </div>
              <div className="setting-row-inline">
                <div>
                  <div style={{ fontWeight: 700 }}>Bass Boost (Low-Shelf 80 Hz)</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Adds sub-bass weight and punch (+{audioSettings.bassBoostDb} dB)</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={audioSettings.bassBoostDb}
                    onChange={(e) => onUpdateAudio({ bassBoostEnabled: true, bassBoostDb: Number(e.target.value) })}
                    aria-label="Bass Boost Level"
                  />
                  <button
                    type="button"
                    className={`btn btn-xs ${audioSettings.bassBoostEnabled ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => onUpdateAudio({ bassBoostEnabled: !audioSettings.bassBoostEnabled })}
                  >
                    {audioSettings.bassBoostEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
              <div className="setting-row-inline">
                <div>
                  <div style={{ fontWeight: 700 }}>Treble Boost (High-Shelf 10 kHz)</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Enhances vocal clarity and sparkle (+{audioSettings.trebleBoostDb} dB)</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={audioSettings.trebleBoostDb}
                    onChange={(e) => onUpdateAudio({ trebleBoostEnabled: true, trebleBoostDb: Number(e.target.value) })}
                    aria-label="Treble Boost Level"
                  />
                  <button
                    type="button"
                    className={`btn btn-xs ${audioSettings.trebleBoostEnabled ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => onUpdateAudio({ trebleBoostEnabled: !audioSettings.trebleBoostEnabled })}
                  >
                    {audioSettings.trebleBoostEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
              <div className="setting-row-inline">
                <div>
                  <div style={{ fontWeight: 700 }}>Spatial Surround Presence</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Widens stereo soundstage and cinema ambience (+{audioSettings.surroundDb} dB)</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={audioSettings.surroundDb}
                    onChange={(e) => onUpdateAudio({ surroundEnabled: true, surroundDb: Number(e.target.value) })}
                    aria-label="Surround Sound Level"
                  />
                  <button
                    type="button"
                    className={`btn btn-xs ${audioSettings.surroundEnabled ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => onUpdateAudio({ surroundEnabled: !audioSettings.surroundEnabled })}
                  >
                    {audioSettings.surroundEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            </div>
          ) : subTab === 'presets' ? (
            <div className="info-box" style={{ flex: 1 }}>
              <div className="info-box-header">Sound Profiles &amp; Frequency Curves</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
                {Object.entries(EQ_PRESETS).map(([name, profile]) => {
                  const isActive = audioSettings.equalizerPreset === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`quick-tile-btn ${isActive ? 'primary' : ''}`}
                      style={{ alignItems: 'stretch', padding: '10px' }}
                      onClick={() => applyPreset(name)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 700 }}>
                        <span>{name}</span>
                        {isActive && <span style={{ fontSize: 10 }}>ACTIVE</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', height: 28, gap: 2, marginTop: 4 }}>
                        {profile.bands.map((val, idx) => (
                          <span
                            key={idx}
                            style={{
                              flex: 1,
                              height: `${Math.max(12, Math.round(((val + 12) / 24) * 100))}%`,
                              borderRadius: 2,
                              background: isActive ? '#fff' : 'var(--accent-bright)',
                              opacity: isActive ? 0.9 : 0.7
                            }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : subTab === 'balance' ? (
            <div className="info-box" style={{ flex: 1, gap: 14 }}>
              <div className="info-box-header">Stereo Balance &amp; Channel Panning</div>
              <div className="setting-row-inline">
                <div>
                  <div style={{ fontWeight: 700 }}>Left / Right Stereo Pan</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {audioSettings.balance === 0
                      ? 'Centered (0.0)'
                      : audioSettings.balance < 0
                      ? `Left ${Math.round(Math.abs(audioSettings.balance) * 100)}%`
                      : `Right ${Math.round(audioSettings.balance * 100)}%`}
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => onUpdateAudio({ balance: 0 })}>
                  Center (0.0)
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <strong style={{ width: 26 }}>L</strong>
                <input
                  type="range"
                  style={{ flex: 1 }}
                  min={-1}
                  max={1}
                  step={0.05}
                  value={audioSettings.balance}
                  onChange={(e) => onUpdateAudio({ balance: Number(e.target.value) })}
                  aria-label="Stereo Balance"
                />
                <strong style={{ width: 26, textAlign: 'right' }}>R</strong>
              </div>
              <div className="setting-row-inline">
                <span>Master Output Level ({Math.round((muted ? 0 : volume) * 100)}%)</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={muted ? 0 : volume}
                    onChange={(e) => onChangeVolume(Number(e.target.value))}
                    aria-label="Master Output Volume"
                  />
                  <button type="button" className="btn btn-secondary btn-xs" onClick={onToggleMute}>
                    {muted ? 'Unmute' : 'Mute'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="eq-rack-10">
              <div className="eq-db-axis">
                <span>+12 dB</span>
                <span>+6 dB</span>
                <span>0 dB</span>
                <span>-6 dB</span>
                <span>-12 dB</span>
              </div>
              {EQ_LABELS.map((freq, idx) => {
                const db = audioSettings.bands[idx] ?? 0;
                return (
                  <div key={freq} className="eq-channel">
                    <div className="eq-fader-track">
                      <input
                        type="range"
                        className="eq-fader-input"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={db}
                        onChange={(e) => {
                          const next = [...audioSettings.bands];
                          next[idx] = Number(e.target.value);
                          onUpdateAudio({ equalizerEnabled: true, equalizerPreset: 'Custom', bands: next });
                        }}
                        aria-label={`${freq} gain`}
                      />
                    </div>
                    <span className="eq-freq-pill">{freq}</span>
                    <span className="eq-val-pill">
                      {db >= 0 ? '+' : ''}
                      {db.toFixed(1)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom 5 Audio Controls */}
          <div className="knob-row">
            <RotaryGauge
              label="Bass Boost"
              valueText={`+${audioSettings.bassBoostDb} dB`}
              pct={audioSettings.bassBoostDb / 12}
              enabled={audioSettings.bassBoostEnabled}
              onToggle={() => onUpdateAudio({ bassBoostEnabled: !audioSettings.bassBoostEnabled })}
              min={0}
              max={12}
              value={audioSettings.bassBoostDb}
              onChange={(val) => onUpdateAudio({ bassBoostEnabled: true, bassBoostDb: val })}
            />
            <RotaryGauge
              label="Treble Boost"
              valueText={`+${audioSettings.trebleBoostDb} dB`}
              pct={audioSettings.trebleBoostDb / 12}
              enabled={audioSettings.trebleBoostEnabled}
              onToggle={() => onUpdateAudio({ trebleBoostEnabled: !audioSettings.trebleBoostEnabled })}
              min={0}
              max={12}
              value={audioSettings.trebleBoostDb}
              onChange={(val) => onUpdateAudio({ trebleBoostEnabled: true, trebleBoostDb: val })}
            />
            <RotaryGauge
              label="Surround Sound"
              valueText={`+${audioSettings.surroundDb} dB`}
              pct={audioSettings.surroundDb / 12}
              enabled={audioSettings.surroundEnabled}
              onToggle={() => onUpdateAudio({ surroundEnabled: !audioSettings.surroundEnabled })}
              min={0}
              max={12}
              value={audioSettings.surroundDb}
              onChange={(val) => onUpdateAudio({ surroundEnabled: true, surroundDb: val })}
            />
            <div className="knob-card" style={{ justifyContent: 'center' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)' }}>Balance</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', marginTop: 14 }}>
                <span style={{ fontSize: 11, fontWeight: 700, flexShrink: 0 }}>L</span>
                <input
                  type="range"
                  style={{ flex: 1, minWidth: 0, width: '100%' }}
                  min={-1}
                  max={1}
                  step={0.1}
                  value={audioSettings.balance}
                  onChange={(e) => onUpdateAudio({ balance: Number(e.target.value) })}
                  aria-label="Stereo balance"
                />
                <span style={{ fontSize: 11, fontWeight: 700, flexShrink: 0 }}>R</span>
              </div>
              <strong style={{ marginTop: 10 }}>{audioSettings.balance.toFixed(1)}</strong>
            </div>
            <div className="knob-card">
              <RotaryGauge
                label="Master Volume"
                valueText={`${Math.round((muted ? 0 : volume) * 100)}%`}
                pct={muted ? 0 : volume}
                min={0}
                max={1}
                step={0.02}
                value={muted ? 0 : volume}
                onChange={onChangeVolume}
              />
              <button type="button" className="icon-btn" onClick={onToggleMute} title="Mute / Unmute" aria-label={muted ? 'Unmute' : 'Mute'}>
                {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="resizer" onMouseDown={(e) => onStartResize('right', e.clientX)} />

      {/* Right Presets Column */}
      <aside className="gaming-panel" style={{ width: rightWidth, flexShrink: 0 }}>
        <div className="panel-scroll">
          <div className="section-cap">
            <span>Presets</span>
          </div>
          <form onSubmit={saveCustomPreset} style={{ display: 'flex', gap: 5, marginBottom: 6 }}>
            <input
              type="text"
              className="text-input"
              placeholder="Save preset as..."
              value={customPresetName}
              onChange={(e) => setCustomPresetName(e.target.value)}
              style={{ flex: 1, minWidth: 0, fontSize: 11.5, padding: '5px 8px' }}
            />
            <button type="submit" className="btn btn-primary btn-xs" title="Save Custom EQ Preset">
              <Plus size={13} />
            </button>
          </form>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {(audioSettings.customPresets || []).map((cp) => {
              const active = audioSettings.equalizerPreset === cp.name;
              return (
                <div key={cp.name} className={`nav-item ${active ? 'active' : ''}`} style={{ padding: '4px 8px' }}>
                  <button
                    type="button"
                    style={{ background: 'none', border: 0, color: 'inherit', flex: 1, textAlign: 'left', padding: 0, cursor: 'pointer', fontSize: 12 }}
                    onClick={() => applyPreset(cp.name)}
                  >
                    ★ {cp.name}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 20, height: 20, color: '#ff5268' }}
                    onClick={() => deleteCustomPreset(cp.name)}
                    title="Delete custom preset"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
            {[...Object.keys(EQ_PRESETS), 'Custom'].map((preset) => {
              const active = audioSettings.equalizerPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  className={`nav-item ${active ? 'active' : ''}`}
                  onClick={() =>
                    preset === 'Custom'
                      ? onUpdateAudio({ equalizerEnabled: true, equalizerPreset: 'Custom' })
                      : applyPreset(preset)
                  }
                >
                  <span>{preset}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </>
  );
};
