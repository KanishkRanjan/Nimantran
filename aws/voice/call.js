// One call: guest audio in, model audio out, and the rules in between. Knows nothing about sockets or AWS.
import { randomUUID } from 'node:crypto';
import { rsvpSpecs, rsvpToolbox } from './rsvp.js';
import { specs, toolbox } from './tools.js';
import { agreed, opener, problem, rsvpSystem, speechPrompt, system } from './words.js';

export const TOOLSETS = {
  plan: { specs, system, tools: toolbox },
  rsvp: { specs: rsvpSpecs, system: rsvpSystem, tools: ({ weddingId, guestId, read, change }) => rsvpToolbox({ eventId: weddingId, guestId, read, change }) }
};

// Milliseconds, except slow and queue, which are bytes.
export const LIMITS = { call: 240000, open: 10000, silence: 15000, idle: 45000, goodbye: 10000, lead: 1000, heard: 4000, close: 2000, slow: 256 * 1024, queue: 48000 * 90 };
const IN = { mediaType: 'audio/lpcm', sampleRateHertz: 16000, sampleSizeBits: 16, channelCount: 1, audioType: 'SPEECH', encoding: 'base64' };
const OUT = { ...IN, sampleRateHertz: 24000, voiceId: 'kiara' }; // Hindi and Indian English
const FRAMES = 64; // guest audio waiting for Bedrock: about two seconds of 32 ms frames, then the oldest is dropped

// Events waiting for Bedrock.
export class Feed {
  list = []; audio = 0; closed = false; wake = null;
  push(event) { if (this.closed) return; if (event.audioInput && ++this.audio > FRAMES) { this.list.splice(this.list.findIndex(e => e.audioInput), 1); this.audio--; } this.list.push(event); this.wake?.(); }
  close() { this.closed = true; this.wake?.(); }
  async *[Symbol.asyncIterator]() { for (;;) { while (this.list.length) { const e = this.list.shift(); if (e.audioInput) this.audio--; yield e; } if (this.closed) return; await new Promise(r => this.wake = r); this.wake = null; } }
}

export class Call {
  // send(object) and play(buffer) go to the browser; waiting() is how many bytes it hasn't taken yet.
  constructor({ weddingId, guestId, purpose = 'plan', lang, read, change, openStream, send, play, waiting = () => 0, ended = () => {}, limits = {} }) {
    const set = TOOLSETS[purpose === 'rsvp' ? 'rsvp' : 'plan'];
    Object.assign(this, { lang, openStream, send, play, waiting, ended, set, max: { ...LIMITS, ...limits }, run: set.tools({ weddingId, guestId, read, change }) });
    this.feed = new Feed(); this.abort = new AbortController(); this.prompt = randomUUID(); this.mic = randomUUID();
    this.blocks = new Map(); this.line = []; this.lined = 0; this.playhead = 0; this.muted = false; // speech on its way to the browser
    this.round = 0; this.heard = 0; this.part = 0; this.reply = null; this.fresh = true; this.done = false; this.work = Promise.resolve();
  }
  emit(type, data) { this.feed.push({ [type]: data }); }
  block(contentName, start, body) { const at = { promptName: this.prompt, contentName }; this.emit('contentStart', { ...at, ...start }); if (body) { this.emit(body[0], { ...at, content: body[1] }); this.emit('contentEnd', at); } }
  text(role, content, interactive = false) { this.block(randomUUID(), { type: 'TEXT', interactive, role, textInputConfiguration: { mediaType: 'text/plain' } }, ['textInput', content]); }

  async start() {
    const now = Date.now(), m = this.max; this.lastAudio = this.lastVoice = now; this.until = now + m.call;
    this.clock = setInterval(() => this.tick(), Math.max(10, Math.min(500, m.silence / 4)));
    this.emit('sessionStart', { inferenceConfiguration: { maxTokens: 1024, topP: 0.9, temperature: 0.3 }, turnDetectionConfiguration: { endpointingSensitivity: 'LOW' } });
    this.emit('promptStart', { promptName: this.prompt, textOutputConfiguration: { mediaType: 'text/plain' }, audioOutputConfiguration: OUT, toolUseOutputConfiguration: { mediaType: 'application/json' }, toolConfiguration: { tools: this.set.specs, toolChoice: { auto: {} } } });
    this.text('SYSTEM', this.set.system(this.lang)); this.text('SYSTEM_SPEECH', speechPrompt);
    this.block(this.mic, { type: 'AUDIO', interactive: true, role: 'USER', audioInputConfiguration: IN });
    this.text('USER', opener(this.lang), true); // a typed hello makes the model speak first
    const late = setTimeout(() => this.fail('OpenTimeout'), m.open);
    try {
      const events = await this.openStream(this.feed, this.abort.signal); clearTimeout(late); if (this.over) return;
      this.lastAudio = this.lastVoice = Date.now(); this.ready = true; this.send({ type: 'ready' });
      for await (const event of events) { if (this.over) break; this.take(event); }
      this.end('ended');
    } catch (e) { clearTimeout(late); this.fail(e?.name || 'Error'); }
  }
  tick() {
    const t = Date.now(), m = this.max; if (t >= this.until) return this.end('time'); if (!this.ready) return;
    const quiet = t - Math.max(this.lastVoice, this.playhead);
    if (t - this.lastAudio > m.silence || quiet > (this.done ? m.goodbye : m.idle)) this.end(this.done ? 'done' : 'idle');
  }
  audio(pcm) { if (this.over || !this.ready || !pcm.length || pcm.length % 2) return; this.lastAudio = Date.now(); this.emit('audioInput', { promptName: this.prompt, contentName: this.mic, content: pcm.toString('base64') }); }

  take({ contentStart: s, textOutput: t, audioOutput: a, toolUse: u, contentEnd: e }) {
    if (s) { if (s.type === 'AUDIO') this.muted = false; this.blocks.set(s.contentId, { type: s.type, role: s.role, draft: /SPECULATIVE/.test(s.additionalModelFields || ''), round: this.round }); }
    else if (t) {
      const b = this.blocks.get(t.contentId) || t, words = String(t.content ?? '');
      if (/^\s*\{\s*"interrupted"\s*:\s*true\s*\}\s*$/.test(words)) return this.interrupt();
      if (b.role === 'USER') { if (words === opener(this.lang) && !this.spoke) return; this.lastVoice = Date.now(); if (this.heard >= this.max.heard) { this.reply = this.fresh ? words : this.reply + ' ' + words; this.fresh = false; } this.send({ type: 'text', who: 'guest', text: words }); }
      else if (b.draft) this.queue({ run: () => this.send({ type: 'text', who: 'nimantran', text: words }) }); // the caption arrives with its speech; the FINAL copy would repeat it
    }
    else if (a) { if (this.muted) return; this.spoke = this.fresh = true; const data = Buffer.from(a.content, 'base64'); if (this.lined + data.length > this.max.queue) return this.fail('TooMuchAudio'); this.lined += data.length; this.queue({ data }); }
    else if (u) { const b = this.blocks.get(u.contentId); if (b) b.use = u; else this.use(u); }
    else if (e) {
      const b = this.blocks.get(e.contentId); this.blocks.delete(e.contentId);
      if (e.stopReason === 'INTERRUPTED') return this.interrupt();
      if (b?.use) this.use(b.use);
      else if (b?.type === 'AUDIO' && !this.muted) this.queue({ run: () => { if (b.round === this.round) this.heard += this.part; this.part = 0; } }); // one stretch of speech reached the guest in full
    }
  }
  // One tool at a time. Every request gets exactly one answer, because the model waits for it.
  use({ toolName, toolUseId, content }) {
    const answered = this.reply !== null && (agreed(this.reply) ? 'yes' : 'unclear'); // their latest answer: what they said since the model last spoke
    this.work = this.work.then(async () => {
      if (this.over) return; const out = await this.run(toolName, content, answered); if (this.over) return;
      if (out.read) { this.round++; this.heard = 0; this.reply = null; }
      if (out.done) this.done = true; if (out.plan) this.send({ type: 'plan', state: out.plan }); if (out.rsvp) this.send({ type: 'rsvp', state: out.rsvp });
      this.lastVoice = Date.now();
      this.block(randomUUID(), { type: 'TOOL', interactive: false, role: 'TOOL', toolResultInputConfiguration: { toolUseId, type: 'TEXT', textInputConfiguration: { mediaType: 'text/plain' } } }, ['toolResult', JSON.stringify(out.result)]);
    });
  }

  // The model speaks faster than real time. Sending at playing speed means an interruption can still stop the rest,
  // and that we know what the guest has really heard.
  queue(item) { this.line.push(item); this.pump(); }
  pump() {
    if (this.timer) return;
    while (this.line.length && !this.over) {
      const [item] = this.line, now = Date.now();
      if (item.data) {
        const wait = this.waiting() > this.max.slow ? 100 : this.playhead - now - this.max.lead;
        if (wait > 0) { this.timer = setTimeout(() => { this.timer = null; this.pump(); }, wait); return; }
        const ms = item.data.length / 48; this.playhead = Math.max(this.playhead, now) + ms; this.part += ms; this.lined -= item.data.length; this.play(item.data);
      } else item.run();
      this.line.shift();
    }
  }
  interrupt() {
    if (this.muted) return; // the model reports one interruption in more than one way
    this.muted = true; clearTimeout(this.timer); this.timer = null; this.line = []; this.lined = this.part = 0; this.playhead = this.lastVoice = Date.now(); this.send({ type: 'interrupted' });
  }

  fail(name) { if (this.over) return; this.error = name; this.send({ type: 'error', message: problem('model', this.lang) }); this.end('error'); }
  end(reason) {
    if (this.over) return; this.over = true; clearInterval(this.clock); clearTimeout(this.timer); this.line = [];
    this.send({ type: 'end', reason });
    this.emit('contentEnd', { promptName: this.prompt, contentName: this.mic }); this.emit('promptEnd', { promptName: this.prompt }); this.emit('sessionEnd', {}); this.feed.close();
    setTimeout(() => this.abort.abort(), this.max.close).unref();
    this.ended({ reason, error: this.error });
  }
}
