import { useEffect, useRef } from 'react';
import { AppSettings } from '../types/models';
import { clamp } from '../utils/formatters';

export const EQ_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
export const EQ_LABELS = ['60 Hz', '170 Hz', '310 Hz', '600 Hz', '1 kHz', '3 kHz', '6 kHz', '12 kHz', '14 kHz', '16 kHz'];

export const EQ_PRESETS: Record<string, { preamp: number; bands: number[] }> = {
  Rock: { preamp: 0, bands: [6, 4, 2, 1, 0, 1, 3, 5, 4, 2] },
  Pop: { preamp: 0, bands: [-1, 2, 4, 4, 2, 0, -1, 1, 3, 3] },
  Classical: { preamp: 0, bands: [4, 3, 2, 0, -1, 0, 1, 3, 4, 4] },
  Jazz: { preamp: 0, bands: [3, 2, 1, 2, -1, -1, 1, 2, 3, 4] },
  Movie: { preamp: 1, bands: [5, 4, 2, 0, -1, 1, 2, 3, 4, 3] },
  Dance: { preamp: 1, bands: [6, 5, 2, 0, 1, 3, 4, 4, 3, 2] },
  Vocal: { preamp: 0, bands: [-3, -2, -1, 2, 5, 5, 3, 1, 0, -1] },
  'Bass Boost': { preamp: 0, bands: [8, 6, 4, 2, 0, 0, 0, 1, 1, 1] },
  'Treble Boost': { preamp: 0, bands: [-1, 0, 0, 0, 1, 3, 5, 7, 8, 8] },
  Flat: { preamp: 0, bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
};

export function useAudioEqualizer(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  audioSettings: AppSettings['audio'],
  isPlaying: boolean
): React.RefObject<AnalyserNode | null> {
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const preampRef = useRef<GainNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const bassBoostRef = useRef<BiquadFilterNode | null>(null);
  const trebleBoostRef = useRef<BiquadFilterNode | null>(null);
  const surroundDryRef = useRef<GainNode | null>(null);
  const surroundWetRef = useRef<GainNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);
  const pannerRef = useRef<StereoPannerNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const attachedElRef = useRef<HTMLVideoElement | null>(null);

  const shouldInitGraph =
    audioSettings.equalizerEnabled ||
    audioSettings.bassBoostEnabled ||
    audioSettings.trebleBoostEnabled ||
    audioSettings.surroundEnabled ||
    audioSettings.normalizerEnabled ||
    Math.abs(audioSettings.balance) > 0.01 ||
    isPlaying;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !shouldInitGraph) return;

    try {
      if (!ctxRef.current) {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctxRef.current = new AudioCtx();
      }
      const ctx = ctxRef.current;

      if (attachedElRef.current !== el) {
        attachedElRef.current = el;
        sourceRef.current = ctx.createMediaElementSource(el);
        preampRef.current = ctx.createGain();

        const filters = EQ_FREQUENCIES.map((freq, idx) => {
          const f = ctx.createBiquadFilter();
          f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
          f.frequency.value = freq;
          f.Q.value = 1.4;
          f.gain.value = 0;
          return f;
        });

        const bass = ctx.createBiquadFilter();
        bass.type = 'lowshelf';
        bass.frequency.value = 90;
        bass.gain.value = 0;

        const treble = ctx.createBiquadFilter();
        treble.type = 'highshelf';
        treble.frequency.value = 8500;
        treble.gain.value = 0;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -24;
        compressor.knee.value = 30;
        compressor.ratio.value = 1; // 1 = bypass until normalizer enabled
        compressor.attack.value = 0.005;
        compressor.release.value = 0.2;

        const dryGain = ctx.createGain();
        dryGain.gain.value = 1;
        const wetGain = ctx.createGain();
        wetGain.gain.value = 0;
        const delay = ctx.createDelay(0.1);
        delay.delayTime.value = 0.014;

        const panner = ctx.createStereoPanner();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.78;

        sourceRef.current.connect(preampRef.current);
        let prev: AudioNode = preampRef.current;
        for (const f of filters) {
          prev.connect(f);
          prev = f;
        }
        prev.connect(bass);
        bass.connect(treble);
        treble.connect(compressor);

        // Surround blend parallel path
        compressor.connect(dryGain);
        compressor.connect(delay);
        delay.connect(wetGain);

        dryGain.connect(panner);
        wetGain.connect(panner);
        panner.connect(analyser);
        analyser.connect(ctx.destination);

        filtersRef.current = filters;
        bassBoostRef.current = bass;
        trebleBoostRef.current = treble;
        compressorRef.current = compressor;
        surroundDryRef.current = dryGain;
        surroundWetRef.current = wetGain;
        pannerRef.current = panner;
        analyserRef.current = analyser;
      }

      if (ctx.state === 'suspended' && isPlaying) {
        ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore if MediaElementSource cannot attach on restricted cross-origin stream
    }
  }, [videoRef, shouldInitGraph, isPlaying]);

  useEffect(() => {
    const preamp = preampRef.current;
    const filters = filtersRef.current;
    if (!preamp || !filters.length) return;

    if (!audioSettings.equalizerEnabled) {
      preamp.gain.value = 1;
      filters.forEach((f) => {
        f.gain.value = 0;
      });
    } else {
      preamp.gain.value = Math.pow(10, clamp(audioSettings.preampDb, -12, 12) / 20);
      filters.forEach((f, idx) => {
        f.gain.value = clamp(audioSettings.bands[idx] ?? 0, -12, 12);
      });
    }

    if (bassBoostRef.current) {
      bassBoostRef.current.gain.value = audioSettings.bassBoostEnabled ? clamp(audioSettings.bassBoostDb, 0, 12) : 0;
    }
    if (trebleBoostRef.current) {
      trebleBoostRef.current.gain.value = audioSettings.trebleBoostEnabled ? clamp(audioSettings.trebleBoostDb, 0, 12) : 0;
    }
    if (surroundWetRef.current && surroundDryRef.current) {
      const wet = audioSettings.surroundEnabled ? clamp(audioSettings.surroundDb / 24, 0, 0.5) : 0;
      surroundWetRef.current.gain.value = wet;
      surroundDryRef.current.gain.value = 1 - wet * 0.25;
    }
    if (pannerRef.current) {
      pannerRef.current.pan.value = clamp(audioSettings.balance, -1, 1);
    }
    if (compressorRef.current) {
      compressorRef.current.ratio.value = audioSettings.normalizerEnabled ? 8 : 1;
      compressorRef.current.threshold.value = audioSettings.normalizerEnabled ? -26 : 0;
    }
  }, [audioSettings]);

  useEffect(() => {
    const el = videoRef.current as (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!el || typeof el.setSinkId !== 'function') return;
    if (audioSettings.outputDeviceId && audioSettings.outputDeviceId !== 'default') {
      el.setSinkId(audioSettings.outputDeviceId).catch(() => {});
    } else {
      el.setSinkId('').catch(() => {});
    }
  }, [videoRef, audioSettings.outputDeviceId]);

  return analyserRef;
}
