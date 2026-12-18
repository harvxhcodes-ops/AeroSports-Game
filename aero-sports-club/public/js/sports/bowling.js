// Bowling: rigid-body pins (cannon-es), oil-pattern hook, full strike/spare scoring.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Sport, clamp, damp, gaussian, woodTexture } from './sport.js';
import { Sky } from '../sky.js';
import { gloss } from '../avatar.js';
import { item } from '../economy.js';
import { h, btn, banner, toast } from '../ui.js';

const LANE_W = 1.0541, HALF = LANE_W / 2, HEAD_Z = -18.29, BALL_R = 0.109, PIN_H = 0.381;
const PIN_SPOTS = (() => { const s = [], dz = 0.2639, dx = 0.1524; const rows = [[0], [-1, 1], [-2, 0, 2], [-3, -1, 1, 3]]; rows.forEach((r, ri) => r.forEach(c => s.push([c * dx, HEAD_Z - ri * dz]))); return s; })();
const COM = 0.14; // pin centre of mass height
const STEP = 1 / 120;

export default class Bowling extends Sport {
  constructor(app, cfg) {
    super(app, cfg, 'bowling');
    this.frames = this.roster.length <= 2 ? 10 : 5;
    this.rolls = this.roster.map(() => []); // per player pin counts
    this.turn = 0; this.frame = 1; this.rollInFrame = 0; this.rollId = 0; this.phase = 'aim';
    this.standing = Array(10).fill(true);
    this.aim = { x: 0, ang: 0, spin: 0.3 };
    this.buildWorld(); this.buildPhysics();
    this.bench = {};
    this.roster.forEach((p, i) => { const a = this.makeAvatar(p); const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      this.bench[p.id] = { x: side * 1.35, z: 3.2 + row * 0.95, ry: side > 0 ? -Math.PI / 2 : Math.PI / 2 };
      const b = this.bench[p.id]; a.group.position.set(b.x, 0, b.z); a.group.rotation.y = b.ry; });
  }
  // ------------------------------------------------------------ scene
  buildWorld() {
    const S = this.scene;
    this.sky = new Sky(S, { time: 0.97, clouds: 0.25, aurora: 1, starBoost: 1.5, shadowSize: 14, fogNear: 60, fogFar: 300, sunScale: 0.6 });
    const laneTex = woodTexture(512, 2048, '#e9bd84', 39); laneTex.wrapT = THREE.RepeatWrapping;
    const laneMat = new THREE.MeshPhysicalMaterial({ map: laneTex, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
    const mkLane = (ox, phys) => {
      const g = new THREE.Group(); g.position.x = ox;
      const lane = new THREE.Mesh(new THREE.BoxGeometry(LANE_W, 0.1, 24.2), laneMat); lane.position.set(0, -0.05, -8.1); lane.receiveShadow = true; g.add(lane);
      // arrows & dots (targeting marks)
      for (let i = -3; i <= 3; i++) { const ar = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.12, 3), new THREE.MeshBasicMaterial({ color: 0x1a5aaa })); ar.rotation.x = -Math.PI / 2; ar.position.set(i * 5 * 0.0254 * 1.06, 0.002, -4.6 - Math.abs(i) * 0.15); g.add(ar); const dot = new THREE.Mesh(new THREE.CircleGeometry(0.012, 8), new THREE.MeshBasicMaterial({ color: 0x1a5aaa })); dot.rotation.x = -Math.PI / 2; dot.position.set(i * 5 * 0.0254 * 1.06, 0.002, -2.1); g.add(dot); }
      const foul = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W + 0.5, 0.02), new THREE.MeshBasicMaterial({ color: 0xff2255 })); foul.rotation.x = -Math.PI / 2; foul.position.set(0, 0.003, 0); g.add(foul);
      const gutMat = gloss('#c9d4e0', { metal: 0.6, rough: 0.3 });
      for (const s of [-1, 1]) { const gt = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 22, 16, 1, true, Math.PI / 2, Math.PI), gutMat); gt.rotation.x = Math.PI / 2; gt.rotation.y = 0; gt.position.set(s * (HALF + 0.12), 0.0, -8.6); gt.material.side = THREE.DoubleSide; g.add(gt); }
      const approach = new THREE.Mesh(new THREE.BoxGeometry(LANE_W + 0.6, 0.1, 5), new THREE.MeshPhysicalMaterial({ map: laneTex, roughness: 0.4, clearcoat: 0.6, color: 0xf4dcc0 })); approach.position.set(0, -0.05, 2.5); approach.receiveShadow = true; g.add(approach);
      // pit hood with glowing sign
      const hood = new THREE.Mesh(new THREE.BoxGeometry(LANE_W + 0.8, 0.7, 1.6), gloss('#1b1f4a')); hood.position.set(0, 1.25, -19.4); g.add(hood);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(LANE_W + 0.82, 0.06, 1.62), new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 2.5 })); neon.position.set(0, 0.88, -19.4); g.add(neon);
      const back = new THREE.Mesh(new THREE.BoxGeometry(LANE_W + 0.8, 1.6, 0.1), new THREE.MeshStandardMaterial({ color: 0x111530 })); back.position.set(0, 0.5, -20.3); g.add(back);
      S.add(g); return g;
    };
    mkLane(0, true); for (const ox of [-2.1, 2.1, -4.2, 4.2]) { const g = mkLane(ox); this.decoPins(g); }
    // deck floor + glow
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 50), new THREE.MeshPhysicalMaterial({ color: 0x23285a, roughness: 0.2, clearcoat: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.12, -8); floor.receiveShadow = true; S.add(floor);
    for (const s of [-1, 1]) { const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 26), new THREE.MeshStandardMaterial({ color: 0xff4fd8, emissive: 0xff4fd8, emissiveIntensity: 2 })); strip.position.set(s * 5.4, -0.08, -8); S.add(strip); }
    const pinLight = new THREE.SpotLight(0xffffff, 40, 8, 0.6, 0.5); pinLight.position.set(0, 2.5, -17); pinLight.target.position.set(0, 0, -18.6); S.add(pinLight); S.add(pinLight.target);
    const fill = new THREE.PointLight(0x8fd6ff, 8, 30); fill.position.set(0, 3, 0); S.add(fill);
    // ball return
    const ret = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.6, 8, 16), gloss('#1fa8ff')); ret.rotation.z = Math.PI / 2; ret.position.set(-1.45, 0.35, 1.2); S.add(ret);
    // visual pins & ball
    this.pinGeo = pinGeometry();
    this.pinMat = gloss('#ffffff', { rough: 0.2, extra: { vertexColors: true } });
    this.pinMeshes = PIN_SPOTS.map(() => { const m = new THREE.Mesh(this.pinGeo, this.pinMat); m.castShadow = true; S.add(m); return m; });
    const bl = item('ball', 'azure');
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24), ballMat(bl)); this.ballMesh.castShadow = true; S.add(this.ballMesh);
    // aim arrow
    this.arrow = new THREE.Group(); const shaft = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 3), new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.8 })); shaft.rotation.x = -Math.PI / 2; shaft.position.z = -1.5; this.arrow.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 3), new THREE.MeshBasicMaterial({ color: 0xffe14a })); tip.rotation.x = -Math.PI / 2; tip.position.z = -3.1; this.arrow.add(tip); this.arrow.position.y = 0.01; S.add(this.arrow);
    this.curve = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0x9ff0ff, dashSize: 0.2, gapSize: 0.15 })); S.add(this.curve);
  }
  decoPins(g) { PIN_SPOTS.forEach(([x, z]) => { const m = new THREE.Mesh(this.pinGeo || (this.pinGeo = pinGeometry()), this.pinMat || (this.pinMat = gloss('#fff', { extra: { vertexColors: true } }))); m.position.set(x, COM, z); g.add(m); }); }
  buildPhysics() {
    const w = this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    w.broadphase = new CANNON.SAPBroadphase(w); w.allowSleep = true; w.solver.iterations = 12;
    const mLane = new CANNON.Material('lane'), mPin = new CANNON.Material('pin'), mBall = new CANNON.Material('ball'), mWall = new CANNON.Material('wall');
    w.addContactMaterial(new CANNON.ContactMaterial(mLane, mBall, { friction: 0.03, restitution: 0.05 }));
    w.addContactMaterial(new CANNON.ContactMaterial(mLane, mPin, { friction: 0.25, restitution: 0.25 }));
    w.addContactMaterial(new CANNON.ContactMaterial(mPin, mPin, { friction: 0.15, restitution: 0.55 }));
    w.addContactMaterial(new CANNON.ContactMaterial(mBall, mPin, { friction: 0.08, restitution: 0.45 }));
    w.addContactMaterial(new CANNON.ContactMaterial(mWall, mPin, { friction: 0.2, restitution: 0.5 }));
    w.addContactMaterial(new CANNON.ContactMaterial(mWall, mBall, { friction: 0.1, restitution: 0.1 }));
    const box = (hx, hy, hz, x, y, z, mat) => { const b = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) }); b.position.set(x, y, z); w.addBody(b); return b; };
    box(HALF, 0.05, 12.1, 0, -0.05, -8.1, mLane);                  // lane
    for (const s of [-1, 1]) {
      box(0.12, 0.05, 11, s * (HALF + 0.12), -0.16, -8.6, mLane);  // gutter floor
      box(0.05, 0.3, 11, s * (HALF + 0.29), 0.1, -8.6, mWall);     // gutter outer wall
      box(0.05, 0.4, 1.5, s * (HALF + 0.35), 0.3, -18.6, mWall);   // kickbacks (pin deck side walls)
    }
    box(1.5, 0.05, 1, 0, -0.45, -20.4, mWall);                     // pit floor
    box(1.5, 0.6, 0.05, 0, 0.2, -21.0, mWall);                     // pit cushion
    this.mats = { mPin, mBall };
    this.lane = { onPit: (z) => z < HEAD_Z - 1.0 };
    this.resetRack(true);
    this.ballBody = null;
  }
  resetRack(all) {
    const w = this.world;
    (this.pins || []).forEach(p => p && w.removeBody(p));
    this.pins = PIN_SPOTS.map(([x, z], i) => {
      if (!all && !this.standing[i]) return null;
      const b = new CANNON.Body({ mass: 1.53, material: this.mats.mPin });
      b.addShape(new CANNON.Cylinder(0.055, 0.03, 0.15, 10), new CANNON.Vec3(0, 0.075 - COM, 0));
      b.addShape(new CANNON.Cylinder(0.032, 0.06, 0.12, 10), new CANNON.Vec3(0, 0.21 - COM, 0));
      b.addShape(new CANNON.Sphere(0.032), new CANNON.Vec3(0, 0.33 - COM, 0));
      b.position.set(x, COM, z); b.sleepSpeedLimit = 0.05; b.sleepTimeLimit = 0.3; b.linearDamping = 0.05; b.angularDamping = 0.1;
      b.addEventListener('collide', e => this.onCollide(e, b));
      w.addBody(b); return b;
    });
    if (all) this.standing = Array(10).fill(true);
    this.syncPins();
  }
  onCollide(e, b) {
    if (!this.rolling) return;
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v < 0.4) return;
    this.sndBudget = (this.sndBudget ?? 0); if (this.sndBudget > 6) return; this.sndBudget++;
    const isBall = e.body === this.ballBody;
    this.app.sfxAt(isBall ? 'ball_pin' : 'pin_hit', b.position, { vol: Math.min(1, v / 4), ref: 4, roll: 0.05 });
  }
  syncPins() {
    this.pinMeshes.forEach((m, i) => { const b = this.pins[i]; m.visible = !!b; if (b) { m.position.copy(b.position); m.quaternion.copy(b.quaternion); } });
  }
  // ------------------------------------------------------------ lifecycle
  enter() {
    this.app.playMusic('bowling'); this.app.audio.setRoomVerb(0.45);
    this.baseHUD('');
    this.board = h('div', { cls: 'scorebox' }); this.L.append(this.board);
    this.rollSnd = this.app.audio.loop('roll'); this.crowd = this.app.audio.loop('crowd'); this.crowd.set(0.05, 0.6);
    this.startTurn();
  }
  cleanup() { this.app.audio.setRoomVerb(0.25); }
  get active() { return this.roster[this.turn]; }
  startTurn() {
    this.phase = 'aim'; this.rolling = false; this.resolved = false; this.pending = null; this.aimT = 0;
    const p = this.active, look = p.look;
    this.ballMesh.material = ballMat(item('ball', look.ball || 'azure'));
    this.aim = { x: this.controls(p.id) && !this.isBot(p.id) ? (this.lastX ?? 0.18) : 0.15, ang: 0, spin: this.aim.spin ?? 0.3 };
    // everyone who isn't bowling goes back to their own bench seat (prevents stacking on the approach)
    for (const pl of this.roster) { const a = this.avatars[pl.id]; a.posing = false; if (pl.id !== p.id) { const bs = this.bench[pl.id]; a.group.position.set(bs.x, 0, bs.z); a.group.rotation.y = bs.ry; } }
    const av = this.avatars[p.id]; av.group.position.set(this.aim.x + 0.7, 0, 2.2); av.group.rotation.y = Math.PI;
    this.drawBoard();
    const mine = this.controls(p.id) && !this.isBot(p.id);
    this.status(mine ? '' : `${p.name}'s turn`);
    this.hint(mine ? '<kbd>A</kbd>/<kbd>D</kbd> position · <kbd>Q</kbd>/<kbd>E</kbd> aim · <kbd>Z</kbd>/<kbd>C</kbd> or wheel: curve · <b>Hold mouse, pull back, then flick up &amp; release</b> to bowl (or hold <kbd>Space</kbd>)' : 'Watch the roll…');
    if (mine) banner(`Frame ${this.frame}`, false, 900);
    if (this.isBot(p.id) && this.isHost) setTimeout(() => this.botRoll(), 1400 + this.rand() * 900);
  }
  // ------------------------------------------------------------ input & bots
  update(dt) {
    this.t += dt; this.sky.update(dt); this.sky.follow(new THREE.Vector3(0, 0, -8));
    const inp = this.app.input, p = this.active, mine = this.phase === 'aim' && this.controls(p.id) && !this.isBot(p.id);
    if (mine) this.handleAim(dt, inp);
    // physics
    if (this.rolling) {
      this.acc = (this.acc || 0) + dt; let n = 0; this.sndBudget = 0;
      while (this.acc >= STEP && n < 8) { this.stepSim(); this.acc -= STEP; n++; }
      this.simT += dt;
    }
    this.syncPins();
    const ball = this.ballBody;
    if (ball) { this.ballMesh.position.copy(ball.position); this.ballMesh.quaternion.copy(ball.quaternion); this.rollSnd.set(ball.position.y > -0.05 && ball.position.z > HEAD_Z + 0.3 ? ball.velocity.length() : 0); }
    else { this.rollSnd.set(0); const av = this.avatars[p.id]; this.ballMesh.position.copy(av.handR.getWorldPosition(new THREE.Vector3())); }
    // arrow + predicted curve
    this.arrow.visible = this.curve.visible = mine;
    if (mine) { this.arrow.position.x = this.aim.x; this.arrow.position.z = -0.4; this.arrow.rotation.y = -this.aim.ang; this.updateCurve(); }
    // avatar
    for (const pl of this.roster) { const a = this.avatars[pl.id]; a.update(dt, 0); }
    const av = this.avatars[p.id];
    if (this.phase === 'aim') { av.group.position.x += (this.aim.x + 0.7 - av.group.position.x) * damp(10, dt); if (this.swing) { av.posing = true; const k = this.swing.k; av.handR.position.set(0.35, 0.55 + k * 0.1, -k * 0.6); } }
    if (this.relT !== undefined) { this.relT += dt; av.posing = this.relT < 1.2; if (av.posing) { const k = Math.min(1, this.relT * 3); av.handR.position.set(0.3, 0.3 + k * 0.9, 0.2 + k * 0.5); av.group.position.z = 2.2 - Math.min(1, this.relT * 2) * 1.4; } }
    // finish detection & settle
    if (this.rolling && !this.resolved) {
      const b = this.ballBody, inPit = b.position.z < HEAD_Z - 1.0 || b.position.y < -0.3;
      if (inPit && !this.pitT) { this.pitT = this.simT; this.app.sfxAt('pit', b.position, { vol: 0.8 }); }
      const slow = b.velocity.length() < 0.05 && this.simT > 3;
      if ((this.pitT && this.simT - this.pitT > 2.2) || slow || this.simT > 12) this.localSettled();
    }
    if (this.resolved && this.pending) { const r = this.pending; this.pending = null; this.applyResult(r); }
    this.updateCamera(dt);
    this.crowd.set(this.excite = Math.max(0.05, (this.excite || 0) - dt * 0.3), 0.6);
  }
  handleAim(dt, inp) {
    const a = this.aim;
    if (inp.key('KeyA', 'ArrowLeft')) a.x -= dt * 0.6; if (inp.key('KeyD', 'ArrowRight')) a.x += dt * 0.6;
    if (inp.key('KeyQ')) a.ang -= dt * 0.05; if (inp.key('KeyE')) a.ang += dt * 0.05;
    if (inp.hit('KeyZ')) a.spin -= 0.15; if (inp.hit('KeyC')) a.spin += 0.15; if (inp.m.wheel) a.spin -= inp.m.wheel * 0.1;
    a.x = clamp(a.x, -HALF + 0.12, HALF - 0.12); a.ang = clamp(a.ang, -0.06, 0.06); a.spin = clamp(a.spin, -1, 1);
    // mouse swing: track vertical motion while held; release speed from recent upward velocity
    if (inp.m.clicked) { this.swing = { k: 0, hist: [], t: 0 }; }
    if (this.swing && inp.m.down) {
      const s = this.swing; s.t += dt; s.hist.push({ t: performance.now(), x: inp.m.x, y: inp.m.y }); if (s.hist.length > 12) s.hist.shift();
      s.k = clamp(s.k + inp.m.dy * 0.004, -0.6, 1);
      this.app.audio.ctx && (this.swingSnd = 0);
    }
    if (this.swing && inp.m.up) {
      const hs = this.swing.hist, a0 = hs[Math.max(0, hs.length - 5)], a1 = hs[hs.length - 1]; this.swing = null;
      if (a0 && a1 && a1.t > a0.t) {
        const vy = -(a1.y - a0.y) / ((a1.t - a0.t) / 1000), vx = (a1.x - a0.x) / ((a1.t - a0.t) / 1000);
        if (vy > 250) { const speed = clamp(3.5 + vy / 260, 3.5, 10.5); const twist = clamp(vx / 2500, -0.5, 0.5); this.throw(speed, a.spin + twist, a.ang + clamp(vx / 60000, -0.01, 0.01)); return; }
      }
      toast('Pull back, then flick the mouse upward to bowl');
    }
    // keyboard: hold Space to charge (oscillating), release to throw
    if (inp.hit('Space')) this.charge = 0;
    if (this.charge !== undefined && inp.key('Space')) { this.charge += dt; this.showMeter(0.5 - 0.5 * Math.cos(this.charge * 3)); }
    if (this.charge !== undefined && !inp.key('Space')) { const k = 0.5 - 0.5 * Math.cos(this.charge * 3); this.charge = undefined; this.showMeter(null); this.throw(4 + k * 6.3, a.spin, a.ang); }
  }
  showMeter(k) {
    if (k === null) { this.meter?.remove(); this.meter = null; return; }
    if (!this.meter) { this.meter = h('div', { cls: 'meter' }, h('div', { cls: 'fill' })); this.L.append(this.meter); }
    this.meter.firstChild.style.width = (k * 100) + '%';
  }
  updateCurve() {
    const pts = [], a = this.aim; let x = a.x, vx = Math.sin(a.ang) * 8, z = -0.4; const vz = 8;
    for (let i = 0; i < 120 && z > HEAD_Z; i++) { const dt = 0.02; const dry = smooth(-9, -14, z); vx += a.spin * 1.6 * dry * dt; x += vx * dt; z -= vz * dt; pts.push(new THREE.Vector3(x, 0.012, z)); }
    this.curve.geometry.setFromPoints(pts); this.curve.computeLineDistances();
  }
  throw(speed, spin, ang) {
    this.lastX = this.aim.x;
    const d = { k: 'roll', id: ++this.rollId, x: +this.aim.x.toFixed(4), ang: +ang.toFixed(5), speed: +speed.toFixed(3), spin: +clamp(spin, -1, 1).toFixed(3), turn: this.turn, frame: this.frame, r: this.rollInFrame };
    this.send(d); this.startRoll(d);
  }
  botRoll() {
    if (this.phase !== 'aim' || !this.isBot(this.active.id)) return;
    const sk = this.botSkill(this.active.id), r = this.rand;
    // target: pocket on a full rack; otherwise the front-most standing pin (centroid for clusters)
    let tx = 0.06;
    const st = PIN_SPOTS.map((s, i) => this.standing[i] ? s : null).filter(Boolean);
    if (st.length < 10 && st.length) { const front = st.reduce((m, s) => s[1] > m[1] ? s : m); const cx = st.reduce((a, s) => a + s[0], 0) / st.length; tx = front[0] * 0.6 + cx * 0.4; }
    const spin = st.length === 10 ? 0.25 + sk * 0.35 : 0.1, speed = 7.2 + r() * 1.6, x0 = clamp(tx + 0.12 + spin * 0.15, -0.4, 0.4);
    // solve the launch angle with a tiny forward simulation (binary search)
    let lo = -0.06, hi = 0.06; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (predictX(x0, m, speed, spin) < tx) lo = m; else hi = m; }
    const err = (1 - sk) * 0.012;
    this.aim.x = x0;
    this.throw(speed + gaussian(r) * (1 - sk) * 0.8, spin + gaussian(r) * (1 - sk) * 0.15, (lo + hi) / 2 + gaussian(r) * err);
  }
  onGame(from, d) {
    if (d.k === 'roll' && this.phase === 'aim') { this.rollId = d.id; this.startRoll(d); }
    else if (d.k === 'result') { if (this.resolved) this.applyResult(d); else this.pending = d; }
  }
  // ------------------------------------------------------------ simulation
  startRoll(d) {
    this.phase = 'rolling'; this.rolling = true; this.simT = 0; this.pitT = 0; this.acc = 0; this.resolved = false; this.relT = 0; this.swing = null;
    this.status('');
    const b = this.ballBody = new CANNON.Body({ mass: 7, material: this.mats.mBall, shape: new CANNON.Sphere(BALL_R) });
    b.position.set(d.x, BALL_R + 0.002, -0.3); b.velocity.set(Math.sin(d.ang) * d.speed, 0, -Math.cos(d.ang) * d.speed);
    b.angularVelocity.set(-d.speed / BALL_R, d.spin * 8, 0); b.allowSleep = false; b.linearDamping = 0.01;
    this.ballSpin = d.spin; this.world.addBody(b);
    this.app.audio.play('bowl_release'); this.app.audio.play('golf_swing', { pitch: 0.6, vol: 0.4 });
    this.inGutter = false;
  }
  stepSim() {
    const b = this.ballBody;
    if (b) {
      const z = b.position.z, x = b.position.x;
      if (!this.inGutter && Math.abs(x) > HALF + 0.02 && z > HEAD_Z + 0.4) { this.inGutter = true; this.app.sfxAt('gutter', b.position, { vol: 0.7 }); this.excite = 0; }
      // hook: friction increases past the oil line and the side spin bends the path
      if (!this.inGutter && b.position.y < BALL_R + 0.02 && z > HEAD_Z - 0.2 && b.velocity.z < -0.5) {
        const dry = smooth(-9, -14, z); b.velocity.x += this.ballSpin * 1.6 * dry * STEP;
      }
      if (this.inGutter) b.velocity.x *= 0.9;
    }
    this.world.step(STEP);
  }
  countStanding() {
    return PIN_SPOTS.map(([sx, sz], i) => {
      const b = this.pins[i]; if (!b) return false;
      const up = b.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
      return up.y > 0.88 && b.position.y > COM - 0.05 && Math.abs(b.position.x) < HALF + 0.05 && b.position.z > HEAD_Z - 1.0;
    });
  }
  localSettled() {
    this.resolved = true; this.rolling = false;
    if (this.isHost) { const standing = this.countStanding(); const d = { k: 'result', id: this.rollId, standing }; this.send(d); this.applyResult(d); }
    else if (!this.pending) this.waitT = setTimeout(() => { if (!this.pending && this.phase === 'rolling') this.status('Waiting for host…'); }, 1500);
  }
  applyResult(d) {
    if (this.phase !== 'rolling') return; this.phase = 'show'; clearTimeout(this.waitT); this.status('');
    const before = this.standing.filter(Boolean).length, after = d.standing.filter(Boolean).length, down = before - after;
    const p = this.active, pi = this.turn, rolls = this.rolls[pi];
    rolls.push(down);
    const frameRolls = this.frameRolls(pi, this.frame), last = this.frame === this.frames;
    const strike = this.rollInFrame === 0 && down === 10 || (last && down === 10 && before === 10);
    const spare = !strike && after === 0;
    const mine = p.id === this.myId;
    if (strike) { banner('STRIKE!', true); this.app.audio.play('cheer', { big: true }); this.excite = 1; Object.values(this.avatars)[pi].cheer(); if (mine) { this.app.award(15, 'Strike'); this.app.profile.stats.strikes++; } }
    else if (spare) { banner('Spare!'); this.app.audio.play('cheer'); this.excite = 0.7; this.avatars[p.id].cheer(); if (mine) this.app.award(8, 'Spare'); }
    else if (down === 0) { banner('Gutter…', false, 1000); this.app.audio.play('aww'); this.avatars[p.id].frown(); }
    else { toast(`${down} pin${down > 1 ? 's' : ''}`); this.app.audio.play('clap_crowd', { vol: 0.5, n: down * 2 }); }
    this.standing = d.standing.slice(); this.drawBoard();
    // decide what's next
    let nextPlayer = false, reset = false;
    if (!last) {
      if (strike || this.rollInFrame === 1) nextPlayer = true; else { this.rollInFrame = 1; }
    } else {
      const fr = frameRolls; // already includes this roll
      const n = fr.length, s1 = fr[0], s2 = fr[1];
      const bonus = s1 === 10 || (n >= 2 && s1 + s2 === 10);
      if (n === 3 || (n === 2 && !bonus)) nextPlayer = true;
      else { this.rollInFrame = n; if (after === 0) reset = true; }
    }
    setTimeout(() => {
      if (this.ballBody) { this.world.removeBody(this.ballBody); this.ballBody = null; }
      this.app.audio.play('sweep');
      if (nextPlayer) {
        this.rollInFrame = 0; this.turn++;
        if (this.turn >= this.roster.length) { this.turn = 0; this.frame++; }
        if (this.frame > this.frames) return this.endGame();
        this.resetRack(true);
      } else this.resetRack(reset);
      this.relT = undefined; this.startTurn();
    }, 2200);
  }
  frameRolls(pi, f) { // slice of rolls belonging to frame f
    const r = this.rolls[pi]; let i = 0;
    for (let fr = 1; fr < f; fr++) { if (r[i] === 10) i += 1; else i += 2; }
    return r.slice(i);
  }
  score(pi) { // cumulative scores per frame (null if pending)
    const r = this.rolls[pi], out = []; let i = 0, tot = 0;
    for (let f = 1; f <= this.frames; f++) {
      if (i >= r.length) break;
      if (f === this.frames) { const s = r.slice(i); const need = (s[0] === 10 || s[0] + s[1] === 10) ? 3 : 2; if (s.length < need) { out.push(null); break; } tot += s.reduce((a, b) => a + b, 0); out.push(tot); break; }
      if (r[i] === 10) { if (r[i + 2] === undefined) { out.push(null); i++; continue; } tot += 10 + r[i + 1] + r[i + 2]; out.push(tot); i += 1; }
      else { if (r[i + 1] === undefined) break; if (r[i] + r[i + 1] === 10) { if (r[i + 2] === undefined) { out.push(null); i += 2; continue; } tot += 10 + r[i + 2]; } else tot += r[i] + r[i + 1]; out.push(tot); i += 2; }
    }
    return out;
  }
  total(pi) { const s = this.score(pi).filter(v => v !== null); return s.length ? s[s.length - 1] : 0; }
  marks(pi, f) {
    const fr = this.frameRolls(pi, f), last = f === this.frames; if (!fr.length || (this.frameRolls(pi, f + 1).length && !last && false)) return '';
    const take = last ? fr.slice(0, 3) : (fr[0] === 10 ? [10] : fr.slice(0, 2));
    let prev = 0; return take.map((v, j) => { let m; if (v === 10 && (j === 0 || last && (prev === 10 || (j === 2 && take[0] + take[1] === 10)))) m = 'X'; else if (j > 0 && prev + v === 10 && prev !== 10) m = '/'; else m = v === 0 ? '–' : String(v); prev = (m === 'X' || m === '/') ? 0 : v; if (m === 'X') prev = 10; return m; }).join(' ');
  }
  drawBoard() {
    const t = h('table', { cls: 'score' }), head = h('tr', {}, h('th', {}, 'Player'));
    for (let f = 1; f <= this.frames; f++) head.append(h('th', {}, String(f))); head.append(h('th', {}, 'Total')); t.append(head);
    this.roster.forEach((p, pi) => {
      const sc = this.score(pi), tr = h('tr', { cls: pi === this.turn ? 'active' : '' }, h('td', { cls: 'name' }, p.name));
      for (let f = 1; f <= this.frames; f++) { const played = this.frame > f || (this.frame === f && (pi < this.turn || (pi === this.turn && this.rollInFrame > 0))) || f < this.frame; tr.append(h('td', {}, h('div', { cls: 'mini' }, played || f <= this.frame ? this.marks(pi, f) : ''), h('div', {}, sc[f - 1] ?? ''))); }
      tr.append(h('td', {}, h('b', {}, String(this.total(pi))))); t.append(tr);
    });
    this.board.innerHTML = ''; this.board.append(t);
  }
  endGame() {
    this.phase = 'over'; this.status('Final scores!');
    const res = this.rank(this.roster.map((p, i) => ({ id: p.id, name: p.name, score: this.total(i), detail: this.total(i) + ' pts' })));
    this.finish(res);
  }
  // ------------------------------------------------------------ camera
  updateCamera(dt) {
    const c = this.camera, b = this.ballBody; let pos, look;
    if (this.phase === 'aim' || !b) { pos = new THREE.Vector3(this.aim.x * 0.6 - 0.15, 2.0, 5.4); look = new THREE.Vector3(this.aim.x * 0.3, 0.1, -12); }
    else if (b.position.z > -13 && !this.pitT) { pos = new THREE.Vector3(b.position.x * 0.5, 0.9, b.position.z + 3.2); look = new THREE.Vector3(b.position.x * 0.5, 0.15, b.position.z - 6); }
    else { pos = new THREE.Vector3(0.6, 0.85, -15.4); look = new THREE.Vector3(0, 0.2, -18.6); }
    c.position.lerp(pos, damp(this.phase === 'aim' ? 6 : 4, dt)); this._look = (this._look || look.clone()).lerp(look, damp(5, dt)); c.lookAt(this._look);
  }
}
function smooth(a, b, z) { const t = clamp((a - z) / (a - b), 0, 1); return t * t * (3 - 2 * t); }
function predictX(x, ang, speed, spin) { let vx = Math.sin(ang) * speed, z = -0.3; const vz = Math.cos(ang) * speed, dt = 0.005; while (z > HEAD_Z) { vx += spin * 1.6 * smooth(-9, -14, z) * dt; x += vx * dt; z -= vz * dt; } return x; }
function pinGeometry() {
  const pts = [[0.0, 0], [0.026, 0], [0.04, 0.03], [0.055, 0.08], [0.0605, 0.114], [0.055, 0.17], [0.04, 0.22], [0.024, 0.26], [0.022, 0.28], [0.028, 0.31], [0.032, 0.34], [0.027, 0.365], [0.014, 0.378], [0, PIN_H]].map(([r, y]) => new THREE.Vector2(r, y - COM));
  const g = new THREE.LatheGeometry(pts, 28);
  // red neck stripes via vertex colors
  const col = [], pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) + COM; const red = (y > 0.235 && y < 0.25) || (y > 0.262 && y < 0.277); col.push(...(red ? [0.9, 0.08, 0.15] : [1, 1, 1])); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return g;
}
function ballMat(it) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = it.colors[0]; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 18; i++) { g.strokeStyle = it.colors[1]; g.globalAlpha = 0.5; g.lineWidth = 3 + Math.random() * 6; g.beginPath(); let y = Math.random() * 128; g.moveTo(0, y); for (let x = 0; x <= 256; x += 16) g.lineTo(x, y += Math.sin(x / 20 + i) * 6); g.stroke(); }
  g.globalAlpha = 1; g.fillStyle = '#111'; [[118, 40], [138, 40], [128, 62]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, transmission: it.glass ? 0.6 : 0, transparent: !!it.glass, opacity: it.glass ? 0.85 : 1 });
}
export { pinGeometry, ballMat };
