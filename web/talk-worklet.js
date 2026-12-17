// Sound in and out of a call. Runs on the audio thread, so no imports and no waiting.
const MIC = 16000, VOICE = 24000, FRAME = 512, PHASES = 256;
const rms = (a, n) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * a[i]; return Math.sqrt(s / n); };

// Microphone: whatever rate the phone uses -> 16 kHz PCM16, filtered first so high sounds don't fold back as noise.
class Mic extends AudioWorkletProcessor {
  constructor() {
    super(); this.step = sampleRate / MIC; const scale = Math.max(1, this.step), cut = Math.min(7000, sampleRate * .45) / sampleRate, half = this.half = Math.ceil(scale * 16);
    this.table = Array.from({ length: PHASES + 1 }, (_, p) => {
      const h = new Float32Array(half * 2); let sum = 0;
      for (let k = 0; k < h.length; k++) { const t = k - half + 1 - p / PHASES, w = Math.abs(t) >= half ? 0 : .42 + .5 * Math.cos(Math.PI * t / half) + .08 * Math.cos(2 * Math.PI * t / half); h[k] = w * (t ? Math.sin(2 * Math.PI * cut * t) / (Math.PI * t) : 2 * cut); sum += h[k]; }
      for (let k = 0; k < h.length; k++) h[k] /= sum; return h;
    });
    this.buf = new Float32Array(half * 2 + 4096); this.n = half; this.pos = half - 1; this.out = new Int16Array(FRAME); this.o = 0; this.on = true;
    this.port.onmessage = () => { this.on = false; };
  }
  process([input]) {
    if (!this.on) return false; const len = input[0]?.length; if (!len) return true;
    const { buf, half, table, step } = this; for (let i = 0; i < len; i++) { let v = 0; for (const c of input) v += c[i]; buf[this.n++] = v / input.length; }
    while (Math.floor(this.pos) + half < this.n) {
      const i = Math.floor(this.pos), h = table[Math.round((this.pos - i) * PHASES)]; let v = 0; for (let k = 0; k < h.length; k++) v += buf[i - half + 1 + k] * h[k];
      this.out[this.o++] = Math.max(-32768, Math.min(32767, Math.round(v * 32767))); this.pos += step;
      if (this.o === FRAME) { const pcm = this.out; this.out = new Int16Array(FRAME); this.o = 0; this.port.postMessage({ level: rms(pcm, FRAME) / 32768, pcm: pcm.buffer }, [pcm.buffer]); }
    }
    const drop = Math.max(0, Math.floor(this.pos) - half + 1); buf.copyWithin(0, drop, this.n); this.n -= drop; this.pos -= drop; return true;
  }
}

// Speaker: one continuous 24 kHz line of samples read at the phone's rate, so joins between network frames can't click.
class Speaker extends AudioWorkletProcessor {
  constructor() {
    super(); this.step = VOICE / sampleRate; this.buf = new Float32Array(VOICE * 10); this.clear(); this.last = 0; this.playing = false; this.blocks = 0;
    this.port.onmessage = ({ data }) => { if (data === 'flush') this.clear(); else if (data === 'drain') this.drain = true; else if (data === 'stop') this.off = true; else this.push(new Int16Array(data)); };
  }
  clear() { this.buf[0] = 0; this.n = 1; this.pos = 1; this.wait = 0; }
  push(pcm) {
    if (this.n + pcm.length > this.buf.length) { const from = Math.max(0, Math.floor(this.pos) - 1), left = this.n - from, to = left + pcm.length > this.buf.length ? new Float32Array((left + pcm.length) * 2) : this.buf; to.set(this.buf.subarray(from, this.n)); this.buf = to; this.n = left; this.pos -= from; }
    for (let i = 0; i < pcm.length; i++) this.buf[this.n++] = pcm[i] / 32768;
  }
  say(on) { if (on === this.playing) return; this.playing = on; this.wait = 0; this.port.postMessage({ playing: on }); }
  process(_, [output]) {
    if (this.off) return false; const out = output[0], { step } = this, left = this.n - this.pos;
    // Hold back a moment of sound before starting, so a slow network doesn't chop up the first words.
    if (!this.playing && left > 0 && (this.drain || left > VOICE * .12 || (this.wait += out.length) > sampleRate * .15)) this.say(true);
    for (let i = 0; i < out.length; i++) {
      const k = Math.floor(this.pos);
      if (this.playing && k < this.n) { const b = this.buf, f = this.pos - k, p = b[k - 1] || 0, a = b[k], c = k + 1 < this.n ? b[k + 1] : 0, d = k + 2 < this.n ? b[k + 2] : 0; out[i] = this.last = a + .5 * f * (c - p + f * (2 * p - 5 * a + 4 * c - d + f * (3 * (a - c) + d - p))); this.pos += step; }
      else out[i] = this.last *= .9;
    }
    for (let c = 1; c < output.length; c++) output[c].set(out);
    if (this.pos >= this.n) { this.pos = this.n; this.say(false); if (this.drain) { this.drain = false; this.port.postMessage({ drained: true }); } }
    if (this.playing && ++this.blocks % 12 === 0) this.port.postMessage({ level: rms(out, out.length) }); return true;
  }
}
registerProcessor('mic', Mic); registerProcessor('speaker', Speaker);
