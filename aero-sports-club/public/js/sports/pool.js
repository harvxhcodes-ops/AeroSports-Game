// Pool (8-ball): sliding→rolling friction with follow/draw, english off cushions, pockets, full turn & foul rules.
import * as THREE from 'three';
import { Sport, clamp, damp, gaussian, woodTexture } from './sport.js';
import { Sky } from '../sky.js';
import { gloss } from '../avatar.js';
import { item } from '../economy.js';
import { h, banner, toast } from '../ui.js';

const HX = 1.27, HZ = 0.635, R = 0.028575, Y = 0.79, MU_S = 0.2, ROLL = 0.13, G = 9.81, DT = 1 / 1000;
const POCKETS = [[-HX, -HZ, 0.068], [HX, -HZ, 0.068], [-HX, HZ, 0.068], [HX, HZ, 0.068], [0, -HZ - 0.012, 0.062], [0, HZ + 0.012, 0.062]];
const COLORS = ['#ffffff', '#ffd21f', '#1f5bff', '#ff2a2a', '#7a2aff', '#ff8a1f', '#14b85a', '#8a1a2a', '#111111'];
const colorOf = n => n === 0 ? COLORS[0] : COLORS[n > 8 ? n - 8 : n];
const groupOf = n => n === 8 ? 'eight' : n < 8 ? 'solids' : 'stripes';

// ------------------------------------------------ deterministic table sim
export function simStep(balls, ev) {
  for (const b of balls) {
    if (b.potted) continue;
    const rx = b.v.x - b.s.x, rz = b.v.z - b.s.z, rl = Math.hypot(rx, rz);
    if (rl > 0.01) { const f = MU_S * G * DT / rl; b.v.x -= rx * f; b.v.z -= rz * f; b.s.x += rx * f * 2.5; b.s.z += rz * f * 2.5; }
    else { b.s.x = b.v.x; b.s.z = b.v.z; const sp = Math.hypot(b.v.x, b.v.z); if (sp > 0) { const k = Math.max(0, sp - ROLL * DT) / sp; b.v.x *= k; b.v.z *= k; b.s.x *= k; b.s.z *= k; } }
    b.e *= 1 - DT * 0.6;
    b.p.x += b.v.x * DT; b.p.z += b.v.z * DT;
    // pockets
    for (const [px, pz, pr] of POCKETS) if ((b.p.x - px) ** 2 + (b.p.z - pz) ** 2 < pr * pr) { b.potted = true; b.v = { x: 0, z: 0 }; b.s = { x: 0, z: 0 }; ev('pocket', b); break; }
    if (b.potted) continue;
    // cushions (open at pocket mouths)
    const nearCorner = (Math.abs(b.p.x) > HX - 0.085 && Math.abs(b.p.z) > HZ - 0.085), nearSide = Math.abs(b.p.x) < 0.07;
    if (!nearCorner) {
      if (Math.abs(b.p.x) > HX - R) { b.p.x = Math.sign(b.p.x) * (HX - R); b.v.x *= -0.75; b.s.x *= -0.4; b.v.z += b.e * 0.18 * -Math.sign(b.p.x); b.e *= 0.4; ev('cushion', b, Math.abs(b.v.x)); }
      if (!nearSide && Math.abs(b.p.z) > HZ - R) { b.p.z = Math.sign(b.p.z) * (HZ - R); b.v.z *= -0.75; b.s.z *= -0.4; b.v.x += b.e * 0.18 * Math.sign(b.p.z); b.e *= 0.4; ev('cushion', b, Math.abs(b.v.z)); }
    }
    if (Math.abs(b.p.x) > HX + 0.05 || Math.abs(b.p.z) > HZ + 0.05) { b.potted = true; ev('pocket', b); }
  }
  // ball-ball collisions (equal mass, slightly inelastic)
  for (let i = 0; i < balls.length; i++) { const a = balls[i]; if (a.potted) continue;
    for (let j = i + 1; j < balls.length; j++) { const b = balls[j]; if (b.potted) continue;
      const dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, d2 = dx * dx + dz * dz; if (d2 >= 4 * R * R || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, over = 2 * R - d;
      a.p.x -= nx * over / 2; a.p.z -= nz * over / 2; b.p.x += nx * over / 2; b.p.z += nz * over / 2;
      const rv = (a.v.x - b.v.x) * nx + (a.v.z - b.v.z) * nz; if (rv <= 0) continue;
      const jv = rv * (1 + 0.95) / 2; a.v.x -= jv * nx; a.v.z -= jv * nz; b.v.x += jv * nx; b.v.z += jv * nz;
      ev('hit', a, rv, b);
    } }
}
export function moving(balls) { return balls.some(b => !b.potted && (Math.abs(b.v.x) + Math.abs(b.v.z) > 0.002)); }
export function stopAll(balls) { balls.forEach(b => { if (Math.abs(b.v.x) + Math.abs(b.v.z) <= 0.002) { b.v = { x: 0, z: 0 }; b.s = { x: 0, z: 0 }; } }); }
function strike(balls, d) { const c = balls[0]; if (d.cue) { c.p = { ...d.cue }; c.potted = false; } const dir = d.dir - d.sx * 0.012; const vx = Math.cos(dir) * d.power, vz = Math.sin(dir) * d.power; c.v = { x: vx, z: vz }; c.s = { x: vx * d.sy * 1.3, z: vz * d.sy * 1.3 }; c.e = d.sx * d.power * 0.6; }
const cloneBalls = bs => bs.map(b => ({ n: b.n, p: { ...b.p }, v: { ...b.v }, s: { ...b.s }, e: b.e, potted: b.potted }));

export default class Pool extends Sport {
  constructor(app, cfg) {
    super(app, cfg, 'pool');
    this.team = {}; this.roster.forEach((p, i) => this.team[p.id] = i % 2 ? 'B' : 'A');
    this.teams = { A: this.roster.filter(p => this.team[p.id] === 'A'), B: this.roster.filter(p => this.team[p.id] === 'B') };
    this.groups = null; // {A:'solids'|'stripes', B:...}
    this.turnTeam = 'A'; this.pIdx = { A: 0, B: 0 }; this.shotId = 0; this.inHand = false; this.breakShot = true;
    this.balls = this.rack();
    this.buildWorld();
    this.roster.forEach((p, i) => { const a = this.makeAvatar(p); a.group.visible = true; });
    this.aim = Math.PI; this.sx = 0; this.sy = 0; this.pull = 0;
  }
  rack() {
    const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
    // shuffle all but the 8 (centre) and keep a solid/stripe in the back corners (deterministic per match)
    const rest = order.filter(n => n !== 8); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    const balls = [{ n: 0, p: { x: HX / 2, z: 0 }, v: { x: 0, z: 0 }, s: { x: 0, z: 0 }, e: 0, potted: false }];
    let k = 0;
    for (let row = 0; row < 5; row++) for (let c = 0; c <= row; c++) {
      const pos = { x: -HX / 2 - row * R * 2 * 0.866 - 0.0005 * row, z: (c - row / 2) * R * 2.002 };
      const n = row === 2 && c === 1 ? 8 : rest[k++];
      balls.push({ n, p: pos, v: { x: 0, z: 0 }, s: { x: 0, z: 0 }, e: 0, potted: false });
    }
    return balls;
  }
  buildWorld() {
    const S = this.scene;
    this.sky = new Sky(S, { time: 0.93, clouds: 0.3, starBoost: 1.6, shadowSize: 6, fogNear: 100, fogFar: 800, sunScale: 0.5, hemiScale: 0.8 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 64), new THREE.MeshPhysicalMaterial({ map: woodTexture(512, 512, '#8a5a3a', 24), roughness: 0.3, clearcoat: 0.8 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
    // glass pavilion ribs
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const rib = new THREE.Mesh(new THREE.TorusGeometry(10, 0.06, 6, 32, Math.PI / 2), gloss('#e9f6ff', { metal: 0.6 })); rib.position.set(0, 0, 0); rib.rotation.set(0, a, Math.PI / 2 * 0); rib.rotation.order = 'YXZ'; rib.rotation.x = 0; rib.lookAt(Math.cos(a), 0, Math.sin(a)); S.add(rib); }
    const lounge = new THREE.Group(); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + 0.3; const sofa = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1.4, 8, 16), gloss(['#ff7ac0', '#6fd8ff', '#ffd27a', '#9ff07a', '#c3a6ff'][i])); sofa.rotation.z = Math.PI / 2; sofa.position.set(Math.cos(a) * 7, 0.4, Math.sin(a) * 7); sofa.lookAt(0, 0.4, 0); sofa.rotateZ(Math.PI / 2); lounge.add(sofa); } S.add(lounge);
    // table
    const T = new THREE.Group(); S.add(T);
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 0.1, 0.04, HZ * 2 + 0.1), new THREE.MeshStandardMaterial({ color: 0x0fb3a8, roughness: 0.95 })); cloth.position.y = Y - 0.02; cloth.receiveShadow = true; T.add(cloth);
    const railMat = new THREE.MeshPhysicalMaterial({ map: woodTexture(256, 256, '#7a3e1a', 8), roughness: 0.3, clearcoat: 1 });
    for (const [w, d, x, z] of [[HX * 2 + 0.36, 0.13, 0, HZ + 0.1], [HX * 2 + 0.36, 0.13, 0, -HZ - 0.1], [0.13, HZ * 2 + 0.06, HX + 0.1, 0], [0.13, HZ * 2 + 0.06, -HX - 0.1, 0]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), railMat); r.position.set(x, Y + 0.02, z); r.castShadow = true; T.add(r); }
    const cush = new THREE.MeshStandardMaterial({ color: 0x0a9a90, roughness: 0.9 });
    for (const [w, d, x, z] of [[HX - 0.09, 0.035, -HX / 2 - 0.005, HZ + 0.017], [HX - 0.09, 0.035, HX / 2 + 0.005, HZ + 0.017], [HX - 0.09, 0.035, -HX / 2 - 0.005, -HZ - 0.017], [HX - 0.09, 0.035, HX / 2 + 0.005, -HZ - 0.017], [0.035, HZ * 2 - 0.16, HX + 0.017, 0], [0.035, HZ * 2 - 0.16, -HX - 0.017, 0]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), cush); c.position.set(x, Y + 0.02, z); T.add(c); }
    for (const [x, z, r] of POCKETS) { const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, 0.06, 20), new THREE.MeshBasicMaterial({ color: 0x050505 })); p.position.set(x, Y - 0.005, z); T.add(p); const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 20), gloss('#ffd24a', { metal: 1 })); ring.rotation.x = Math.PI / 2; ring.position.set(x, Y + 0.02, z); T.add(ring); }
    const base = new THREE.Mesh(new THREE.BoxGeometry(HX * 2, Y - 0.1, HZ * 2 - 0.2), railMat); base.position.y = (Y - 0.1) / 2; base.castShadow = true; T.add(base);
    for (const s of [-0.66, 0.66]) { const spot = new THREE.Mesh(new THREE.CircleGeometry(0.008, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })); spot.rotation.x = -Math.PI / 2; spot.position.set(s * HX, Y + 0.001, 0); T.add(spot); }
    const lamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.6, 8, 16), gloss('#6fd8ff')); lamp.rotation.z = Math.PI / 2; lamp.position.set(0, 2.1, 0); S.add(lamp);
    const spot = new THREE.SpotLight(0xfff4e0, 35, 5, 0.9, 0.6, 1); spot.position.set(0, 2.0, 0); spot.target.position.set(0, Y, 0); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); S.add(spot, spot.target);
    this.ballMeshes = this.balls.map(b => { const m = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 24), ballMaterial(b.n)); m.castShadow = true; m.rotation.set(this.rand() * 6, this.rand() * 6, this.rand() * 6); S.add(m); return m; });
    this.cue = new THREE.Group(); S.add(this.cue);
    // guide line
    this.guide = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.03, gapSize: 0.02 })); S.add(this.guide);
    this.ghost = new THREE.Mesh(new THREE.SphereGeometry(R, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, wireframe: true })); S.add(this.ghost);
    this.objLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffe14a })); S.add(this.objLine);
  }
  enter() {
    this.app.playMusic('pool'); this.app.audio.setRoomVerb(0.35);
    this.baseHUD('');
    this.top = h('div', { cls: 'hud-top' }); this.L.append(this.top);
    this.spinW = h('div', { cls: 'spin-widget' }, h('div', { cls: 'dotc' })); this.L.append(this.spinW);
    this.powerEl = h('div', { cls: 'meter', style: { display: 'none' } }, h('div', { cls: 'fill' })); this.L.append(this.powerEl);
    this.startTurn();
  }
  cleanup() { this.app.audio.setRoomVerb(0.25); }
  shooter() { const t = this.teams[this.turnTeam]; return t[this.pIdx[this.turnTeam] % t.length]; }
  startTurn() {
    this.phase = this.inHand ? 'place' : 'aim'; this.pending = null; this.resolved = false;
    const p = this.shooter(), mine = this.controls(p.id) && !this.isBot(p.id);
    this.cue.clear(); this.cue.add(cueMesh(p.look.cue));
    const c = this.balls[0]; if (!this.inHand) { const t = this.targetBalls(this.turnTeam)[0]; this.aim = t ? Math.atan2(t.p.z - c.p.z, t.p.x - c.p.x) : Math.PI; }
    this.sx = 0; this.sy = 0; this.drawTop();
    this.status(mine ? (this.inHand ? 'Ball in hand — click to place the cue ball' : '') : `${p.name} is shooting`);
    this.hint(mine ? '<b>Mouse</b> aim · <b>Hold click &amp; pull back</b>, release to shoot · <kbd>A</kbd>/<kbd>D</kbd> fine aim · <kbd>W</kbd>/<kbd>S</kbd> follow/draw · <kbd>Q</kbd>/<kbd>E</kbd> english · <kbd>V</kbd> overhead' : 'Watching…');
    if (this.isBot(p.id) && this.isHost) setTimeout(() => this.botShot(), 1200 + this.rand() * 900);
    this.roster.forEach((pl, i) => { const a = this.avatars[pl.id]; const ang = i / this.roster.length * Math.PI * 2 + 0.5; a.group.position.set(Math.cos(ang) * 4.6, 0, Math.sin(ang) * 3.6); a.group.lookAt(0, 0, 0); a.posing = false; });
  }
  targetBalls(team) {
    const g = this.groups?.[team]; const live = this.balls.filter(b => !b.potted && b.n !== 0);
    if (!g) return live.filter(b => b.n !== 8);
    const mine = live.filter(b => groupOf(b.n) === g); return mine.length ? mine : live.filter(b => b.n === 8);
  }
  drawTop() {
    const tag = t => { const g = this.groups?.[t]; return g ? (g === 'solids' ? ' ● Solids' : ' ◐ Stripes') : ''; };
    const left = t => this.groups ? this.balls.filter(b => !b.potted && groupOf(b.n) === this.groups[t]).length : '';
    this.top.innerHTML = '';
    for (const t of ['A', 'B']) this.top.append(h('div', { cls: 'chip', style: { outline: this.turnTeam === t ? '3px solid #ffd200' : '', fontSize: '16px' } }, this.teams[t].map(p => p.name).join(' & ') + tag(t), this.groups ? h('span', { cls: 'mini' }, ` (${left(t)} left)`) : null));
  }
  // ------------------------------------------------ frame
  update(dt) {
    this.t += dt; this.sky.update(dt);
    const inp = this.app.input, p = this.shooter(), mine = this.controls(p.id) && !this.isBot(p.id);
    if (inp.hit('KeyV')) this.overhead = !this.overhead;
    const c = this.balls[0];
    if (mine && this.phase === 'place') this.handlePlace(inp);
    if (mine && this.phase === 'aim') this.handleAim(dt, inp);
    if (this.phase === 'roll') {
      let n = Math.round(dt / DT); this.snd = 0;
      while (n-- > 0 && moving(this.balls)) simStep(this.balls, (e, b, v, o) => this.ev(e, b, v, o));
      stopAll(this.balls);
      if (!moving(this.balls) && !this.resolved) this.localDone();
    }
    if (this.resolved && this.pending) { const d = this.pending; this.pending = null; this.applyOutcome(d); }
    // meshes
    this.balls.forEach((b, i) => {
      const m = this.ballMeshes[i];
      if (b.potted) { if (m.visible) { m.position.y -= dt * 0.5; if (m.position.y < Y - 0.2) m.visible = false; } return; }
      m.visible = true; m.position.set(b.p.x, Y + R, b.p.z);
      const sp = Math.hypot(b.s.x, b.s.z); if (sp > 1e-4) { const ax = new THREE.Vector3(b.s.z, 0, -b.s.x).normalize(); m.rotateOnWorldAxis(ax, sp / R * dt); }
      if (Math.abs(b.e) > 0.01) m.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), b.e * dt * 20);
    });
    // cue stick
    const showCue = (this.phase === 'aim' || this.strikeAnim > 0) && !c.potted;
    this.cue.visible = showCue;
    if (showCue) { const back = 0.03 + this.pull * 0.35 + (this.strikeAnim > 0 ? -this.strikeAnim * 0.1 : 0); this.cue.position.set(c.p.x - Math.cos(this.aim) * back, Y + R + 0.02 + this.sy * 0.01, c.p.z - Math.sin(this.aim) * back); this.cue.rotation.set(0, -this.aim + Math.PI / 2, 0); this.cue.rotateX(0.08); }
    if (this.strikeAnim > 0) this.strikeAnim -= dt * 3;
    const av = this.avatars[p.id];
    if (this.phase === 'aim' || this.phase === 'place') { const bx = c.p.x - Math.cos(this.aim) * 1.7, bz = c.p.z - Math.sin(this.aim) * 1.7; av.group.position.set(bx, 0, bz); av.group.lookAt(c.p.x, 0, c.p.z); }
    Object.values(this.avatars).forEach(a => a.update(dt, 0));
    // guide
    const guideOn = mine && this.phase === 'aim';
    this.guide.visible = this.ghost.visible = this.objLine.visible = guideOn;
    if (guideOn) this.drawGuide();
    this.spinW.style.display = mine && this.phase === 'aim' ? '' : 'none';
    const dot = this.spinW.firstChild; dot.style.left = (50 + this.sx * 38) + '%'; dot.style.top = (50 - this.sy * 38) + '%';
    this.updateCamera(dt);
  }
  handlePlace(inp) {
    const pt = this.tablePoint(inp); if (!pt) return;
    const c = this.balls[0]; c.potted = false;
    const x = clamp(pt.x, -HX + R, HX - R), z = clamp(pt.z, -HZ + R, HZ - R);
    const free = this.balls.every(b => b === c || b.potted || Math.hypot(b.p.x - x, b.p.z - z) > 2 * R + 0.002);
    if (free) c.p = { x, z };
    if (inp.m.clicked && free) { this.phase = 'aim'; this.status(''); this.placedCue = { x, z }; this.app.audio.play('pool_cushion', { vol: 0.3 }); this.blockClick = true; }
  }
  handleAim(dt, inp) {
    const c = this.balls[0];
    if (!inp.m.down) { this.blockClick = false; const pt = this.tablePoint(inp); if (pt && !this.drag && !this.overheadFine) { const a = Math.atan2(pt.z - c.p.z, pt.x - c.p.x); if (Math.hypot(pt.x - c.p.x, pt.z - c.p.z) > 0.05 && inp.m.dx | inp.m.dy) this.aim = a; } }
    const fine = inp.key('ShiftLeft') ? 0.08 : 0.4;
    if (inp.key('KeyA', 'ArrowLeft')) this.aim -= dt * fine; if (inp.key('KeyD', 'ArrowRight')) this.aim += dt * fine;
    if (inp.hit('KeyW', 'ArrowUp')) this.sy = clamp(this.sy + 0.25, -1, 1); if (inp.hit('KeyS', 'ArrowDown')) this.sy = clamp(this.sy - 0.25, -1, 1);
    if (inp.hit('KeyQ')) this.sx = clamp(this.sx - 0.25, -1, 1); if (inp.hit('KeyE')) this.sx = clamp(this.sx + 0.25, -1, 1);
    if (inp.m.clicked && !this.blockClick) { this.drag = { y0: inp.m.y }; this.app.audio.play('chalk', { vol: 0.5 }); }
    if (this.drag && inp.m.down) { this.pull = clamp((inp.m.y - this.drag.y0) / 260, 0, 1); this.powerEl.style.display = ''; this.powerEl.firstChild.style.width = this.pull * 100 + '%'; }
    if (this.drag && inp.m.up) { const pw = this.pull; this.drag = null; this.powerEl.style.display = 'none'; if (pw > 0.03) this.shoot(0.4 + pw * pw * 6.6); this.pull = 0; }
  }
  tablePoint(inp) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(inp.m.nx, inp.m.ny), this.camera);
    const p = new THREE.Vector3(); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(Y + R)), p) ? p : null;
  }
  drawGuide() {
    const c = this.balls[0], dx = Math.cos(this.aim), dz = Math.sin(this.aim);
    let best = null, bt = 3.5;
    for (const b of this.balls) { if (b === c || b.potted) continue; const ox = b.p.x - c.p.x, oz = b.p.z - c.p.z, t = ox * dx + oz * dz; if (t < 0) continue; const perp = Math.abs(ox * dz - oz * dx); if (perp < 2 * R) { const tt = t - Math.sqrt(4 * R * R - perp * perp); if (tt < bt) { bt = tt; best = b; } } }
    // cushion limit
    const tx = dx > 0 ? (HX - R - c.p.x) / dx : dx < 0 ? (-HX + R - c.p.x) / dx : 9, tz = dz > 0 ? (HZ - R - c.p.z) / dz : dz < 0 ? (-HZ + R - c.p.z) / dz : 9;
    const tw = Math.min(tx, tz); if (!best) bt = Math.min(bt, tw);
    const end = new THREE.Vector3(c.p.x + dx * bt, Y + R, c.p.z + dz * bt);
    this.guide.geometry.setFromPoints([new THREE.Vector3(c.p.x, Y + R, c.p.z), end]); this.guide.computeLineDistances();
    this.ghost.position.copy(end); this.ghost.visible = !!best;
    if (best) { const nx = best.p.x - end.x, nz = best.p.z - end.z, l = Math.hypot(nx, nz); this.objLine.geometry.setFromPoints([new THREE.Vector3(best.p.x, Y + R, best.p.z), new THREE.Vector3(best.p.x + nx / l * 0.22, Y + R, best.p.z + nz / l * 0.22)]); this.objLine.visible = true; } else this.objLine.visible = false;
  }
  shoot(power) {
    const d = { k: 'shot', id: ++this.shotId, dir: +this.aim.toFixed(5), power: +power.toFixed(3), sx: this.sx, sy: this.sy, cue: this.inHand ? { ...this.balls[0].p } : null };
    this.send(d); this.startShot(d);
  }
  botShot() {
    if (this.phase === 'roll' || !this.isBot(this.shooter().id)) return;
    const c = this.balls[0], sk = this.botSkill(this.shooter().id), r = this.rand;
    if (this.inHand) { // put the cue ball somewhere useful: behind a target ball relative to a pocket
      c.potted = false; let placed = false;
      for (const t of this.targetBalls(this.turnTeam)) for (const [px, pz] of POCKETS) { const dx = t.p.x - px, dz = t.p.z - pz, l = Math.hypot(dx, dz); const cx = t.p.x + dx / l * 0.35, cz = t.p.z + dz / l * 0.35; if (Math.abs(cx) < HX - 0.05 && Math.abs(cz) < HZ - 0.05 && this.balls.every(b => b === c || b.potted || Math.hypot(b.p.x - cx, b.p.z - cz) > 2.2 * R)) { c.p = { x: cx, z: cz }; placed = true; break; } if (placed) break; }
      if (!placed) c.p = { x: HX / 2, z: 0 };
    }
    let plan = null;
    if (this.breakShot) plan = { dir: Math.atan2(this.balls[1].p.z - c.p.z + (r() - 0.5) * 0.01, this.balls[1].p.x - c.p.x), power: 6.4 + r() * 0.6 };
    else {
      for (const t of this.targetBalls(this.turnTeam)) for (const [px, pz] of POCKETS) {
        const ox = px - t.p.x, oz = pz - t.p.z, ol = Math.hypot(ox, oz); const gx = t.p.x - ox / ol * 2 * R, gz = t.p.z - oz / ol * 2 * R;
        const cx = gx - c.p.x, cz = gz - c.p.z, cl = Math.hypot(cx, cz);
        const cut = Math.acos(clamp((cx * ox + cz * oz) / (cl * ol), -1, 1)); if (cut > 1.25) continue;
        if (!this.clear(c.p, { x: gx, z: gz }, [c, t]) || !this.clear(t.p, { x: px, z: pz }, [t, c])) continue;
        const score = cut * 2 + cl * 0.4 + ol * 0.6;
        if (!plan || score < plan.score) plan = { score, dir: Math.atan2(cz, cx), power: clamp(1.1 + (cl + ol) * 1.6 / Math.max(0.35, Math.cos(cut)), 1.1, 5.2) };
      }
      if (!plan) { const t = this.targetBalls(this.turnTeam).sort((a, b) => Math.hypot(a.p.x - c.p.x, a.p.z - c.p.z) - Math.hypot(b.p.x - c.p.x, b.p.z - c.p.z))[0]; plan = { dir: t ? Math.atan2(t.p.z - c.p.z, t.p.x - c.p.x) : 0, power: 2.5 }; }
    }
    this.aim = plan.dir + gaussian(r) * (1 - sk) * 0.022; this.sy = sk > 0.7 ? (r() - 0.4) * 0.6 : 0;
    this.shoot(plan.power * (1 + gaussian(r) * (1 - sk) * 0.08));
  }
  clear(a, b, skip) { const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); for (const o of this.balls) { if (o.potted || skip.includes(o)) continue; const t = clamp(((o.p.x - a.x) * dx + (o.p.z - a.z) * dz) / (L * L), 0, 1); if (Math.hypot(a.x + dx * t - o.p.x, a.z + dz * t - o.p.z) < 2 * R + 0.004) return false; } return true; }
  onGame(from, d) {
    if (d.k === 'shot' && this.phase !== 'roll') { this.shotId = d.id; this.startShot(d); }
    else if (d.k === 'out') { if (this.resolved) this.applyOutcome(d); else this.pending = d; }
  }
  startShot(d) {
    this.aim = d.dir; this.phase = 'roll'; this.resolved = false; this.strikeAnim = 1; this.status('');
    this.rec = { first: null, potted: [], cushionAfter: false, cuePotted: false };
    strike(this.balls, d); this.app.audio.play('pool_cue', { vol: 0.4 + d.power / 8 });
  }
  ev(e, b, v, o) {
    const pos = new THREE.Vector3(b.p.x, Y, b.p.z), rec = this.rec;
    if (e === 'hit') { if (!rec.first && (b.n === 0 || o.n === 0)) rec.first = b.n === 0 ? o.n : b.n; if (this.snd++ < 6) this.app.sfxAt('pool_clack', pos, { vol: Math.min(1, v / 2.5), ref: 2.5 }); }
    else if (e === 'cushion') { if (rec.first) rec.cushionAfter = true; if (v > 0.15 && this.snd++ < 6) this.app.sfxAt('pool_cushion', pos, { vol: Math.min(1, v / 3), ref: 2.5 }); }
    else if (e === 'pocket') { if (b.n === 0) rec.cuePotted = true; else rec.potted.push(b.n); this.app.sfxAt('pool_pocket', pos, { ref: 3 }); }
  }
  localDone() {
    this.resolved = true;
    if (this.isHost) { const out = this.judge(); out.k = 'out'; out.id = this.shotId; out.balls = this.balls.map(b => [b.p.x, b.p.z, b.potted ? 1 : 0]); this.send(out); this.applyOutcome(out); }
  }
  judge() {
    const r = this.rec, team = this.turnTeam, opp = team === 'A' ? 'B' : 'A';
    let groups = this.groups ? { ...this.groups } : null;
    const ownGroupBefore = groups?.[team];
    let foul = r.cuePotted || !r.first || (!r.potted.length && !r.cushionAfter && !this.breakShot);
    let why = r.cuePotted ? 'Scratch!' : !r.first ? 'No ball hit' : '';
    if (!foul && r.first) {
      if (ownGroupBefore) { const cleared = !this.balls.some(b => !b.potted && b.n !== 8 && b.n !== 0 && groupOf(b.n) === ownGroupBefore && !r.potted.includes(b.n)) || this.balls.filter(b => groupOf(b.n) === ownGroupBefore).every(b => b.potted && !r.potted.includes(b.n)); const firstG = groupOf(r.first); if (firstG !== ownGroupBefore && !(firstG === 'eight' && this.groupCleared(team, r.potted))) { foul = true; why = 'Wrong ball first'; } }
      else if (r.first === 8 && !this.breakShot) { foul = true; why = 'Hit the 8 first'; }
    }
    if (!foul && !why && !r.potted.length && !r.cushionAfter && !this.breakShot) { foul = true; why = 'No rail after contact'; }
    // 8-ball outcomes
    if (r.potted.includes(8)) {
      if (this.breakShot && !r.cuePotted) return { foul: false, why: '8 on the break — re-spot', next: team, groups, respot8: true, winner: null };
      const legal = !foul && this.groupCleared(team, r.potted.filter(n => n !== 8));
      return { winner: legal ? team : opp, why: legal ? '' : '8-ball too early!', groups, next: team, foul };
    }
    // assign groups on first legal pot after the break
    if (!groups && !foul && r.potted.length && !this.breakShot) { const g = groupOf(r.potted[0]); groups = { [team]: g, [opp]: g === 'solids' ? 'stripes' : 'solids' }; }
    const own = groups?.[team];
    const pottedOwn = r.potted.some(n => !groups ? true : groupOf(n) === own);
    const keep = !foul && r.potted.length && pottedOwn;
    return { foul, why, groups, next: keep ? team : opp, winner: null };
  }
  groupCleared(team, justPotted = []) { const g = this.groups?.[team]; if (!g) return false; return this.balls.filter(b => groupOf(b.n) === g).every(b => b.potted || justPotted.includes(b.n)); }
  applyOutcome(o) {
    if (this.phase !== 'roll') return; this.phase = 'result';
    // snap to host positions (corrects any floating drift)
    if (o.balls) o.balls.forEach(([x, z, pot], i) => { const b = this.balls[i]; b.p = { x, z }; b.potted = !!pot; b.v = { x: 0, z: 0 }; b.s = { x: 0, z: 0 }; b.e = 0; });
    if (o.respot8) { const b8 = this.balls.find(b => b.n === 8); b8.potted = false; b8.p = { x: -HX / 2, z: 0 }; this.ballMeshes[this.balls.indexOf(b8)].visible = true; }
    const shooter = this.shooter(), mine = this.team[shooter.id] === this.team[this.myId];
    if (o.groups && !this.groups) { this.groups = o.groups; toast(`${this.teams[this.turnTeam].map(p => p.name).join(' & ')}: ${o.groups[this.turnTeam]}`); }
    this.breakShot = false;
    if (o.winner) {
      banner(this.teams[o.winner].map(p => p.name).join(' & ') + ' win!', true, 2500); if (o.why) toast(o.why);
      this.app.audio.play('cheer', { big: true }); this.teams[o.winner].forEach(p => this.avatars[p.id].cheer());
      const res = this.rank(this.roster.map(p => ({ id: p.id, name: p.name, score: this.team[p.id] === o.winner ? 1 : 0, detail: this.team[p.id] === o.winner ? 'Winner' : '' })));
      this.phase = 'over'; this.finish(res); return;
    }
    if (o.foul) { toast((o.why || 'Foul') + ' — ball in hand'); this.app.audio.play('aww', { vol: 0.6 }); }
    const potCount = this.rec ? this.rec.potted.length : 0;
    if (!o.foul && o.next === this.turnTeam && potCount && shooter.id === this.myId) this.app.award(5 * potCount, 'Potted');
    const c = this.balls[0];
    this.inHand = !!o.foul; if (this.inHand) { c.potted = false; c.p = { x: HX / 2, z: 0 }; this.ballMeshes[0].visible = true; }
    if (o.next !== this.turnTeam) { this.pIdx[this.turnTeam]++; this.turnTeam = o.next; }
    this.drawTop();
    setTimeout(() => this.startTurn(), 1100);
  }
  updateCamera(dt) {
    const c = this.balls[0], cam = this.camera;
    let pos, look;
    if (this.overhead || this.phase === 'roll' || this.phase === 'place' || this.phase === 'result') { pos = new THREE.Vector3(0, 3.1, 0.9); look = new THREE.Vector3(0, Y, 0); }
    else { pos = new THREE.Vector3(c.p.x - Math.cos(this.aim) * 0.9, Y + 0.38, c.p.z - Math.sin(this.aim) * 0.9); look = new THREE.Vector3(c.p.x + Math.cos(this.aim) * 0.6, Y, c.p.z + Math.sin(this.aim) * 0.6); }
    const k = damp(this.phase === 'aim' && !this.overhead ? 14 : 4, dt);
    cam.position.lerp(pos, k); this._look = (this._look || look.clone()).lerp(look, k); cam.lookAt(this._look);
  }
}
function ballMaterial(n) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const col = colorOf(n), stripe = n > 8;
  g.fillStyle = stripe || n === 0 ? '#fffdf5' : col; g.fillRect(0, 0, 256, 128);
  if (stripe) { g.fillStyle = col; g.fillRect(0, 34, 256, 60); }
  if (n > 0) for (const u of [64, 192]) { g.fillStyle = '#fffdf5'; g.beginPath(); g.ellipse(u, 64, 20, 22, 0, 0, 7); g.fill(); g.fillStyle = '#111'; g.font = 'bold 26px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), u, 65); }
  if (n === 0) { g.fillStyle = '#ff3a5a'; g.beginPath(); g.arc(64, 64, 5, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
}
export function cueMesh(id) {
  const it = item('cue', id || 'maple'), g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0145, 1.45, 16), gloss(it.colors[0], { metal: id === 'goldcue' ? 0.8 : 0.1 })); shaft.rotation.x = Math.PI / 2; shaft.position.z = -0.73; g.add(shaft);
  const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0146, 0.0155, 0.5, 16), gloss(it.colors[1])); butt.rotation.x = Math.PI / 2; butt.position.z = -1.2; g.add(butt);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.012, 12), new THREE.MeshStandardMaterial({ color: 0x3a8aff })); tip.rotation.x = Math.PI / 2; tip.position.z = -0.003; g.add(tip);
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.02, 12), gloss('#fff')); ferrule.rotation.x = Math.PI / 2; ferrule.position.z = -0.018; g.add(ferrule);
  g.traverse(m => m.castShadow = true);
  // cue points along -z from the tip; rotate so it points along +x in world after the group's rotation
  const wrap = new THREE.Group(); wrap.add(g); return wrap;
}
