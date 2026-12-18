// 系统声音回环捕获与实时频谱分析
class MLEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.stream = null;
    this.running = false;
    this.error = null;

    this.bars = 0;
    this.bands = new Float32Array(48);
    this.wave = new Float32Array(160);
    this.level = 0;
    this.low = 0;
    this.pulse = 0;
    this.bpm = 0;
    this.active = false;
    this.lastActive = 0;
    this.pulses = [];
    this._lowAvg = 0;
    this._lastPulseAt = 0;
    this._restartTimer = null;
    this._handleDeviceChange = () => this.scheduleRestart();
  }

  buildBands(n) {
    this.bars = n;
    this.bands = new Float32Array(n);
    this.edges = new Float32Array(n + 1);
    const lo = 30;
    const hi = 16000;
    for (let i = 0; i <= n; i++) {
      this.edges[i] = lo * Math.pow(hi / lo, i / n);
    }
    // 频段权重：峰值在 1.6kHz 附近，低频快速衰减、高频缓慢衰减，让中频成为主要起伏区
    this.weights = new Float32Array(n);
    const PEAK = 1600;
    const peakW = Math.pow(PEAK / 1000, 0.65);
    for (let i = 0; i < n; i++) {
      const fc = Math.sqrt(this.edges[i] * this.edges[i + 1]);
      const w = fc < PEAK
        ? Math.pow(fc / 1000, 0.65)
        : peakW * Math.pow(PEAK / fc, 0.4);
      this.weights[i] = Math.max(0.08, Math.min(1.5, w));
    }
  }

  async start() {
    this.stop();
    this.error = null;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { max: 5 } },
        audio: true
      });

      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error('没有捕获到系统声音，请确认正在播放且输出设备可用');
      }

      this.stream = stream;
      audioTracks[0].addEventListener('ended', () => {
        if (this.stream === stream) this.scheduleRestart();
      });

      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      await this.ctx.resume();
      const source = this.ctx.createMediaStreamSource(stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0;
      source.connect(this.analyser);

      this.freq = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.fftSize);
      this.sampleRate = this.ctx.sampleRate;
      this.buildBands(96);

      this.running = true;
      this.error = null;
      this.lastActive = 0;
      this.pulses = [];
      this.bpm = 0;
      this._lowAvg = 0;

      navigator.mediaDevices.addEventListener('devicechange', this._handleDeviceChange);
      return true;
    } catch (err) {
      this.error = err && err.message ? err.message : String(err);
      this.running = false;
      return false;
    }
  }

  stop() {
    clearTimeout(this._restartTimer);
    navigator.mediaDevices.removeEventListener('devicechange', this._handleDeviceChange);
    const s = this.stream;
    this.stream = null;
    if (s) s.getTracks().forEach((t) => t.stop());
    if (this.ctx) {
      try { this.ctx.close(); } catch { /* 忽略关闭异常 */ }
      this.ctx = null;
    }
    this.analyser = null;
    this.running = false;
  }

  scheduleRestart() {
    if (!this.running) return;
    clearTimeout(this._restartTimer);
    this._restartTimer = setTimeout(() => { this.start(); }, 700);
  }

  updateBpm() {
    if (this.pulses.length < 5) return;
    const diffs = [];
    for (let i = 1; i < this.pulses.length; i++) {
      diffs.push(this.pulses[i] - this.pulses[i - 1]);
    }
    const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
    if (mean < 250) return;
    const variance = diffs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / diffs.length;
    if (Math.sqrt(variance) / mean > 0.28) return;
    let bpm = 60000 / mean;
    while (bpm > 180) bpm /= 2;
    while (bpm < 60) bpm *= 2;
    this.bpm = Math.round(bpm);
  }

  update(dt, params) {
    const now = performance.now();
    params = params || {};

    if (!this.running || !this.analyser) {
      this.active = false;
      this.pulse = Math.max(0, this.pulse - dt * 3);
      return this.features();
    }

    if (params.bars && params.bars !== this.bars) this.buildBands(params.bars);

    this.analyser.getByteFrequencyData(this.freq);
    this.analyser.getByteTimeDomainData(this.timeData);

    // 时域 RMS 电平
    const td = this.timeData;
    let sum = 0;
    for (let i = 0; i < td.length; i += 2) {
      const v = (td[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / Math.ceil(td.length / 2));
    this.level = Math.min(1, Math.pow(rms * 3.4, 0.8));

    // 20~150Hz 低频能量
    const binHz = this.sampleRate / this.analyser.fftSize;
    const loBin = Math.max(1, Math.round(20 / binHz));
    const hiBin = Math.min(this.freq.length - 1, Math.round(150 / binHz));
    let lowSum = 0;
    for (let i = loBin; i <= hiBin; i++) lowSum += this.freq[i];
    const low = lowSum / ((hiBin - loBin + 1) * 255);
    this.low = low;

    // 对数分布频段 + 高频补偿
    const sens = params.sensitivity || 1.2;
    const releaseCoef = ML.RELEASE_MAP[params.release] || 0.1;
    const n = this.bars;
    for (let b = 0; b < n; b++) {
      const f0 = this.edges[b];
      const f1 = this.edges[b + 1];
      let i0 = Math.max(1, Math.floor(f0 / binHz));
      let i1 = Math.min(this.freq.length - 1, Math.ceil(f1 / binHz));
      if (i1 < i0) i1 = i0;
      let s = 0;
      for (let i = i0; i <= i1; i++) s += this.freq[i];
      const avg = s / (i1 - i0 + 1) / 255;
      const w = this.weights ? this.weights[b] : 1;
      const target = Math.min(
        1,
        Math.pow(Math.max(0, avg - 0.008) * sens * 2.0 * w, 0.9)
      );
      const prev = this.bands[b];
      this.bands[b] = target > prev
        ? prev + (target - prev) * 0.55
        : Math.max(target, prev - (prev - target) * releaseCoef);
    }

    // 高频能量（频段后 30% 的均值），用于粒子尺寸等
    let highSum = 0;
    const highStart = Math.floor(n * 0.7);
    for (let i = highStart; i < n; i++) highSum += this.bands[i];
    this.high = highSum / Math.max(1, n - highStart);

    // 低频冲击 → 节拍脉冲
    if (!this._lowAvg) this._lowAvg = low;
    this._lowAvg += (low - this._lowAvg) * 0.03;
    const threshold = Math.max(0.04, this._lowAvg * 1.5);
    if (low > threshold && low > 0.06 && now - this._lastPulseAt > 190) {
      this._lastPulseAt = now;
      this.pulse = 1;
      this.pulses.push(now);
      if (this.pulses.length > 12) this.pulses.shift();
      this.updateBpm();
    }
    this.pulse = Math.max(0, this.pulse - dt * 3.2);

    // 活动检测（3 秒静音后进入待机）
    if (rms > 0.0045) this.lastActive = now;
    this.active = this.lastActive > 0 && now - this.lastActive < 3000;

    // 波形降采样
    const pts = this.wave.length;
    const step = td.length / pts;
    for (let i = 0; i < pts; i++) {
      const idx = Math.min(td.length - 1, Math.floor((i + 0.5) * step));
      const v = ((td[idx] - 128) / 128) * 2.6;
      this.wave[i] = Math.max(-1, Math.min(1, v));
    }
    // 轻度平滑，避免波形过于毛糙
    if (!this._waveSmooth || this._waveSmooth.length !== pts) {
      this._waveSmooth = new Float32Array(pts);
    }
    for (let i = 0; i < pts; i++) {
      const a = this.wave[Math.max(0, i - 1)];
      const b = this.wave[i];
      const c = this.wave[Math.min(pts - 1, i + 1)];
      this._waveSmooth[i] = (a + 2 * b + c) / 4;
    }
    this.wave.set(this._waveSmooth);

    return this.features();
  }

  features() {
    return {
      bands: this.bands.subarray(0, this.bars || 0),
      wave: this.wave,
      level: this.level,
      low: this.low,
      high: this.high || 0,
      pulse: this.pulse,
      bpm: this.bpm,
      active: this.active,
      running: this.running,
      error: this.error
    };
  }
}
