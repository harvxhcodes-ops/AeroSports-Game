// Ping Pong: spin (Magnus), drag, table/net physics, swing-speed shots and hitter-authoritative netcode.
import * as THREE from 'three';
import { Sport, clamp, damp, gaussian, lerp } from './sport.js';
import { Sky } from '../sky.js';
import { gloss } from '../avatar.js';
import { item } from '../economy.js';
import { h, banner, toast } from '../ui.js';

const TY = 0.76, HL = 1.37, HW = 0.7625, NET = 0.1525, R = 0.02, KD = 0.12, KM = 0.005, G = 9.81, DT = 1 / 480;
const WIN = 7;

function step(b, dt, ev) {
  const v = b.v, w = b.w, s = Math.hypot(v.x, v.y, v.z);
  // drag + Magnus (w x v)
  const mx = w.y * v.z - w.z * v.y, my = w.z * v.x - w.x * v.z, mz = w.x * v.y - w.y * v.x;
  v.x += (-KD * s * v.x + KM * mx) * dt; v.y += (-G - KD * s * v.y + KM * my) * dt; v.z += (-KD * s * v.z + KM * mz) * dt;
  w.x *= 1 - dt * 0.3; w.y *= 1 - dt * 0.3; w.z *= 1 - dt * 0.3;
  const pz = b.p.z;
  b.p.x += v.x * dt; b.p.y += v.y * dt; b.p.z += v.z * dt;
  // net
  if ((pz > 0) !== (b.p.z > 0) && Math.abs(b.p.x) < HW + 0.15) {
    const top = TY + NET;
    if (b.p.y - R < top - 0.012) { b.p.z = pz > 0 ? R : -R; v.z *= -0.15; v.x *= 0.3; v.y *= 0.2; ev && ev('net', b); }
    else if (b.p.y - R < top + 0.004) { v.z *= 0.45; v.y = Math.abs(v.y) * 0.4 + 0.6; ev && ev('cord', b); }
  }
  // table
  if (b.p.y - R <= TY && v.y < 0 && Math.abs(b.p.x) <= HW && Math.abs(b.p.z) <= HL && b.p.y > TY - 0.05) {
    b.p.y = TY + R; v.y = -v.y * 0.9;
    // friction couples spin and travel (topspin kicks forward, backspin checks up)
    const sx = v.x + R * w.z, sz = v.z - R * w.x;
    v.x -= 0.35 * sx; v.z -= 0.35 * sz; w.x *= 0.6; w.z *= 0.6; w.y *= 0.8;
    ev && ev('table', b);
  }
  if (b.p.y - R <= 0 && v.y < 0) { b.p.y = R; v.y = -v.y * 0.7; v.x *= 0.8; v.z *= 0.8; ev && ev('floor', b); }
}
const clone = b => ({ p: { ...b.p }, v: { ...b.v }, w: { ...b.w } });

export default class PingPong extends Sport {
  constructor(app, cfg) {
    super(app, cfg, 'pingpong');
    // teams alternate: index even -> team A (+z), odd -> team B (-z)
    this.team = {}; this.roster.forEach((p, i) => this.team[p.id] = i % 2 ? 'B' : 'A');
    this.teams = { A: this.roster.filter(p => this.team[p.id] === 'A'), B: this.roster.filter(p => this.team[p.id] === 'B') };
    this.score = { A: 0, B: 0 }; this.serveCount = 0; this.serveTeam = 'A'; this.serverIdx = { A: 0, B: 0 };
    this.pads = {}; this.seq = 0;
    this.buildWorld();
    this.roster.forEach(p => {
      const a = this.makeAvatar(p); const side = this.side(p.id);
      const mates = this.teams[this.team[p.id]], k = mates.indexOf(p);
      const x0 = mates.length > 1 ? (k ? 0.45 : -0.45) * side : 0;
      this.pads[p.id] = { x: x0, y: 0.95, z: side * (HL + 0.3), vx: 0, vy: 0, tx: x0, ty: 0.95, tz: side * (HL + 0.3), mesh: paddleMesh(p.look.paddle) };
      this.scene.add(this.pads[p.id].mesh);
    });
    this.ball = { p: { x: 0, y: 1.1, z: 1.4 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 } };
    this.rally = null; this.state = 'serve';
  }
  side(id) { return this.team[id] === 'A' ? 1 : -1; }
  buildWorld() {
    const S = this.scene;
    this.sky = new Sky(S, { time: 0.715, clouds: 0.45, cloudSpeed: 0.015, shadowSize: 8, fogNear: 80, fogFar: 600 });
    // rooftop
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshPhysicalMaterial({ color: 0xdfeef8, roughness: 0.25, clearcoat: 0.8 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(16, 1.1, 0.05), new THREE.MeshPhysicalMaterial({ color: 0xbff3ff, transmission: 0.8, roughness: 0.05, transparent: true, opacity: 0.4 }));
    for (const [x, z, r] of [[0, -8, 0], [0, 8, 0], [-8, 0, Math.PI / 2], [8, 0, Math.PI / 2]]) { const m = rail.clone(); m.position.set(x, 0.55, z); m.rotation.y = r; S.add(m); }
    // city skyline
    const city = new THREE.Group(); const winTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#2a3a6a'; g.fillRect(0, 0, 64, 128); for (let y = 4; y < 128; y += 10) for (let x = 4; x < 64; x += 10) { g.fillStyle = Math.random() < 0.45 ? '#ffe9a8' : '#3a4a80'; g.fillRect(x, y, 6, 6); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
    for (let i = 0; i < 70; i++) { const a = i / 70 * Math.PI * 2, d = 60 + (i * 37 % 50), hgt = 20 + (i * 53 % 70); const m = new THREE.Mesh(new THREE.BoxGeometry(8 + i % 5 * 2, hgt, 8), new THREE.MeshStandardMaterial({ map: winTex, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.5, roughness: 0.4 })); m.material.map.repeat.set(1, hgt / 20); m.position.set(Math.cos(a) * d, hgt / 2 - 25, Math.sin(a) * d); city.add(m); }
    S.add(city);
    // string lights
    for (let i = 0; i < 24; i++) { const x = -7 + i * 0.6, y = 3.2 - Math.sin(i / 23 * Math.PI) * 0.5; for (const z of [-3.5, 3.5]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: [0xff7ae0, 0xffe14a, 0x6fd8ff][i % 3], emissiveIntensity: 2 })); b.position.set(x, y, z); S.add(b); } }
    const warm = new THREE.PointLight(0xffc8a0, 10, 14); warm.position.set(0, 3, 0); S.add(warm);
    // table
    const top = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 0.03, HL * 2), new THREE.MeshPhysicalMaterial({ color: 0x1a6fd8, roughness: 0.45, clearcoat: 0.3 })); top.position.y = TY - 0.015; top.castShadow = top.receiveShadow = true; S.add(top);
    const lineM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const addLine = (w, l, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), lineM); m.rotation.x = -Math.PI / 2; m.position.set(x, TY + 0.001, z); S.add(m); };
    addLine(0.02, HL * 2, -HW + 0.01, 0); addLine(0.02, HL * 2, HW - 0.01, 0); addLine(HW * 2, 0.02, 0, HL - 0.01); addLine(HW * 2, 0.02, 0, -HL + 0.01); addLine(0.006, HL * 2, 0, 0);
    for (const [x, z] of [[-0.6, -1.1], [0.6, -1.1], [-0.6, 1.1], [0.6, 1.1]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, TY), gloss('#ccd6e0', { metal: 0.8 })); leg.position.set(x, TY / 2, z); S.add(leg); }
    const net = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 + 0.3, NET), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide })); net.position.set(0, TY + NET / 2, 0); S.add(net);
    const cord = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 0.3, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: 0xffffff })); cord.position.set(0, TY + NET, 0); S.add(cord);
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(R, 16, 12), new THREE.MeshStandardMaterial({ color: 0xff9a2a, roughness: 0.4, emissive: 0xff7a00, emissiveIntensity: 0.15 })); this.ballMesh.castShadow = true; S.add(this.ballMesh);
    this.shadowDot = new THREE.Mesh(new THREE.CircleGeometry(R * 1.2, 12), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35 })); this.shadowDot.rotation.x = -Math.PI / 2; S.add(this.shadowDot);
  }
  enter() {
    this.app.playMusic('pingpong');
    this.baseHUD('<b>Move the mouse</b> to move your paddle · <b>swing</b> through the ball: faster = harder, upward = topspin, downward = backspin · aim with sideways motion · <kbd>W</kbd>/<kbd>S</kbd> step in/out · <b>Click</b> to serve');
    this.scoreEl = h('div', { cls: 'hud-top' }); this.L.append(this.scoreEl);
    this.crowd = this.app.audio.loop('crowd'); this.crowd.set(0.1, 0.4);
    this.prepServe();
  }
  get myTeam() { return this.team[this.myId]; }
  drawScore() {
    const n = t => this.teams[t].map(p => p.name).join(' & ');
    this.scoreEl.innerHTML = ''; this.scoreEl.append(h('div', { cls: 'chip', style: { fontSize: '20px' } }, `${n('A')}  ${this.score.A}`, h('span', { style: { opacity: 0.5 } }, ' — '), `${this.score.B}  ${n('B')}`, h('span', { cls: 'mini' }, `  (first to ${WIN})`)));
  }
  server() { const t = this.teams[this.serveTeam]; return t[this.serverIdx[this.serveTeam] % t.length]; }
  prepServe() {
    this.state = 'serve'; this.rally = null; this.serveT = 0; this.tossed = false;
    const s = this.server(); this.drawScore();
    this.status(s.id === this.myId ? 'Your serve — click to toss, then swing!' : `${s.name} to serve`);
    if (this.isBot(s.id) && this.isHost) setTimeout(() => this.botServe(), 1000 + this.rand() * 600);
  }
  // ---------------------------------------------------- update
  update(dt) {
    this.t += dt; this.sky.update(dt * 0.0);
    const inp = this.app.input, me = this.me;
    // local paddle control
    if (me && this.pads[me.id]) {
      const pd = this.pads[me.id], side = this.side(me.id);
      pd.tx = clamp(inp.m.nx * 1.25 * side, -1.3, 1.3);
      pd.ty = clamp(0.8 + (inp.m.ny + 1) * 0.42, 0.78, 1.6);
      if (inp.key('KeyW')) pd.tz = clamp(pd.tz - side * dt * 1.5, side > 0 ? HL + 0.05 : -HL - 0.9, side > 0 ? HL + 0.9 : -HL - 0.05);
      if (inp.key('KeyS')) pd.tz = clamp(pd.tz + side * dt * 1.5, side > 0 ? HL + 0.05 : -HL - 0.9, side > 0 ? HL + 0.9 : -HL - 0.05);
      if (this.state === 'serve' && this.server().id === me.id && inp.m.clicked && !this.tossed) this.toss(me.id);
    }
    // bots (host)
    if (this.isHost) for (const p of this.roster) if (this.isBot(p.id)) this.botThink(p, dt);
    // move paddles (local ones snap, remote ones are interpolated)
    for (const p of this.roster) {
      const pd = this.pads[p.id], k = this.controls(p.id) ? 1 : damp(18, dt);
      const ox = pd.x, oy = pd.y; pd.x = lerp(pd.x, pd.tx, k); pd.y = lerp(pd.y, pd.ty, k); pd.z = lerp(pd.z, pd.tz, k);
      pd.vx = lerp(pd.vx, (pd.x - ox) / dt, damp(25, dt)); pd.vy = lerp(pd.vy, (pd.y - oy) / dt, damp(25, dt));
      const side = this.side(p.id);
      pd.mesh.position.set(pd.x, pd.y, pd.z); pd.mesh.rotation.set(0, side > 0 ? 0 : Math.PI, clamp(-pd.vx * 0.15, -0.6, 0.6)); pd.mesh.rotateX(clamp(pd.vy * 0.15 * side, -0.5, 0.5));
      const av = this.avatars[p.id]; av.group.position.set(pd.x - 0.35 * side, 0, pd.z + side * 0.35); av.group.rotation.y = side > 0 ? Math.PI : 0; av.posing = true;
      av.handR.position.set(0.35, pd.y - 0.15, -0.3); av.update(dt, Math.min(1, Math.abs(pd.vx) / 2));
      av.group.visible = this.team[p.id] !== this.myTeam; // first-person: hide our own side's bodies, keep the paddles
    }
    // send my paddle (and host: bots) at ~30Hz
    this.padT = (this.padT || 0) + dt;
    if (this.padT > 1 / 30) { this.padT = 0; const list = this.roster.filter(p => this.controls(p.id)).map(p => [p.id, +this.pads[p.id].tx.toFixed(3), +this.pads[p.id].ty.toFixed(3), +this.pads[p.id].tz.toFixed(3)]); if (list.length) this.send({ k: 'pad', l: list }); }
    // ball
    if (this.state === 'serve' && !this.tossed) {
      const pd = this.pads[this.server().id]; this.ball.p = { x: pd.x + 0.1 * this.side(this.server().id), y: pd.y + 0.15, z: pd.z - this.side(this.server().id) * 0.05 }; this.ball.v = { x: 0, y: 0, z: 0 };
    } else {
      let n = Math.round(dt / DT);
      while (n-- > 0) { const prev = clone(this.ball); step(this.ball, DT, (e, b) => this.onEvent(e, b)); this.checkHits(prev); }
    }
    if (this.tossed && this.state === 'serve') { this.serveT += dt; const s = this.server(); if (this.controls(s.id) && this.serveT > 1.3) this.serveHit(s.id, true); }
    this.ballMesh.position.set(this.ball.p.x, this.ball.p.y, this.ball.p.z);
    const onTable = Math.abs(this.ball.p.x) < HW && Math.abs(this.ball.p.z) < HL;
    this.shadowDot.position.set(this.ball.p.x, (onTable ? TY : 0) + 0.002, this.ball.p.z);
    if (this.pointTimer !== undefined) { this.pointTimer -= dt; if (this.pointTimer <= 0) { const w = this.pendingPoint; this.pointTimer = undefined; this.pendingPoint = null; this.awardPoint(w); } }
    this.crowd.set(this.excite = Math.max(0.1, (this.excite || 0) - dt * 0.4), 0.5);
    this.updateCamera(dt);
  }
  toss(id) { this.tossed = true; this.serveT = 0; this.ball.v = { x: 0, y: 2.4, z: 0 }; this.app.audio.play('pp_floor', { vol: 0.2, pitch: 1.4 }); this.send({ k: 'toss', id }); }
  // hit detection: ball crossing a paddle's plane
  checkHits(prev) {
    const b = this.ball;
    if (this.state === 'serve' && this.tossed) { const s = this.server(); if (this.controls(s.id) && b.v.y < 0 && b.p.y < this.pads[s.id].y + 0.05) this.serveHit(s.id); return; }
    if (this.state !== 'rally' || !this.rally) return;
    const r = this.rally;
    for (const p of this.roster) {
      if (!this.controls(p.id)) continue;
      const t = this.team[p.id]; if (t === r.lastTeam || r.bounces !== 1) continue;
      const pd = this.pads[p.id], side = this.side(p.id);
      const crossed = (prev.p.z - pd.z) * side < 0 && (b.p.z - pd.z) * side >= 0;
      const near = Math.hypot(b.p.x - pd.x, b.p.y - pd.y);
      if (crossed && near < 0.26) { this.hit(p.id); return; }
    }
  }
  // shot model: swing speed -> pace & depth, vertical swing -> spin, contact point & sideways swing -> direction
  shot(id, swing) {
    const pd = this.pads[id], side = this.side(id), b = this.ball;
    const svx = swing ? swing.vx : pd.vx, svy = swing ? swing.vy : pd.vy;
    const speedIn = Math.hypot(b.v.x, b.v.z);
    const sw = Math.hypot(svx, svy);
    const pw = clamp(0.25 + sw / 3.2 + speedIn * 0.02, 0.25, 1.35);
    const off = (b.p.x - pd.x) / 0.26, offY = (b.p.y - pd.y) / 0.26;
    const top = clamp(svy * 18, -90, 160) * (swing?.spinMul ?? 1);
    const tx = clamp(b.p.x * 0.35 + off * 0.5 + svx * 0.22, -HW * 1.25, HW * 1.25) + (swing?.ax || 0);
    let tz = -side * (0.25 + 1.0 * Math.min(pw, 1.05)) + -side * Math.max(0, pw - 1.05) * 1.6 + -side * (swing?.az || 0);
    tz += -side * Math.abs(off) * 0.08; // edge contact = less control
    const hSpeed = 4 + pw * 10;
    const st = { p: { ...b.p }, v: { x: 0, y: 0, z: 0 }, w: { x: -side * top, y: clamp(svx * 30, -60, 60) * side, z: 0 } };
    const dx = tx - b.p.x, dz = tz - b.p.z, d = Math.hypot(dx, dz) || 1;
    st.v.x = dx / d * hSpeed; st.v.z = dz / d * hSpeed;
    // solve vertical speed so the first table crossing lands near tz (accounts for drag & spin)
    let lo = -4, hi = 8;
    for (let k = 0; k < 14; k++) {
      const mid = (lo + hi) / 2, s = clone(st); s.v.y = mid; let land = null;
      for (let i = 0; i < 2000; i++) { const py = s.p.y; step(s, DT * 2); if (py - R > TY && s.p.y - R <= TY + 0.002 || s.p.y < TY - 0.2) { land = s.p.z; break; } }
      if (land === null || (land - tz) * -side < 0) lo = mid; else hi = mid;
    }
    st.v.y = (lo + hi) / 2;
    // low contact below the net line makes it hard to lift: shots go into the net unless swung upward
    if (b.p.y < TY + 0.04 && svy < 0.8) st.v.y -= 0.8 + offY * 0.3;
    st.v.y += offY * 0.15 * -1 + (Math.abs(off) > 0.7 ? (off * 0.3) : 0);
    return { st, pw };
  }
  hit(id, swing) {
    const { st, pw } = this.shot(id, swing);
    this.applyHit({ k: 'hit', seq: ++this.seq, by: id, team: this.team[id], st, pw: +pw.toFixed(2), ts: this.net.now() }, true);
  }
  serveHit(id, auto) {
    const pd = this.pads[id], side = this.side(id);
    const swing = this.isBot(id) || auto ? this.botSwing(id, 0.5) : null;
    const pw = this.shot(id, swing);
    this.state = 'rally'; this.tossed = false;
    this.applyHit({ k: 'hit', seq: ++this.seq, by: id, team: this.team[id], st: pw.st, pw: +pw.pw.toFixed(2), ts: this.net.now(), serve: 1 }, true);
  }
  applyHit(d, local) {
    if (local) this.send(d);
    this.ball = clone(d.st);
    if (!local) { const lag = clamp((this.net.now() - d.ts) / 1000, 0, 0.25); let n = Math.round(lag / DT); while (n-- > 0) step(this.ball, DT); }
    this.state = 'rally'; this.tossed = false;
    this.rally = { lastTeam: d.team, bounces: 0, ownBounce: false, lastBy: d.by };
    if (this.pointTimer !== undefined && this.isHost) { this.pointTimer = undefined; this.pendingPoint = null; } // late hit cancels a provisional point
    this.app.sfxAt('pp_paddle', new THREE.Vector3(d.st.p.x, d.st.p.y, d.st.p.z), { pitch: 0.9 + d.pw * 0.2, vol: 0.5 + d.pw * 0.4, ref: 3 });
    if (d.pw > 1.1) { this.excite = 0.8; this.app.audio.play('golf_swing', { pitch: 1.6, vol: 0.4 }); }
    this.status('');
  }
  onEvent(e, b) {
    const pos = new THREE.Vector3(b.p.x, b.p.y, b.p.z);
    if (e === 'table') this.app.sfxAt('pp_table', pos, { ref: 3 });
    else if (e === 'net') this.app.sfxAt('pp_net', pos, { ref: 3 });
    else if (e === 'cord') { this.app.sfxAt('pp_net', pos, { ref: 3, vol: 0.5 }); toast('Net cord!'); }
    else if (e === 'floor' && (this.floorSnd = (this.floorSnd || 0) + 1) < 4) this.app.sfxAt('pp_floor', pos, { vol: 0.6 });
    if (!this.rally || this.state !== 'rally') return;
    const r = this.rally, sideOfBall = b.p.z > 0 ? 'A' : 'B';
    if (e === 'table') {
      this.floorSnd = 0;
      if (sideOfBall === r.lastTeam) this.provisional(other(r.lastTeam), 'Fault');            // landed on hitter's own side
      else { r.bounces++; if (r.bounces >= 2) this.provisional(r.lastTeam, 'Double bounce'); }
    } else if (e === 'floor') {
      if (r.bounces === 0) this.provisional(other(r.lastTeam), 'Out!'); else this.provisional(r.lastTeam, '');
    }
  }
  provisional(winner, why) {
    if (!this.isHost || this.pointTimer !== undefined || this.state !== 'rally') return;
    this.pendingPoint = { winner, why }; this.pointTimer = this.net.online ? 0.25 : 0.05; // grace period for in-flight hits
  }
  awardPoint(w) { if (this.state !== 'rally') return; const d = { k: 'point', winner: w.winner, why: w.why }; this.send(d); this.onPoint(d); }
  onPoint(d) {
    this.state = 'point'; this.rally = null; this.score[d.winner]++;
    if (d.why) toast(d.why);
    const mineWon = d.winner === this.myTeam;
    this.app.audio.play('clap_crowd', { n: 25 }); this.excite = 0.6;
    this.teams[d.winner].forEach(p => this.avatars[p.id].cheer());
    this.serveCount++; if (this.serveCount % 2 === 0 || (this.score.A >= WIN - 1 && this.score.B >= WIN - 1)) { this.serverIdx[this.serveTeam]++; this.serveTeam = other(this.serveTeam); }
    this.drawScore();
    const a = this.score.A, b = this.score.B;
    if ((a >= WIN || b >= WIN) && Math.abs(a - b) >= 2) {
      const win = a > b ? 'A' : 'B'; banner(this.teams[win].map(p => p.name).join(' & ') + ' win!', true, 2500); this.app.audio.play('cheer', { big: true });
      this.state = 'over';
      const res = this.rank(this.roster.map(p => ({ id: p.id, name: p.name, score: this.team[p.id] === win ? 1 : 0, detail: `${this.score[this.team[p.id]]} – ${this.score[other(this.team[p.id])]}` })));
      this.finish(res); return;
    }
    if ((a === WIN - 1 || b === WIN - 1) && a !== b) banner('Game point!', false, 1000);
    setTimeout(() => this.prepServe(), 1400);
  }
  onGame(from, d) {
    if (d.k === 'pad') for (const [id, x, y, z] of d.l) { const p = this.pads[id]; if (p && !this.controls(id)) { p.tx = x; p.ty = y; p.tz = z; } }
    else if (d.k === 'hit') this.applyHit(d, false);
    else if (d.k === 'point') { this.pointTimer = undefined; this.onPoint(d); }
    else if (d.k === 'toss') { this.tossed = true; this.serveT = 0; this.ball.v = { x: 0, y: 2.4, z: 0 }; }
  }
  // ---------------------------------------------------- bots
  botSwing(id, sk) { const r = this.rand, e = 1 - sk; return { vx: (r() - 0.5) * 3, vy: 0.6 + r() * (1.2 + sk * 1.8), ax: gaussian(r) * e * 0.35, az: gaussian(r) * e * 0.15, spinMul: 1 }; }
  botServe() { const s = this.server(); if (this.state !== 'serve' || !this.isBot(s.id)) return; this.toss(s.id); }
  botThink(p, dt) {
    const pd = this.pads[p.id], side = this.side(p.id), sk = this.botSkill(p.id), b = this.ball, r = this.rally;
    const homeX = this.teams[this.team[p.id]].length > 1 ? (this.teams[this.team[p.id]].indexOf(p) ? 0.4 : -0.4) * side : 0;
    let tx = homeX, ty = 0.95, tz = side * (HL + 0.35);
    if (this.state === 'rally' && r && r.lastTeam !== this.team[p.id]) {
      // reaction delay, then predict where the ball crosses our hitting plane after its bounce
      p._react = (p._react || 0) + dt;
      if (p._react > 0.28 - sk * 0.2) {
        if (!p._pred || p._predSeq !== this.seq) {
          const s = clone(b); let bounced = r.bounces, found = null; const planeZ = side * (HL + 0.3);
          for (let i = 0; i < 1500; i++) { step(s, DT * 2, (e) => { if (e === 'table') bounced++; }); if (bounced >= 1 && (s.p.z - planeZ) * side > -0.05 && s.v.z * side > 0) { found = { ...s.p }; break; } if (s.p.y < 0.1) break; }
          p._pred = found; p._predSeq = this.seq;
          // teammates: only the closer one goes for it
          const mates = this.teams[this.team[p.id]];
          if (found && mates.length > 1) { const other = mates.find(m => m !== p); const op = this.pads[other.id]; if (Math.abs(op.x - found.x) < Math.abs(pd.x - found.x) - 0.1) p._pred = null; }
        }
        if (p._pred) { tx = p._pred.x + gaussian(this.rand) * (1 - sk) * 0.03; ty = clamp(p._pred.y, 0.78, 1.6); tz = p._pred.z; }
      }
    } else p._react = 0;
    const maxV = 2 + sk * 4;
    pd.tx += clamp(tx - pd.tx, -maxV * dt, maxV * dt); pd.ty += clamp(ty - pd.ty, -maxV * dt, maxV * dt); pd.tz += clamp(tz - pd.tz, -1.5 * dt, 1.5 * dt);
    // bot hits: same rules as humans, but with a synthesized swing
    if (this.state === 'rally' && r && r.lastTeam !== this.team[p.id] && r.bounces === 1) {
      const dz = (b.p.z - pd.z) * side, near = Math.hypot(b.p.x - pd.x, b.p.y - pd.y);
      if (dz > -0.04 && near < 0.26 + sk * 0.05) this.hit(p.id, this.botSwing(p.id, sk));
    }
    if (this.state === 'serve' && this.tossed && this.server() === p && b.v.y < 0 && b.p.y < pd.y + 0.05) this.serveHit(p.id);
  }
  updateCamera(dt) {
    const side = this.myTeam === 'B' ? -1 : 1;
    const bx = this.ball.p.x * 0.25;
    this.camera.position.lerp(new THREE.Vector3(bx, 2.75, side * 4.4), damp(4, dt));
    this.camera.lookAt(bx * 0.5, 0.55, -side * 0.9);
  }
}
function other(t) { return t === 'A' ? 'B' : 'A'; }
export function paddleMesh(id) {
  const it = item('paddle', id || 'red'), g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 28), [gloss(it.colors[1]), gloss(it.colors[0], { rough: 0.6, cc: 0.1 }), gloss('#222', { rough: 0.6, cc: 0.1 })]);
  blade.rotation.x = Math.PI / 2; blade.scale.set(1, 1, 1.1); g.add(blade);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.025), gloss('#c98d62')); handle.position.y = -0.12; g.add(handle);
  g.traverse(m => m.castShadow = true); return g;
}
