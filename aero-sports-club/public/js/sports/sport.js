// Shared base for all sports: roster, avatars, host/bot control, HUD, net helpers.
import * as THREE from 'three';
import { Avatar, botLook } from '../avatar.js';
import { h, btn, layer, toast, banner, $ui } from '../ui.js';
import { rng } from '../net.js';

export class Sport {
  constructor(app, cfg, name) {
    this.app = app; this.net = app.net; this.name = name;
    this.roster = cfg.roster.map(p => ({ ...p, look: p.look || botLook(p.name) }));
    this.seed = cfg.seed; this.rand = rng(cfg.seed); this.hostId = cfg.host;
    this.myId = this.net.id; this.isHost = this.net.isHost;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 3000);
    this.avatars = {}; this.gone = new Set(); this.t = 0; this.done = false;
  }
  allAvatars() { return Object.values(this.avatars); }
  idx(id) { return this.roster.findIndex(p => p.id === id); }
  player(id) { return this.roster.find(p => p.id === id); }
  isBot(id) { const p = this.player(id); return !!(p && (p.bot !== undefined && p.bot !== null && p.bot !== false)) || this.gone.has(id); }
  botSkill(id) { const p = this.player(id); return typeof p?.bot === 'number' ? p.bot : 0.6; }
  // whether THIS client drives the given player
  controls(id) { return this.isBot(id) ? this.isHost : id === this.myId; }
  get me() { return this.player(this.myId); }
  makeAvatar(p) { const a = new Avatar(p.look, p.name + (this.isBot(p.id) && !this.gone.has(p.id) ? ' 🤖' : '')); this.avatars[p.id] = a; this.scene.add(a.group); return a; }
  send(d) { this.net.game(d); }
  onLeft(id) { if (this.player(id)) { this.gone.add(id); toast(this.player(id).name + ' left — a bot takes over'); this.isHost = this.net.isHost; } }
  // ---- HUD helpers
  baseHUD(help) {
    this.L = layer();
    $ui().append(this.app.coinChip());
    this.pingEl = h('div', { cls: 'chip ping' }, this.net.online ? 'Online' : 'Offline'); $ui().append(this.pingEl);
    this._unPing = this.net.on('ping', r => this.pingEl.textContent = `${Math.round(r)} ms`);
    this.hintEl = h('div', { cls: 'hint chip' }); this.L.append(this.hintEl); this.hint(help);
    $ui().append(h('div', { style: { position: 'fixed', right: '16px', bottom: '16px' } }, btn(this.isHost ? 'End Match' : 'Leave', () => this.quit(), 'small pink')));
    this.statusEl = h('div', { cls: 'chip prompt', style: { display: 'none', bottom: '120px' } }); this.L.append(this.statusEl);
  }
  hint(html) { if (this.hintEl) this.hintEl.innerHTML = html; }
  status(text) { if (!this.statusEl) return; this.statusEl.style.display = text ? '' : 'none'; this.statusEl.textContent = text || ''; }
  quit() { if (this.isHost) this.net.quitGame(); else this.app.toTitle(); }
  // host-only: report final standings (sorted best first)
  finish(results) { if (this.done) return; this.done = true; if (this.isHost) setTimeout(() => this.net.gameOver(results), 2500); }
  rank(list, better = (a, b) => b.score - a.score) {
    const s = list.slice().sort(better); let place = 0;
    s.forEach((r, i) => { if (i > 0 && better(s[i - 1], r) !== 0) place = i; r.place = place; }); return s;
  }
  exit() { this._unPing?.(); this.cleanup?.(); }
}

// small helpers
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (k, dt) => 1 - Math.exp(-k * dt);
export function gaussian(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
export function woodTexture(w, hgt, base = '#e7b77a', boards = 39, key = 'wood') {
  const c = document.createElement('canvas'); c.width = w; c.height = hgt; const g = c.getContext('2d');
  const bw = w / boards;
  for (let i = 0; i < boards; i++) {
    const col = new THREE.Color(base).offsetHSL(0, 0, (Math.sin(i * 12.9) * 0.5) * 0.06);
    g.fillStyle = '#' + col.getHexString(); g.fillRect(i * bw, 0, bw, hgt);
    g.globalAlpha = 0.08; for (let k = 0; k < 30; k++) { g.fillStyle = k % 2 ? '#7a4a1a' : '#fff'; g.fillRect(i * bw + Math.random() * bw, Math.random() * hgt, 1, 40 + Math.random() * 200); } g.globalAlpha = 1;
    g.fillStyle = 'rgba(90,50,10,0.25)'; g.fillRect(i * bw, 0, 1, hgt);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
