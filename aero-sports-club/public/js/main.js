// Aero Sports Club - app bootstrap, input, scene management, menus and results
import * as THREE from 'three';
import { AudioEngine } from './audio.js';
import { Profile, matchPayout } from './economy.js';
import { OnlineNet, LocalNet, SPORT_NAMES } from './net.js';
import { h, btn, clearUI, layer, toast, banner, bubbles, modal, setUiAudio, $ui, SPORT_ICON } from './ui.js';
import { Sky } from './sky.js';
import { Avatar } from './avatar.js';

// ---------------- Input ----------------
class Input {
  constructor(el) {
    this.keys = new Set(); this.pressed = new Set(); this.released = new Set();
    this.m = { x: 0, y: 0, nx: 0, ny: 0, dx: 0, dy: 0, down: false, rdown: false, clicked: false, rclicked: false, up: false, rup: false, wheel: 0 };
    const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    addEventListener('keydown', e => { if (typing()) return; const k = e.code; if (!this.keys.has(k)) this.pressed.add(k); this.keys.add(k); if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault(); });
    addEventListener('keyup', e => { this.keys.delete(e.code); this.released.add(e.code); });
    addEventListener('blur', () => { this.keys.clear(); this.m.down = this.m.rdown = false; });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('mousedown', e => { if (e.button === 0) { this.m.down = true; this.m.clicked = true; } if (e.button === 2) { this.m.rdown = true; this.m.rclicked = true; } });
    addEventListener('mouseup', e => { if (e.button === 0 && this.m.down) { this.m.down = false; this.m.up = true; } if (e.button === 2 && this.m.rdown) { this.m.rdown = false; this.m.rup = true; } });
    addEventListener('mousemove', e => { this.m.dx += e.movementX || 0; this.m.dy += e.movementY || 0; this.m.x = e.clientX; this.m.y = e.clientY; this.m.nx = e.clientX / innerWidth * 2 - 1; this.m.ny = -(e.clientY / innerHeight) * 2 + 1; });
    el.addEventListener('wheel', e => { this.m.wheel += Math.sign(e.deltaY); }, { passive: true });
  }
  key(...k) { return k.some(x => this.keys.has(x)); }
  hit(...k) { return k.some(x => this.pressed.has(x)); }
  end() { this.pressed.clear(); this.released.clear(); Object.assign(this.m, { dx: 0, dy: 0, clicked: false, rclicked: false, up: false, rup: false, wheel: 0 }); }
}

// ---------------- App ----------------
export const app = {
  THREE, renderer: null, input: null, audio: new AudioEngine(), profile: new Profile(), net: null, scene: null,
  sceneObj: null, clock: new THREE.Clock(), botDiff: 0.5, botCount: 3,
  ui: { h, btn, clearUI, layer, toast, banner, modal, $ui },
};
setUiAudio(app.audio);

function initRenderer() {
  const canvas = document.getElementById('c');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio, 1.75)); r.setSize(innerWidth, innerHeight);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.outputColorSpace = THREE.SRGBColorSpace;
  app.renderer = r; app.input = new Input(canvas);
  addEventListener('resize', () => { r.setSize(innerWidth, innerHeight); const c = app.sceneObj?.camera; if (c) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); } });
  // unlock audio on first gesture
  const unlock = () => { app.audio.init(); app.audio.music?.play(app.wantTrack || 'menu'); };
  addEventListener('pointerdown', unlock, { once: false }); addEventListener('keydown', unlock, { once: false });
}
app.playMusic = (name) => { app.wantTrack = name; app.audio.music?.play(name); };
app.listener = () => {
  const c = app.sceneObj?.camera; if (!c) return null;
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(c.quaternion);
  return { pos: c.position, right };
};
app.sfxAt = (name, pos, o) => app.audio.playAt(name, pos, app.listener(), o);

app.setScene = async (obj) => {
  if (app.sceneObj) { try { app.sceneObj.exit(); } catch (e) { console.error(e); } }
  app.audio.stopLoops?.(); clearUI();
  app.sceneObj = obj; await obj.enter?.();
  obj.camera.aspect = innerWidth / innerHeight; obj.camera.updateProjectionMatrix();
};

// coins HUD (shared)
app.coinChip = () => { const c = h('div', { cls: 'chip coins' }, h('span', { cls: 'coin-ico' }), h('span', { id: 'coinval' }, String(app.profile.coins))); return c; };
app.profile.onChange((n, why) => {
  const el = document.getElementById('coinval'); if (el) el.textContent = app.profile.coins;
  if (n > 0) { toast(`+${n} coins${why ? ' · ' + why : ''}`); app.audio.play('coin'); }
});
app.award = (n, why) => app.profile.add(n, why);

// ---------------- Main loop ----------------
function loop() {
  requestAnimationFrame(loop);
  const raw = app.clock.getDelta(), dt = Math.min(raw, 1 / 20);
  if (app.showFps) { app._fps = app._fps ? app._fps * 0.95 + (1 / Math.max(raw, 1e-4)) * 0.05 : 60; let el = document.getElementById('fps'); if (!el) { el = document.createElement('div'); el.id = 'fps'; el.className = 'chip'; el.style.cssText = 'position:fixed;left:16px;top:56px;z-index:30;font-size:13px'; document.body.append(el); } el.textContent = Math.round(app._fps) + ' fps'; }
  else document.getElementById('fps')?.remove();
  const s = app.sceneObj;
  if (s) {
    try { for (let i = 0; i < (app.timeScale || 1); i++) s.update(dt); } catch (e) { console.error(e); }
    const av = s.allAvatars ? s.allAvatars() : [];
    for (const a of av) if (a.tag) { const d = a.group.position.distanceTo(s.camera.position); a.tag.visible = d > 3.2; a.tag.material.opacity = Math.min(1, (d - 3.2) / 2); }
    if (!app.noRender) app.renderer.render(s.scene, s.camera);
  }
  app.input.end();
}

// ---------------- Title screen ----------------
class TitleScene {
  constructor() {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
    this.sky = new Sky(this.scene, { time: 0.42, clouds: 0.55, cloudSpeed: 0.02 });
    const island = new THREE.Mesh(new THREE.CylinderGeometry(6, 3, 2.5, 48), new THREE.MeshStandardMaterial({ color: 0x6fd36a, roughness: 0.8 }));
    island.position.y = -1.25; island.receiveShadow = true; this.scene.add(island);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(6.05, 6.05, 0.2, 48), new THREE.MeshStandardMaterial({ color: 0x84e35a })); top.position.y = -0.05; top.receiveShadow = true; this.scene.add(top);
    this.avatars = [];
    const looks = [app.profile.look, { color: '#ff7aa8', skin: '#f1c19a', eyes: 'happy', hat: 'party', shirt: 'dots' }, { color: '#57d68d', skin: '#c98d62', eyes: 'sparkle', hat: 'headphones', shirt: 'aero' }, { color: '#ffb347', skin: '#ffe0c8', eyes: 'dot', hat: 'beanie', shirt: 'stripes' }];
    looks.forEach((l, i) => { const a = new Avatar(l); a.group.position.set((i - 1.5) * 1.4, 0, i % 2 ? -0.6 : 0); a.group.rotation.y = (i - 1.5) * -0.15; this.scene.add(a.group); this.avatars.push(a); });
    this.me = this.avatars[0]; this.t = 0;
  }
  enter() {
    document.getElementById('loading')?.remove();
    app.playMusic('menu'); this.build();
  }
  build() {
    clearUI(); const L = layer(); bubbles(L, 22);
    const p = app.profile;
    const name = h('input', { type: 'text', value: p.name, maxlength: 16, placeholder: 'Your name', onInput: e => { p.name = e.target.value.trim() || 'Player'; p.save(); } });
    const panel = h('div', { cls: 'panel title auto', style: { position: 'fixed', left: '50%', bottom: '6vh', transform: 'translateX(-50%)', width: 'min(560px,92vw)' } },
      h('div', { cls: 'logo' }, 'Aero Sports', h('small', {}, 'C L U B')),
      h('div', { cls: 'row', style: { justifyContent: 'center', margin: '14px 0' } }, h('label', {}, 'Name'), name),
      h('div', { cls: 'row', style: { justifyContent: 'center' } },
        btn('Play Online', () => this.online(), 'big'), btn('Play Offline', () => this.offline(), 'big green')),
      h('div', { cls: 'row', style: { justifyContent: 'center', marginTop: '12px' } }, btn('Settings', () => settings(), 'small grey')),
      h('div', { cls: 'mini', style: { marginTop: '10px' } }, 'Bowling · Golf · Ping Pong · Pool · Soccer — plus the Gambling Corner in the hub'));
    L.append(panel); $ui().append(app.coinChip());
  }
  online() {
    const loc = location.protocol.startsWith('http') && !/claude|artifact|usercontent/.test(location.host) ? (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host : 'ws://localhost:8080';
    let saved = loc; try { saved = localStorage.getItem('aero.server') || loc; } catch { }
    const url = h('input', { type: 'text', value: saved, style: { width: '100%' } });
    const code = h('input', { type: 'text', placeholder: 'ROOM', maxlength: 4, style: { width: '120px', textTransform: 'uppercase', textAlign: 'center', letterSpacing: '4px' } });
    const status = h('div', { cls: 'mini' }, '');
    const go = async (join) => {
      status.textContent = 'Connecting…';
      try { localStorage.setItem('aero.server', url.value); } catch { }
      const net = new OnlineNet();
      try { await net.connect(url.value.trim(), app.profile.name, app.profile.look); }
      catch (e) { status.textContent = '⚠ ' + e.message + '. Start the server with "npm start", then check the address.'; return; }
      net.on('error', m => { status.textContent = '⚠ ' + m.msg; });
      const once = net.on('room', () => { once(); m.close(); enterNet(net); });
      if (join) net.join(code.value.trim().toUpperCase()); else net.create();
    };
    const m = modal(h('div', { cls: 'panel col', style: { width: 'min(480px,92vw)' } },
      h('h2', {}, 'Play Online'), h('label', {}, 'Server address'), url,
      h('div', { cls: 'row' }, btn('Create Room', () => go(false), 'green'), h('span', {}, 'or'), code, btn('Join', () => go(true))),
      status, h('div', { cls: 'mini' }, 'Share the 4-letter room code with friends. Rooms hold up to 8 players; empty slots can be filled with bots.')));
  }
  offline() {
    let n = app.botCount, d = app.botDiff;
    const diffs = [['Easy', 0.2], ['Normal', 0.5], ['Pro', 0.75], ['Champion', 0.95]];
    const nLbl = h('b', {}, String(n));
    const m = modal(h('div', { cls: 'panel col', style: { width: 'min(460px,92vw)' } },
      h('h2', {}, 'Play Offline'),
      h('div', { cls: 'row' }, h('label', {}, 'Bot opponents'), h('input', { type: 'range', min: 1, max: 7, value: n, onInput: e => { n = +e.target.value; nLbl.textContent = n; } }), nLbl),
      h('div', { cls: 'row' }, h('label', {}, 'Difficulty'), ...diffs.map(([lab, v]) => { const b = btn(lab, () => { d = v; [...b.parentNode.querySelectorAll('.btn')].forEach(x => x.classList.add('grey')); b.classList.remove('grey'); }, 'small' + (v === d ? '' : ' grey')); return b; })),
      btn('Enter the Hub', () => { app.botCount = n; app.botDiff = d; m.close(); const net = new LocalNet(app.profile.name, app.profile.look, n, d); enterNet(net); net.create(); }, 'big green')));
  }
  update(dt) {
    this.t += dt; this.sky.update(dt);
    this.camera.position.set(Math.sin(this.t * 0.1) * 2, 2.2, 8); this.camera.lookAt(0, 1, 0);
    this.avatars.forEach((a, i) => { a.update(dt, 0); if (Math.random() < 0.003) a.cheer(); });
    if (this.me.look !== app.profile.look) this.me.setLook(app.profile.look);
  }
  exit() { }
}

export function settings() {
  const a = app.audio, v = a.vol;
  const slider = (key, label) => h('div', { cls: 'row' }, h('label', { style: { width: '90px' } }, label), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: v[key], onInput: e => { v[key] = +e.target.value; a.applyVol(); } }));
  modal(h('div', { cls: 'panel col', style: { width: 'min(400px,92vw)' } }, h('h2', {}, 'Settings'), slider('master', 'Master'), slider('music', 'Music'), slider('sfx', 'Effects'),
    h('div', { cls: 'mini' }, 'Progress, coins and cosmetics are saved in this browser.')));
}

// ---------------- Networking glue ----------------
let hubMod, sportMods = {};
async function enterNet(net) {
  if (app.net && app.net !== net) app.net.close();
  app.net = net;
  hubMod = hubMod || await import('./hub.js');
  net.on('start', async (m) => {
    const file = { bowling: 'bowling', golf: 'golf', pingpong: 'pingpong', pool: 'pool', soccer: 'soccer' }[m.sport];
    banner(SPORT_ICON[m.sport] + ' ' + SPORT_NAMES[m.sport] + '!', false, 1400);
    const mod = sportMods[file] = sportMods[file] || await import(`./sports/${file}.js`);
    const Cls = mod.default;
    await app.setScene(new Cls(app, { roster: m.roster, seed: m.seed, host: m.host }));
  });
  net.on('end', (m) => showResults(m));
  net.on('disconnect', () => { toast('Disconnected from server'); app.setScene(new TitleScene()); });
  net.on('game', (from, d) => app.sceneObj?.onGame?.(from, d));
  net.on('chat', m => app.sceneObj?.onChat?.(m));
  net.on('left', m => app.sceneObj?.onLeft?.(m.id));
  await app.setScene(new hubMod.default(app));
}

function showResults(m) {
  const res = m.results; let timer;
  const goHub = () => { clearTimeout(timer); app.setScene(new hubMod.default(app)); };
  if (!res) { if (m.reason) toast(m.reason); goHub(); return; }
  const meIdx = res.findIndex(r => r.id === app.net.id);
  if (meIdx >= 0) {
    const place = res[meIdx].place ?? meIdx; const pay = matchPayout(place, res.length);
    app.award(pay, `${place + 1}${['st', 'nd', 'rd'][place] || 'th'} place`);
    app.profile.stats.games++; if (place === 0) app.profile.stats.wins++; app.profile.save();
    app.audio.play(place === 0 ? 'jingle_win' : 'ui_open');
  }
  app.playMusic('results');
  const L = layer();
  const list = h('div', { cls: 'result-list' }, res.map((r, i) => h('div', { cls: 'r' + (r.id === app.net.id ? ' me' : '') },
    h('span', {}, ['🥇', '🥈', '🥉'][r.place ?? i] || `#${(r.place ?? i) + 1}`, ' ', r.name), h('span', {}, r.detail ?? r.score))));
  L.append(h('div', { cls: 'panel center auto col', style: { alignItems: 'center' } }, h('h2', {}, 'Results'), list,
    btn('Back to Hub', goHub, 'green big')));
  timer = setTimeout(goHub, 15000);
}

// expose for scenes
app.TitleScene = TitleScene;
app.toTitle = () => { app.net?.close(); app.net = null; app.setScene(new TitleScene()); };

initRenderer();
app.setScene(new TitleScene());
loop();
window.__app = app; // handy for debugging
