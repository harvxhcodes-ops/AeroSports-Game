// Golf: seeded 3-hole island course, ball flight with drag/lift/side-spin and wind, slopes, hazards, 3-click swing meter.
import * as THREE from 'three';
import { Sport, clamp, damp, gaussian, lerp } from './sport.js';
import { Sky } from '../sky.js';
import { gloss } from '../avatar.js';
import { item } from '../economy.js';
import { h, banner, toast } from '../ui.js';
import { rng } from '../net.js';

const CLUBS = [
  { id: 'D', name: 'Driver', v: 72, loft: 10.5, spin: 0.62 }, { id: '3W', name: '3 Wood', v: 65, loft: 14, spin: 0.66 },
  { id: '5I', name: '5 Iron', v: 56, loft: 21, spin: 0.72 }, { id: '7I', name: '7 Iron', v: 50, loft: 29, spin: 0.8 },
  { id: '9I', name: '9 Iron', v: 44, loft: 39, spin: 0.9 }, { id: 'PW', name: 'Pitching W.', v: 38, loft: 46, spin: 0.95 },
  { id: 'SW', name: 'Sand Wedge', v: 31, loft: 55, spin: 1.0 }, { id: 'P', name: 'Putter', v: 9, loft: 0, spin: 0 },
];
const KD = 0.0036, KL = 0.0042, G = 9.81, CUP_R = 0.054, BALL_R = 0.0214, DT = 1 / 240;
const SURF = { tee: { e: 0.38, roll: 1.6, color: '#7fe05a' }, fairway: { e: 0.36, roll: 1.7, color: '#6fd84a' }, green: { e: 0.28, roll: 0.62, color: '#8cf06a' }, rough: { e: 0.22, roll: 4.5, color: '#3fae3a' }, sand: { e: 0.06, roll: 9, color: '#f4dc9a' }, water: { e: 0, roll: 0, color: '#2fb5e8' }, oob: { e: 0.2, roll: 6, color: '#e9d8a6' } };
const NAMES = { tee: 'Tee', fairway: 'Fairway', green: 'Green', rough: 'Rough', sand: 'Bunker', water: 'Water', oob: 'Out of bounds' };

// ---------------------------------------------------------------- course generation
function makeHole(seed, n) {
  const r = rng(seed * 7 + n * 131);
  const pars = [3, 4, 4], par = pars[n % 3];
  const D = par === 3 ? 150 + r() * 35 : 280 + r() * 60;
  const bend = (r() - 0.5) * (par === 3 ? 20 : 90);
  const P = s => { const a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, c = s * s; return { x: b * bend + c * bend * 0.35, z: -(b * D * 0.55 + c * D) }; };
  const line = []; for (let i = 0; i <= 60; i++) line.push(P(i / 60));
  const hole = line[60], greenR = 13 + r() * 3, fw = par === 3 ? 0 : 30 + r() * 8;
  const ph = [r() * 6, r() * 6, r() * 6, r() * 6], amp = 2 + r() * 2.5;
  const slope = { x: (r() - 0.5) * 0.05, z: (r() - 0.5) * 0.05 };
  const bunkers = []; for (let i = 0; i < 3 + Math.floor(r() * 3); i++) { const near = i < 2; const s = near ? 0.97 : 0.4 + r() * 0.45, p = P(s); const side = r() < 0.5 ? -1 : 1; bunkers.push({ x: p.x + side * (near ? greenR + 2 : fw / 2 + 2 + r() * 6), z: p.z + (near ? (r() - 0.5) * 10 : 0), rx: 4 + r() * 4, rz: 3 + r() * 5 }); }
  const pondS = par === 3 ? 0.55 : 0.6 + r() * 0.15, pp = P(pondS), pondSide = r() < 0.5 ? -1 : 1;
  const pond = par === 3 ? { x: pp.x + (r() - 0.5) * 10, z: pp.z, r: 14 + r() * 6 } : { x: pp.x + pondSide * (fw / 2 + 10), z: pp.z, r: 10 + r() * 6 };
  const trees = []; for (let i = 0; i < 90; i++) { const s = r(), p = P(s), side = r() < 0.5 ? -1 : 1, off = fw / 2 + 8 + r() * 32; const t = { x: p.x + side * Math.max(off, par === 3 ? 18 + r() * 25 : off), z: p.z + (r() - 0.5) * 20, r: 2 + r() * 1.8, hgt: 6 + r() * 5, kind: r() < 0.5 ? 'palm' : 'round' }; if (Math.hypot(t.x - hole.x, t.z - hole.z) > greenR + 8 && Math.hypot(t.x, t.z) > 14) trees.push(t); }
  const wind = { x: (r() - 0.5) * 10 * (0.3 + r()), z: (r() - 0.5) * 10 * (0.3 + r()) };
  const xmin = Math.min(...line.map(p => p.x)) - 70, xmax = Math.max(...line.map(p => p.x)) + 70, zmin = hole.z - 45, zmax = 30;
  const cupOff = { x: (r() - 0.5) * greenR * 0.9, z: (r() - 0.5) * greenR * 0.9 };
  hole.x += cupOff.x * 0.6; hole.z += cupOff.z * 0.6;
  const C = { n, par, D, line, hole: { x: hole.x, z: hole.z }, greenC: line[60], greenR, fw, bunkers, pond, trees, wind, bounds: { xmin, xmax, zmin, zmax }, slope };
  const tee = { x: 0, z: 0 };
  const distLine = (x, z) => { let m = 1e9; for (const p of line) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const raw = (x, z) => amp * Math.sin(x * 0.021 + ph[0]) * Math.cos(z * 0.017 + ph[1]) + amp * 0.5 * Math.sin(x * 0.05 + z * 0.037 + ph[2]) + 0.4 * Math.sin(x * 0.13 + ph[3]) * Math.sin(z * 0.11);
  const gc = C.greenC, gh = raw(gc.x, gc.z), th = raw(0, 0);
  C.h = (x, z) => {
    let y = raw(x, z);
    const dg = Math.hypot(x - gc.x, z - gc.z), wg = 1 - sm(greenR, greenR + 10, dg);
    y = lerp(y, gh + slope.x * (x - gc.x) + slope.z * (z - gc.z) + 0.2 * Math.sin((x - gc.x) * 0.3) * Math.sin((z - gc.z) * 0.25) * 0.4, wg);
    const dt = Math.hypot(x, z); y = lerp(y, th + 0.3, 1 - sm(5, 12, dt));
    for (const b of bunkers) { const d = Math.hypot((x - b.x) / b.rx, (z - b.z) / b.rz); if (d < 1.4) y -= 0.7 * (1 - sm(0.6, 1.4, d)); }
    const dp = Math.hypot(x - pond.x, z - pond.z); if (dp < pond.r + 6) y = lerp(y, C.waterY - 1.5, 1 - sm(pond.r - 2, pond.r + 6, dp));
    // island falloff beyond bounds
    const ox = Math.max(0, xmin - x, x - xmax), oz = Math.max(0, zmin - z, z - zmax); y -= Math.min(30, (ox + oz) * 0.35);
    return y;
  };
  C.waterY = raw(pond.x, pond.z) - 0.4;
  C.type = (x, z) => {
    const b = C.bounds; if (x < b.xmin || x > b.xmax || z < b.zmin || z > b.zmax) return 'oob';
    if (Math.hypot(x - pond.x, z - pond.z) < pond.r) return 'water';
    for (const k of bunkers) if (Math.hypot((x - k.x) / k.rx, (z - k.z) / k.rz) < 1) return 'sand';
    if (Math.hypot(x - gc.x, z - gc.z) < greenR) return 'green';
    if (Math.abs(x) < 3.5 && z < 3 && z > -6) return 'tee';
    if (fw && distLine(x, z) < fw / 2 && z < -15) return 'fairway';
    if (!fw && Math.hypot(x, z) < 12) return 'tee';
    return 'rough';
  };
  C.normal = (x, z) => { const e = 0.15; const hx = (C.h(x + e, z) - C.h(x - e, z)) / (2 * e), hz = (C.h(x, z + e) - C.h(x, z - e)) / (2 * e); const n = { x: -hx, y: 1, z: -hz }; const l = Math.hypot(n.x, n.y, n.z); return { x: n.x / l, y: n.y / l, z: n.z / l }; };
  C.tee = tee;
  return C;
}

// ---------------------------------------------------------------- ball simulation (deterministic, no THREE dependency)
// state: {p:{x,y,z}, v:{x,y,z}, b: backspin, s: sidespin, air:bool, done, result}
export function shotState(C, from, club, power, acc, aim, spinAdj, lie) {
  const cl = CLUBS[club], putt = cl.id === 'P';
  let pw = power; if (!putt) { if (lie === 'rough') pw *= 0.85; if (lie === 'sand') pw *= cl.id === 'SW' ? 0.85 : 0.6; }
  const over = Math.max(0, power - 1);
  const yaw = aim + acc * (putt ? 0.035 : 0.07) * (1 + over * 4);
  const speed = cl.v * pw;
  const loft = (cl.loft + (putt ? 0 : spinAdj * 4)) * Math.PI / 180;
  const v = { x: Math.sin(yaw) * Math.cos(loft) * speed, y: Math.sin(loft) * speed, z: -Math.cos(yaw) * Math.cos(loft) * speed };
  return { p: { ...from }, v, b: putt ? 0 : cl.spin * (1 + spinAdj * 0.4), s: putt ? 0 : acc * (1.3 + over * 3) * 0.5, air: !putt, done: false, t: 0, start: { ...from }, events: [] };
}
export function simStep(C, st) {
  const p = st.p, v = st.v; st.t += DT;
  if (st.air) {
    const vr = { x: v.x - C.wind.x * 0.5, y: v.y, z: v.z - C.wind.z * 0.5 }, s = Math.hypot(vr.x, vr.y, vr.z) || 1e-6;
    const side = { x: -vr.z, y: 0, z: vr.x }, sl = Math.hypot(side.x, side.z) || 1; side.x /= sl; side.z /= sl;
    const ld = { x: side.y * vr.z - side.z * vr.y, y: side.z * vr.x - side.x * vr.z, z: side.x * vr.y - side.y * vr.x }, ll = Math.hypot(ld.x, ld.y, ld.z) || 1;
    v.x += (-KD * s * vr.x + KL * st.b * s * s * ld.x / ll + KL * st.s * s * s * side.x * 0.6) * DT;
    v.y += (-G - KD * s * vr.y + KL * st.b * s * s * ld.y / ll) * DT;
    v.z += (-KD * s * vr.z + KL * st.b * s * s * ld.z / ll + KL * st.s * s * s * side.z * 0.6) * DT;
    st.b *= Math.exp(-DT * 0.15); st.s *= Math.exp(-DT * 0.15);
    p.x += v.x * DT; p.y += v.y * DT; p.z += v.z * DT;
    // trees: canopy slows & deflects, trunk bounces
    for (const t of C.trees) {
      const dx = p.x - t.x, dz = p.z - t.z, d2 = dx * dx + dz * dz; if (d2 > 36) continue;
      const gy = C.h(t.x, t.z);
      if (p.y < gy + t.hgt * 0.75 && d2 < 0.12) { const d = Math.sqrt(d2) || 1; const vn = (v.x * dx + v.z * dz) / d; if (vn < 0) { v.x -= 1.6 * vn * dx / d; v.z -= 1.6 * vn * dz / d; v.x *= 0.6; v.z *= 0.6; st.events.push(['tree', { ...p }]); } }
      const cy = gy + t.hgt, dc = Math.hypot(dx, p.y - cy, dz);
      if (dc < t.r && !st.inTree) { st.inTree = true; const k = 0.35; v.x = v.x * k + Math.sin(t.x * 13 + p.z) * 2; v.z = v.z * k + Math.cos(t.z * 7 + p.x) * 2; v.y = Math.min(v.y, 0) * k; st.events.push(['tree', { ...p }]); }
      else if (dc > t.r + 0.5 && st.inTree) st.inTree = false;
    }
    const gy = C.h(p.x, p.z);
    if (p.y <= gy) {
      const ty = C.type(p.x, p.z);
      if (ty === 'water') return finish(st, 'water', p);
      if (ty === 'oob') return finish(st, 'oob', p);
      const n = C.normal(p.x, p.z), vn = v.x * n.x + v.y * n.y + v.z * n.z;
      p.y = gy;
      // ball dunks straight into the cup
      if (Math.hypot(p.x - C.hole.x, p.z - C.hole.z) < CUP_R + 0.02 && Math.hypot(v.x, v.y, v.z) < 9) return finish(st, 'holed', p);
      const sf = SURF[ty], e = sf.e;
      if (-vn > 2.2 && ty !== 'sand') {
        const fr = ty === 'green' ? clamp(0.25 + st.b * 0.35, 0, 0.75) : ty === 'rough' ? 0.5 : 0.25;
        v.x = (v.x - vn * n.x) * (1 - fr) - vn * n.x * e; v.y = (v.y - vn * n.y) * (1 - fr) - vn * n.y * e; v.z = (v.z - vn * n.z) * (1 - fr) - vn * n.z * e;
        st.b *= 0.5; st.events.push([ty === 'green' ? 'thud_green' : 'thud', { ...p }, -vn]);
      } else {
        v.x -= vn * n.x; v.y -= vn * n.y; v.z -= vn * n.z; st.air = false; st.events.push([ty === 'sand' ? 'sand' : 'land', { ...p }, -vn]);
        if (ty === 'sand') { v.x *= 0.15; v.z *= 0.15; }
      }
    }
  } else {
    // rolling on the surface
    const ty = C.type(p.x, p.z);
    if (ty === 'water') return finish(st, 'water', p);
    if (ty === 'oob') return finish(st, 'oob', p);
    const n = C.normal(p.x, p.z), sf = SURF[ty];
    const gt = { x: -G * n.y * n.x * -1 * -1, y: 0, z: 0 };
    // tangential gravity = g - (g·n)n with g=(0,-G,0)
    gt.x = -(-G * n.y) * n.x; gt.y = -G - (-G * n.y) * n.y; gt.z = -(-G * n.y) * n.z;
    const sp = Math.hypot(v.x, v.y, v.z), gmag = Math.hypot(gt.x, gt.z);
    if (sp < 0.04 && gmag < sf.roll * 0.9) return finish(st, 'rest', p);
    v.x += gt.x * DT; v.z += gt.z * DT;
    const f = sf.roll * DT; if (sp > 1e-6) { const k = Math.max(0, sp - f) / sp; v.x *= k; v.z *= k; }
    p.x += v.x * DT; p.z += v.z * DT; p.y = C.h(p.x, p.z); v.y = 0;
    // cup capture / lip-out
    const dx = p.x - C.hole.x, dz = p.z - C.hole.z, dh = Math.hypot(dx, dz);
    if (dh < CUP_R) {
      const spd = Math.hypot(v.x, v.z);
      if (spd < 1.25) return finish(st, 'holed', p);
      if (!st.lipped) { st.lipped = true; const nx = dx / (dh || 1), nz = dz / (dh || 1), dot = v.x * nx + v.z * nz; v.x = (v.x - 1.6 * dot * nx) * 0.55; v.z = (v.z - 1.6 * dot * nz) * 0.55; st.events.push(['lip', { ...p }]); }
    } else if (dh > CUP_R * 3) st.lipped = false;
    if (st.t > 40) return finish(st, 'rest', p);
  }
  if (st.t > 45) return finish(st, 'rest', p);
  return st;
}
function finish(st, result, p) { st.done = true; st.result = result; st.p = { x: p.x, y: p.y, z: p.z }; return st; }
export function simulate(C, st, max = 1e5) { let n = 0; while (!st.done && n++ < max) simStep(C, st); return st; }

// ---------------------------------------------------------------- sport
export default class Golf extends Sport {
  constructor(app, cfg) {
    super(app, cfg, 'golf');
    this.holes = [0, 1, 2]; this.holeIdx = 0; this.shotId = 0;
    this.cards = this.roster.map(() => []);   // strokes per hole
    this.sky = new Sky(this.scene, { time: 0.33, cycle: 420, clouds: 0.45, cloudSpeed: 0.008, shadowSize: 60, fogNear: 200, fogFar: 900, ground: '#4a8a3a' });
    this.ocean = new THREE.Mesh(new THREE.CircleGeometry(2000, 64), new THREE.MeshPhysicalMaterial({ color: 0x1aa6d6, roughness: 0.06, clearcoat: 1 }));
    this.ocean.rotation.x = -Math.PI / 2; this.scene.add(this.ocean);
    this.roster.forEach(p => { const a = this.makeAvatar(p); a.hold(clubMesh(p.look.club)); });
    this.ballMeshes = {}; this.roster.forEach(p => { const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 2.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(p.look.color), emissiveIntensity: 0.15, roughness: 0.3 })); m.castShadow = true; this.scene.add(m); this.ballMeshes[p.id] = m; });
    this.trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })); this.scene.add(this.trail);
    this.aimLine = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.2, 32), new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthTest: false })); this.aimLine.rotation.x = -Math.PI / 2; this.aimLine.renderOrder = 5; this.scene.add(this.aimLine);
    this.aimDots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, depthTest: false })); this.aimDots.renderOrder = 5; this.scene.add(this.aimDots);
  }
  enter() {
    this.app.playMusic('golf');
    this.baseHUD('');
    this.card = h('div', { cls: 'scorebox' }); this.L.append(this.card);
    this.info = h('div', { cls: 'chip', style: { position: 'fixed', top: '14px', left: '50%', transform: 'translateX(-50%)', fontSize: '15px' } }); this.L.append(this.info);
    this.windEl = h('div', { cls: 'chip', style: { position: 'fixed', right: '16px', top: '60px', flexDirection: 'column', gap: '2px' } }); this.L.append(this.windEl);
    this.nature = this.app.audio.loop('nature'); this.windSnd = this.app.audio.loop('wind'); this.rollSnd = this.app.audio.loop('roll_small');
    this.startHole();
  }
  cleanup() { this.terrain?.geometry.dispose(); }
  // ---------------------------------------------------- hole setup
  startHole() {
    const C = this.C = makeHole(this.seed, this.holes[this.holeIdx]);
    if (this.holeGroup) this.scene.remove(this.holeGroup);
    const g = this.holeGroup = new THREE.Group(); this.scene.add(g);
    this.buildTerrain(C, g);
    this.ocean.position.y = Math.min(C.waterY, C.h(0, 0)) - 8;
    this.balls = this.roster.map(() => ({ x: 0.3, y: C.h(0, 0), z: 0.6, holed: false, strokes: 0, lie: 'tee' }));
    this.balls.forEach((b, i) => { b.x = (i - (this.roster.length - 1) / 2) * 0.6; b.y = C.h(b.x, b.z); });
    this.teeOrder = this.holeIdx === 0 ? this.roster.map((_, i) => i) : this.roster.map((_, i) => i).sort((a, b) => (this.cards[a][this.holeIdx - 1] - this.cards[b][this.holeIdx - 1]) || a - b);
    this.teed = new Set();
    banner(`Hole ${this.holeIdx + 1} · Par ${C.par}`, false, 1800);
    this.drawCard(); this.nextTurn();
  }
  buildTerrain(C, g) {
    const b = C.bounds, W = b.xmax - b.xmin + 120, L = b.zmax - b.zmin + 120, seg = 1.6;
    const geo = new THREE.PlaneGeometry(W, L, Math.ceil(W / seg), Math.ceil(L / seg)); geo.rotateX(-Math.PI / 2);
    geo.translate((b.xmin + b.xmax) / 2, 0, (b.zmin + b.zmax) / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, C.h(x, z));
      const ty = C.type(x, z); c.set(SURF[ty].color);
      if (ty === 'fairway' || ty === 'green') { const stripe = Math.floor((z + x * 0.2) / (ty === 'green' ? 1.5 : 6)) % 2; c.offsetHSL(0, 0, stripe ? 0.035 : -0.02); }
      if (ty === 'rough') c.offsetHSL(0, 0, Math.sin(x * 0.7) * Math.cos(z * 0.6) * 0.03);
      if (ty === 'oob') { const y = pos.getY(i); c.set(y < C.h(0, 0) - 6 ? '#f2e2b0' : '#4fa63a'); }
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    this.terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })); this.terrain.receiveShadow = true; g.add(this.terrain);
    // water
    const water = new THREE.Mesh(new THREE.CircleGeometry(C.pond.r + 1, 48), new THREE.MeshPhysicalMaterial({ color: 0x2fc0f0, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.88 }));
    water.rotation.x = -Math.PI / 2; water.position.set(C.pond.x, C.waterY, C.pond.z); g.add(water);
    // trees (instanced trunks + canopies)
    const trunkG = new THREE.CylinderGeometry(0.25, 0.4, 1, 8), canG = new THREE.SphereGeometry(1, 14, 10), leafG = new THREE.SphereGeometry(1, 10, 6);
    const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x9a6a3a }), C.trees.length);
    const cans = new THREE.InstancedMesh(canG, gloss('#3fbf4a', { rough: 0.6, cc: 0.4 }), C.trees.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    C.trees.forEach((t, i) => { const y = C.h(t.x, t.z); m.compose(new THREE.Vector3(t.x, y + t.hgt / 2, t.z), q, s.set(1, t.hgt, 1)); trunks.setMatrixAt(i, m); const sq = t.kind === 'palm' ? 0.45 : 1; m.compose(new THREE.Vector3(t.x, y + t.hgt, t.z), q, s.set(t.r, t.r * sq, t.r)); cans.setMatrixAt(i, m); cans.setColorAt(i, new THREE.Color().setHSL(0.3 + Math.sin(i) * 0.04, 0.6, 0.38 + Math.cos(i * 3) * 0.06)); });
    trunks.castShadow = cans.castShadow = true; g.add(trunks, cans);
    // flag & cup
    const hy = C.h(C.hole.x, C.hole.z);
    const cup = new THREE.Mesh(new THREE.CircleGeometry(CUP_R * 1.4, 24), new THREE.MeshBasicMaterial({ color: 0x111111 })); cup.rotation.x = -Math.PI / 2; cup.position.set(C.hole.x, hy + 0.01, C.hole.z); g.add(cup);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 8), gloss('#ffffff')); pole.position.set(C.hole.x, hy + 1.2, C.hole.z); pole.castShadow = true; g.add(pole);
    const flagGeo = new THREE.PlaneGeometry(0.9, 0.55, 10, 4); flagGeo.translate(0.45, 0, 0);
    this.flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: 0xff2d7a, side: THREE.DoubleSide })); this.flag.position.set(C.hole.x, hy + 2.1, C.hole.z); g.add(this.flag); this.flagBase = flagGeo.attributes.position.array.slice();
    this.flagPole = pole;
    // tee markers & lamps
    for (const sx of [-2.5, 2.5]) { const tm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), gloss('#1fa8ff')); tm.position.set(sx, C.h(sx, 0) + 0.15, 0); g.add(tm); }
    this.lamps = [];
    for (let i = 0; i < 6; i++) { const p = C.line[i * 12]; const x = p.x + (i % 2 ? 1 : -1) * (Math.max(C.fw, 20) / 2 + 4), z = p.z; const l = new THREE.PointLight(0xffe0a0, 0, 40, 1.4); l.position.set(x, C.h(x, z) + 6, z); g.add(l); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe0a0, emissiveIntensity: 0 })); bulb.position.copy(l.position); g.add(bulb); const pole2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6, 8), gloss('#fff')); pole2.position.set(x, C.h(x, z) + 3, z); g.add(pole2); this.lamps.push({ l, bulb }); }
    // slope arrows (shown when on the green)
    const arrows = new THREE.Group(); const ag = new THREE.ConeGeometry(0.08, 0.3, 6); ag.rotateX(Math.PI / 2); const am = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    for (let x = -C.greenR; x <= C.greenR; x += 1.6) for (let z = -C.greenR; z <= C.greenR; z += 1.6) {
      const px = C.greenC.x + x, pz = C.greenC.z + z; if (C.type(px, pz) !== 'green') continue;
      const n = C.normal(px, pz), sl = Math.hypot(n.x, n.z); if (sl < 0.004) continue;
      const a = new THREE.Mesh(ag, am); a.position.set(px, C.h(px, pz) + 0.04, pz); a.lookAt(px + n.x, a.position.y, pz + n.z); a.scale.setScalar(0.6 + Math.min(2, sl * 40)); arrows.add(a);
    }
    arrows.visible = false; g.add(arrows); this.slopeArrows = arrows;
  }
  // ---------------------------------------------------- turn order
  nextTurn() {
    const C = this.C;
    const remaining = this.balls.map((b, i) => i).filter(i => !this.balls[i].holed);
    if (!remaining.length) return this.endHole();
    let pi;
    const notTeed = this.teeOrder.filter(i => !this.teed.has(i) && !this.balls[i].holed);
    if (notTeed.length) pi = notTeed[0];
    else pi = remaining.sort((a, b) => dist(this.balls[b], C.hole) - dist(this.balls[a], C.hole) || a - b)[0];
    this.turn = pi; this.phase = 'aim'; this.flight = null; this.pending = null;
    const b = this.balls[pi], p = this.roster[pi];
    b.lie = C.type(b.x, b.z);
    const d = dist(b, C.hole);
    this.aim = Math.atan2(C.hole.x - b.x, -(C.hole.z - b.z));
    this.club = this.autoClub(d, b.lie); this.spin = 0;
    this.meter = null;
    const mine = this.controls(p.id) && !this.isBot(p.id);
    this.status(mine ? '' : `${p.name} is up · ${Math.round(d)} m`);
    this.hint(mine ? '<kbd>A</kbd>/<kbd>D</kbd> aim · <kbd>W</kbd>/<kbd>S</kbd> club · <kbd>Q</kbd>/<kbd>E</kbd> spin · <kbd>V</kbd> flyover · <b>Click / Space 3×</b>: start → power → accuracy' : 'Watching…');
    this.slopeArrows.visible = b.lie === 'green' || d < C.greenR + 2;
    this.drawCard();
    // place avatars
    this.roster.forEach((pl, i) => { const a = this.avatars[pl.id]; a.group.visible = true; if (i !== pi) { const off = new THREE.Vector3(-3 - (i % 3), 0, 2 + Math.floor(i / 3)).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.aim); a.group.position.set(b.x + off.x, 0, b.z + off.z); a.group.position.y = C.h(a.group.position.x, a.group.position.z); a.group.rotation.y = -this.aim + Math.PI; } });
    if (this.isBot(p.id) && this.isHost) setTimeout(() => this.botShot(), 1300 + this.rand() * 900);
  }
  autoClub(d, lie) {
    if (lie === 'green' || d < 18) return 7;
    const carry = [224, 210, 189, 170, 139, 107, 69];
    for (let i = carry.length - 1; i >= 0; i--) if (carry[i] >= d * 0.92) return lie === 'sand' && i < 6 && d < 60 ? 6 : i;
    return 0;
  }
  // ---------------------------------------------------- update
  update(dt) {
    this.t += dt; const C = this.C, inp = this.app.input;
    this.sky.update(dt);
    const night = 1 - this.sky.daylight; this.lamps.forEach(l => { l.l.intensity = night * 120; l.bulb.material.emissiveIntensity = night * 3; });
    Object.values(this.ballMeshes).forEach(m => m.material.emissiveIntensity = 0.15 + night * 1.2);
    this.nature.set(this.sky.daylight, 0.8); this.windSnd.set(Math.min(1, Math.hypot(C.wind.x, C.wind.z) / 7) * 0.8 + 0.2);
    const p = this.roster[this.turn], b = this.balls[this.turn];
    const mine = this.phase === 'aim' && this.controls(p.id) && !this.isBot(p.id);
    if (mine) this.handleInput(dt, inp);
    if (inp.hit('KeyV')) this.flyover = !this.flyover;
    // simulate flight in real time (fixed steps, deterministic)
    if (this.flight && !this.flight.done) {
      const ff = inp.key('KeyF') ? 4 : 1; let n = Math.round(dt / DT * ff);
      while (n-- > 0 && !this.flight.done) { simStep(C, this.flight); this.trailPts.push(new THREE.Vector3(this.flight.p.x, this.flight.p.y + 0.05, this.flight.p.z)); }
      if (this.trailPts.length > 600) this.trailPts.splice(0, this.trailPts.length - 600);
      this.trail.geometry.setFromPoints(this.trailPts);
      for (const e of this.flight.events.splice(0)) this.fx(e);
      const sp = this.flight.air ? 0 : Math.hypot(this.flight.v.x, this.flight.v.z); this.rollSnd.set(sp, this.flight.p && C.type(this.flight.p.x, this.flight.p.z) === 'green' ? 1 : 0.7);
      if (this.flight.done) this.localDone();
    } else this.rollSnd.set(0);
    if (this.resolved && this.pending) { const d = this.pending; this.pending = null; this.applyRest(d); }
    // meshes
    this.roster.forEach((pl, i) => {
      const bb = this.balls[i], m = this.ballMeshes[pl.id];
      if (this.flight && i === this.turn) m.position.set(this.flight.p.x, this.flight.p.y + BALL_R, this.flight.p.z);
      else m.position.set(bb.x, bb.y + BALL_R, bb.z);
      m.visible = !bb.holed || (this.flight && i === this.turn);
      this.avatars[pl.id].update(dt, 0);
    });
    // active avatar beside ball, swinging
    const av = this.avatars[p.id];
    if (this.phase === 'aim' || this.swingT !== undefined) {
      const side = new THREE.Vector3(Math.cos(this.aim), 0, Math.sin(this.aim)); // to the left of the aim line
      av.group.position.set(b.x - side.x * 0.7, C.h(b.x - side.x * 0.7, b.z - side.z * 0.7), b.z - side.z * 0.7); av.group.rotation.y = -this.aim - Math.PI / 2;
      av.posing = true; const k = this.swingT !== undefined ? swingPose(this.swingT) : (this.meter ? -Math.min(1, this.meter.power ?? this.meter.pos) : 0);
      av.handR.position.set(0.25, 0.75 - Math.abs(k) * 0.1, 0.25); av.handL.position.set(0.15, 0.75, 0.3);
      av.held.rotation.set(0, 0, 0); av.held.rotation.z = k * 2.2; av.held.rotation.x = 0;
      if (this.swingT !== undefined) { this.swingT += dt; if (this.swingT > 1.4) { this.swingT = undefined; av.posing = false; } }
    }
    // aim helpers
    this.aimLine.visible = this.aimDots.visible = mine && !this.flight;
    if (mine && !this.flight) this.drawAim();
    this.waveFlag(dt);
    this.updateHud();
    this.updateCamera(dt);
  }
  handleInput(dt, inp) {
    const fine = inp.key('ShiftLeft') ? 0.25 : 1;
    if (!this.meter) {
      if (inp.key('KeyA', 'ArrowLeft')) this.aim -= dt * 0.6 * fine; if (inp.key('KeyD', 'ArrowRight')) this.aim += dt * 0.6 * fine;
      if (inp.hit('KeyW', 'ArrowUp')) this.club = Math.max(0, this.club - 1); if (inp.hit('KeyS', 'ArrowDown')) this.club = Math.min(7, this.club + 1);
      if (inp.hit('KeyQ')) this.spin = clamp(this.spin - 0.5, -1, 1); if (inp.hit('KeyE')) this.spin = clamp(this.spin + 0.5, -1, 1);
    }
    const click = inp.m.clicked || inp.hit('Space');
    const putt = this.club === 7, speed = putt ? 0.55 : 0.95;
    if (!this.meter) { if (click && !this.blockClick) { this.meter = { stage: 1, pos: 0, dir: 1 }; this.app.audio.play('ui_click'); this.buildMeter(); } return; }
    const m = this.meter;
    if (m.stage === 1) { m.pos += dt * speed; if (click) { m.power = Math.min(m.pos, 1.1); m.stage = 2; this.app.audio.play('golf_swing', { vol: 0.5 }); } else if (m.pos >= 1.1) { m.power = 1.1; m.stage = 2; } }
    else if (m.stage === 2) { m.pos -= dt * speed * 1.25; if (click || m.pos <= -0.15) { const acc = clamp(m.pos / 0.15, -1, 1) * (m.pos <= -0.15 && !click ? 1 : 1); m.stage = 3; this.takeShot(m.power, -acc * (Math.abs(m.pos) < 0.012 ? 0 : 1)); } }
    this.renderMeter();
  }
  buildMeter() { this.meterEl?.remove(); this.meterEl = h('div', { cls: 'meter' }, h('div', { cls: 'zone', style: { left: `${(0.15 / 1.25 - 0.012 / 1.25) * 100}%`, width: `${0.024 / 1.25 * 100}%` } }), h('div', { cls: 'fill' }), h('div', { cls: 'mark' }), h('div', { cls: 'mark', style: { background: '#ff2d55', left: `${(1.15 / 1.25) * 100}%` } })); this.L.append(this.meterEl); }
  renderMeter() {
    if (!this.meterEl) return; const m = this.meter, toPct = v => ((v + 0.15) / 1.25 * 100);
    const fill = this.meterEl.querySelector('.fill'), mark = this.meterEl.querySelectorAll('.mark')[0];
    fill.style.left = toPct(0) + '%'; fill.style.width = Math.max(0, toPct(m.stage === 1 ? m.pos : m.power) - toPct(0)) + '%';
    mark.style.left = toPct(m.pos) + '%';
    if (m.stage === 3) setTimeout(() => { this.meterEl?.remove(); this.meterEl = null; }, 500);
  }
  takeShot(power, acc) {
    const b = this.balls[this.turn];
    const d = { k: 'shot', id: ++this.shotId, pi: this.turn, club: this.club, power: +power.toFixed(4), acc: +clamp(acc, -1, 1).toFixed(4), aim: +this.aim.toFixed(5), spin: this.spin, from: { x: b.x, y: b.y, z: b.z } };
    this.send(d); this.startShot(d);
  }
  botShot() {
    if (this.phase !== 'aim' || !this.isBot(this.roster[this.turn].id)) return;
    const C = this.C, b = this.balls[this.turn], sk = this.botSkill(this.roster[this.turn].id), r = this.rand;
    const d = dist(b, C.hole); const putt = this.club === 7;
    // search aim & power using the real simulator
    const target = putt ? C.hole : (d > 230 ? lineTarget(C, b) : C.hole);
    let best = null;
    const baseAim = Math.atan2(target.x - b.x, -(target.z - b.z));
    const tries = putt ? [-0.08, -0.05, -0.03, -0.015, 0, 0.015, 0.03, 0.05, 0.08] : [-0.06, -0.03, 0, 0.03, 0.06];
    for (const da of tries) {
      let lo = 0.05, hi = 1.0, st;
      for (let k = 0; k < (putt ? 14 : 10); k++) {
        const mid = (lo + hi) / 2; st = simulate(C, shotState(C, { ...b }, this.club, mid, 0, baseAim + da, 0, b.lie));
        if (st.result === 'holed') { lo = hi = mid; break; }
        const along = ((st.p.x - b.x) * (target.x - b.x) + (st.p.z - b.z) * (target.z - b.z)) / (dist(b, target) || 1);
        if (along < dist(b, target) + (putt ? 0.3 : 0)) lo = mid; else hi = mid;
      }
      const pw = (lo + hi) / 2; st = simulate(C, shotState(C, { ...b }, this.club, pw, 0, baseAim + da, 0, b.lie));
      let score = dist(st.p, C.hole); if (st.result === 'water' || st.result === 'oob') score += 200; if (st.result === 'holed') score = -1; if (C.type(st.p.x, st.p.z) === 'sand') score += 25;
      if (!best || score < best.score) best = { score, pw, aim: baseAim + da };
    }
    const err = 1 - sk;
    const power = clamp(best.pw * (1 + gaussian(r) * err * (putt ? 0.1 : 0.05)), 0.05, 1.08);
    const acc = clamp(gaussian(r) * err * (putt ? 0.5 : 0.6), -1, 1);
    this.aim = best.aim; this.takeShot(power, acc);
  }
  onGame(from, d) {
    if (d.k === 'shot' && this.phase === 'aim' && d.pi === this.turn) { this.shotId = d.id; this.startShot(d); }
    else if (d.k === 'rest') { if (this.resolved) this.applyRest(d); else this.pending = d; }
  }
  startShot(d) {
    const C = this.C, b = this.balls[d.pi];
    this.phase = 'flight'; this.resolved = false; this.aim = d.aim; this.club = d.club;
    this.flight = shotState(C, d.from, d.club, d.power, d.acc, d.aim, d.spin, C.type(d.from.x, d.from.z));
    this.trailPts = []; this.swingT = 0.35; this.teed.add(d.pi);
    const putt = d.club === 7, cl = CLUBS[d.club];
    this.app.audio.play(putt ? 'golf_putt' : 'golf_hit', { pitch: putt ? 1 : (d.club <= 1 ? 0.95 : 1.15), vol: putt ? 0.5 + d.power * 0.5 : 1 });
    if (!putt && C.type(d.from.x, d.from.z) === 'sand') this.app.audio.play('sand');
    if (!putt) { const q = Math.abs(d.acc) < 0.08 ? 'Perfect!' : d.acc > 0.5 ? 'Hooked!' : d.acc < -0.5 ? 'Sliced!' : null; if (q && this.roster[d.pi].id === this.myId) toast(q); }
    this.status(''); this.meterEl?.remove(); this.meterEl = null;
  }
  fx([kind, p, v]) {
    const pos = new THREE.Vector3(p.x, p.y, p.z);
    if (kind === 'tree') this.app.sfxAt('tree', pos, { ref: 15 });
    else if (kind === 'thud' || kind === 'land') this.app.sfxAt('thud_grass', pos, { vol: Math.min(1, (v || 3) / 10), ref: 20 });
    else if (kind === 'thud_green') this.app.sfxAt('thud_grass', pos, { pitch: 1.3, vol: 0.6, ref: 20 });
    else if (kind === 'sand') this.app.sfxAt('sand', pos, { vol: 0.7, ref: 20 });
    else if (kind === 'lip') { this.app.audio.play('golf_cup', { vol: 0.4 }); this.app.audio.play('aww', { vol: 0.5 }); toast('Lipped out!'); }
  }
  localDone() {
    this.resolved = true;
    if (this.isHost) { const f = this.flight; const d = { k: 'rest', id: this.shotId, pi: this.turn, p: f.p, result: f.result, start: f.start }; this.send(d); this.applyRest(d); }
  }
  applyRest(d) {
    if (this.phase !== 'flight') return; this.phase = 'rest';
    const C = this.C, b = this.balls[d.pi], p = this.roster[d.pi], mine = p.id === this.myId;
    b.strokes++;
    if (d.result === 'water' || d.result === 'oob') {
      b.strokes++; // penalty stroke, replay from where the shot was played
      Object.assign(b, { x: d.start.x, y: d.start.y, z: d.start.z });
      if (d.result === 'water') { this.app.sfxAt('splash', new THREE.Vector3(d.p.x, d.p.y, d.p.z), { ref: 30 }); banner('Splash! +1', false, 1300); } else banner('Out of bounds +1', false, 1300);
      this.avatars[p.id].frown();
    } else if (d.result === 'holed') {
      b.holed = true; Object.assign(b, { x: C.hole.x, y: C.h(C.hole.x, C.hole.z), z: C.hole.z });
      this.app.audio.play('golf_cup'); const diff = b.strokes - C.par;
      const nm = b.strokes === 1 ? 'HOLE IN ONE!' : { '-3': 'Albatross!', '-2': 'Eagle!', '-1': 'Birdie!', '0': 'Par', '1': 'Bogey', '2': 'Double Bogey' }[diff] || `+${diff}`;
      banner(nm, diff < 0, 2000); this.app.audio.play(diff <= 0 ? 'cheer' : 'clap_crowd', { big: diff < -1 });
      if (diff <= 0) this.avatars[p.id].cheer(); else this.avatars[p.id].frown();
      if (mine) { if (b.strokes === 1) this.app.award(300, 'Hole in one'); else if (diff <= -1) { this.app.award(40 * -diff, nm.replace('!', '')); this.app.profile.stats.birdies++; } else if (diff === 0) this.app.award(10, 'Par'); }
    } else {
      Object.assign(b, { x: d.p.x, y: d.p.y, z: d.p.z });
      const ty = C.type(b.x, b.z); if (mine || this.isBot(p.id)) toast(`${NAMES[ty]} · ${Math.round(dist(b, C.hole))} m to pin`);
    }
    if (!b.holed && b.strokes >= C.par + 4) { b.holed = true; b.strokes = C.par + 4; toast(`${p.name} picks up`); }
    this.flight = null;
    setTimeout(() => { this.trail.geometry.setFromPoints([]); this.nextTurn(); }, 2200);
  }
  endHole() {
    this.balls.forEach((b, i) => this.cards[i][this.holeIdx] = b.strokes);
    this.drawCard();
    this.holeIdx++;
    if (this.holeIdx >= this.holes.length) {
      const par = this.cards[0].length ? this.holes.reduce((a, n, i) => a + makeHole(this.seed, n).par, 0) : 0;
      const res = this.rank(this.roster.map((p, i) => { const t = this.cards[i].reduce((a, b) => a + b, 0); return { id: p.id, name: p.name, score: -t, detail: `${t} (${t - par >= 0 ? '+' : ''}${t - par})` }; }));
      this.status('Round complete!'); this.finish(res); return;
    }
    setTimeout(() => this.startHole(), 2500);
  }
  // ---------------------------------------------------- HUD & visuals
  drawCard() {
    const t = h('table', { cls: 'score' }), hr = h('tr', {}, h('th', {}, 'Player'));
    this.holes.forEach((n, i) => hr.append(h('th', {}, `${i + 1}${i === this.holeIdx ? '•' : ''}`))); hr.append(h('th', {}, 'Tot')); t.append(hr);
    this.roster.forEach((p, i) => { const tr = h('tr', { cls: i === this.turn ? 'active' : '' }, h('td', { cls: 'name' }, p.name)); let tot = 0; this.holes.forEach((n, k) => { const v = k === this.holeIdx && this.balls ? this.balls[i].strokes : this.cards[i][k]; if (v) tot += v; tr.append(h('td', {}, v ? String(v) : '')); }); tr.append(h('td', {}, h('b', {}, String(tot)))); t.append(tr); });
    this.card.innerHTML = ''; this.card.append(t);
  }
  updateHud() {
    const C = this.C, b = this.balls[this.turn], cl = CLUBS[this.club];
    this.info.textContent = `Hole ${this.holeIdx + 1} · Par ${C.par} · ${this.roster[this.turn].name} · ${cl.name} · ${Math.round(dist(b, C.hole))} m · Lie: ${NAMES[b.lie] || ''}${this.spin ? (this.spin > 0 ? ' · Backspin' : ' · Topspin') : ''}`;
    const ws = Math.hypot(C.wind.x, C.wind.z), wa = Math.atan2(C.wind.x, -C.wind.z) - this.camYaw();
    this.windEl.innerHTML = `<div style="font-size:26px;transform:rotate(${wa}rad)">⬆</div><div>Wind ${ws.toFixed(1)} m/s</div>`;
  }
  camYaw() { const d = new THREE.Vector3(); this.camera.getWorldDirection(d); return Math.atan2(d.x, -d.z); }
  drawAim() {
    const C = this.C, b = this.balls[this.turn], putt = this.club === 7;
    const st = shotState(C, { ...b }, this.club, putt ? 0.5 : 1, 0, this.aim, this.spin, b.lie);
    const pts = []; let n = 0; const save = { ...C.wind }; C.wind = { x: 0, z: 0 };
    while (!st.done && n++ < 6000) { simStep(C, st); if (n % 24 === 0) pts.push(new THREE.Vector3(st.p.x, st.p.y + 0.1, st.p.z)); if (!putt && !st.air) break; }
    C.wind = save;
    this.aimDots.geometry.setFromPoints(pts);
    this.aimLine.position.set(st.p.x, C.h(st.p.x, st.p.z) + 0.1, st.p.z); this.aimLine.scale.setScalar(putt ? 0.3 : 1 + dist(b, st.p) / 80);
  }
  waveFlag(dt) {
    const pos = this.flag.geometry.attributes.position, base = this.flagBase, C = this.C, ws = Math.hypot(C.wind.x, C.wind.z);
    for (let i = 0; i < pos.count; i++) { const x = base[i * 3]; pos.setZ(i, Math.sin(x * 6 - this.t * (4 + ws)) * 0.06 * x); }
    pos.needsUpdate = true; this.flag.rotation.y = Math.atan2(-C.wind.z, C.wind.x);
  }
  updateCamera(dt) {
    const C = this.C, cam = this.camera, b = this.balls[this.turn];
    let pos, look;
    if (this.flyover && this.phase === 'aim') { const mid = { x: (b.x + C.hole.x) / 2, z: (b.z + C.hole.z) / 2 }; const D = dist(b, C.hole); pos = new THREE.Vector3(mid.x + 20, C.h(mid.x, mid.z) + D * 0.7 + 20, mid.z + D * 0.25); look = new THREE.Vector3(mid.x, C.h(mid.x, mid.z), mid.z); }
    else if (this.flight) {
      const f = this.flight.p, v = this.flight.v, sp = Math.hypot(v.x, v.z) || 1;
      const back = this.club === 7 ? 3 : 9;
      pos = new THREE.Vector3(f.x - v.x / sp * back, Math.max(f.y + (this.club === 7 ? 1.2 : 4), C.h(f.x - v.x / sp * back, f.z - v.z / sp * back) + 2), f.z - v.z / sp * back);
      look = new THREE.Vector3(f.x, f.y, f.z);
    } else {
      const fx = Math.sin(this.aim), fz = -Math.cos(this.aim), putt = this.club === 7;
      const back = putt ? 3 : 4.5;
      pos = new THREE.Vector3(b.x - fx * back, b.y + (putt ? 1.3 : 1.9), b.z - fz * back);
      look = new THREE.Vector3(b.x + fx * (putt ? 6 : 40), b.y + (putt ? -0.5 : 2), b.z + fz * (putt ? 6 : 40));
    }
    cam.position.lerp(pos, damp(this.flight ? 3 : 5, dt)); this._look = (this._look || look.clone()).lerp(look, damp(this.flight ? 6 : 5, dt)); cam.lookAt(this._look);
    const minY = C.h(cam.position.x, cam.position.z) + 0.5; if (cam.position.y < minY) cam.position.y = minY;
    this.sky.follow(new THREE.Vector3(cam.position.x, 0, cam.position.z));
  }
}
function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
function lineTarget(C, b) { // for long holes, aim down the fairway ~220m ahead along the centerline
  let best = C.line[0], bd = 1e9; for (const p of C.line) { const d = Math.abs(dist(b, p) - 215); if (d < bd && p.z < b.z) { bd = d; best = p; } } return best;
}
function swingPose(t) { if (t < 0) return 0; if (t < 0.25) return -t / 0.25; if (t < 0.45) return -1 + (t - 0.25) / 0.2 * 2.2; return 1.2 - Math.min(1.2, (t - 0.45) * 1.5); }
export function clubMesh(id) {
  const it = item('club', id || 'steel'), g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 8), gloss(it.colors[0], { metal: 0.9, rough: 0.2 })); shaft.position.y = -0.5; g.add(shaft);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.22, 8), gloss(it.colors[1])); grip.position.y = -0.08; g.add(grip);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.04), gloss(it.colors[0], { metal: 0.9, rough: 0.15 })); head.position.set(0.04, -1.0, 0); g.add(head);
  return g;
}
