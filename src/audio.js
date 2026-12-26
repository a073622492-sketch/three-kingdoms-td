// 雙軌音效系統：內建 Web Audio 古風五聲音階 BGM + 全套打擊／大招 SFX + 熱插拔 MP3 語音／音樂槽位

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.sfxMuted = false;
    this.bgmMuted = false;
    this.bgmTimer = null;
    this.bgmMode = 'none'; // 'title' | 'battle' | 'boss' | 'none'
    this.bgmStep = 0;
    this.externalBgm = {};
    this.externalAudioEl = null;
    this.voiceCache = new Map();
    this.lastSfxTime = {};
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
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
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleSfx() {
    this.sfxMuted = !this.sfxMuted;
    if (this.sfxGain) this.sfxGain.gain.value = this.sfxMuted ? 0 : 0.45;
    return !this.sfxMuted;
  }

  toggleBgm() {
    this.bgmMuted = !this.bgmMuted;
    if (this.bgmGain) this.bgmGain.gain.value = this.bgmMuted ? 0 : 0.24;
    if (this.externalAudioEl) this.externalAudioEl.muted = this.bgmMuted;
    return !this.bgmMuted;
  }

  // Throttle repeated SFX so dense waves stay crisp and pleasant
  canPlay(key, minMs = 65) {
    if (this.sfxMuted || !this.ctx) return false;
    const now = performance.now();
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
    osc.frequency.setValueAtTime(freq, t);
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
    const buf = this.ctx.createBuffer(1, Math.floor(sampleRate * dur), sampleRate);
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

  // ==================== SFX ====================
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

  playWaveStart(isBoss = false) {
    this.unlock();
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

  playAttack(role, vfx) {
    if (!this.canPlay(`atk_${role}`, role === 'archer' ? 75 : 95)) return;
    if (role === 'vanguard') {
      this.playNoise(0.11, 2200, 0.16, 'bandpass');
      this.playTone(320, 0.12, 'sawtooth', 0.11, 120);
    } else if (role === 'archer') {
      this.playTone(720, 0.07, 'triangle', 0.11, 260);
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
    // Try hot-pluggable voice line first (assets/audio/voice_<id>.mp3)
    this.tryPlayVoice(generalId);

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
      this.playNoise(0.65, 600, 0.28, 'lowpass');
      this.playTone(160, 0.5, 'sawtooth', 0.18, 55);
    } else if (id === 'bagua') {
      [293.66, 440, 587.33].forEach((n, i) => this.playTone(n, 0.45, 'sine', 0.16, n * 0.9, i * 0.06));
    } else {
      [392, 523.25, 659.25, 783.99].forEach((n, i) => this.playTone(n, 0.32, 'triangle', 0.18, null, i * 0.06));
    }
  }

  tryPlayVoice(generalId) {
    if (this.sfxMuted) return;
    if (this.voiceCache.has(generalId)) {
      const a = this.voiceCache.get(generalId);
      if (a) {
        a.currentTime = 0;
        a.play().catch(() => {});
      }
      return;
    }
    const url = `assets/audio/voice_${generalId}.mp3`;
    const a = new Audio(url);
    a.volume = 0.75;
    a.addEventListener('error', () => this.voiceCache.set(generalId, null), { once: true });
    a.addEventListener('canplaythrough', () => {
      this.voiceCache.set(generalId, a);
    }, { once: true });
    this.voiceCache.set(generalId, null);
  }

  // ==================== BGM (Pentatonic Guzheng + War Drums) ====================
  setBgmMode(mode) {
    if (this.bgmMode === mode) return;
    this.bgmMode = mode;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.externalAudioEl) {
      this.externalAudioEl.pause();
      this.externalAudioEl = null;
    }
    if (mode === 'none') return;

    // Optional external BGM file check (assets/audio/bgm_<mode>.mp3)
    const extUrl = `assets/audio/bgm_${mode}.mp3`;
    const probe = new Audio();
    probe.src = extUrl;
    probe.loop = true;
    probe.volume = 0.35;
    probe.muted = this.bgmMuted;
    let usedExternal = false;
    probe.addEventListener('canplaythrough', () => {
      if (this.bgmMode !== mode || usedExternal) return;
      usedExternal = true;
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
      this.externalAudioEl = probe;
      probe.play().catch(() => {});
    }, { once: true });

    // Built-in Web Audio pentatonic BGM
    const stepMs = mode === 'title' ? 520 : mode === 'boss' ? 210 : 285;
    this.bgmStep = 0;
    this.bgmTimer = setInterval(() => this.tickBgm(), stepMs);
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
