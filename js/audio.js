(function (global) {
  'use strict';

  const DrehGame = (global.DrehGame = global.DrehGame || {});
  const { storageGet, storageSet } = DrehGame.Utils;

  const MUTE_KEY = 'drehschritt_muted_v1';
  // Tiny valid 1-sample silent PCM WAV to switch iOS WebKit into playback audio session
  // so sounds play reliably on iPhones even when the physical side Silent switch is on.
  const SILENT_WAV_DATA_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  let ctx = null;
  let muted = Boolean(storageGet(MUTE_KEY, false));
  let htmlAudioUnlocked = false;
  let silentAudioEl = null;

  function configureAudioSession() {
    try {
      if (global.navigator && global.navigator.audioSession) {
        if (global.navigator.audioSession.type !== 'playback') {
          global.navigator.audioSession.type = 'playback';
        }
      }
    } catch (_) {
      // Ignore if AudioSession API is unavailable or restricted
    }
  }

  function unlockHtmlAudio() {
    if (htmlAudioUnlocked) return;
    try {
      if (!silentAudioEl && typeof global.Audio === 'function') {
        silentAudioEl = new global.Audio(SILENT_WAV_DATA_URI);
        silentAudioEl.setAttribute('playsinline', '');
        silentAudioEl.preload = 'auto';
        silentAudioEl.volume = 0.01;
      }
      if (silentAudioEl) {
        const p = silentAudioEl.play();
        if (p && typeof p.then === 'function') {
          p.then(function () {
            htmlAudioUnlocked = true;
            try {
              silentAudioEl.pause();
              silentAudioEl.currentTime = 0;
            } catch (_) {}
          }).catch(function () {});
        } else {
          htmlAudioUnlocked = true;
        }
      }
    } catch (_) {
      // Ignore fallback audio unlock failure
    }
  }

  function getOrCreateContext() {
    if (!ctx) {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    return ctx;
  }

  function playSilentWebAudioBuffer(audioCtx) {
    try {
      const buf = audioCtx.createBuffer(1, 1, 22050);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.start(0);
    } catch (_) {
      // Ignore if context cannot start a silent buffer yet
    }
  }

  function unlock() {
    if (muted) return;
    configureAudioSession();
    unlockHtmlAudio();

    const audioCtx = getOrCreateContext();
    if (!audioCtx) return;

    if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
      try {
        const res = audioCtx.resume();
        playSilentWebAudioBuffer(audioCtx);
        if (res && typeof res.catch === 'function') {
          res.catch(function () {});
        }
      } catch (_) {}
    } else {
      playSilentWebAudioBuffer(audioCtx);
    }
  }

  function scheduleSound(drawFn) {
    if (muted) return;
    configureAudioSession();

    const audioCtx = getOrCreateContext();
    if (!audioCtx) return;

    if (audioCtx.state === 'running') {
      drawFn(audioCtx);
      return;
    }

    // On iOS Safari, resume() is async; scheduling on a suspended context uses frozen currentTime=0
    try {
      const p = audioCtx.resume();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          if (!muted && audioCtx.state === 'running') {
            drawFn(audioCtx);
          }
        }).catch(function () {});
      }
    } catch (_) {}
  }

  // Register broad early gesture hooks so iOS Safari unlocks on the very first touchstart/touchend/click
  if (typeof global.addEventListener === 'function') {
    ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'].forEach(function (evtName) {
      global.addEventListener(
        evtName,
        function () {
          unlock();
        },
        { capture: true, passive: true }
      );
    });
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted') && !muted) {
        ctx.resume().catch(function () {});
      }
    });
  }

  function isMuted() {
    return muted;
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    storageSet(MUTE_KEY, muted);
  }

  function toggleMute() {
    setMuted(!muted);
    if (!muted) {
      unlock();
      playClick();
    }
    return muted;
  }

  function playClick() {
    scheduleSound(function (audio) {
      const now = audio.currentTime;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.045);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    });
  }

  function playStep(isLeftPivot) {
    scheduleSound(function (audio) {
      const now = audio.currentTime;

      // Cute bubbly "Plopp" alternating slightly in pitch per foot
      const baseFreq = isLeftPivot ? 250 : 215;
      const endFreq = isLeftPivot ? 450 : 390;

      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.065);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    });
  }

  function playFail() {
    scheduleSound(function (audio) {
      const now = audio.currentTime;

      // Cartoon "Boing" slide down
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.19);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.42);

      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1200, now);
      filter.frequency.exponentialRampToValueAtTime(350, now + 0.42);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.45);

      // Filtered noise "Splat!"
      const bufLen = Math.floor(audio.sampleRate * 0.14);
      const buffer = audio.createBuffer(1, bufLen, audio.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
      }
      const noise = audio.createBufferSource();
      noise.buffer = buffer;
      const nFilter = audio.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(700, now);
      nFilter.Q.setValueAtTime(1.5, now);

      const nGain = audio.createGain();
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(audio.destination);
      noise.start(now);
    });
  }

  function playWin() {
    scheduleSound(function (audio) {
      const now = audio.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const times = [0, 0.1, 0.2, 0.31];
      const durs = [0.11, 0.11, 0.11, 0.34];

      notes.forEach(function (freq, idx) {
        const t = now + times[idx];
        const d = durs[idx];
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + d);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(t);
        osc.stop(t + d + 0.02);
      });
    });
  }

  function playDogYip() {
    scheduleSound(function (audio) {
      const now = audio.currentTime;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.035);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.085);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    });
  }

  function playWhistle() {
    scheduleSound(function (audio) {
      const now = audio.currentTime;

      const osc = audio.createOscillator();
      const lfo = audio.createOscillator();
      const lfoGain = audio.createGain();
      const gain = audio.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2450, now);
      osc.frequency.linearRampToValueAtTime(2750, now + 0.08);
      osc.frequency.linearRampToValueAtTime(2350, now + 0.38);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(38, now);
      lfoGain.gain.setValueAtTime(160, now);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.025);
      gain.gain.setValueAtTime(0.1, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

      osc.connect(gain);
      gain.connect(audio.destination);

      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.43);
      lfo.stop(now + 0.43);
    });
  }

  function playKick() {
    scheduleSound(function (audio) {
      const now = audio.currentTime;

      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);

      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    });
  }

  function playGoal() {
    scheduleSound(function (audio) {
      const now = audio.currentTime;
      const notes = [783.99, 987.77, 1174.66, 1567.98];
      const times = [0, 0.08, 0.16, 0.25];
      const durs = [0.09, 0.09, 0.09, 0.28];

      notes.forEach(function (freq, idx) {
        const t = now + times[idx];
        const d = durs[idx];
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + d);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(t);
        osc.stop(t + d + 0.02);
      });
    });
  }

  DrehGame.Audio = {
    unlock,
    isMuted,
    setMuted,
    toggleMute,
    playClick,
    playStep,
    playFail,
    playWin,
    playDogYip,
    playWhistle,
    playKick,
    playGoal
  };
})(window);
