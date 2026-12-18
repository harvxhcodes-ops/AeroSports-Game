// Soccer: small-sided arena football. Players are client-authoritative; ball authority passes to the last toucher.
import * as THREE from 'three';
import { Sport, clamp, damp, gaussian, lerp } from './sport.js';
import { Sky } from '../sky.js';
import { gloss, canvasTex } from '../avatar.js';
import { h, banner, toast } from '../ui.js';

const FX = 20, FZ = 12.5, GW = 2.6, GH = 2.2, GD = 1.4, BR = 0.2, PR = 0.42, MATCH = 150, CC = 3.2; // CC = corner chamfer size
const TEAMC = { A: '#1fa8ff', B: '#ff6a2a' };

function ballStep(b, dt, ev) {
  const v = b.v, s = Math.hypot(v.x, v.y, v.z);
  v.x -= 0.012 * s * v.x * dt; v.y -= (9.81 + 0.012 * s * v.y) * dt; v.z -= 0.012 * s * v.z * dt;
  b.p.x += v.x * dt; b.p.y += v.y * dt; b.p.z += v.z * dt;
  if (b.p.y < BR) { b.p.y = BR; if (v.y < -1.2) { v.y = -v.y * 0.6; v.x *= 0.92; v.z *= 0.92; ev && ev('bounce', -v.y); } else { v.y = 0; const sp = Math.hypot(v.x, v.z); if (sp > 0) { const k = Math.max(0, sp - 2.2 * dt) / sp; v.x *= k; v.z *= k; } } }
  // goal frames: posts & crossbar
  for (const gx of [-FX, FX]) for (const gz of [-GW, GW]) { const dx = b.p.x - gx, dz = b.p.z - gz, d = Math.hypot(dx, dz); if (d < BR + 0.06 && b.p.y < GH) { const nx = dx / d, nz = dz / d, vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= 1.7 * vn * nx; v.z -= 1.7 * vn * nz; ev && ev('post', -vn); } b.p.x = gx + nx * (BR + 0.06); b.p.z = gz + nz * (BR + 0.06); } }
  for (const gx of [-FX, FX]) { if (Math.abs(b.p.z) < GW && Math.abs(b.p.x - gx) < BR + 0.06 && Math.abs(b.p.y - GH) < BR + 0.06) { v.y = -v.y * 0.7; v.x *= -0.6; ev && ev('post', 5); } }
  const inMouth = Math.abs(b.p.z) < GW - BR && b.p.y < GH - BR;
  // inside goal: net box
  if (Math.abs(b.p.x) > FX) {
    if (inMouth || Math.abs(b.p.x) > FX + 0.01 && Math.abs(b.p.z) < GW) {
      if (Math.abs(b.p.x) > FX + GD - BR) { b.p.x = Math.sign(b.p.x) * (FX + GD - BR); v.x *= -0.15; v.z *= 0.4; ev && ev('net'); }
      if (Math.abs(b.p.z) > GW - BR) { b.p.z = Math.sign(b.p.z) * (GW - BR); v.z *= -0.2; }
      if (b.p.y > GH - BR) { b.p.y = GH - BR; v.y *= -0.2; }
    } else { b.p.x = Math.sign(b.p.x) * (FX - BR); v.x *= -0.7; ev && ev('board', Math.abs(v.x)); }
  }
  // angled corner boards so the ball can't get wedged in a corner
  { const cx = Math.abs(b.p.x) - (FX - CC), cz = Math.abs(b.p.z) - (FZ - CC), lim = CC - BR * Math.SQRT2;
    if (cx > 0 && cz > 0 && cx + cz > lim) { const sx = Math.sign(b.p.x), sz = Math.sign(b.p.z), pen = (cx + cz - lim) / Math.SQRT2, nx = -sx / Math.SQRT2, nz = -sz / Math.SQRT2;
      b.p.x += nx * pen; b.p.z += nz * pen; const vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= 1.7 * vn * nx; v.z -= 1.7 * vn * nz; ev && ev('board', -vn); } } }
  if (Math.abs(b.p.z) > FZ - BR) { b.p.z = Math.sign(b.p.z) * (FZ - BR); v.z *= -0.7; ev && ev('board', Math.abs(v.z)); }
  if (b.p.y > 14) { b.p.y = 14; v.y = -Math.abs(v.y) * 0.5; } // glass roof
}

export default class Soccer extends Sport {
  constructor(app, cfg) {
    super(app, cfg, 'soccer');
    this.team = {}; this.roster.forEach((p, i) => this.team[p.id] = i % 2 ? 'B' : 'A');
    this.teams = { A: this.roster.filter(p => this.team[p.id] === 'A'), B: this.roster.filter(p => this.team[p.id] === 'B') };
    this.score = { A: 0, B: 0 }; this.goals = {}; this.clock = MATCH; this.state = 'kickoff';
    this.pl = {}; this.ball = { p: { x: 0, y: BR, z: 0 }, v: { x: 0, y: 0, z: 0 }, seq: 0, owner: null };
    this.buildWorld();
    this.roster.forEach(p => { const a = this.makeAvatar(p); a.setName(p.name, TEAMC[this.team[p.id]]); this.pl[p.id] = { x: 0, z: 0, vx: 0, vz: 0, ry: 0, tx: 0, tz: 0, stam: 1, dash: 0, charge: 0, kickCd: 0, ring: this.ring(this.team[p.id]) }; });
    this.formation();
  }
  ring(team) { const r = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 32), new THREE.MeshBasicMaterial({ color: TEAMC[team], transparent: true, opacity: 0.85 })); r.rotation.x = -Math.PI / 2; r.position.y = 0.02; this.scene.add(r); return r; }
  formation() {
    for (const t of ['A', 'B']) { const s = t === 'A' ? -1 : 1, list = this.teams[t];
      list.forEach((p, i) => { const P = this.pl[p.id], spots = [[0.25, 0], [0.55, -0.4], [0.55, 0.4], [0.85, 0]]; const sp = spots[i % 4]; P.x = s * FX * sp[0] + s * 1; P.z = FZ * sp[1] + (i >= 4 ? 2 : 0); P.vx = P.vz = 0; P.tx = P.x; P.tz = P.z; P.ry = s > 0 ? -Math.PI / 2 : Math.PI / 2; }); }
  }
  buildWorld() {
    const S = this.scene;
    this.sky = new Sky(S, { time: 0.6, clouds: 0.5, cloudSpeed: 0.02, shadowSize: 30, fogNear: 150, fogFar: 700 });
    const tex = canvasTex('pitch', 1024, 640, g => {
      for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#4fc44a' : '#5ad455'; g.fillRect(i * 64, 0, 64, 640); }
      g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 5; g.strokeRect(6, 6, 1012, 628); g.beginPath(); g.moveTo(512, 6); g.lineTo(512, 634); g.stroke();
      g.beginPath(); g.arc(512, 320, 90, 0, 7); g.stroke(); g.beginPath(); g.arc(512, 320, 6, 0, 7); g.fillStyle = '#fff'; g.fill();
      for (const x of [6, 1018]) { const d = x < 500 ? 1 : -1; g.strokeRect(Math.min(x, x + d * 150), 160, 150, 320); g.strokeRect(Math.min(x, x + d * 55), 240, 55, 160); }
    });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(FX * 2, FZ * 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })); pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; S.add(pitch);
    const surround = new THREE.Mesh(new THREE.PlaneGeometry(160, 120), new THREE.MeshStandardMaterial({ color: 0x3fae3a })); surround.rotation.x = -Math.PI / 2; surround.position.y = -0.01; surround.receiveShadow = true; S.add(surround);
    // glossy boards
    const boardTex = canvasTex('boards', 512, 64, g => { const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#e9fbff'); gr.addColorStop(0.5, '#6fd8ff'); gr.addColorStop(1, '#1f7ad6'); g.fillStyle = gr; g.fillRect(0, 0, 512, 64); g.fillStyle = '#fff'; g.font = 'bold 34px "Trebuchet MS"'; g.textAlign = 'center'; g.fillText('AERO SPORTS CLUB  ★  BUBBLE ARENA', 256, 44); });
    boardTex.wrapS = THREE.RepeatWrapping;
    const bm = new THREE.MeshPhysicalMaterial({ map: boardTex, clearcoat: 1, roughness: 0.2 });
    for (const [w, x, z, r] of [[FX * 2, 0, FZ + 0.1, 0], [FX * 2, 0, -FZ - 0.1, Math.PI], [FZ * 2, FX + 0.1, 0, -Math.PI / 2], [FZ * 2, -FX - 0.1, 0, Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.9), bm.clone()); m.material.map = boardTex.clone(); m.material.map.repeat.set(w / 12, 1); m.material.map.needsUpdate = true; m.position.set(x, 0.45, z); m.rotation.y = r + Math.PI; S.add(m); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const len = CC * Math.SQRT2, m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.9), bm); m.position.set(sx * (FX - CC / 2), 0.45, sz * (FZ - CC / 2)); m.rotation.y = Math.atan2(-sx, -sz); m.material.side = THREE.DoubleSide; S.add(m); }
    // goals
    const post = gloss('#ffffff'), netM = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.35 });
    for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.x = s * FX;
      for (const z of [-GW, GW]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, GH, 12), post); p.position.set(0, GH / 2, z); p.castShadow = true; g.add(p); }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, GW * 2, 12), post); bar.rotation.x = Math.PI / 2; bar.position.y = GH; g.add(bar);
      const net = new THREE.Mesh(new THREE.BoxGeometry(GD, GH, GW * 2, 6, 6, 12), netM); net.position.set(s * GD / 2, GH / 2, 0); g.add(net); S.add(g); }
    // stands with a bobbing crowd
    const stand = new THREE.MeshPhysicalMaterial({ color: 0xe9f6ff, clearcoat: 0.6, roughness: 0.3 });
    const seats = []; const crowdG = new THREE.SphereGeometry(0.35, 8, 6);
    for (let tier = 0; tier < 4; tier++) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(34 + tier * 3, 34 + tier * 3, 1.2, 64, 1, true), stand); ring.material.side = THREE.DoubleSide; ring.scale.z = 0.72; ring.position.y = 0.6 + tier * 1.6; S.add(ring);
      for (let i = 0; i < 160; i++) { const a = i / 160 * Math.PI * 2; seats.push([Math.cos(a) * (33 + tier * 3), 1.6 + tier * 1.6, Math.sin(a) * (33 + tier * 3) * 0.72]); } }
    this.crowd = new THREE.InstancedMesh(crowdG, new THREE.MeshStandardMaterial({ roughness: 0.6 }), seats.length); this.seats = seats;
    const col = new THREE.Color(); seats.forEach((s, i) => { col.setHSL((i * 0.137) % 1, 0.7, 0.6); this.crowd.setColorAt(i, col); }); S.add(this.crowd);
    for (const [x, z] of [[-30, -22], [30, -22], [-30, 22], [30, 22]]) { const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 22, 10), gloss('#ffffff')); tw.position.set(x, 11, z); S.add(tw); const lamp = new THREE.Mesh(new THREE.BoxGeometry(3, 1.5, 0.5), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3 })); lamp.position.set(x, 22, z); lamp.lookAt(0, 0, 0); S.add(lamp); (this.flood = this.flood || []).push(lamp); }
    this.floodLight = new THREE.PointLight(0xffffff, 0, 120, 1); this.floodLight.position.set(0, 25, 0); S.add(this.floodLight);
    this.ballMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(BR, 2), new THREE.MeshPhysicalMaterial({ map: canvasTex('sball', 256, 128, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#1f7ad6'; for (let i = 0; i < 12; i++) { g.beginPath(); const x = (i % 6) * 44 + (i > 5 ? 22 : 0), y = i > 5 ? 90 : 36; for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28; g.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); } g.fill(); } }), clearcoat: 1, roughness: 0.3 }));
    this.ballMesh.castShadow = true; S.add(this.ballMesh);
    // ground marker so the ball is always easy to spot (grows when the ball is in the air)
    this.ballMark = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 32), new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.9, depthWrite: false })); this.ballMark.rotation.x = -Math.PI / 2; S.add(this.ballMark);
    this.ballGlow = new THREE.Mesh(new THREE.SphereGeometry(BR * 1.25, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false })); S.add(this.ballGlow);
    this.aimArrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6, 3), new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.85 })); this.aimArrow.rotation.x = -Math.PI / 2; S.add(this.aimArrow);
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 12), new THREE.MeshBasicMaterial({ color: 0xffe14a })); this.marker.rotation.x = Math.PI; S.add(this.marker);
  }
  enter() {
    this.app.playMusic('soccer');
    this.baseHUD('<kbd>WASD</kbd> move · <kbd>Shift</kbd> sprint · <b>Mouse</b> aim · <b>Hold left-click</b> shoot (charge) · <b>Hold right-click</b> chip/lob · <kbd>E</kbd> pass · <kbd>Space</kbd> slide tackle');
    this.top = h('div', { cls: 'hud-top' }); this.L.append(this.top);
    this.crowdSnd = this.app.audio.loop('crowd'); this.rollSnd = this.app.audio.loop('roll_small');
    this.charge = h('div', { cls: 'meter', style: { display: 'none', width: '260px' } }, h('div', { cls: 'fill' })); this.L.append(this.charge);
    this.kickoff(null);
  }
  drawTop() { const n = t => this.teams[t].map(p => p.name).join(', '); const m = Math.max(0, Math.ceil(this.clock)); this.top.innerHTML = ''; this.top.append(h('div', { cls: 'chip', style: { fontSize: '20px' } }, h('span', { style: { color: TEAMC.A } }, '● '), `${this.score.A} – ${this.score.B}`, h('span', { style: { color: TEAMC.B } }, ' ●'), h('span', { cls: 'mini' }, `  ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`)), h('div', { cls: 'chip mini' }, n('A') + '  vs  ' + n('B'))); }
  kickoff(conceded) {
    this.state = 'kickoff'; this.formation(); this.ball = { p: { x: 0, y: BR, z: 0 }, v: { x: 0, y: 0, z: 0 }, seq: (this.ball.seq || 0) + 1, owner: this.hostId };
    this.koT = 1.5; this.drawTop(); this.status('');
  }
  // ---------------------------------------------------- frame
  update(dt) {
    this.t += dt; this.sky.time = 0.6 + (1 - this.clock / MATCH) * 0.16; this.sky.update(dt);
    const night = 1 - this.sky.daylight; this.floodLight.intensity = 400 * Math.max(0.2, night); this.flood.forEach(f => f.material.emissiveIntensity = 0.3 + night * 3);
    if (this.state === 'kickoff') { this.koT -= dt; if (this.koT <= 0) { this.state = 'play'; this.app.audio.play('whistle'); } }
    if (this.state === 'play' && this.isHost) {
      this.clock -= dt; this.clockSend = (this.clockSend || 0) + dt;
      if (this.clockSend > 1) { this.clockSend = 0; this.send({ k: 'clock', t: this.clock }); this.drawTop(); }
      if (this.clock <= 0) this.endMatch();
    }
    const inp = this.app.input, meId = this.myId;
    // local human player
    if (this.pl[meId]) this.controlHuman(this.pl[meId], meId, dt, inp);
    if (this.isHost) for (const p of this.roster) if (this.isBot(p.id)) this.botThink(p, dt);
    // integrate controlled players, interpolate remote ones
    for (const p of this.roster) {
      const P = this.pl[p.id];
      if (this.controls(p.id)) {
        P.x += P.vx * dt; P.z += P.vz * dt;
        for (const q of this.roster) { if (q === p) continue; const Q = this.pl[q.id], dx = P.x - Q.x, dz = P.z - Q.z, d = Math.hypot(dx, dz); if (d < PR * 2 && d > 0) { P.x += dx / d * (PR * 2 - d); P.z += dz / d * (PR * 2 - d); } }
        P.x = clamp(P.x, -FX + PR, FX - PR); P.z = clamp(P.z, -FZ + PR, FZ - PR);
        { const cx = Math.abs(P.x) - (FX - CC), cz = Math.abs(P.z) - (FZ - CC), lim = CC - PR * Math.SQRT2; if (cx > 0 && cz > 0 && cx + cz > lim) { const pen = (cx + cz - lim) / 2; P.x -= Math.sign(P.x) * pen; P.z -= Math.sign(P.z) * pen; } }
      } else { const lag = (this.net.rtt || 60) / 2000; const tx = P.tx + P.vx * lag, tz = P.tz + P.vz * lag; P.x = lerp(P.x, tx, damp(14, dt)); P.z = lerp(P.z, tz, damp(14, dt)); }
      const a = this.avatars[p.id], sp = Math.hypot(P.vx, P.vz);
      a.group.position.set(P.x, 0, P.z); if (sp > 0.4) P.ry = Math.atan2(P.vx, P.vz); a.group.rotation.y = P.ry;
      if (P.dash > 0) { a.group.rotation.x = -0.5; P.dash -= dt; if (P.dash <= 0) a.group.rotation.x = 0; }
      a.update(dt, Math.min(1, sp / 6)); P.ring.position.set(P.x, 0.02, P.z);
      P.kickCd = Math.max(0, P.kickCd - dt);
    }
    // ball touches by players I control
    if (this.state === 'play') for (const p of this.roster) if (this.controls(p.id)) this.touch(p, dt);
    // ball sim
    let n = 4; while (n--) ballStep(this.ball, dt / 4, (e, v) => this.ballEv(e, v));
    const owner = this.ballOwnerMine();
    if (owner) { this.bt = (this.bt || 0) + dt; if (this.bt > 1 / 30) { this.bt = 0; this.sendBall(); } }
    // goal detection by ball authority
    if (this.state === 'play' && owner && Math.abs(this.ball.p.x) > FX + BR && Math.abs(this.ball.p.z) < GW && this.ball.p.y < GH) { const scorer = this.ball.p.x > 0 ? 'A' : 'B'; this.send({ k: 'goal', team: scorer, by: this.lastTouch }); this.onGoal(scorer, this.lastTouch); }
    // player sync
    this.pt = (this.pt || 0) + dt;
    if (this.pt > 1 / 20) { this.pt = 0; const l = this.roster.filter(p => this.controls(p.id)).map(p => { const P = this.pl[p.id]; return [p.id, +P.x.toFixed(2), +P.z.toFixed(2), +P.vx.toFixed(2), +P.vz.toFixed(2), P.dash > 0 ? 1 : 0]; }); if (l.length) this.send({ k: 'pl', l }); }
    // visuals
    const b = this.ballMesh; b.position.set(this.ball.p.x, this.ball.p.y, this.ball.p.z); this.ballGlow.position.copy(b.position);
    const air = Math.max(0, this.ball.p.y - BR); this.ballMark.position.set(this.ball.p.x, 0.03, this.ball.p.z); this.ballMark.scale.setScalar(1 + air * 0.25 + Math.sin(this.t * 6) * 0.05); this.ballMark.material.opacity = 0.9 - Math.min(0.5, air * 0.08);
    const hs = Math.hypot(this.ball.v.x, this.ball.v.z); if (hs > 0.05) b.rotateOnWorldAxis(new THREE.Vector3(this.ball.v.z, 0, -this.ball.v.x).normalize(), hs / BR * dt);
    this.rollSnd.set(this.ball.p.y < BR + 0.02 ? hs : 0, 0.6);
    const M = new THREE.Matrix4(); const ex = this.excite = Math.max(0, (this.excite || 0) - dt * 0.3);
    const danger = Math.max(0, (Math.abs(this.ball.p.x) - 10) / 10);
    this.crowdSnd.set(Math.min(1, 0.15 + danger * 0.35 + ex), 1);
    this.seats.forEach((s, i) => { M.makeTranslation(s[0], s[1] + Math.max(0, Math.sin(this.t * (6 + i % 5) + i)) * (0.08 + ex * 0.5), s[2]); this.crowd.setMatrixAt(i, M); }); this.crowd.instanceMatrix.needsUpdate = true;
    const me = this.pl[meId]; if (me) this.marker.position.set(me.x, 2.4 + Math.sin(this.t * 4) * 0.1, me.z);
    this.updateCamera(dt);
  }
  ballOwnerMine() { const o = this.ball.owner; return o === this.myId || (this.isHost && (o === this.hostId || this.isBot(o) || this.gone.has(o))) || (!this.net.online); }
  controlHuman(P, id, dt, inp) {
    let mx = 0, mz = 0;
    if (this.state !== 'goal') { if (inp.key('KeyW', 'ArrowUp')) mz -= 1; if (inp.key('KeyS', 'ArrowDown')) mz += 1; if (inp.key('KeyA', 'ArrowLeft')) mx -= 1; if (inp.key('KeyD', 'ArrowRight')) mx += 1; }
    const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    const sprint = inp.key('ShiftLeft') && P.stam > 0.05 && (mx || mz);
    P.stam = clamp(P.stam + (sprint ? -0.35 : 0.2) * dt, 0, 1);
    const max = sprint ? 8.4 : 6.2;
    this.move(P, mx * max, mz * max, dt);
    // aim point on the ground
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(inp.m.nx, inp.m.ny), this.camera);
    const pt = new THREE.Vector3(); ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pt); this.aimPt = pt;
    const ax = pt.x - P.x, az = pt.z - P.z, al = Math.hypot(ax, az) || 1;
    this.aimArrow.position.set(P.x + ax / al * 0.9, 0.05, P.z + az / al * 0.9); this.aimArrow.rotation.z = -Math.atan2(ax, -az) + 0; this.aimArrow.rotation.set(-Math.PI / 2, 0, Math.atan2(-ax, -az));
    if (this.state !== 'play') return;
    // charge & kick
    if (inp.m.clicked || inp.m.rclicked) { P.charge = 0.01; P.lob = inp.m.rclicked; }
    if (P.charge > 0 && (inp.m.down || inp.m.rdown)) { P.charge = Math.min(1, P.charge + dt / 0.8); this.charge.style.display = ''; this.charge.firstChild.style.width = P.charge * 100 + '%'; }
    if (P.charge > 0 && (inp.m.up || inp.m.rup)) { this.tryKick(id, ax / al, az / al, P.charge, P.lob); P.charge = 0; this.charge.style.display = 'none'; }
    if (inp.hit('KeyE')) this.pass(id);
    if (inp.hit('Space') && P.dash <= 0) { P.dash = 0.35; const dl = Math.hypot(P.vx, P.vz) || 1; P.vx = P.vx / dl * 10.5; P.vz = P.vz / dl * 10.5; this.app.audio.play('sand', { vol: 0.4 }); }
  }
  move(P, tvx, tvz, dt) { if (P.dash > 0) return; const k = damp(9, dt); P.vx = lerp(P.vx, tvx, k); P.vz = lerp(P.vz, tvz, k); }
  touch(p, dt) {
    const P = this.pl[p.id], b = this.ball, dx = b.p.x - P.x, dz = b.p.z - P.z, d = Math.hypot(dx, dz);
    if (d < PR + BR + 0.05 && b.p.y < 0.7) {
      const sp = Math.hypot(P.vx, P.vz);
      const rel = Math.hypot(b.v.x - P.vx, b.v.z - P.vz);
      if (P.dash > 0) { this.kick(p.id, { x: P.vx * 1.3, y: 1.5, z: P.vz * 1.3 }, 'tackle'); return; }
      if (sp > 0.5 && rel > 0.6 && P.kickCd <= 0) { // dribble: knock the ball slightly ahead
        let fx = P.vx / sp, fz = P.vz / sp;
        if (this.isBot(p.id)) { const t = this.botAim(p.id), ax = t.x - b.p.x, az = t.z - b.p.z, al = Math.hypot(ax, az) || 1; fx = fx * 0.3 + ax / al * 0.7; fz = fz * 0.3 + az / al * 0.7; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl; }
        this.kick(p.id, { x: fx * sp * 1.18 + fx * 0.6, y: 0, z: fz * sp * 1.18 + fz * 0.6 }, 'dribble', { x: P.x + fx * (PR + BR + 0.06), z: P.z + fz * (PR + BR + 0.06) });
        P.kickCd = 0.12;
      } else if (sp <= 0.5 && Math.hypot(b.v.x, b.v.z) > 0.5) { // trap / block
        const nx = dx / (d || 1), nz = dz / (d || 1); this.kick(p.id, { x: nx * 0.8 + b.v.x * 0.15, y: 0, z: nz * 0.8 + b.v.z * 0.15 }, 'trap');
      }
    }
  }
  reach(id) { const P = this.pl[id], b = this.ball; return Math.hypot(b.p.x - P.x, b.p.z - P.z) < 1.15 && b.p.y < 1.2; }
  tryKick(id, dx, dz, power, lob) {
    if (!this.reach(id)) return false;
    const spd = 8 + 19 * power, err = (Math.random() - 0.5) * 0.25 * power * power * power;
    const c = Math.cos(err), s = Math.sin(err), kx = dx * c - dz * s, kz = dx * s + dz * c;
    const vy = lob ? spd * 0.55 : spd * (0.05 + power * 0.12);
    this.kick(id, { x: kx * spd * (lob ? 0.75 : 1), y: vy, z: kz * spd * (lob ? 0.75 : 1) }, 'kick', null, power);
    return true;
  }
  pass(id) {
    if (!this.reach(id)) return;
    const P = this.pl[id], mates = this.teams[this.team[id]].filter(q => q.id !== id);
    let best = null; for (const q of mates) { const Q = this.pl[q.id], d = Math.hypot(Q.x - P.x, Q.z - P.z); if (!best || d < best.d) best = { Q, d }; }
    if (!best) return this.tryKick(id, this.team[id] === 'A' ? 1 : -1, 0, 0.5);
    const t = best.d / 14, tx = best.Q.x + best.Q.vx * t, tz = best.Q.z + best.Q.vz * t, dx = tx - this.ball.p.x, dz = tz - this.ball.p.z, l = Math.hypot(dx, dz) || 1, spd = clamp(l * 1.4 + 5, 8, 20);
    this.kick(id, { x: dx / l * spd, y: 0.8, z: dz / l * spd }, 'kick', null, 0.4);
  }
  kick(id, v, kind, pos, power = 0) {
    const b = this.ball; b.v = { ...v }; if (pos) { b.p.x = pos.x; b.p.z = pos.z; }
    b.seq = (b.seq || 0) + 1; b.owner = this.isBot(id) ? this.myId : this.myId; this.lastTouch = id;
    if (kind === 'kick' || kind === 'tackle') { this.app.sfxAt('kick', new THREE.Vector3(b.p.x, b.p.y, b.p.z), { pitch: 0.9 + power * 0.3, vol: 0.5 + power * 0.5, ref: 8 }); this.excite = Math.max(this.excite, power * 0.4); }
    else if (kind === 'trap') this.app.sfxAt('ball_bounce', new THREE.Vector3(b.p.x, b.p.y, b.p.z), { vol: 0.4, ref: 8 });
    this.sendBall(kind !== 'dribble');
  }
  sendBall(touch) { const b = this.ball; this.send({ k: 'ball', p: [+b.p.x.toFixed(3), +b.p.y.toFixed(3), +b.p.z.toFixed(3)], v: [+b.v.x.toFixed(3), +b.v.y.toFixed(3), +b.v.z.toFixed(3)], seq: b.seq, o: b.owner, lt: this.lastTouch, ts: this.net.now(), t: touch ? 1 : 0 }); }
  ballEv(e, v) {
    const pos = new THREE.Vector3(this.ball.p.x, this.ball.p.y, this.ball.p.z);
    if (e === 'bounce' && v > 1.5) this.app.sfxAt('ball_bounce', pos, { vol: Math.min(1, v / 8), ref: 8 });
    else if (e === 'board' && v > 1) this.app.sfxAt('board', pos, { vol: Math.min(1, v / 12), ref: 8 });
    else if (e === 'post') { this.app.sfxAt('post', pos, { vol: Math.min(1, v / 10), ref: 10 }); this.excite = 0.8; this.app.audio.play('aww', { vol: 0.5 }); }
    else if (e === 'net' && !this.netSnd) { this.netSnd = true; this.app.sfxAt('net_swish', pos, { ref: 10 }); setTimeout(() => this.netSnd = false, 800); }
  }
  onGoal(team, by) {
    if (this.state !== 'play') return; this.state = 'goal';
    if (this.isHost) { this.score[team]++; this.send({ k: 'score', s: this.score, team, by }); }
    this.celebrate(team, by);
  }
  celebrate(team, by) {
    const p = this.player(by), own = p && this.team[by] !== team;
    banner(own ? 'Own goal!' : 'GOAL!', true, 2200); this.app.audio.play('goal_horn'); this.app.audio.play('cheer', { big: true }); this.excite = 1;
    this.teams[team].forEach(q => this.avatars[q.id].cheer()); this.teams[team === 'A' ? 'B' : 'A'].forEach(q => this.avatars[q.id].frown());
    if (p && !own) { this.goals[by] = (this.goals[by] || 0) + 1; toast(`${p.name} scores!`); if (by === this.myId) { this.app.award(30, 'Goal'); this.app.profile.stats.goals++; } }
    this.drawTop();
    setTimeout(() => { if (this.state === 'goal') { this.kickoff(team); this.send({ k: 'ko' }); } }, 3000);
  }
  endMatch() {
    if (this.state === 'over') return; this.state = 'over'; this.send({ k: 'end', s: this.score }); this.final();
  }
  final() {
    this.state = 'over'; this.app.audio.play('whistle_long');
    const a = this.score.A, b = this.score.B, win = a > b ? 'A' : b > a ? 'B' : null;
    banner(win ? (win === this.team[this.myId] ? 'Victory!' : 'Full time') : 'Draw!', !!win, 2500);
    const res = this.rank(this.roster.map(p => ({ id: p.id, name: p.name, score: (win ? (this.team[p.id] === win ? 10 : 0) : 5) + (this.goals[p.id] || 0), detail: `${this.score[this.team[p.id]]}–${this.score[this.team[p.id] === 'A' ? 'B' : 'A']} · ${this.goals[p.id] || 0} goal${this.goals[p.id] === 1 ? '' : 's'}` })));
    this.finish(res);
  }
  onGame(from, d) {
    if (d.k === 'pl') for (const [id, x, z, vx, vz, dash] of d.l) { const P = this.pl[id]; if (P && !this.controls(id)) { P.tx = x; P.tz = z; P.vx = vx; P.vz = vz; if (dash && P.dash <= 0) P.dash = 0.35; } }
    else if (d.k === 'ball') {
      const b = this.ball;
      if (d.seq > b.seq || (d.seq === b.seq && d.o < b.owner && !this.ballOwnerMine())) {
        b.p = { x: d.p[0], y: d.p[1], z: d.p[2] }; b.v = { x: d.v[0], y: d.v[1], z: d.v[2] }; b.seq = d.seq; b.owner = d.o; this.lastTouch = d.lt;
        const lag = clamp((this.net.now() - d.ts) / 1000, 0, 0.3); let n = Math.ceil(lag / 0.004); while (n-- > 0) ballStep(b, lag / Math.ceil(lag / 0.004 || 1));
        if (d.t) this.app.sfxAt('kick', new THREE.Vector3(b.p.x, b.p.y, b.p.z), { vol: 0.6, ref: 8 });
      } else if (d.seq === b.seq && d.o === b.owner) { // same authority stream: blend positions to stay in sync
        const lag = clamp((this.net.now() - d.ts) / 1000, 0, 0.3);
        const tx = d.p[0] + d.v[0] * lag, ty = d.p[1] + d.v[1] * lag, tz = d.p[2] + d.v[2] * lag;
        b.p.x = lerp(b.p.x, tx, 0.35); b.p.y = lerp(b.p.y, Math.max(BR, ty), 0.35); b.p.z = lerp(b.p.z, tz, 0.35); b.v = { x: d.v[0], y: d.v[1], z: d.v[2] };
      }
    }
    else if (d.k === 'goal' && this.isHost) this.onGoal(d.team, d.by);
    else if (d.k === 'score') { this.score = d.s; if (this.state !== 'goal') { this.state = 'goal'; this.celebrate(d.team, d.by); } else this.drawTop(); }
    else if (d.k === 'ko') { if (this.state === 'goal') this.kickoff(); }
    else if (d.k === 'clock') { this.clock = d.t; this.drawTop(); }
    else if (d.k === 'end') { this.score = d.s; this.final(); }
  }
  // ---------------------------------------------------- bots
  botAim(id) { const dir = this.team[id] === 'A' ? 1 : -1; return { x: dir * (FX + 0.5), z: clamp(this.ball.p.z * 0.25, -GW * 0.5, GW * 0.5) }; }
  botThink(p, dt) {
    const P = this.pl[p.id], sk = this.botSkill(p.id), team = this.team[p.id], dir = team === 'A' ? 1 : -1, b = this.ball, r = this.rand;
    if (this.state !== 'play') { this.move(P, 0, 0, dt); return; }
    const mates = this.teams[team], foes = this.teams[team === 'A' ? 'B' : 'A'];
    // the team-mate closest to the ball attacks it; the others support or defend
    let closest = mates[0], cd = 1e9; for (const q of mates) { const Q = this.pl[q.id], d = Math.hypot(Q.x - b.p.x, Q.z - b.p.z) - (this.isBot(q.id) ? 0 : 1.5); if (d < cd) { cd = d; closest = q; } }
    const maxV = 5 + sk * 2.6; let tx, tz;
    const goal = this.botAim(p.id), toGx = goal.x - b.p.x, toGz = goal.z - b.p.z, gl = Math.hypot(toGx, toGz) || 1, gx = toGx / gl, gz = toGz / gl;
    if (closest === p) {
      const relx = P.x - b.p.x, relz = P.z - b.p.z, along = relx * gx + relz * gz; // < 0 means we're behind the ball (good side)
      const nearWall = Math.abs(b.p.z) > FZ - 1.6 || (Math.abs(b.p.x) > FX - 1.6 && Math.abs(b.p.z) > GW) || (Math.abs(b.p.x) > FX - CC - 1 && Math.abs(b.p.z) > FZ - CC - 1);
      // stuck detector: close to a slow ball for too long -> just boot it
      const slow = Math.hypot(b.v.x, b.v.z) < 1.5, inReach = this.reach(p.id);
      p._stuck = inReach && slow ? (p._stuck || 0) + dt : 0;
      if (inReach && P.kickCd <= 0) {
        const distGoal = Math.hypot(toGx, toGz), pressured = foes.some(q => Math.hypot(this.pl[q.id].x - P.x, this.pl[q.id].z - P.z) < 2.2);
        p._think = (p._think || 0) + dt;
        if (distGoal < 16 && along < 0.3 && p._think > 0.25 - sk * 0.15) { // shoot for a corner of the goal
          const corner = (r() < 0.5 ? -1 : 1) * GW * 0.6, sx = goal.x - b.p.x, sz = corner - b.p.z, sl = Math.hypot(sx, sz), e = gaussian(r) * (1 - sk) * 0.16, spd = 16 + sk * 9;
          this.kick(p.id, { x: (sx / sl * Math.cos(e) - sz / sl * Math.sin(e)) * spd, y: 1 + r() * 3, z: (sx / sl * Math.sin(e) + sz / sl * Math.cos(e)) * spd }, 'kick', null, 0.8); P.kickCd = 0.6; p._think = 0; return;
        }
        if (nearWall || p._stuck > 0.6) { // clear the ball off the boards, back toward the middle / goal
          const cx = dir * 6 - b.p.x, cz = -b.p.z * 0.8, cl = Math.hypot(cx, cz) || 1, spd = 11 + sk * 5;
          this.kick(p.id, { x: cx / cl * spd, y: 2.5 + r() * 2, z: cz / cl * spd }, 'kick', null, 0.6); P.kickCd = 0.5; p._stuck = 0; return;
        }
        if (pressured && mates.length > 1 && r() < 0.03 + sk * 0.05) { this.pass(p.id); P.kickCd = 0.6; return; }
      } else p._think = 0;
      if (along > -0.3) {
        // wrong side of the ball: loop around it instead of pushing it backwards
        const side = (relx * -gz + relz * gx) >= 0 ? 1 : -1;
        tx = b.p.x - gx * 1.1 + -gz * side * 1.2; tz = b.p.z - gz * 1.1 + gx * side * 1.2;
      } else { // behind the ball: run through it toward goal (the touch logic steers the dribble)
        tx = b.p.x + b.v.x * 0.15 + gx * 1.5; tz = b.p.z + b.v.z * 0.15 + gz * 1.5;
      }
    } else {
      const k = mates.indexOf(p), defend = k % 2 === 1 || mates.length === 1;
      tx = defend ? lerp(-dir * FX, b.p.x, 0.45) : clamp(b.p.x + dir * 6, -FX + 3, FX - 3);
      tz = defend ? b.p.z * 0.5 : (b.p.z > 0 ? -4 : 4);
    }
    tx = clamp(tx, -FX + 1, FX - 1); tz = clamp(tz, -FZ + 1, FZ - 1);
    const dx = tx - P.x, dz = tz - P.z, d = Math.hypot(dx, dz), sp = d > 0.15 ? Math.min(maxV, d * 3.5) : 0;
    this.move(P, d ? dx / d * sp : 0, d ? dz / d * sp : 0, dt);
  }
  updateCamera(dt) {
    const b = this.ball, me = this.pl[this.myId];
    const fx = me ? lerp(b.p.x, me.x, 0.35) : b.p.x, fz = me ? lerp(b.p.z, me.z, 0.3) : b.p.z;
    const cx = clamp(fx, -FX + 8, FX - 8);
    this.camera.position.lerp(new THREE.Vector3(cx, 12.5, fz * 0.4 + 16), damp(3, dt));
    this._look = (this._look || new THREE.Vector3()).lerp(new THREE.Vector3(cx, 0, fz * 0.6 + 1), damp(4, dt)); this.camera.lookAt(this._look);
    this.sky.follow(new THREE.Vector3(0, 0, 0));
  }
}
