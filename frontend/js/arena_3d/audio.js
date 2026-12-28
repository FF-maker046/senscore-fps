/* Web Audio API 程序化战术音效合成（离线零资源依赖） */

export class TacticalAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._buildNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  _buildNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 0.6);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  _noiseBurst({ duration = 0.08, freq = 1400, q = 0.8, type = "bandpass", gain = 0.25, delay = 0 }) {
    if (!this.ctx || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.25), t0 + duration);
    filter.Q.value = q;

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(gain, t0 + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  _tone({ startFreq = 180, endFreq = 50, duration = 0.09, type = "triangle", gain = 0.22, delay = 0 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t0 + duration);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(gain, t0 + 0.003);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playShot(weaponId) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    if (weaponId === "ak47") {
      this._tone({ startFreq: 175, endFreq: 48, duration: 0.11, type: "sawtooth", gain: 0.19 });
      this._noiseBurst({ duration: 0.11, freq: 1100, q: 0.65, gain: 0.26 });
      this._noiseBurst({ duration: 0.035, freq: 3400, q: 1.4, type: "highpass", gain: 0.11 });
    } else if (weaponId === "m4a4") {
      this._tone({ startFreq: 215, endFreq: 68, duration: 0.085, type: "triangle", gain: 0.16 });
      this._noiseBurst({ duration: 0.08, freq: 1900, q: 0.9, gain: 0.22 });
    } else if (weaponId === "m4a1s") {
      this._tone({ startFreq: 240, endFreq: 90, duration: 0.055, type: "sine", gain: 0.12 });
      this._noiseBurst({ duration: 0.06, freq: 2400, q: 1.5, gain: 0.11 });
    } else if (weaponId === "awp") {
      this._tone({ startFreq: 130, endFreq: 32, duration: 0.32, type: "sawtooth", gain: 0.26 });
      this._noiseBurst({ duration: 0.34, freq: 880, q: 0.5, gain: 0.34 });
      this._noiseBurst({ duration: 0.16, freq: 2600, q: 1.2, type: "highpass", gain: 0.13 });
      // 拉栓机械咔嚓声
      this._tone({ startFreq: 520, endFreq: 280, duration: 0.045, type: "square", gain: 0.04, delay: 0.42 });
      this._tone({ startFreq: 360, endFreq: 620, duration: 0.05, type: "square", gain: 0.04, delay: 0.55 });
    } else if (weaponId === "usps") {
      this._tone({ startFreq: 290, endFreq: 115, duration: 0.045, type: "sine", gain: 0.11 });
      this._noiseBurst({ duration: 0.048, freq: 2700, q: 1.7, gain: 0.10 });
    } else if (weaponId === "deagle") {
      this._tone({ startFreq: 155, endFreq: 38, duration: 0.18, type: "sawtooth", gain: 0.24 });
      this._noiseBurst({ duration: 0.16, freq: 1250, q: 0.55, gain: 0.30 });
      this._noiseBurst({ duration: 0.06, freq: 3200, q: 1.1, type: "highpass", gain: 0.14 });
    }
  }

  playHit(isHeadshot) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    if (isHeadshot) {
      // 清脆金属爆头“叮”
      this._tone({ startFreq: 1920, endFreq: 1380, duration: 0.11, type: "sine", gain: 0.16 });
      this._tone({ startFreq: 2880, endFreq: 2150, duration: 0.08, type: "triangle", gain: 0.08 });
    } else {
      this._tone({ startFreq: 420, endFreq: 140, duration: 0.045, type: "triangle", gain: 0.10 });
    }
  }

  playReload() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    this._tone({ startFreq: 320, endFreq: 180, duration: 0.04, type: "square", gain: 0.05 });
    this._tone({ startFreq: 460, endFreq: 680, duration: 0.045, type: "triangle", gain: 0.06, delay: 0.18 });
  }

  playScope() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    this._tone({ startFreq: 980, endFreq: 640, duration: 0.035, type: "sine", gain: 0.06 });
  }
}
