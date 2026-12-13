import React, { useEffect, useRef } from 'react';

interface SpectrumVisualizerProps {
  analyserRef: React.RefObject<AnalyserNode | null>;
  isPlaying: boolean;
  accentColor?: string;
  width?: number;
  height?: number;
}

export const SpectrumVisualizer: React.FC<SpectrumVisualizerProps> = ({
  analyserRef,
  isPlaying,
  accentColor = '#ff2a3c',
  width = 136,
  height = 28
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const bars = 22;
    const bins = new Uint8Array(32);

    const drawFrame = (live: boolean) => {
      phase += 0.08;
      ctx.clearRect(0, 0, width, height);

      const analyser = analyserRef.current;
      let hasSignal = false;
      if (analyser && live) {
        analyser.getByteFrequencyData(bins);
        hasSignal = bins.some((v) => v > 2);
      }

      const barW = Math.floor((width - (bars - 1) * 2) / bars);
      for (let i = 0; i < bars; i++) {
        let norm = 0.14;
        if (hasSignal) {
          norm = Math.max(0.1, bins[i % bins.length] / 255);
        } else if (live) {
          norm = 0.25 + 0.55 * Math.abs(Math.sin(phase + i * 0.48));
        } else {
          norm = 0.14 + 0.14 * Math.abs(Math.sin(i * 0.55));
        }

        const barH = Math.max(3, Math.round(norm * (height - 2)));
        const x = i * (barW + 2);
        const y = height - barH;

        ctx.fillStyle = accentColor;
        ctx.globalAlpha = live ? 0.55 + norm * 0.45 : 0.42 + norm * 0.3;
        ctx.fillRect(x, y, barW, barH);
      }
      ctx.globalAlpha = 1;
    };

    if (!isPlaying) {
      drawFrame(false);
      return;
    }

    const tick = () => {
      if (!document.hidden) {
        drawFrame(true);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [analyserRef, isPlaying, accentColor, width, height]);

  return <canvas ref={canvasRef} width={width} height={height} style={{ display: 'block', flexShrink: 0 }} aria-hidden="true" />;
};
