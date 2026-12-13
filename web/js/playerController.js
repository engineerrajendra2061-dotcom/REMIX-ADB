(function (global) {
  'use strict';

  function formatMediaTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) {
      return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  class PlayerController {
    constructor(options) {
      this.onEnded = options.onEnded || function () {};
      this.onPlayStateChange = options.onPlayStateChange || function () {};
      this.onFallbackAmbient = options.onFallbackAmbient || function () {};
      this.onNextSession = options.onNextSession || function () {};
      this.onNotice = options.onNotice || function () {};

      this.viewport = document.getElementById('playerViewport');
      this.emptyEl = document.getElementById('playerEmptyState');
      this.videoEl = document.getElementById('html5Video');
      this.embedEl = document.getElementById('embedContainer');
      this.canvasEl = document.getElementById('ambientCanvas');
      this.ambientHudEl = document.getElementById('ambientHud');
      this.ambientSceneBadge = document.getElementById('ambientSceneBadge');
      this.ambientSubCaption = document.getElementById('ambientSubCaption');
      this.ambientAudioBtn = document.getElementById('ambientAudioBtn');
      this.ambientVolumeSlider = document.getElementById('ambientVolumeSlider');

      this.errorBannerEl = document.getElementById('playerErrorBanner');
      this.errorTitleEl = document.getElementById('playerErrorTitle');
      this.errorDetailEl = document.getElementById('playerErrorDetail');
      this.errorOpenLink = document.getElementById('errorOpenExternalLink');
      this.errorUseAmbientBtn = document.getElementById('errorUseAmbientBtn');
      this.errorNextBtn = document.getElementById('errorNextSessionBtn');

      // HTML5 controls
      this.controlsBar = document.getElementById('html5ControlsBar');
      this.vTimeLabel = document.getElementById('vTimeLabel');
      this.vSeekSlider = document.getElementById('vSeekSlider');
      this.vPlayPauseBtn = document.getElementById('vPlayPauseBtn');
      this.vMuteBtn = document.getElementById('vMuteBtn');
      this.vVolumeSlider = document.getElementById('vVolumeSlider');
      this.vSpeedSelect = document.getElementById('vSpeedSelect');
      this.vLoopBtn = document.getElementById('vLoopBtn');
      this.vSetABtn = document.getElementById('vSetABtn');
      this.vSetBBtn = document.getElementById('vSetBBtn');
      this.vClearABBtn = document.getElementById('vClearABBtn');
      this.vAbStatus = document.getElementById('vAbStatus');
      this.vPipBtn = document.getElementById('vPipBtn');
      this.vFullscreenBtn = document.getElementById('vFullscreenBtn');

      // Companion mini player
      this.companionPip = document.getElementById('companionPip');
      this.companionTitle = document.getElementById('companionTitle');
      this.companionViewport = document.getElementById('companionViewport');
      this.companionAmbient = null;
      this.companionObjectUrl = null;

      this.ambientEngine = new global.AmbientEngine(this.canvasEl);
      this.activeObjectUrl = null;
      this.currentDescriptor = null;
      this.currentKind = 'empty';
      this.isPlaying = false;
      this.ytPlayer = null;
      this.ytApiPromise = null;
      this.abPointA = null;
      this.abPointB = null;
      this.loadToken = 0;

      this._bindEvents();
    }

    _bindEvents() {
      // Ambient controls
      this.ambientAudioBtn.addEventListener('click', () => {
        const active = this.ambientEngine.toggleAudio();
        this.ambientAudioBtn.setAttribute('aria-pressed', String(active));
        this.ambientAudioBtn.textContent = active ? 'Ambient Rain: On' : 'Ambient Rain: Off';
      });
      this.ambientVolumeSlider.addEventListener('input', (e) => {
        this.ambientEngine.setVolume(e.target.value);
      });

      // Fallback buttons
      this.errorUseAmbientBtn.addEventListener('click', () => this.onFallbackAmbient());
      this.errorNextBtn.addEventListener('click', () => this.onNextSession());

      // HTML5 Video events
      this.videoEl.addEventListener('timeupdate', () => {
        const dur = this.videoEl.duration || 0;
        const cur = this.videoEl.currentTime || 0;
        if (this.abPointA !== null && this.abPointB !== null && this.abPointB > this.abPointA) {
          if (cur >= this.abPointB) {
            this.videoEl.currentTime = this.abPointA;
          }
        }
        this.vTimeLabel.textContent = formatMediaTime(cur) + ' / ' + formatMediaTime(dur);
        if (dur > 0) {
          this.vSeekSlider.value = String(Math.round((cur / dur) * 1000));
        }
      });

      this.videoEl.addEventListener('loadedmetadata', () => {
        this.vTimeLabel.textContent = '00:00 / ' + formatMediaTime(this.videoEl.duration || 0);
      });

      this.videoEl.addEventListener('play', () => {
        this.isPlaying = true;
        this.vPlayPauseBtn.textContent = 'Pause';
        this.onPlayStateChange(true);
      });

      this.videoEl.addEventListener('pause', () => {
        this.isPlaying = false;
        this.vPlayPauseBtn.textContent = 'Play';
        this.onPlayStateChange(false);
      });

      this.videoEl.addEventListener('ended', () => {
        this.isPlaying = false;
        this.vPlayPauseBtn.textContent = 'Play';
        this.onPlayStateChange(false);
        this.onEnded();
      });

      this.videoEl.addEventListener('error', () => {
        if (this.currentKind === 'html5' || this.currentKind === 'local') {
          this._showError(
            'Video could not play',
            'Verify the file format (.mp4/.webm/.ogg) or direct link permissions.',
            this.currentDescriptor && this.currentDescriptor.externalUrl
          );
        }
      });

      this.vPlayPauseBtn.addEventListener('click', () => this.togglePlay());
      this.vSeekSlider.addEventListener('input', () => {
        const dur = this.videoEl.duration || 0;
        if (dur > 0) {
          this.videoEl.currentTime = (Number(this.vSeekSlider.value) / 1000) * dur;
        }
      });

      this.vMuteBtn.addEventListener('click', () => {
        this.videoEl.muted = !this.videoEl.muted;
        this.vMuteBtn.textContent = this.videoEl.muted ? 'Unmute' : 'Mute';
      });

      this.vVolumeSlider.addEventListener('input', (e) => {
        this.videoEl.volume = Number(e.target.value);
        this.videoEl.muted = this.videoEl.volume === 0;
        this.vMuteBtn.textContent = this.videoEl.muted ? 'Unmute' : 'Mute';
      });

      this.vSpeedSelect.addEventListener('change', (e) => {
        this.videoEl.playbackRate = Number(e.target.value) || 1;
      });

      this.vLoopBtn.addEventListener('click', () => {
        this.videoEl.loop = !this.videoEl.loop;
        this.vLoopBtn.setAttribute('aria-pressed', String(this.videoEl.loop));
        this.vLoopBtn.textContent = this.videoEl.loop ? 'Loop: On' : 'Loop';
      });

      this.vSetABtn.addEventListener('click', () => {
        this.abPointA = this.videoEl.currentTime || 0;
        if (this.abPointB !== null && this.abPointB <= this.abPointA) {
          this.abPointB = null;
        }
        this._updateAbUi();
      });

      this.vSetBBtn.addEventListener('click', () => {
        const t = this.videoEl.currentTime || 0;
        if (this.abPointA === null) {
          this.abPointA = 0;
        }
        if (t > this.abPointA + 0.5) {
          this.abPointB = t;
          this.videoEl.currentTime = this.abPointA;
        } else {
          this.onNotice('Set Point B after Point A.');
        }
        this._updateAbUi();
      });

      this.vClearABBtn.addEventListener('click', () => {
        this.abPointA = null;
        this.abPointB = null;
        this._updateAbUi();
      });

      this.vPipBtn.addEventListener('click', async () => {
        try {
          if (document.pictureInPictureElement) {
            await document.exitPictureInPicture();
          } else if (this.videoEl.requestPictureInPicture) {
            await this.videoEl.requestPictureInPicture();
          }
        } catch (_err) {
          this.onNotice('Picture-in-Picture is unavailable until video metadata loads.');
        }
      });

      this.vFullscreenBtn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
          this.viewport.requestFullscreen && this.viewport.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen && document.exitFullscreen().catch(() => {});
        }
      });
    }

    _updateAbUi() {
      if (this.abPointA === null && this.abPointB === null) {
        this.vAbStatus.textContent = '';
        this.vClearABBtn.classList.add('hidden');
        return;
      }
      this.vClearABBtn.classList.remove('hidden');
      const aStr = this.abPointA !== null ? formatMediaTime(this.abPointA) : '--';
      const bStr = this.abPointB !== null ? formatMediaTime(this.abPointB) : '--';
      this.vAbStatus.textContent = aStr + '→' + bStr;
    }

    _resetStageViews() {
      this.emptyEl.classList.add('hidden');
      this.videoEl.classList.add('hidden');
      this.embedEl.classList.add('hidden');
      this.canvasEl.classList.add('hidden');
      this.ambientHudEl.classList.add('hidden');
      this.controlsBar.classList.add('hidden');
      this.errorBannerEl.classList.add('hidden');

      this.videoEl.pause();
      this.videoEl.removeAttribute('src');
      this.videoEl.load();

      if (this.activeObjectUrl) {
        URL.revokeObjectURL(this.activeObjectUrl);
        this.activeObjectUrl = null;
      }

      if (this.ytPlayer && typeof this.ytPlayer.destroy === 'function') {
        try {
          this.ytPlayer.destroy();
        } catch (_err) {}
      }
      this.ytPlayer = null;
      this.embedEl.innerHTML = '';

      this.ambientEngine.stop();
      this.ambientAudioBtn.setAttribute('aria-pressed', 'false');
      this.ambientAudioBtn.textContent = 'Ambient Rain: Off';

      this.abPointA = null;
      this.abPointB = null;
      this._updateAbUi();
      this.isPlaying = false;
    }

    _showError(title, detail, externalUrl) {
      this.errorTitleEl.textContent = title;
      this.errorDetailEl.textContent = detail;
      if (externalUrl) {
        this.errorOpenLink.href = externalUrl;
        this.errorOpenLink.classList.remove('hidden');
      } else {
        this.errorOpenLink.classList.add('hidden');
      }
      this.errorBannerEl.classList.remove('hidden');
    }

    async loadDescriptor(descriptor, autoPlay) {
      const token = ++this.loadToken;
      this._resetStageViews();
      this.currentDescriptor = descriptor;

      if (!descriptor) {
        this.currentKind = 'empty';
        this.emptyEl.classList.remove('hidden');
        this.onPlayStateChange(false);
        return;
      }

      if (descriptor.kind === 'error') {
        this.currentKind = 'error';
        this.emptyEl.classList.remove('hidden');
        this._showError('Source Notice', descriptor.error || 'Could not load this video source.', descriptor.externalUrl);
        this.onPlayStateChange(false);
        return;
      }

      if (descriptor.kind === 'ambient') {
        this.currentKind = 'ambient';
        const sceneMeta = this.ambientEngine.getSceneMeta(descriptor.ambientScene);
        this.ambientSceneBadge.textContent = descriptor.displayName || sceneMeta.title;
        this.ambientSubCaption.textContent = sceneMeta.subtitle;
        this.canvasEl.classList.remove('hidden');
        this.ambientHudEl.classList.remove('hidden');
        this.ambientEngine.setScene(descriptor.ambientScene);
        this.ambientEngine.start();
        this.isPlaying = Boolean(autoPlay);
        this.onPlayStateChange(this.isPlaying);
        return;
      }

      if (descriptor.kind === 'html5') {
        this.currentKind = 'html5';
        this.videoEl.classList.remove('hidden');
        this.controlsBar.classList.remove('hidden');
        this.videoEl.src = descriptor.directUrl;
        this.videoEl.playbackRate = Number(this.vSpeedSelect.value) || 1;
        this.videoEl.volume = Number(this.vVolumeSlider.value);
        if (autoPlay) {
          this.videoEl.play().catch(() => {
            this.isPlaying = false;
            this.onPlayStateChange(false);
          });
        }
        return;
      }

      if (descriptor.kind === 'local') {
        this.currentKind = 'local';
        const file = await global.StudyStorage.getLocalMedia(descriptor.localFileId);
        if (token !== this.loadToken) return;
        if (!file) {
          this.emptyEl.classList.remove('hidden');
          this._showError(
            'Local video file missing',
            'This local file was not cached across browser sessions. Edit the session to re-select it.',
            ''
          );
          this.onPlayStateChange(false);
          return;
        }
        this.activeObjectUrl = URL.createObjectURL(file);
        this.videoEl.classList.remove('hidden');
        this.controlsBar.classList.remove('hidden');
        this.videoEl.src = this.activeObjectUrl;
        this.videoEl.playbackRate = Number(this.vSpeedSelect.value) || 1;
        this.videoEl.volume = Number(this.vVolumeSlider.value);
        if (autoPlay) {
          this.videoEl.play().catch(() => {});
        }
        return;
      }

      if (descriptor.kind === 'youtube' || descriptor.kind === 'youtube-playlist') {
        this.currentKind = descriptor.kind;
        this._mountIframe(descriptor.embedUrl, descriptor.displayName || 'YouTube Study Player', 'ytPlayerFrame');
        this.isPlaying = Boolean(autoPlay);
        this.onPlayStateChange(this.isPlaying);
        this._attachYouTubeEvents(descriptor, autoPlay, token);
        return;
      }

      // Generic iframe (Vimeo, Twitch, Google Drive, Loom, Custom embed URL)
      this.currentKind = 'iframe';
      this._mountIframe(descriptor.embedUrl, descriptor.displayName || 'Embedded Video Player');
      this.isPlaying = Boolean(autoPlay);
      this.onPlayStateChange(this.isPlaying);
    }

    _mountIframe(src, title, id) {
      this.embedEl.innerHTML = '';
      const iframe = document.createElement('iframe');
      if (id) iframe.id = id;
      iframe.src = src;
      iframe.title = title;
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      this.embedEl.appendChild(iframe);
      this.embedEl.classList.remove('hidden');
    }

    _loadYouTubeApi() {
      if (global.YT && global.YT.Player) {
        return Promise.resolve(global.YT);
      }
      if (this.ytApiPromise) {
        return this.ytApiPromise;
      }
      this.ytApiPromise = new Promise((resolve) => {
        const prevReady = global.onYouTubeIframeAPIReady;
        let settled = false;
        const timeout = global.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        }, 4500);

        global.onYouTubeIframeAPIReady = function () {
          if (typeof prevReady === 'function') prevReady();
          if (!settled) {
            settled = true;
            global.clearTimeout(timeout);
            resolve(global.YT || null);
          }
        };

        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.onerror = function () {
          if (!settled) {
            settled = true;
            global.clearTimeout(timeout);
            resolve(null);
          }
        };
        document.head.appendChild(script);
      });
      return this.ytApiPromise;
    }

    async _attachYouTubeEvents(descriptor, autoPlay, token) {
      const YT = await this._loadYouTubeApi();
      if (!YT || !YT.Player || token !== this.loadToken) return;
      const frameEl = document.getElementById('ytPlayerFrame');
      if (!frameEl) return;

      try {
        this.ytPlayer = new YT.Player('ytPlayerFrame', {
          events: {
            onReady: (e) => {
              if (token !== this.loadToken) return;
              if (autoPlay && e.target && typeof e.target.playVideo === 'function') {
                e.target.playVideo();
              }
            },
            onStateChange: (e) => {
              if (token !== this.loadToken) return;
              if (e.data === YT.PlayerState.PLAYING) {
                this.isPlaying = true;
                this.onPlayStateChange(true);
              } else if (e.data === YT.PlayerState.PAUSED) {
                this.isPlaying = false;
                this.onPlayStateChange(false);
              } else if (e.data === YT.PlayerState.ENDED) {
                this.isPlaying = false;
                this.onPlayStateChange(false);
                this.onEnded();
              }
            },
            onError: (e) => {
              if (token !== this.loadToken) return;
              const code = e && e.data;
              this._showError(
                'YouTube embed unavailable (Error ' + code + ')',
                'The uploader may restrict embedding or playback requires opening on YouTube.',
                descriptor.externalUrl
              );
            }
          }
        });
      } catch (_err) {}
    }

    togglePlay() {
      if (this.currentKind === 'html5' || this.currentKind === 'local') {
        if (this.videoEl.paused) {
          this.videoEl.play().catch(() => {});
        } else {
          this.videoEl.pause();
        }
        return;
      }

      if ((this.currentKind === 'youtube' || this.currentKind === 'youtube-playlist') && this.ytPlayer) {
        try {
          if (this.isPlaying && typeof this.ytPlayer.pauseVideo === 'function') {
            this.ytPlayer.pauseVideo();
            this.isPlaying = false;
            this.onPlayStateChange(false);
          } else if (typeof this.ytPlayer.playVideo === 'function') {
            this.ytPlayer.playVideo();
            this.isPlaying = true;
            this.onPlayStateChange(true);
          }
          return;
        } catch (_err) {}
      }

      if (this.currentKind === 'ambient') {
        if (this.isPlaying) {
          this.ambientEngine.stop();
          this.isPlaying = false;
        } else {
          this.ambientEngine.start();
          this.isPlaying = true;
        }
        this.onPlayStateChange(this.isPlaying);
        return;
      }

      // Generic iframe fallback: toggle logical play state for synced study timer
      this.isPlaying = !this.isPlaying;
      this.onPlayStateChange(this.isPlaying);
    }

    playChime() {
      this.ambientEngine.playChime();
    }

    /* Companion Favorite Place Mini-Player */
    async showCompanion(place) {
      this.hideCompanion();
      if (!place) return;
      const descriptor = global.VideoParser.resolvePlaceDescriptor(place);
      this.companionTitle.textContent = place.name;
      this.companionPip.classList.remove('hidden');
      this.companionViewport.innerHTML = '';

      if (descriptor.kind === 'ambient') {
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 270;
        this.companionViewport.appendChild(canvas);
        this.companionAmbient = new global.AmbientEngine(canvas);
        this.companionAmbient.setScene(descriptor.ambientScene);
        this.companionAmbient.start();
        return;
      }

      if (descriptor.kind === 'html5' || descriptor.kind === 'local') {
        const video = document.createElement('video');
        video.muted = true;
        video.loop = true;
        video.autoplay = true;
        video.playsInline = true;
        video.controls = true;
        if (descriptor.kind === 'local') {
          const file = await global.StudyStorage.getLocalMedia(descriptor.localFileId);
          if (!file) {
            this.companionViewport.textContent = 'Local file unavailable';
            return;
          }
          this.companionObjectUrl = URL.createObjectURL(file);
          video.src = this.companionObjectUrl;
        } else {
          video.src = descriptor.directUrl;
        }
        this.companionViewport.appendChild(video);
        video.play().catch(() => {});
        return;
      }

      if (descriptor.embedUrl) {
        const iframe = document.createElement('iframe');
        iframe.src = descriptor.embedUrl;
        iframe.title = place.name;
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        iframe.allowFullscreen = true;
        iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        this.companionViewport.appendChild(iframe);
      }
    }

    hideCompanion() {
      if (this.companionAmbient) {
        this.companionAmbient.stop();
        this.companionAmbient = null;
      }
      if (this.companionObjectUrl) {
        URL.revokeObjectURL(this.companionObjectUrl);
        this.companionObjectUrl = null;
      }
      this.companionViewport.innerHTML = '';
      this.companionPip.classList.add('hidden');
    }
  }

  global.PlayerController = PlayerController;
})(window);
