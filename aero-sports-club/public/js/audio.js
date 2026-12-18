// Procedural audio: physically-inspired SFX (modal synthesis + filtered noise) and a generative music engine.
// Every sound and tune here is synthesized at runtime - no samples.
import { rng } from './net.js';

export class AudioEngine {
  constructor() {
    this.ctx = null; this.loops = new Set(); this.vol = { master: 0.8, music: 0.45, sfx: 0.9 };
    try { const v = JSON.parse(localStorage.getItem('aero.vol')); if (v) this.vol = v; } catch { }
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C({ latencyHint: 'interactive' });
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.master = ctx.createGain(); this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.connect(this.master);
    // shared reverb (generated impulse response)
    this.verb = ctx.createConvolver(); this.verb.buffer = this._impulse(2.2, 3.2);
    this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.25; this.verbSend.connect(this.verb); this.verb.connect(this.master);
    this.musicVerb = ctx.createGain(); this.musicVerb.gain.value = 0.35; this.musicVerb.connect(this.verb);
    // noise buffers
    const n = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = n;
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), bd = b.getChannelData(0); let last = 0;
    for (let i = 0; i < bd.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.5; } // brown noise
    this.brown = b;
    this.applyVol();
    this.music = new Music(this);

  }
  setRoomVerb(amount, seconds = 2.2) { if (!this.ctx) return; this.verbSend.gain.setTargetAtTime(amount, this.ctx.currentTime, 0.3); }
  applyVol() {
    if (!this.ctx) return;
    this.master.gain.value = this.vol.master; this.sfx.gain.value = this.vol.sfx; this.musicBus.gain.value = this.vol.music;
    try { localStorage.setItem('aero.vol', JSON.stringify(this.vol)); } catch { }
  }
  _impulse(sec, decay) {
    const ctx = this.ctx, len = ctx.sampleRate * sec, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return buf;
  }
  get t() { return this.ctx.currentTime; }
  // output node with optional stereo pan & reverb send
  _out(vol = 1, pan = 0, verb = 0.3) {
    const g = this.ctx.createGain(); g.gain.value = vol;
    let node = g;
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    node.connect(this.sfx);
    if (verb > 0) { const s = this.ctx.createGain(); s.gain.value = verb; node.connect(s); s.connect(this.verbSend); }
    return g;
  }
  // modal "struck object" synthesis: partials with independent decays
  _modes(out, t, modes, vel = 1) {
    for (const [f, a, dec] of modes) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * vel, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dec + 0.02);
    }
  }
  _noise(out, t, dur, type, freq, q = 1, vol = 1, attack = 0.001, buf, freqEnd) {
    const s = this.ctx.createBufferSource(); s.buffer = buf || this.noise; s.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    return f;
  }
  _tone(out, t, f0, f1, dur, type = 'sine', vol = 1, attack = 0.002) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  // play a named sound. o = {vol, pitch, pan, verb, delay}
  play(name, o = {}) {
    if (!this.ctx) return;
    const v = o.vol ?? 1; if (v < 0.01) return;
    const p = o.pitch ?? 1, t = this.t + (o.delay || 0), r = (a, b) => a + Math.random() * (b - a);
    const out = this._out(v, o.pan || 0, o.verb ?? 0.25);
    const S = SFX[name]; if (S) S.call(this, out, t, p, r, o);
  }
  // simple 3D attenuation + pan from listener
  playAt(name, pos, listener, o = {}) {
    if (!listener) return this.play(name, o);
    const dx = pos.x - listener.pos.x, dz = pos.z - listener.pos.z, dy = pos.y - listener.pos.y;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const right = listener.right; const pan = right ? (dx * right.x + dz * right.z) / Math.max(1, dist) : 0;
    const att = 1 / (1 + Math.max(0, dist - (o.ref || 2)) * (o.roll || 0.15));
    this.play(name, { ...o, vol: (o.vol ?? 1) * att, pan: pan * 0.8 });
  }
  // continuous loops (rolling ball, crowd, ambience). returns handle with set()/stop()
  loop(kind) {
    if (!this.ctx) return { set() { }, stop() { } };
    const ctx = this.ctx, t = this.t, out = this._out(1, 0, 0.15);
    const h = { nodes: [], params: {} };
    const src = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(t, Math.random()); h.nodes.push(s); return s; };
    const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(out); h.gain = gain;
    if (kind === 'roll') { // bowling ball / heavy roll: brown noise rumble + resonant body
      const s = src(this.brown), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200; f.Q.value = 4;
      const f2 = ctx.createBiquadFilter(); f2.type = 'peaking'; f2.frequency.value = 90; f2.gain.value = 10;
      s.connect(f); f.connect(f2); f2.connect(gain); h.f = f;
      h.set = (speed, vol = 1) => { const k = Math.min(1, speed / 9); gain.gain.setTargetAtTime(k * 1.4 * vol, this.t, 0.05); f.frequency.setTargetAtTime(120 + k * 420, this.t, 0.05); };
    } else if (kind === 'roll_small') { // golf / pool / soccer ball rolling
      const s = src(this.noise), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 600; f.Q.value = 1.2;
      s.connect(f); f.connect(gain); h.f = f;
      h.set = (speed, vol = 1) => { const k = Math.min(1, speed / 3); gain.gain.setTargetAtTime(k * 0.12 * vol, this.t, 0.04); f.frequency.setTargetAtTime(300 + k * 1200, this.t, 0.05); };
    } else if (kind === 'crowd') { // stadium murmur: several formant bands with slow LFO
      for (const [fr, q] of [[350, 1.5], [800, 2], [1700, 3], [2600, 4]]) {
        const s = src(this.noise), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = q;
        const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.15 + Math.random() * 0.4; lg.gain.value = fr * 0.15; lfo.connect(lg); lg.connect(f.frequency); lfo.start(); h.nodes.push(lfo);
        s.connect(f); f.connect(gain);
      }
      h.set = (excite, vol = 1) => gain.gain.setTargetAtTime((0.05 + excite * 0.35) * vol, this.t, excite > 0.5 ? 0.1 : 0.8);
    } else if (kind === 'wind' || kind === 'waves') {
      const s = src(kind === 'waves' ? this.brown : this.noise), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'waves' ? 500 : 900;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = kind === 'waves' ? 0.12 : 0.07; lg.gain.value = 0.5;
      const am = ctx.createGain(); am.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain); lfo.start(); h.nodes.push(lfo);
      s.connect(f); f.connect(am); am.connect(gain);
      h.set = (v, vol = 1) => gain.gain.setTargetAtTime(v * 0.3 * vol, this.t, 0.5);
    } else if (kind === 'nature') { // birds by day / crickets by night, generated on a timer
      h.day = 1; gain.gain.value = 1;
      h.timer = setInterval(() => {
        if (!this.ctx || document.hidden) return; const tt = this.t;
        if (h.day > 0.4) { if (Math.random() < 0.5 * h.day) this._chirp(gain, tt, h.vol ?? 1); }
        else if (Math.random() < 0.8) this._cricket(gain, tt, (h.vol ?? 1) * (1 - h.day));
      }, 450);
      h.set = (day, vol = 1) => { h.day = day; h.vol = vol; };
    }
    h.set = h.set || (() => { });
    h.stop = () => { gain.gain.setTargetAtTime(0, this.t, 0.15); clearInterval(h.timer); setTimeout(() => h.nodes.forEach(n => { try { n.stop(); } catch { } }), 600); this.loops.delete(h); };
    this.loops.add(h);
    return h;
  }
  stopLoops() { [...this.loops].forEach(l => l.stop()); }
  _chirp(out, t, vol) {
    const base = 2500 + Math.random() * 2500, n = 1 + Math.floor(Math.random() * 4), pan = Math.random() * 2 - 1;
    const p = this.ctx.createStereoPanner(); p.pan.value = pan; p.connect(out);
    for (let i = 0; i < n; i++) { const tt = t + i * (0.08 + Math.random() * 0.05); this._tone(p, tt, base * (0.9 + Math.random() * 0.3), base * (1.2 + Math.random() * 0.4), 0.06 + Math.random() * 0.05, 'sine', 0.035 * vol); }
  }
  _cricket(out, t, vol) {
    const f = 4200 + Math.random() * 600, p = this.ctx.createStereoPanner(); p.pan.value = Math.random() * 2 - 1; p.connect(out);
    for (let i = 0; i < 3; i++) this._tone(p, t + i * 0.045, f, f, 0.03, 'triangle', 0.015 * vol);
  }
}

// ---------- SFX recipes ----------
const SFX = {
  ui_click(o, t, p) { this._tone(o, t, 900 * p, 1400 * p, 0.07, 'sine', 0.25); this._tone(o, t, 1800 * p, 2400 * p, 0.04, 'sine', 0.08); },
  ui_hover(o, t, p) { this._tone(o, t, 1500 * p, 1700 * p, 0.04, 'sine', 0.06); },
  ui_open(o, t, p) { [0, 4, 7, 12].forEach((s, i) => this._tone(o, t + i * 0.045, 660 * Math.pow(2, s / 12) * p, null, 0.25, 'sine', 0.12)); },
  ui_back(o, t, p) { [12, 7, 0].forEach((s, i) => this._tone(o, t + i * 0.05, 660 * Math.pow(2, s / 12) * p, null, 0.2, 'sine', 0.1)); },
  bubble(o, t, p, r) { this._tone(o, t, r(500, 900) * p, r(1400, 2200) * p, 0.09, 'sine', 0.12); },
  coin(o, t, p) { this._tone(o, t, 1318 * p, null, 0.08, 'square', 0.06); this._tone(o, t + 0.07, 1975 * p, null, 0.35, 'square', 0.06); this._tone(o, t + 0.07, 3950 * p, null, 0.2, 'sine', 0.05); },
  cash(o, t, p) { for (let i = 0; i < 8; i++) SFX.coin.call(this, o, t + i * 0.06, p * (1 + i * 0.03)); },
  jingle_win(o, t, p) { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => { const f = 523 * Math.pow(2, s / 12) * p; this._tone(o, t + i * 0.07, f, null, 0.5, 'triangle', 0.12); this._tone(o, t + i * 0.07, f * 2, null, 0.25, 'sine', 0.05); }); },
  jingle_lose(o, t, p) { [7, 6, 5, 4].forEach((s, i) => this._tone(o, t + i * 0.18, 330 * Math.pow(2, s / 12) * p, 320 * Math.pow(2, (s - 0.5) / 12) * p, 0.3, 'triangle', 0.12)); },
  step(o, t, p, r) { this._noise(o, t, 0.06, 'lowpass', r(500, 900) * p, 1, 0.12); },
  jump(o, t, p) { this._tone(o, t, 300 * p, 700 * p, 0.15, 'sine', 0.12); },
  whistle(o, t, p) { // referee pea whistle: tone with fast trill + breath
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain(), lfo = this.ctx.createOscillator(), lg = this.ctx.createGain();
    osc.frequency.value = 2900 * p; lfo.frequency.value = 38; lg.gain.value = 180; lfo.connect(lg); lg.connect(osc.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02); g.gain.setValueAtTime(0.18, t + 0.38); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g); g.connect(o); osc.start(t); lfo.start(t); osc.stop(t + 0.55); lfo.stop(t + 0.55);
    this._noise(o, t, 0.45, 'bandpass', 3000, 2, 0.05, 0.02);
  },
  whistle_long(o, t, p) { SFX.whistle.call(this, o, t, p); SFX.whistle.call(this, o, t + 0.6, p); SFX.whistle.call(this, o, t + 1.2, p * 0.98); },
  cheer(o, t, p, r, opt) { const big = opt.big ? 2 : 1; for (const f of [600, 1100, 1900, 3000]) this._noise(o, t, 2.4 * big, 'bandpass', f * r(0.9, 1.1), 1.5, 0.22, 0.25); SFX.clap_crowd.call(this, o, t + 0.2, 1, r, { n: 40 * big }); },
  clap_crowd(o, t, p, r, opt) { const n = opt.n || 30; for (let i = 0; i < n; i++) this._noise(o, t + Math.random() * 1.8, 0.03, 'bandpass', r(1000, 2500), 1.2, r(0.04, 0.12)); },
  aww(o, t, p) { for (const [f0, f1] of [[500, 300], [900, 520], [2400, 1500]]) this._noise(o, t, 1.4, 'bandpass', f0, 4, 0.15, 0.2, null, f1); },
  // ---- bowling ----
  bowl_release(o, t, p) { this._noise(o, t, 0.12, 'lowpass', 300, 1, 0.5, 0.004, this.brown); this._tone(o, t, 70, 50, 0.2, 'sine', 0.6); },
  pin_hit(o, t, p, r) { // hard maple pin: bright wooden modal ring
    const f = r(0.93, 1.07) * p; this._noise(o, t, 0.02, 'highpass', 2000, 0.7, 0.5);
    this._modes(o, t, [[610 * f, 0.35, 0.12], [1290 * f, 0.22, 0.09], [2050 * f, 0.15, 0.06], [3300 * f, 0.08, 0.04], [180 * f, 0.2, 0.08]]);
  },
  ball_pin(o, t, p, r) { this._tone(o, t, 120, 60, 0.15, 'sine', 0.7); SFX.pin_hit.call(this, o, t, 0.9, r); },
  gutter(o, t) { this._noise(o, t, 0.4, 'lowpass', 400, 2, 0.5, 0.01, this.brown); this._tone(o, t, 140, 90, 0.3, 'triangle', 0.15); },
  pit(o, t) { this._noise(o, t, 0.25, 'lowpass', 180, 1, 0.8, 0.002, this.brown); this._tone(o, t, 60, 40, 0.3, 'sine', 0.6); },
  sweep(o, t) { this._noise(o, t, 0.9, 'bandpass', 500, 0.7, 0.12, 0.3, this.brown); },
  // ---- golf ----
  golf_swing(o, t, p) { this._noise(o, t, 0.35, 'bandpass', 400 * p, 1.6, 0.25, 0.15, null, 2400 * p); },
  golf_hit(o, t, p, r) { // driver "tink" (titanium) / iron "click"
    this._noise(o, t, 0.015, 'highpass', 3000, 0.8, 0.9);
    this._modes(o, t, [[2900 * p, 0.25, 0.08], [5100 * p, 0.12, 0.05], [1300 * p, 0.15, 0.05], [7600 * p, 0.06, 0.03]]);
    this._tone(o, t, 180, 90, 0.05, 'sine', 0.4);
  },
  golf_putt(o, t, p) { this._noise(o, t, 0.01, 'highpass', 2500, 0.7, 0.4); this._modes(o, t, [[1650 * p, 0.18, 0.06], [3900 * p, 0.06, 0.03]]); },
  golf_cup(o, t, p, r) { for (let i = 0; i < 4; i++) { const tt = t + 0.04 + i * (0.06 - i * 0.008); this._modes(o, tt, [[r(1800, 2200), 0.15 / (i + 1), 0.05], [r(3500, 4200), 0.07 / (i + 1), 0.03]]); this._noise(o, tt, 0.02, 'bandpass', 2500, 2, 0.15 / (i + 1)); } },
  thud_grass(o, t, p) { this._noise(o, t, 0.08, 'lowpass', 500 * p, 1, 0.3, 0.003); this._tone(o, t, 110, 60, 0.08, 'sine', 0.3); },
  sand(o, t) { this._noise(o, t, 0.35, 'bandpass', 1800, 0.6, 0.35, 0.01); },
  splash(o, t, p, r) { this._noise(o, t, 0.6, 'lowpass', 2500, 0.7, 0.5, 0.005, null, 400); for (let i = 0; i < 6; i++) this._tone(o, t + r(0.05, 0.4), r(700, 1600), r(1500, 2600), 0.05, 'sine', 0.06); },
  tree(o, t, p) { this._noise(o, t, 0.4, 'bandpass', 2200, 0.5, 0.25, 0.01); this._tone(o, t, 300, 200, 0.06, 'triangle', 0.2); },
  // ---- ping pong ----
  pp_paddle(o, t, p) { // rubber + wood blade
    this._noise(o, t, 0.012, 'bandpass', 3000, 0.8, 0.6);
    this._modes(o, t, [[1150 * p, 0.35, 0.05], [2300 * p, 0.15, 0.03], [650 * p, 0.2, 0.04]]);
  },
  pp_table(o, t, p) { // hollow celluloid "pock" on a board
    this._noise(o, t, 0.01, 'highpass', 2500, 0.7, 0.4);
    this._modes(o, t, [[1750 * p, 0.35, 0.045], [3800 * p, 0.12, 0.025], [420 * p, 0.25, 0.06]]);
  },
  pp_net(o, t) { this._noise(o, t, 0.09, 'bandpass', 900, 1, 0.25, 0.003); this._tone(o, t, 260, 180, 0.08, 'triangle', 0.1); },
  pp_floor(o, t, p, r) { this._modes(o, t, [[r(1300, 1500) * p, 0.2, 0.05], [r(2900, 3300) * p, 0.07, 0.03]]); },
  // ---- pool ----
  pool_clack(o, t, p, r) { // phenolic resin balls: very short, very bright
    this._noise(o, t, 0.006, 'highpass', 4000, 0.7, 0.9);
    const f = r(0.97, 1.03) * p; this._modes(o, t, [[2650 * f, 0.4, 0.035], [4100 * f, 0.2, 0.025], [6300 * f, 0.1, 0.015], [1250 * f, 0.1, 0.03]]);
  },
  pool_cue(o, t, p) { this._noise(o, t, 0.01, 'bandpass', 2200, 1, 0.6); this._modes(o, t, [[900 * p, 0.2, 0.04], [1900 * p, 0.12, 0.03]]); },
  pool_cushion(o, t, p) { this._noise(o, t, 0.05, 'lowpass', 600, 1, 0.4, 0.002); this._tone(o, t, 160, 110, 0.06, 'sine', 0.35); },
  pool_pocket(o, t, p, r) { this._tone(o, t, 140, 80, 0.12, 'sine', 0.4); for (let i = 0; i < 4; i++) { const tt = t + 0.15 + i * 0.09 + r(0, 0.03); SFX.pool_clack.call(this, o, tt, 0.7, r); } this._noise(o, t + 0.1, 0.5, 'lowpass', 500, 1, 0.2, 0.05, this.brown); },
  chalk(o, t) { for (let i = 0; i < 3; i++) this._noise(o, t + i * 0.08, 0.06, 'highpass', 3000, 0.5, 0.08); },
  // ---- soccer ----
  kick(o, t, p, r) { this._tone(o, t, 140 * p, 55, 0.12, 'sine', 0.8); this._noise(o, t, 0.05, 'bandpass', 900, 1, 0.6); this._noise(o, t, 0.02, 'highpass', 3000, 0.7, 0.25); },
  ball_bounce(o, t, p) { this._tone(o, t, 110 * p, 70, 0.08, 'sine', 0.5); this._noise(o, t, 0.03, 'lowpass', 700, 1, 0.3); },
  post(o, t) { this._modes(o, t, [[480, 0.4, 0.9], [1270, 0.2, 0.6], [2390, 0.12, 0.4], [3820, 0.06, 0.3]]); this._noise(o, t, 0.02, 'highpass', 2000, 0.7, 0.4); },
  net_swish(o, t) { this._noise(o, t, 0.5, 'bandpass', 1500, 0.6, 0.3, 0.02, null, 600); },
  board(o, t) { this._noise(o, t, 0.12, 'lowpass', 400, 1, 0.6, 0.002); this._tone(o, t, 90, 60, 0.15, 'sine', 0.5); },
  goal_horn(o, t) { for (const f of [233, 294, 349]) { this._tone(o, t, f, f, 1.6, 'sawtooth', 0.06, 0.05); } },
  // ---- casino ----
  slot_tick(o, t, p, r) { this._noise(o, t, 0.012, 'bandpass', r(2000, 2600) * p, 3, 0.25); },
  slot_stop(o, t, p) { this._noise(o, t, 0.05, 'lowpass', 600, 1, 0.5, 0.002); this._tone(o, t, 200 * p, 120, 0.08, 'square', 0.08); },
  lever(o, t) { this._noise(o, t, 0.25, 'bandpass', 700, 2, 0.2, 0.05, null, 300); this._tone(o, t + 0.2, 90, 60, 0.1, 'sine', 0.4); },
  roulette_ball(o, t, p, r) { this._modes(o, t, [[r(3000, 3600) * p, 0.12, 0.03], [r(5500, 6500) * p, 0.05, 0.02]]); },
  card(o, t, p, r) { this._noise(o, t, 0.08, 'bandpass', r(2500, 3500), 0.8, 0.25, 0.01, null, 1500); },
  chips(o, t, p, r) { for (let i = 0; i < 5; i++) { const tt = t + i * r(0.025, 0.05); this._modes(o, tt, [[r(2200, 2800), 0.12, 0.04], [r(4500, 5200), 0.05, 0.025]]); } },
};

// ---------- Generative music ----------
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
const PROGS = {
  pop: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]],             // Imaj7 vi IV V
  pop2: [[5, 9, 12, 16], [7, 11, 14, 17], [4, 7, 11, 14], [9, 12, 16, 19]],           // IV V iii vi
  jazz: [[2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11], [9, 13, 16, 19]],             // ii7 V7 Imaj7 VI7
  jazz2: [[0, 4, 7, 11], [-3, 0, 4, 7], [2, 5, 9, 12], [7, 11, 14, 17]],
  dreamy: [[0, 4, 7, 14], [5, 9, 12, 16], [-3, 0, 4, 11], [5, 9, 12, 19]],
  electro: [[-3, 0, 4, 7], [5, 9, 12, 16], [0, 4, 7, 11], [7, 11, 14, 17]],
  bossa: [[2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11], [0, 4, 7, 11]],
};
const MAJ = [0, 2, 4, 5, 7, 9, 11];

// Style presets. Each sport/area picks one, with its own seed so every place has a distinct tune.
export const TRACKS = {
  menu: { style: 'pop', bpm: 126, key: 60, seed: 11, lead: 'marimba' },
  hub_day: { style: 'pop', bpm: 108, key: 62, seed: 21, lead: 'bell', prog: 'pop2' },
  hub_night: { style: 'keys', bpm: 84, key: 58, seed: 22 },
  casino: { style: 'bossa', bpm: 118, key: 57, seed: 33 },
  bowling: { style: 'electro', bpm: 122, key: 57, seed: 44 },
  golf: { style: 'keys', bpm: 90, key: 65, seed: 55, prog: 'dreamy' },
  pingpong: { style: 'electro', bpm: 140, key: 64, seed: 66, lead: 'pluck', prog: 'pop' },
  pool: { style: 'jazz', bpm: 128, key: 58, seed: 77 },
  soccer: { style: 'pop', bpm: 132, key: 67, seed: 88, lead: 'brass', prog: 'pop' },
  results: { style: 'pop', bpm: 120, key: 60, seed: 99, lead: 'marimba' },
};

class Music {
  constructor(a) { this.a = a; this.ctx = a.ctx; this.cur = null; this.step = 0; this.timer = null; }
  play(name) {
    const tr = TRACKS[name]; if (!tr || this.name === name) return;
    this.name = name;
    const ctx = this.ctx, bus = ctx.createGain(); bus.gain.value = 0; bus.connect(this.a.musicBus);
    const send = ctx.createGain(); send.gain.value = 1; bus.connect(send); send.connect(this.a.musicVerb);
    bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
    if (this.cur) { const old = this.cur.bus; old.gain.cancelScheduledValues(ctx.currentTime); old.gain.setValueAtTime(old.gain.value, ctx.currentTime); old.gain.linearRampToValueAtTime(0, ctx.currentTime + 1); setTimeout(() => old.disconnect(), 1500); }
    const R = rng(tr.seed);
    const progName = tr.prog || (tr.style === 'keys' ? 'dreamy' : tr.style === 'jazz' ? (R() < 0.5 ? 'jazz' : 'jazz2') : tr.style);
    const prog = PROGS[progName] || PROGS.pop;
    // compose a 4-bar motif + variation from the seed (repeatable, unique per track)
    const motif = []; let deg = 4 + Math.floor(R() * 3);
    for (let i = 0; i < 64; i++) {
      const strong = i % 4 === 0, rest = R() < (tr.style === 'keys' ? 0.55 : 0.35) && !strong;
      if (!rest) deg = Math.max(0, Math.min(12, deg + Math.floor(R() * 5) - 2));
      motif.push(rest ? null : { deg, len: strong && R() < 0.4 ? 3 : 1 });
    }
    this.cur = { tr, bus, prog, motif, R, swing: tr.style === 'jazz' || tr.style === 'bossa' ? 0.17 : 0 };
    this.step = 0; this.next = ctx.currentTime + 0.1;
    if (!this.timer) this.timer = setInterval(() => this.tick(), 25);
  }
  stop() { if (this.cur) { const b = this.cur.bus; b.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.8); setTimeout(() => b.disconnect(), 1000); } this.cur = null; this.name = null; }
  tick() {
    if (!this.cur) return;
    const ctx = this.ctx, spb = 60 / this.cur.tr.bpm / 4; // 16th note length
    while (this.next < ctx.currentTime + 0.15) {
      const s = this.step, sw = (s % 2 === 1) ? this.cur.swing * spb * 2 : 0;
      this.playStep(s, this.next + sw, spb);
      this.next += spb; this.step++;
    }
  }
  // instruments ----------------------------------------------------------
  osc(t, f, dur, type, vol, out, att = 0.005, rel) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.value = Math.min(f, 18000);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att);
    g.gain.setTargetAtTime(0, t + dur, rel || dur * 0.3);
    o.connect(g); g.connect(out || this.cur.bus); o.start(t); o.stop(t + dur + (rel || dur * 0.3) * 5 + 0.1); return o;
  }
  epiano(t, f, dur, vol) { // FM electric piano (tine-like)
    const c = this.ctx, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.frequency.value = f; mod.frequency.value = Math.min(f * 14, 18000); mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.4);
    mod.connect(mg); mg.connect(car.frequency);
    const m2 = c.createOscillator(), m2g = c.createGain(); m2.frequency.value = f; m2g.gain.value = f * 0.6; m2.connect(m2g); m2g.connect(car.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(vol * 0.3, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.8);
    car.connect(g); g.connect(this.cur.bus); [car, mod, m2].forEach(o => { o.start(t); o.stop(t + dur + 1); });
  }
  marimba(t, f, vol) { this.osc(t, f, 0.05, 'sine', vol, null, 0.002, 0.12); this.osc(t, f * 4, 0.02, 'sine', vol * 0.25, null, 0.001, 0.03); this.osc(t, f * 10, 0.01, 'sine', vol * 0.08, null, 0.001, 0.01); }
  bell(t, f, vol) { this.osc(t, f, 0.05, 'sine', vol, null, 0.002, 0.4); this.osc(t, f * 2.76, 0.02, 'sine', vol * 0.3, null, 0.001, 0.2); this.osc(t, f * 5.4, 0.01, 'sine', vol * 0.12, null, 0.001, 0.1); }
  pluck(t, f, vol) {
    const c = this.ctx, o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f;
    fl.type = 'lowpass'; fl.Q.value = 6; fl.frequency.setValueAtTime(f * 8, t); fl.frequency.exponentialRampToValueAtTime(f * 1.2, t + 0.2);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.connect(fl); fl.connect(g); g.connect(this.cur.bus); o.start(t); o.stop(t + 0.4);
  }
  brass(t, f, dur, vol) {
    const c = this.ctx, fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(f * 1.5, t); fl.frequency.linearRampToValueAtTime(f * 6, t + 0.06); fl.frequency.setTargetAtTime(f * 3, t + 0.1, 0.2); fl.connect(this.cur.bus);
    this.osc(t, f, dur, 'sawtooth', vol, fl, 0.03, 0.08); this.osc(t, f * 1.005, dur, 'sawtooth', vol * 0.6, fl, 0.03, 0.08);
  }
  nylon(t, f, vol) { this.osc(t, f, 0.02, 'triangle', vol, null, 0.002, 0.35); this.osc(t, f * 2, 0.01, 'sine', vol * 0.3, null, 0.001, 0.15); }
  pad(t, notes, dur, vol) {
    const c = this.ctx, fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1400; fl.connect(this.cur.bus);
    notes.forEach(n => { this.osc(t, NOTE(n), dur, 'sawtooth', vol, fl, dur * 0.3, 0.4); this.osc(t, NOTE(n) * 1.007, dur, 'sawtooth', vol, fl, dur * 0.3, 0.4); });
  }
  bass(t, f, dur, vol, type = 'triangle') {
    const c = this.ctx, fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 700; fl.connect(this.cur.bus);
    this.osc(t, f, dur, type, vol, fl, 0.005, 0.05); this.osc(t, f / 2, dur, 'sine', vol * 0.8, this.cur.bus, 0.005, 0.05);
  }
  kick(t, vol = 0.9) { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.connect(g); g.connect(this.cur.bus); o.start(t); o.stop(t + 0.4); }
  noiseHit(t, type, f, dur, vol, q = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = this.a.noise; const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(fl); fl.connect(g); g.connect(this.cur.bus); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  ride(t, vol) { this.noiseHit(t, 'highpass', 7000, 0.35, vol, 0.5); this.osc(t, 5200, 0.02, 'square', vol * 0.04, null, 0.001, 0.15); }
  playStep(s, t, spb) {
    const { tr, prog, motif, R } = this.cur, style = tr.style, key = tr.key;
    const bar = Math.floor(s / 16), beat16 = s % 16, chord = prog[bar % prog.length].map(n => n + key);
    const section = Math.floor(bar / 8) % 4; // A A' B A arrangement
    const intensity = section === 2 ? 0.6 : 1;
    const mel = () => { const m = motif[(s % 32) + (section === 1 ? 32 : 0)]; if (!m) return null; const d = m.deg + (section === 2 ? 2 : 0), oct = Math.floor(d / 7); return { n: key + 12 + MAJ[d % 7] + oct * 12, len: m.len }; };
    if (style === 'pop' || style === 'electro') {
      // drums
      if (beat16 % 4 === 0 && !(style === 'pop' && section === 2 && beat16 === 4)) this.kick(t, style === 'electro' ? 0.9 : 0.7);
      if (beat16 === 4 || beat16 === 12) { this.noiseHit(t, 'bandpass', 1800, 0.18, 0.35, 0.8); this.noiseHit(t + 0.01, 'highpass', 4000, 0.08, 0.15); }
      if (beat16 % 2 === 1 || style === 'electro') this.noiseHit(t, 'highpass', 8000, beat16 % 4 === 2 ? 0.12 : 0.04, style === 'electro' ? 0.13 : 0.09);
      // bass
      if (style === 'electro') { if (beat16 % 2 === 1 || beat16 % 4 === 2) this.bass(t, NOTE(chord[0] - 24), spb * 0.9, 0.18 * intensity, 'sawtooth'); }
      else if ([0, 3, 6, 8, 10, 14].includes(beat16)) this.bass(t, NOTE(chord[beat16 === 10 ? 2 : 0] - 24), spb * 1.5, 0.22);
      // chords
      if (style === 'electro') { if (beat16 % 4 === 2) chord.forEach(n => this.pluck(t, NOTE(n), 0.035)); }
      else if (beat16 === 0) this.pad(t, chord, spb * 16, 0.018);
      else if ([2, 6, 10, 14].includes(beat16)) chord.slice(0, 3).forEach(n => this.osc(t, NOTE(n + 12), spb, 'triangle', 0.025, null, 0.003, 0.05));
      // arp / lead
      if (style === 'electro' && intensity === 1) { const n = chord[(beat16 * 3) % 4] + 12; this.osc(t, NOTE(n), spb * 0.5, 'square', 0.03, null, 0.002, 0.04); }
      const m = mel(); if (m && (section !== 2 || beat16 % 2 === 0)) {
        const f = NOTE(m.n), L = tr.lead || 'pluck';
        if (L === 'marimba') this.marimba(t, f, 0.18); else if (L === 'bell') this.bell(t, f, 0.12); else if (L === 'brass') this.brass(t, f, spb * m.len, 0.06); else this.pluck(t, f, 0.1);
      }
    } else if (style === 'keys') {
      if (beat16 === 0) { chord.forEach((n, i) => this.epiano(t + i * 0.03, NOTE(n), spb * 12, 0.07)); this.bass(t, NOTE(chord[0] - 24), spb * 14, 0.14, 'sine'); }
      if (beat16 === 10) chord.slice(1).forEach(n => this.epiano(t, NOTE(n), spb * 4, 0.05));
      if (beat16 % 2 === 0) this.noiseHit(t, 'highpass', 6000, 0.05, beat16 % 4 === 0 ? 0.03 : 0.05); // soft shaker
      if (beat16 === 4 || beat16 === 12) this.noiseHit(t, 'bandpass', 900, 0.15, 0.06);
      const m = mel(); if (m && beat16 % 2 === 0) this.epiano(t, NOTE(m.n + 12), spb * 2 * m.len, 0.06);
    } else if (style === 'jazz' || style === 'bossa') {
      if (style === 'jazz') {
        // swing ride: 1, 2-&, 3, 4-&
        if ([0, 4, 7, 8, 12, 15].includes(beat16)) this.ride(t, beat16 % 4 === 0 ? 0.09 : 0.06);
        if (beat16 === 4 || beat16 === 12) this.noiseHit(t, 'highpass', 5000, 0.05, 0.05); // hi-hat foot
        if (beat16 % 4 === 0) { // walking bass
          const b = beat16 / 4, nb = prog[(bar + 1) % prog.length][0] + key;
          const n = b === 0 ? chord[0] : b === 3 ? nb + (R() < 0.5 ? 1 : -1) : chord[[2, 1, 3][b - 1]] - (R() < 0.3 ? 12 : 0);
          this.osc(t, NOTE(n - 24), spb * 3.5, 'triangle', 0.22, null, 0.01, 0.08); this.osc(t, NOTE(n - 24) * 2, spb, 'sine', 0.05, null, 0.005, 0.05);
        }
        if ((beat16 === 6 || beat16 === 14 || (beat16 === 3 && R() < 0.4)) && R() < 0.8) chord.forEach(n => this.epiano(t, NOTE(n + (n - key > 6 ? 0 : 12)), spb * 1.5, 0.035));
        if (R() < 0.1) this.noiseHit(t, 'bandpass', 2500, 0.15, 0.03, 0.4); // brush swirl
        const m = mel(); if (m && section !== 2) this.bell(t, NOTE(m.n), 0.07); // vibraphone
        if (section === 2 && beat16 % 2 === 0 && R() < 0.5) this.epiano(t, NOTE(chord[Math.floor(R() * 4)] + 12 + (R() < 0.5 ? 2 : 0)), spb * 2, 0.06); // piano solo
      } else { // bossa nova
        if ([0, 3, 6, 10, 12].includes(beat16)) this.noiseHit(t, 'bandpass', 2500, 0.05, 0.1, 5); // clave/rim
        if (beat16 % 2 === 0) this.noiseHit(t, 'highpass', 7000, 0.04, 0.05);
        if (beat16 === 0 || beat16 === 6 || beat16 === 8 || beat16 === 14) this.bass(t, NOTE((beat16 >= 8 ? chord[2] : chord[0]) - 24), spb * 2.5, 0.18, 'sine');
        if ([0, 3, 6, 10, 13].includes(beat16)) chord.forEach((n, i) => this.nylon(t + i * 0.012, NOTE(n), 0.06));
        const m = mel(); if (m && beat16 % 2 === 0) { const f = NOTE(m.n + 12); this.osc(t, f, spb * 2 * m.len, 'sine', 0.06, null, 0.04, 0.1); this.osc(t, f * 2, spb * 2 * m.len, 'sine', 0.012, null, 0.04, 0.1); }
      }
    }
  }
}

export const SFX_NAMES = Object.keys(SFX);
