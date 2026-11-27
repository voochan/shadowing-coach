// マイクを一度だけ起動して保持し（iOSで再生が止まる問題を避けるため）、
// 録音中だけ PCM を貯める。結果は 16kHz / 16bit / モノラル。
export class Mic {
  constructor() {
    this.ready = false;
    this.recording = false;
    this.chunks = [];
  }

  async init() {
    if (this.ready) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    await this.ctx.resume();
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
    this.proc.onaudioprocess = (e) => {
      if (this.recording) this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    };
    this.src.connect(this.proc);
    this.proc.connect(this.ctx.destination); // iOS ではこれが無いと onaudioprocess が来ない（出力は無音）
    this.ready = true;
  }

  start() {
    this.chunks = [];
    this.recording = true;
  }

  stop() {
    this.recording = false;
    const total = this.chunks.reduce((n, c) => n + c.length, 0);
    const merged = new Float32Array(total);
    let off = 0;
    for (const c of this.chunks) {
      merged.set(c, off);
      off += c.length;
    }
    this.chunks = [];
    const samples = downsample(merged, this.ctx.sampleRate, 16000);
    return { samples, wav: encodeWav(samples, 16000), seconds: samples.length / 16000 };
  }

  async close() {
    try {
      this.proc?.disconnect();
      this.src?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      await this.ctx?.close();
    } catch {}
    this.ready = false;
  }
}

function downsample(buf, inRate, outRate) {
  const ratio = inRate / outRate;
  const len = Math.floor(buf.length / ratio);
  const out = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    const s = Math.floor(i * ratio);
    const e = Math.min(buf.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = s; j < e; j++) sum += buf[j];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, e - s)));
    out[i] = v * 0x7fff;
  }
  return out;
}

function encodeWav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buffer);
  const w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  new Int16Array(buffer, 44).set(samples);
  return new Blob([buffer], { type: 'audio/wav' });
}
