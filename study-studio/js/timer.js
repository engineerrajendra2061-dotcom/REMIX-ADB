(function (global) {
  'use strict';

  class StudyTimer {
    constructor(options) {
      this.onTick = options.onTick || function () {};
      this.onComplete = options.onComplete || function () {};
      this.durationSeconds = 25 * 60;
      this.remainingSeconds = this.durationSeconds;
      this.running = false;
      this.intervalId = null;
      this.lastTickMs = 0;
    }

    setDurationMinutes(mins) {
      const safeMins = Math.max(1, Math.min(360, Number(mins) || 25));
      this.pause();
      this.durationSeconds = Math.round(safeMins * 60);
      this.remainingSeconds = this.durationSeconds;
      this.onTick(this.remainingSeconds, this.running);
    }

    start() {
      if (this.running) return;
      if (this.remainingSeconds <= 0) {
        this.remainingSeconds = this.durationSeconds;
      }
      this.running = true;
      this.lastTickMs = Date.now();
      this.onTick(this.remainingSeconds, true);
      this.intervalId = global.setInterval(() => {
        const now = Date.now();
        const elapsed = Math.floor((now - this.lastTickMs) / 1000);
        if (elapsed <= 0) return;
        this.lastTickMs += elapsed * 1000;
        this.remainingSeconds = Math.max(0, this.remainingSeconds - elapsed);
        this.onTick(this.remainingSeconds, this.running);
        if (this.remainingSeconds <= 0) {
          this.pause();
          this.onComplete();
        }
      }, 250);
    }

    pause() {
      if (!this.running) return;
      this.running = false;
      if (this.intervalId) {
        global.clearInterval(this.intervalId);
        this.intervalId = null;
      }
      this.onTick(this.remainingSeconds, false);
    }

    reset() {
      this.pause();
      this.remainingSeconds = this.durationSeconds;
      this.onTick(this.remainingSeconds, false);
    }

    extendMinutes(mins) {
      this.remainingSeconds += Math.round(mins * 60);
      this.durationSeconds += Math.round(mins * 60);
      this.onTick(this.remainingSeconds, this.running);
    }

    static formatSeconds(sec) {
      const safe = Math.max(0, Math.floor(sec));
      const h = Math.floor(safe / 3600);
      const m = Math.floor((safe % 3600) / 60);
      const s = safe % 60;
      if (h > 0) {
        return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
      }
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
  }

  global.StudyTimer = StudyTimer;
})(window);
