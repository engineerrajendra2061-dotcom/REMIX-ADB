(function (global) {
  'use strict';

  const SCENES = {
    'rainy-cafe': { title: 'Rainy Midnight Cafe', subtitle: 'Built-in Study Spot • Gentle Rain' },
    'fireplace': { title: 'Warm Fireplace Study', subtitle: 'Built-in Study Spot • Hearth Embers' },
    'kyoto-twilight': { title: 'Kyoto Twilight Window', subtitle: 'Built-in Study Spot • Dusk Fireflies' },
    'focus-aura': { title: 'Minimal Focus Aura', subtitle: 'Built-in Study Spot • Calm Breathing' }
  };

  class AmbientEngine {
    constructor(canvasEl) {
      this.canvas = canvasEl;
      this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
      this.scene = 'rainy-cafe';
      this.running = false;
      this.rafId = null;
      this.particles = [];
      this.time = 0;

      // Web Audio synthesized noise & chime
      this.audioCtx = null;
      this.noiseSource = null;
      this.noiseGain = null;
      this.audioActive = false;
      this.volume = 0.35;
    }

    getSceneMeta(sceneId) {
      return SCENES[sceneId] || SCENES['rainy-cafe'];
    }

    setScene(sceneId) {
      this.scene = SCENES[sceneId] ? sceneId : 'rainy-cafe';
      this._initParticles();
    }

    start() {
      if (!this.ctx) return;
      if (this.running) return;
      this.running = true;
      this._initParticles();
      const loop = () => {
        if (!this.running) return;
        this.time += 0.016;
        this._draw();
        this.rafId = global.requestAnimationFrame(loop);
      };
      this.rafId = global.requestAnimationFrame(loop);
    }

    stop() {
      this.running = false;
      if (this.rafId) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.stopAudio();
    }

    setVolume(val) {
      this.volume = Math.max(0, Math.min(1, Number(val) || 0));
      if (this.noiseGain && this.audioCtx) {
        this.noiseGain.gain.setTargetAtTime(this.volume * 0.22, this.audioCtx.currentTime, 0.08);
      }
    }

    toggleAudio() {
      if (this.audioActive) {
        this.stopAudio();
        return false;
      }
      this.startAudio();
      return this.audioActive;
    }

    startAudio() {
      try {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return;
        if (!this.audioCtx) this.audioCtx = new AudioCtx();
        if (this.audioCtx.state === 'suspended') {
          this.audioCtx.resume();
        }
        if (this.noiseSource) return;

        // Soft filtered brown-ish rain noise generated locally
        const bufferSize = this.audioCtx.sampleRate * 3;
        const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.03 * white) / 1.03;
          data[i] = lastOut * 2.8;
        }

        const source = this.audioCtx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const filter = this.audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 620;

        const gain = this.audioCtx.createGain();
        gain.gain.value = this.volume * 0.22;

        source.connect(filter);
        filter.connect(gain);
        gain.connect(this.audioCtx.destination);
        source.start();

        this.noiseSource = source;
        this.noiseGain = gain;
        this.audioActive = true;
      } catch (_err) {
        this.audioActive = false;
      }
    }

    stopAudio() {
      if (this.noiseSource) {
        try {
          this.noiseSource.stop();
          this.noiseSource.disconnect();
        } catch (_err) {}
        this.noiseSource = null;
      }
      this.noiseGain = null;
      this.audioActive = false;
    }

    playChime() {
      try {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return;
        if (!this.audioCtx) this.audioCtx = new AudioCtx();
        if (this.audioCtx.state === 'suspended') {
          this.audioCtx.resume();
        }
        const now = this.audioCtx.currentTime;
        const freqs = [523.25, 659.25, 783.99];
        freqs.forEach((f, idx) => {
          const osc = this.audioCtx.createOscillator();
          const gain = this.audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, now + idx * 0.14);
          gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
          gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.14 + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 1.1);
          osc.connect(gain);
          gain.connect(this.audioCtx.destination);
          osc.start(now + idx * 0.14);
          osc.stop(now + idx * 0.14 + 1.15);
        });
      } catch (_err) {}
    }

    _initParticles() {
      const w = this.canvas ? this.canvas.width : 1280;
      const h = this.canvas ? this.canvas.height : 720;
      this.particles = [];

      const count = this.scene === 'rainy-cafe' ? 120 : this.scene === 'fireplace' ? 65 : 42;
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.9,
          vy: this.scene === 'rainy-cafe' ? 6 + Math.random() * 6 : -(0.6 + Math.random() * 1.4),
          size: 1.5 + Math.random() * 3.5,
          alpha: 0.25 + Math.random() * 0.6,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    _draw() {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;

      if (this.scene === 'rainy-cafe') {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#0a101d');
        bg.addColorStop(0.55, '#131d31');
        bg.addColorStop(1, '#1d1614');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Warm cafe window bokeh circles
        const bokeh = [
          { x: w * 0.22, y: h * 0.42, r: 95, c: 'rgba(245, 166, 35, 0.14)' },
          { x: w * 0.36, y: h * 0.5, r: 68, c: 'rgba(255, 198, 107, 0.12)' },
          { x: w * 0.72, y: h * 0.44, r: 110, c: 'rgba(56, 189, 248, 0.11)' },
          { x: w * 0.84, y: h * 0.56, r: 58, c: 'rgba(245, 166, 35, 0.16)' }
        ];
        bokeh.forEach((b, idx) => {
          const drift = Math.sin(this.time * 0.4 + idx) * 8;
          ctx.beginPath();
          ctx.arc(b.x + drift, b.y, b.r, 0, Math.PI * 2);
          ctx.fillStyle = b.c;
          ctx.fill();
        });

        // Window frame sill
        ctx.fillStyle = 'rgba(10, 12, 18, 0.65)';
        ctx.fillRect(0, h * 0.78, w, h * 0.22);
        ctx.fillRect(w * 0.49, 0, 14, h * 0.78);

        // Rain streaks
        ctx.strokeStyle = 'rgba(186, 214, 247, 0.35)';
        ctx.lineWidth = 1.4;
        for (const p of this.particles) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 3, p.y + 18);
          ctx.stroke();
          p.y += p.vy;
          p.x -= 0.7;
          if (p.y > h) {
            p.y = -20;
            p.x = Math.random() * w;
          }
          if (p.x < 0) p.x = w;
        }
      } else if (this.scene === 'fireplace') {
        const flicker = 0.04 * Math.sin(this.time * 6.5) + 0.02 * Math.cos(this.time * 11);
        const bg = ctx.createRadialGradient(w * 0.5, h * 0.78, 30, w * 0.5, h * 0.68, w * 0.65);
        bg.addColorStop(0, `rgba(255, 145, 45, ${0.42 + flicker})`);
        bg.addColorStop(0.35, 'rgba(138, 48, 16, 0.36)');
        bg.addColorStop(1, '#0d090b');
        ctx.fillStyle = '#0d090b';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Glowing flame silhouettes
        for (let i = 0; i < 4; i++) {
          const cx = w * (0.43 + i * 0.045);
          const fh = 120 + Math.sin(this.time * 5 + i * 1.4) * 22;
          ctx.beginPath();
          ctx.ellipse(cx, h * 0.78 - fh * 0.3, 36, fh * 0.55, 0, 0, Math.PI * 2);
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 174, 66, 0.28)' : 'rgba(249, 115, 22, 0.24)';
          ctx.fill();
        }

        // Rising embers
        for (const p of this.particles) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 186, 92, ${p.alpha})`;
          ctx.fill();
          p.y += p.vy;
          p.x += Math.sin(this.time * 2 + p.phase) * 0.6;
          if (p.y < 0) {
            p.y = h * 0.85;
            p.x = w * 0.3 + Math.random() * (w * 0.4);
          }
        }
      } else if (this.scene === 'kyoto-twilight') {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#13162d');
        bg.addColorStop(0.55, '#2b2448');
        bg.addColorStop(1, '#10141f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Distant horizon hills
        ctx.fillStyle = '#0d101b';
        ctx.beginPath();
        ctx.moveTo(0, h * 0.68);
        ctx.quadraticCurveTo(w * 0.28, h * 0.56, w * 0.56, h * 0.66);
        ctx.quadraticCurveTo(w * 0.8, h * 0.54, w, h * 0.67);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();

        // Floating golden fireflies
        for (const p of this.particles) {
          const glow = 0.3 + 0.5 * Math.abs(Math.sin(this.time * 1.4 + p.phase));
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 1.3, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(253, 224, 114, ${glow})`;
          ctx.fill();
          p.x += Math.cos(this.time * 0.7 + p.phase) * 0.45;
          p.y += Math.sin(this.time * 0.5 + p.phase) * 0.35;
        }
      } else {
        // Minimal Focus Aura
        ctx.fillStyle = '#0b1018';
        ctx.fillRect(0, 0, w, h);
        const pulse = 1 + 0.08 * Math.sin(this.time * 0.9);
        for (let r = 3; r >= 1; r--) {
          ctx.beginPath();
          ctx.arc(w / 2, h / 2, r * 78 * pulse, 0, Math.PI * 2);
          ctx.fillStyle = r === 1 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(56, 189, 248, 0.06)';
          ctx.fill();
        }
      }
    }
  }

  global.AmbientEngine = AmbientEngine;
})(window);
