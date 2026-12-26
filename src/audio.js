// 雙軌音效系統 v2.0：
// - 四大地圖專屬 BGM（一般／首領）+ 主畫面 BGM + 低音量環境音（amb_*）
// - 內建 Web Audio 古風五聲音階 BGM／音效回退（缺檔或無外部音檔時自動無縫接手）
// - 8 組戰場關鍵 SFX（sfx_*.mp3）+ 暴擊／斬殺／格擋／詔書／首領技／合擊連攜音效
// - 靜音開關即時作用於 HTMLAudio（BGM + 環境音 + SFX／語音）與 Web Audio GainNode

const KNOWN_AMBIENT_MAPS = new Set(['changban', 'chibi', 'wuzhang']);
const KNOWN_SFX_FILES = new Set([
  'bridge_roar',
  'cavalry_charge',
  'spear_flurry',
  'east_wind',
  'fire_ships',
  'naval_horn',
  'sima_arrive',
  'star_lamp',
]);

const HAS_WINDOW = typeof window !== 'undefined';
const HAS_AUDIO = typeof Audio !== 'undefined';

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;

    this.sfxMuted = false;
    this.bgmMuted = false;

    this.bgmMode = 'none'; // 'title' | 'battle' | 'boss' | 'none'
    this.currentMapId = 'hulao_pass';
    this.bgmStep = 0;
    this.bgmTimer = null;

    this.externalAudioEl = null;
    this.externalBgmUrl = null;
    this.ambientAudioEl = null;
    this.ambientUrl = null;

    this.bgmReqToken = 0;
    this.ambReqToken = 0;

    this.sfxTemplates = new Map();
    this.activeSfxEls = new Set();
    this.missingUrls = new Set();
    this.voiceCache = new Map();
    this.lastSfxTime = {};
  }

  unlock() {
    if (!HAS_WINDOW) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.bgmGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxMuted ? 0 : 0.45;
        this.bgmGain.gain.value = this.bgmMuted ? 0 : 0.24;
        this.sfxGain.connect(this.masterGain);
        this.bgmGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    // Resume pending HTMLAudio BGM / ambient once browser autoplay unlocks
    if (!this.bgmMuted) {
      if (this.externalAudioEl && this.externalAudioEl.paused && this.bgmMode !== 'none') {
        this.externalAudioEl.play().catch(() => {});
      }
      if (this.ambientAudioEl && this.ambientAudioEl.paused && this.bgmMode !== 'none' && this.bgmMode !== 'title') {
        this.ambientAudioEl.play().catch(() => {});
      }
    }
  }

  toggleSfx() {
    this.sfxMuted = !this.sfxMuted;
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.sfxMuted ? 0 : 0.45;
    }
    for (const el of this.activeSfxEls) {
      el.muted = this.sfxMuted;
      if (this.sfxMuted) {
        try { el.pause(); } catch {}
      }
    }
    if (this.sfxMuted) {
      for (const el of this.voiceCache.values()) {
        if (el) {
          el.muted = true;
          try { el.pause(); } catch {}
        }
      }
    } else {
      for (const el of this.voiceCache.values()) {
        if (el) el.muted = false;
      }
    }
    return !this.sfxMuted;
  }

  toggleBgm() {
    this.bgmMuted = !this.bgmMuted;
    if (this.bgmGain) {
      this.bgmGain.gain.value = this.bgmMuted ? 0 : 0.24;
    }
    if (this.externalAudioEl) {
      this.externalAudioEl.muted = this.bgmMuted;
      if (this.bgmMuted) {
        try { this.externalAudioEl.pause(); } catch {}
      } else if (this.bgmMode !== 'none') {
        this.externalAudioEl.play().catch(() => {});
      }
    }
    if (this.ambientAudioEl) {
      this.ambientAudioEl.muted = this.bgmMuted;
      if (this.bgmMuted) {
        try { this.ambientAudioEl.pause(); } catch {}
      } else if (this.bgmMode !== 'none' && this.bgmMode !== 'title') {
        this.ambientAudioEl.play().catch(() => {});
      }
    }
    return !this.bgmMuted;
  }

  // Throttle repeated SFX so dense waves stay crisp and pleasant
  canPlay(key, minMs = 65, requireCtx = true) {
    if (this.sfxMuted) return false;
    if (requireCtx && !this.ctx) return false;
    const now = nowMs();
    if (this.lastSfxTime[key] && now - this.lastSfxTime[key] < minMs) return false;
    this.lastSfxTime[key] = now;
    return true;
  }

  playTone(freq, dur, type = 'triangle', vol = 0.25, slideTo = null, delay = 0) {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playNoise(dur, filterFreq = 1200, vol = 0.2, type = 'bandpass', delay = 0) {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const sampleRate = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime + delay;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  trackSfxElement(el) {
    this.activeSfxEls.add(el);
    const cleanup = () => {
      this.activeSfxEls.delete(el);
    };
    el.addEventListener('ended', cleanup, { once: true });
    el.addEventListener('error', cleanup, { once: true });
    // Safety release in case 'ended' never fires (e.g. paused by mute toggle)
    setTimeout(cleanup, 6000);
  }

  // ==================== Named MP3 SFX + Fallback ====================
  playNamedSfx(name, vol = 0.72) {
    if (!name || this.sfxMuted) return false;
    this.unlock();
    if (!this.canPlay(`named_${name}`, 180, false)) return false;

    const url = `assets/audio/sfx_${name}.mp3`;
    if (HAS_AUDIO && KNOWN_SFX_FILES.has(name) && !this.missingUrls.has(url)) {
      try {
        let base = this.sfxTemplates.get(url);
        if (!base) {
          base = new Audio(url);
          base.preload = 'auto';
          base.addEventListener('error', () => {
            this.missingUrls.add(url);
            this.sfxTemplates.delete(url);
          }, { once: true });
          this.sfxTemplates.set(url, base);
        }
        const el = base.cloneNode ? base.cloneNode(true) : new Audio(url);
        try { el.currentTime = 0; } catch {}
        el.volume = Math.max(0, Math.min(1, vol));
        el.muted = this.sfxMuted;
        this.trackSfxElement(el);
        const playPromise = el.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            this.activeSfxEls.delete(el);
            this.playNamedSfxFallback(name);
          });
        }
        return true;
      } catch {
        this.missingUrls.add(url);
      }
    }

    this.playNamedSfxFallback(name);
    return false;
  }

  playNamedSfxFallback(name) {
    if (!this.ctx || this.sfxMuted) return;
    switch (name) {
      case 'bridge_roar':
        this.playTone(115, 0.52, 'sawtooth', 0.24, 58);
        this.playNoise(0.45, 580, 0.24, 'bandpass', 0.03);
        break;
      case 'cavalry_charge':
        for (let i = 0; i < 4; i++) {
          this.playTone(130, 0.09, 'sine', 0.22, 65, i * 0.09);
          this.playNoise(0.08, 900, 0.14, 'lowpass', i * 0.09);
        }
        this.playTone(220, 0.4, 'sawtooth', 0.14, 330, 0.1);
        break;
      case 'spear_flurry':
        for (let i = 0; i < 4; i++) {
          this.playNoise(0.08, 2800 + i * 350, 0.18, 'highpass', i * 0.06);
          this.playTone(540 - i * 40, 0.07, 'sawtooth', 0.09, 180, i * 0.06);
        }
        break;
      case 'east_wind':
        this.playNoise(0.85, 650, 0.22, 'bandpass');
        this.playNoise(0.65, 1600, 0.1, 'highpass', 0.12);
        this.playTone(261.63, 0.55, 'sine', 0.1, 392, 0.08);
        break;
      case 'fire_ships':
        this.playNoise(0.65, 420, 0.3, 'lowpass');
        this.playTone(150, 0.5, 'sawtooth', 0.2, 48);
        this.playNoise(0.38, 1200, 0.16, 'bandpass', 0.08);
        break;
      case 'naval_horn':
        this.playTone(130.81, 0.72, 'sawtooth', 0.2, 123.47);
        this.playTone(196.0, 0.72, 'triangle', 0.16, 185.0, 0.02);
        break;
      case 'sima_arrive':
        this.playTone(98, 0.75, 'sawtooth', 0.18, 65);
        this.playTone(146.83, 0.68, 'sine', 0.16, 110, 0.08);
        this.playNoise(0.5, 480, 0.16, 'lowpass', 0.05);
        break;
      case 'star_lamp':
        [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
          this.playTone(n, 0.38, 'triangle', 0.16, null, i * 0.065);
        });
        this.playNoise(0.28, 3200, 0.2, 'highpass', 0.05);
        break;
      default:
        this.playTone(196, 0.28, 'triangle', 0.2, 98);
        this.playNoise(0.22, 1000, 0.15, 'bandpass');
    }
  }

  // ==================== Classic & New Combat SFX ====================
  playUiClick() {
    this.unlock();
    if (!this.canPlay('ui', 40)) return;
    this.playTone(587, 0.06, 'triangle', 0.16, 784);
  }

  playBuild() {
    this.unlock();
    if (!this.canPlay('build', 80)) return;
    this.playTone(196, 0.18, 'triangle', 0.25, 110);
    this.playTone(523.25, 0.22, 'sine', 0.18, 659.25, 0.05);
    this.playTone(784, 0.28, 'sine', 0.15, null, 0.11);
  }

  playUpgrade() {
    this.unlock();
    if (!this.canPlay('upgrade', 80)) return;
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => this.playTone(n, 0.22, 'triangle', 0.18, null, i * 0.055));
  }

  playCoin() {
    if (!this.canPlay('coin', 90)) return;
    this.playTone(1174.66, 0.09, 'sine', 0.1, 1567.98);
  }

  playWaveStart(isBoss = false, mapId = null) {
    this.unlock();
    if (mapId) this.currentMapId = mapId;
    if (!this.canPlay('wave', 200)) return;
    // War drum
    this.playTone(110, 0.38, 'sine', 0.45, 52);
    this.playNoise(0.2, 320, 0.22, 'lowpass');
    if (isBoss) {
      this.playTone(88, 0.55, 'sawtooth', 0.2, 44, 0.15);
      this.playTone(196, 0.45, 'triangle', 0.22, 130, 0.2);
      this.playNoise(0.38, 650, 0.24, 'bandpass', 0.2);
    } else {
      this.playTone(130, 0.32, 'sine', 0.34, 65, 0.18);
    }
  }

  playLeak() {
    if (!this.canPlay('leak', 180)) return;
    this.playTone(174.6, 0.4, 'sawtooth', 0.18, 98);
    this.playTone(233.1, 0.35, 'triangle', 0.16, 110, 0.06);
  }

  playAttack(role, vfx, generalId = null) {
    if (!this.canPlay(`atk_${role}`, role === 'archer' ? 75 : 95)) return;
    if (role === 'vanguard') {
      this.playNoise(0.11, 2200, 0.16, 'bandpass');
      this.playTone(320, 0.12, 'sawtooth', 0.11, 120);
    } else if (role === 'archer') {
      this.playTone(generalId === 'huang_zhong' ? 620 : 720, 0.07, 'triangle', 0.11, 260);
      this.playNoise(0.06, 3600, 0.08, 'highpass');
    } else if (role === 'strategist') {
      if (vfx === 'lightning') {
        this.playNoise(0.14, 2800, 0.16, 'highpass');
        this.playTone(540, 0.16, 'sawtooth', 0.09, 140);
      } else if (vfx === 'fire') {
        this.playNoise(0.18, 820, 0.16, 'bandpass');
        this.playTone(260, 0.16, 'triangle', 0.1, 110);
      } else if (vfx === 'poison') {
        this.playNoise(0.16, 1500, 0.12, 'bandpass');
        this.playTone(340, 0.14, 'sine', 0.1, 520);
      } else {
        this.playTone(293.66, 0.2, 'sine', 0.12, 165);
      }
    } else if (role === 'siege') {
      if (vfx === 'music') {
        this.playTone(523.25, 0.2, 'triangle', 0.12, 659.25);
        this.playTone(659.25, 0.2, 'sine', 0.1, null, 0.05);
      } else {
        this.playTone(135, 0.26, 'sine', 0.26, 46);
        this.playNoise(0.22, 420, 0.18, 'lowpass');
      }
    }
  }

  playUltimate(generalId, ultType) {
    this.unlock();
    if (!this.canPlay(`ult_${generalId}`, 150)) return;
    // Hot-pluggable voice line (assets/audio/voice_<id>.mp3)
    this.tryPlayVoice(generalId);

    // Subtle iconic named SFX accents for signature heroes
    if (generalId === 'zhang_fei') {
      this.playNamedSfx('bridge_roar', 0.52);
    } else if (generalId === 'zhao_yun' || generalId === 'ma_chao' || generalId === 'zhang_liao') {
      this.playNamedSfx('spear_flurry', 0.48);
    } else if (ultType === 'fire_wall') {
      this.playNamedSfx('fire_ships', 0.45);
    }

    // Heroic gong + sweeping war drum
    this.playTone(104, 0.65, 'sine', 0.42, 44);
    this.playTone(220, 0.72, 'triangle', 0.24, 110);
    this.playNoise(0.45, 900, 0.22, 'bandpass');
    if (ultType === 'storm' || ultType === 'pierce') {
      this.playNoise(0.32, 3400, 0.24, 'highpass', 0.06);
      this.playTone(660, 0.35, 'sawtooth', 0.14, 180, 0.04);
    } else if (ultType === 'fire_wall') {
      this.playNoise(0.55, 680, 0.26, 'lowpass', 0.05);
    } else if (ultType === 'barrage') {
      [0, 0.12, 0.24, 0.36].forEach((d) => {
        this.playTone(115, 0.22, 'sine', 0.25, 42, d);
        this.playNoise(0.18, 360, 0.16, 'lowpass', d);
      });
    } else if (ultType === 'rally') {
      [392, 493.88, 587.33, 783.99, 987.77].forEach((n, i) => {
        this.playTone(n, 0.35, 'triangle', 0.16, null, i * 0.06);
      });
    }
  }

  playStratagem(id) {
    this.unlock();
    if (!this.canPlay(`strat_${id}`, 180)) return;
    if (id === 'fire') {
      this.playNamedSfx('fire_ships', 0.5);
      this.playNoise(0.65, 600, 0.28, 'lowpass');
      this.playTone(160, 0.5, 'sawtooth', 0.18, 55);
    } else if (id === 'bagua') {
      [293.66, 440, 587.33].forEach((n, i) => this.playTone(n, 0.45, 'sine', 0.16, n * 0.9, i * 0.06));
    } else {
      [392, 523.25, 659.25, 783.99].forEach((n, i) => this.playTone(n, 0.32, 'triangle', 0.18, null, i * 0.06));
    }
  }

  playCrit() {
    if (!this.canPlay('crit', 85)) return;
    this.playTone(1046.5, 0.11, 'triangle', 0.18, 1567.98);
    this.playNoise(0.08, 4200, 0.14, 'highpass');
  }

  playExecute() {
    if (!this.canPlay('exec', 130)) return;
    this.playTone(98, 0.36, 'sine', 0.36, 42);
    this.playTone(880, 0.2, 'sawtooth', 0.14, 220, 0.02);
    this.playNoise(0.16, 2600, 0.2, 'bandpass', 0.02);
  }

  playBlockClash() {
    if (!this.canPlay('clash', 110)) return;
    this.playNoise(0.075, 2900, 0.13, 'bandpass');
    this.playTone(460, 0.07, 'square', 0.06, 210);
  }

  playDecreePick() {
    this.unlock();
    if (!this.canPlay('decree', 150)) return;
    [293.66, 392.0, 440.0, 587.33, 880.0].forEach((n, i) => {
      this.playTone(n, 0.32, 'triangle', 0.17, null, i * 0.055);
    });
  }

  playBossSkill() {
    if (!this.canPlay('boss_skill', 260)) return;
    this.playTone(82.41, 0.55, 'sawtooth', 0.22, 55);
    this.playTone(123.47, 0.48, 'triangle', 0.2, 82.41, 0.06);
    this.playNoise(0.32, 620, 0.2, 'lowpass', 0.05);
  }

  playComboSkill() {
    this.unlock();
    if (!this.canPlay('combo', 280)) return;
    this.playTone(110, 0.68, 'sine', 0.38, 48);
    [293.66, 440.0, 587.33, 739.99, 880.0].forEach((n, i) => {
      this.playTone(n, 0.42, 'triangle', 0.16, null, i * 0.05);
    });
    this.playNoise(0.35, 2400, 0.18, 'highpass', 0.08);
  }

  tryPlayVoice(generalId) {
    if (this.sfxMuted || !HAS_AUDIO || !generalId) return;
    if (this.voiceCache.has(generalId)) {
      const a = this.voiceCache.get(generalId);
      if (a) {
        a.muted = this.sfxMuted;
        a.currentTime = 0;
        this.trackSfxElement(a);
        a.play().catch(() => {});
      }
      return;
    }
    const url = `assets/audio/voice_${generalId}.mp3`;
    if (this.missingUrls.has(url)) return;
    const a = new Audio(url);
    a.volume = 0.75;
    a.muted = this.sfxMuted;
    a.addEventListener('error', () => {
      this.missingUrls.add(url);
      this.voiceCache.set(generalId, null);
    }, { once: true });
    a.addEventListener('canplaythrough', () => {
      this.voiceCache.set(generalId, a);
    }, { once: true });
    this.voiceCache.set(generalId, null);
  }

  // ==================== BGM + Ambient Bed ====================
  stopAmbient() {
    this.ambReqToken++;
    if (this.ambientAudioEl) {
      try {
        this.ambientAudioEl.pause();
        this.ambientAudioEl.currentTime = 0;
      } catch {}
      this.ambientAudioEl = null;
      this.ambientUrl = null;
    }
  }

  startAmbient(mapId) {
    if (!mapId || !KNOWN_AMBIENT_MAPS.has(mapId) || !HAS_AUDIO) {
      this.stopAmbient();
      return;
    }
    const url = `assets/audio/amb_${mapId}.mp3`;
    if (this.ambientUrl === url && this.ambientAudioEl) {
      this.ambientAudioEl.muted = this.bgmMuted;
      if (!this.bgmMuted && this.ambientAudioEl.paused) {
        this.ambientAudioEl.play().catch(() => {});
      }
      return;
    }
    this.stopAmbient();
    if (this.missingUrls.has(url)) return;

    const token = ++this.ambReqToken;
    const el = new Audio();
    el.src = url;
    el.loop = true;
    el.preload = 'auto';
    el.volume = 0.18;
    el.muted = this.bgmMuted;
    this.ambientAudioEl = el;
    this.ambientUrl = url;

    el.addEventListener('error', () => {
      this.missingUrls.add(url);
      if (this.ambReqToken === token && this.ambientAudioEl === el) {
        this.ambientAudioEl = null;
        this.ambientUrl = null;
      }
    }, { once: true });

    if (!this.bgmMuted) {
      el.play().catch(() => {});
    }
  }

  stopBgm() {
    this.bgmReqToken++;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.externalAudioEl) {
      try {
        this.externalAudioEl.pause();
        this.externalAudioEl.currentTime = 0;
      } catch {}
      this.externalAudioEl = null;
      this.externalBgmUrl = null;
    }
  }

  loadBgmWithFallback(candidates, mode, token) {
    const startSynth = () => {
      if (this.bgmReqToken !== token || this.bgmMode !== mode) return;
      if (!this.bgmTimer) {
        const stepMs = mode === 'title' ? 520 : mode === 'boss' ? 210 : 285;
        this.bgmStep = 0;
        this.bgmTimer = setInterval(() => this.tickBgm(), stepMs);
      }
    };

    if (!HAS_AUDIO || !candidates.length) {
      startSynth();
      return;
    }

    const filtered = candidates.filter((u) => !this.missingUrls.has(u));
    if (!filtered.length) {
      startSynth();
      return;
    }

    const tryIndex = (idx) => {
      if (this.bgmReqToken !== token || this.bgmMode !== mode) return;
      if (idx >= filtered.length) {
        startSynth();
        return;
      }
      const url = filtered[idx];
      const el = new Audio();
      el.src = url;
      el.loop = true;
      el.preload = 'auto';
      el.volume = mode === 'boss' ? 0.4 : 0.36;
      el.muted = this.bgmMuted;

      let settled = false;
      const onError = () => {
        if (settled) return;
        settled = true;
        this.missingUrls.add(url);
        tryIndex(idx + 1);
      };
      const onReady = () => {
        if (settled) return;
        settled = true;
        if (this.bgmReqToken !== token || this.bgmMode !== mode) {
          try { el.pause(); } catch {}
          return;
        }
        if (this.bgmTimer) {
          clearInterval(this.bgmTimer);
          this.bgmTimer = null;
        }
        this.externalAudioEl = el;
        this.externalBgmUrl = url;
        if (!this.bgmMuted) {
          el.play().catch(() => {});
        }
      };

      el.addEventListener('error', onError, { once: true });
      el.addEventListener('canplaythrough', onReady, { once: true });
      // Also attach directly so unlock() can kick off playback while buffering
      this.externalAudioEl = el;
      this.externalBgmUrl = url;
      if (!this.bgmMuted) {
        el.play().catch(() => {});
      }
      // Run synth only if nothing becomes playable promptly? No — keep synth as pure error fallback
      // unless audio element reports error, avoiding double music during slow loads.
    };

    tryIndex(0);
  }

  setMapAudio(mapId, isBoss = false) {
    const resolvedMap = mapId || this.currentMapId || 'hulao_pass';
    const targetMode = isBoss ? 'boss' : 'battle';
    const primaryUrl = `assets/audio/bgm_${resolvedMap}${isBoss ? '_boss' : ''}.mp3`;
    const fallbackUrl = `assets/audio/bgm_${isBoss ? 'boss' : 'battle'}.mp3`;

    const sameMapAndMode = this.currentMapId === resolvedMap && this.bgmMode === targetMode;
    this.currentMapId = resolvedMap;
    this.startAmbient(resolvedMap);

    // Avoid restarting track if already playing the exact same mode & map
    if (sameMapAndMode && (this.externalAudioEl || this.bgmTimer)) {
      if (this.externalAudioEl) {
        this.externalAudioEl.muted = this.bgmMuted;
        if (!this.bgmMuted && this.externalAudioEl.paused) {
          this.externalAudioEl.play().catch(() => {});
        }
      }
      return;
    }

    this.stopBgm();
    this.bgmMode = targetMode;
    const token = this.bgmReqToken;
    const candidates = primaryUrl === fallbackUrl ? [primaryUrl] : [primaryUrl, fallbackUrl];
    this.loadBgmWithFallback(candidates, targetMode, token);
  }

  setBgmMode(mode, mapId = null) {
    if (mode === 'none') {
      this.bgmMode = 'none';
      this.stopBgm();
      this.stopAmbient();
      return;
    }
    if (mode === 'title') {
      this.stopAmbient();
      const titleUrl = 'assets/audio/bgm_title.mp3';
      if (this.bgmMode === 'title' && (this.externalBgmUrl === titleUrl || this.bgmTimer)) {
        if (this.externalAudioEl) {
          this.externalAudioEl.muted = this.bgmMuted;
          if (!this.bgmMuted && this.externalAudioEl.paused) {
            this.externalAudioEl.play().catch(() => {});
          }
        }
        return;
      }
      this.stopBgm();
      this.bgmMode = 'title';
      this.loadBgmWithFallback([titleUrl], 'title', this.bgmReqToken);
      return;
    }
    if (mode === 'boss') {
      this.setMapAudio(mapId || this.currentMapId, true);
      return;
    }
    this.setMapAudio(mapId || this.currentMapId, false);
  }

  tickBgm() {
    if (!this.ctx || !this.bgmGain || this.bgmMuted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    // D minor pentatonic / Shang scale (ancient Chinese feel)
    const titleSeq = [293.66, 0, 349.23, 392.0, 440.0, 0, 392.0, 349.23, 293.66, 0, 261.63, 293.66, 349.23, 0, 220.0, 0];
    const battleSeq = [293.66, 440, 349.23, 293.66, 392, 440, 523.25, 440, 293.66, 349.23, 261.63, 293.66, 220, 261.63, 293.66, 0];
    const bossSeq = [146.83, 293.66, 220, 293.66, 349.23, 293.66, 392, 349.23, 146.83, 261.63, 220, 293.66, 440, 392, 349.23, 261.63];

    const seq = this.bgmMode === 'title' ? titleSeq : this.bgmMode === 'boss' ? bossSeq : battleSeq;
    const idx = this.bgmStep % seq.length;
    const freq = seq[idx];

    if (freq > 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = this.bgmMode === 'title' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.bgmMode === 'title' ? 0.16 : 0.13, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + (this.bgmMode === 'title' ? 0.65 : 0.28));
      osc.connect(g);
      g.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + 0.7);
    }

    // Drums in battle / boss
    if (this.bgmMode !== 'title') {
      const isKick = idx % 4 === 0 || (this.bgmMode === 'boss' && idx % 4 === 2);
      if (isKick) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(this.bgmMode === 'boss' ? 98 : 108, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
        g.gain.setValueAtTime(this.bgmMode === 'boss' ? 0.42 : 0.26, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(g);
        g.connect(this.bgmGain);
        osc.start(t);
        osc.stop(t + 0.22);
      }
      if (idx % 2 === 1 && this.bgmMode === 'boss') {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(640, t);
        g.gain.setValueAtTime(0.025, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        osc.connect(g);
        g.connect(this.bgmGain);
        osc.start(t);
        osc.stop(t + 0.05);
      }
    }

    this.bgmStep++;
  }
}

export const audio = new AudioEngine();
