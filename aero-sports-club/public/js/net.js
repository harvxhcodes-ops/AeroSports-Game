// Networking: online (WebSocket relay) and offline (local, with bots) share one interface.
export const SPORTS = ['bowling', 'golf', 'pingpong', 'pool', 'soccer'];
export const SPORT_NAMES = { bowling: 'Bowling', golf: 'Golf', pingpong: 'Ping Pong', pool: 'Pool', soccer: 'Soccer' };
const BOT_NAMES = ['Bubbles', 'Neon', 'Coral', 'Skye', 'Pebble', 'Mango', 'Zephyr', 'Kiwi'];

class Emitter {
  constructor() { this.h = {}; }
  on(t, f) { (this.h[t] = this.h[t] || []).push(f); return () => this.off(t, f); }
  off(t, f) { this.h[t] = (this.h[t] || []).filter(x => x !== f); }
  emit(t, ...a) { (this.h[t] || []).slice().forEach(f => f(...a)); }
}

export class OnlineNet extends Emitter {
  constructor() { super(); this.online = true; this.id = null; this.room = null; this.rtt = 0; this.offset = 0; this._sync = []; }
  get isHost() { return this.room && this.room.host === this.id; }
  get players() { return this.room ? this.room.players : []; }
  now() { return Date.now() + this.offset; } // estimated server clock
  connect(url, name, look) {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(url); } catch (e) { return reject(e); }
      this.ws = ws;
      const to = setTimeout(() => reject(new Error('Connection timed out')), 6000);
      ws.onopen = () => { this.send({ t: 'hello', name, look }); this._pinger = setInterval(() => this.send({ t: 'ping', c: Date.now() }), 1000); this.send({ t: 'ping', c: Date.now() }); };
      ws.onerror = () => { clearTimeout(to); reject(new Error('Could not reach server')); };
      ws.onclose = () => { clearInterval(this._pinger); this.emit('disconnect'); };
      ws.onmessage = ev => {
        const m = JSON.parse(ev.data);
        if (m.t === 'welcome') { this.id = m.id; clearTimeout(to); resolve(); return; }
        if (m.t === 'pong') {
          const now = Date.now(), rtt = now - m.c, off = m.s - (m.c + rtt / 2);
          this._sync.push({ rtt, off }); if (this._sync.length > 8) this._sync.shift();
          const best = this._sync.slice().sort((a, b) => a.rtt - b.rtt).slice(0, 3); // lowest-RTT samples are most accurate
          this.rtt = best.reduce((s, x) => s + x.rtt, 0) / best.length;
          this.offset = best.reduce((s, x) => s + x.off, 0) / best.length;
          this.emit('ping', this.rtt); return;
        }
        if (m.t === 'room') { this.room = m; this.emit('room', m); return; }
        if (m.t === 'g') { this.emit('game', m.f, m.d); return; }
        this.emit(m.t, m);
      };
    });
  }
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  create() { this.send({ t: 'create' }); }
  join(code) { this.send({ t: 'join', code }); }
  game(d, to) { this.send(to ? { t: 'g', d, to } : { t: 'g', d }); }
  setLook(look) { this.send({ t: 'look', look }); }
  pos(p) { this.send({ t: 'pos', ...p }); }
  chat(text) { this.send({ t: 'chat', text }); }
  startVote() { this.send({ t: 'startVote' }); }
  vote(sport) { this.send({ t: 'vote', sport }); }
  setBots(n, diff) { this.send({ t: 'bots', n, diff }); }
  devLaunch(sport) { this.send({ t: 'devLaunch', sport }); }
  gameOver(results) { this.send({ t: 'gameOver', results }); }
  quitGame() { this.send({ t: 'quitGame' }); }
  close() { try { this.ws.close(); } catch { } }
}

// Offline: local "room" with bots; voting is simulated with bot votes.
export class LocalNet extends Emitter {
  constructor(name, look, botCount = 3, botDiff = 0.5) {
    super(); this.online = false; this.id = 'me'; this.rtt = 0;
    this.room = { code: 'OFFLINE', host: 'me', players: [{ id: 'me', name, look }], mode: 'hub', botCount, botDiff, vote: null };
  }
  get isHost() { return true; }
  get players() { return this.room.players; }
  now() { return Date.now(); }
  _sync() { setTimeout(() => this.emit('room', this.room), 0); }
  create() { this._sync(); }
  game() { }
  setLook(look) { this.room.players[0].look = look; }
  pos() { } chat(text) { this.emit('chat', { from: this.room.players[0].name, text }); }
  setBots(n, diff) { this.room.botCount = n; this.room.botDiff = diff; this._sync(); }
  startVote() {
    if (this.room.vote) return;
    this.room.vote = { endsAt: Date.now() + 8000, votes: {} };
    for (let i = 0; i < this.room.botCount; i++) setTimeout(() => {
      if (!this.room.vote) return;
      this.room.vote.votes['bot' + i] = SPORTS[Math.floor(Math.random() * SPORTS.length)]; this._sync();
    }, 800 + Math.random() * 4000);
    this._voteT = setTimeout(() => this._endVote(), 8000);
    this._sync();
  }
  vote(sport) { if (!this.room.vote) return; this.room.vote.votes.me = sport; this._sync(); }
  _endVote() {
    const v = this.room.vote; if (!v) return; this.room.vote = null;
    const tally = {}; Object.values(v.votes).forEach(s => tally[s] = (tally[s] || 0) + 1);
    // the player's own vote counts double offline so they mostly get what they pick
    if (v.votes.me) tally[v.votes.me] += 1.5;
    let best = [], max = 0;
    for (const s of SPORTS) { const n = tally[s] || 0; if (n > max) { max = n; best = [s]; } else if (n === max && n > 0) best.push(s); }
    if (!best.length) best = SPORTS;
    this.launch(best[Math.floor(Math.random() * best.length)], tally);
  }
  launch(sport, tally = {}) {
    clearTimeout(this._voteT); this.room.vote = null;
    const roster = [{ ...this.room.players[0], ...(window.__autobot ? { bot: window.__autobot } : {}) }];
    const minP = sport === 'pingpong' ? 2 : 2, cap = sport === 'pingpong' ? 4 : 8;
    const target = Math.min(cap, Math.max(minP, 1 + this.room.botCount));
    for (let i = 0; roster.length < target; i++) roster.push({ id: 'bot' + i, name: BOT_NAMES[i], bot: this.room.botDiff, look: null });
    this.room.mode = 'game';
    setTimeout(() => this.emit('start', { sport, seed: Math.floor(Math.random() * 1e9), roster, host: 'me', tally }), 0);
  }
  devLaunch(sport) { this.launch(sport); }
  gameOver(results) { this.room.mode = 'hub'; setTimeout(() => this.emit('end', { results }), 0); }
  quitGame() { this.room.mode = 'hub'; setTimeout(() => this.emit('end', { results: null }), 0); }
  close() { }
}

// Deterministic seeded RNG (mulberry32) used by shared simulations and bots
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
