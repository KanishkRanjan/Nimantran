// The audio maths, without a browser: is 16 kHz really 16 kHz, and are the joins in the reply silent?
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const code = readFileSync(new URL('../../../web/talk-worklet.js', import.meta.url), 'utf8');
function load(rate) { const made = {}; class P { constructor() { this.sent = []; this.port = { postMessage: m => this.sent.push(m) }; } } new Function('sampleRate', 'AudioWorkletProcessor', 'registerProcessor', code)(rate, P, (n, c) => { made[n] = c; }); return made; }
const power = (a, hz, rate) => { let c = 0, s = 0; a.forEach((v, i) => { c += v * Math.cos(2 * Math.PI * hz * i / rate); s += v * Math.sin(2 * Math.PI * hz * i / rate); }); return 2 * Math.hypot(c, s) / a.length; };
function record(rate, hz, sec = 2) { const m = new (load(rate).mic)(), n = Math.floor(rate * sec / 128); for (let b = 0; b < n; b++) m.process([[Float32Array.from({ length: 128 }, (_, i) => .5 * Math.sin(2 * Math.PI * hz * (b * 128 + i) / rate))]]); return m.sent.flatMap(x => [...new Int16Array(x.pcm)].map(v => v / 32768)); }
for (const rate of [16000, 24000, 44100, 48000, 96000]) test(`mic at ${rate} Hz becomes clean 16 kHz`, () => {
  const a = record(rate, 1000); assert(Math.abs(a.length - 32000) < 600, `${a.length} samples`); const mid = a.slice(4000, 28000); const p = power(mid, 1000, 16000); assert(Math.abs(p - .5) < .01, `level ${p}`);
  const total = Math.sqrt(2 * mid.reduce((s, v) => s + v * v, 0) / mid.length); assert(Math.sqrt(Math.abs(total ** 2 - p ** 2)) < .005, 'noise');
  if (rate > 24000) { const loud = record(rate, 11000).slice(4000, 28000); assert(Math.max(...loud.map(Math.abs)) < .003, `11 kHz leaks through at ${Math.max(...loud.map(Math.abs))}`); }
});
test('each mic frame is its own 1024 bytes', () => { const m = new (load(48000).mic)(); for (let b = 0; b < 60; b++) m.process([[new Float32Array(128)]]); assert(m.sent.length > 2); assert(m.sent.every(x => x.pcm.byteLength === 1024)); assert.equal(new Set(m.sent.map(x => x.pcm)).size, m.sent.length); m.port.onmessage({ data: 'stop' }); assert.equal(m.process([[new Float32Array(128)]]), false); });
const run = (s, n) => { const out = []; for (let b = 0; b < n; b++) { const o = new Float32Array(128); s.process([], [[o]]); out.push(...o); } return out; };
for (const rate of [44100, 48000]) test(`reply at ${rate} Hz has no gaps or clicks between uneven frames`, () => {
  const s = new (load(rate).speaker)(), pcm = Int16Array.from({ length: 24000 * 14 }, (_, i) => Math.sin(2 * Math.PI * 440 * i / 24000) * 16000); for (let i = 0, n; i < pcm.length; i += n) { n = 101 + i % 977; s.port.onmessage({ data: pcm.slice(i, i + n).buffer }); }
  const out = run(s, Math.ceil(rate * 13 / 128)); let off = 0; for (let i = 8; i < out.length; i++) off = Math.max(off, Math.abs(out[i] - Math.sin(2 * Math.PI * 440 * i / rate) * 16000 / 32768)); assert(off < .001, `strays ${off} from a perfect tone`);
  const p = power(out.slice(rate, rate * 12), 440, rate); assert(Math.abs(p - 16000 / 32768) < .003, `level ${p}`);
});
test('interrupting empties the queue at once, and the next reply still plays', () => {
  const s = new (load(48000).speaker)(), put = n => s.port.onmessage({ data: Int16Array.from({ length: n }, (_, i) => Math.sin(i / 10) * 16000).buffer }); put(24000 * 5); run(s, 100); s.port.onmessage({ data: 'flush' }); const after = run(s, 20); assert(Math.max(...after.slice(480).map(Math.abs)) < 1e-4); assert.equal(s.playing, false); put(6000); assert(Math.max(...run(s, 60).map(Math.abs)) > .3);
});
test('goodbye is played to the end before the call closes', () => { const s = new (load(48000).speaker)(); s.port.onmessage({ data: new Int16Array(2400).fill(8000).buffer }); s.port.onmessage({ data: 'drain' }); run(s, 30); assert(!s.sent.some(m => m.drained)); run(s, 20); assert(s.sent.some(m => m.drained)); });
test('a drain with nothing queued ends straight away', () => { const s = new (load(48000).speaker)(); s.port.onmessage({ data: 'drain' }); run(s, 1); assert(s.sent.some(m => m.drained)); });
