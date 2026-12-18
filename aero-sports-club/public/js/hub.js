// The Plaza: walkable hub island with voting, wardrobe/boutique and the Gambling Corner.
import * as THREE from 'three';
import { Sky } from './sky.js';
import { Avatar, gloss, canvasTex } from './avatar.js';
import { CATALOG, CAT_LABEL, item } from './economy.js';
import { SPORTS, SPORT_NAMES } from './net.js';
import { h, btn, layer, modal, toast, SPORT_ICON, SPORT_BG, $ui } from './ui.js';
import { openSlots, openRoulette, openBlackjack } from './casino.js';
import { settings } from './main.js';

const R = 30; // island radius

export default class Hub {
  constructor(app) {
    this.app = app; this.net = app.net;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
    this.sky = new Sky(this.scene, { time: Hub.time ?? 0.4, cycle: 300, clouds: 0.5, cloudSpeed: 0.01, shadowSize: 40, fogNear: 120, fogFar: 700 });
    this.others = new Map(); this.obstacles = []; this.stations = []; this.lamps = []; this.t = 0; this.camYaw = Math.PI; this.camPitch = 0.35; this.camDist = 8;
    this.build();
    this.me = new Avatar(app.profile.look, app.profile.name); this.scene.add(this.me.group);
    this.me.group.position.set((Math.random() - 0.5) * 4, 0, 6 + Math.random() * 2); this.vel = new THREE.Vector3(); this.vy = 0;
  }
  // ----------------------------------------------------- world
  build() {
    const S = this.scene;
    // ocean
    const water = new THREE.Mesh(new THREE.CircleGeometry(800, 64), new THREE.MeshPhysicalMaterial({ color: 0x1aa6d6, roughness: 0.08, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.92 }));
    water.rotation.x = -Math.PI / 2; water.position.y = -1.2; S.add(water); this.water = water;
    // island layers: sand rim, grass, plaza tiles
    const sand = new THREE.Mesh(new THREE.CylinderGeometry(R + 3, R + 6, 2.2, 96), new THREE.MeshStandardMaterial({ color: 0xffe3a6, roughness: 0.95 }));
    sand.position.y = -1.15; sand.receiveShadow = true; S.add(sand);
    const grass = new THREE.Mesh(new THREE.CylinderGeometry(R, R + 0.6, 0.3, 96), new THREE.MeshStandardMaterial({ color: 0x7fdc5a, roughness: 0.9 }));
    grass.position.y = -0.15; grass.receiveShadow = true; S.add(grass);
    const plazaTex = canvasTex('plaza', 512, 512, (g, w) => { g.fillStyle = '#eef7ff'; g.fillRect(0, 0, w, w); g.strokeStyle = '#cfe6f7'; g.lineWidth = 4; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, w); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); } });
    plazaTex.wrapS = plazaTex.wrapT = THREE.RepeatWrapping; plazaTex.repeat.set(6, 6);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(20, 64), new THREE.MeshPhysicalMaterial({ map: plazaTex, roughness: 0.3, clearcoat: 0.6 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.005; plaza.receiveShadow = true; S.add(plaza);
    // fountain with rising bubbles
    const basin = new THREE.Mesh(new THREE.TorusGeometry(3, 0.35, 16, 48), gloss('#ffffff')); basin.rotation.x = Math.PI / 2; basin.position.y = 0.3; basin.castShadow = true; S.add(basin);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.MeshPhysicalMaterial({ color: 0x3fd0ff, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.25; S.add(pool);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(1.1, 48, 32), new THREE.MeshPhysicalMaterial({ color: 0xbff3ff, transmission: 0.95, thickness: 0.6, roughness: 0, ior: 1.3, iridescence: 1, clearcoat: 1 }));
    orb.position.y = 2.4; S.add(orb); this.orb = orb;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.6, 1.4, 24), gloss('#e9f6ff')); ped.position.y = 0.9; ped.castShadow = true; S.add(ped);
    this.obstacles.push({ x: 0, z: 0, r: 3.4 });
    const bg = new THREE.SphereGeometry(0.12, 12, 8), bm = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.9, roughness: 0, iridescence: 1, transparent: true, opacity: 0.6 });
    this.bubbles = new THREE.InstancedMesh(bg, bm, 60); this.bubbleData = [];
    for (let i = 0; i < 60; i++) this.bubbleData.push({ a: Math.random() * 6.28, r: Math.random() * 2.6, y: Math.random() * 6, s: 0.5 + Math.random() * 1.5, v: 0.4 + Math.random() * 0.8 });
    S.add(this.bubbles);
    // palms and lamps around the ring
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + 0.12, r = 24 + (i % 2) * 3; if (Math.abs(Math.cos(a)) > 0.93 || Math.abs(Math.sin(a)) > 0.93) continue; this.palm(Math.cos(a) * r, Math.sin(a) * r); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; this.lamp(Math.cos(a) * 19.5, Math.sin(a) * 19.5); }
    // floating decorative islands
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + 0.4, d = 70 + i * 9; const isl = new THREE.Mesh(new THREE.SphereGeometry(5 + i % 3 * 2, 24, 16, 0, 6.29, 0, 1.6), new THREE.MeshStandardMaterial({ color: 0x84e35a })); isl.scale.y = 0.5; isl.position.set(Math.cos(a) * d, 8 + i * 3, Math.sin(a) * d); isl.rotation.x = Math.PI; S.add(isl); }
    // ---- stations
    this.voteBoard(0, -16); this.wardrobeBooth(-16, 0); this.boutique(16, 0); this.gamblingCorner(0, 17);
  }
  palm(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0xb58a5a, roughness: 0.9 });
    let y = 0; for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.22 - i * 0.015, 0.26 - i * 0.015, 0.8, 10), trunkMat); s.position.set(i * i * 0.02, y + 0.4, 0); s.castShadow = true; g.add(s); y += 0.75; }
    const leafMat = gloss('#3fcf5a', { rough: 0.6, cc: 0.3 });
    for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), leafMat); l.scale.set(1.6, 0.08, 0.45); const a = i / 7 * 6.28; l.position.set(0.5 + Math.cos(a) * 1.2, y + 0.1, Math.sin(a) * 1.2); l.rotation.set(0, -a, -0.35); l.castShadow = true; g.add(l); }
    const coco = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshStandardMaterial({ color: 0x6a4a2a })); coco.position.set(0.6, y - 0.2, 0.1); g.add(coco);
    this.scene.add(g); this.obstacles.push({ x, z, r: 0.5 });
  }
  lamp(x, z) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 3.4, 10), gloss('#ffffff')); pole.position.set(x, 1.7, z); pole.castShadow = true; this.scene.add(pole);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1b0, emissiveIntensity: 0 })); bulb.position.set(x, 3.5, z); this.scene.add(bulb);
    const light = new THREE.PointLight(0xffe2a0, 0, 12, 1.6); light.position.set(x, 3.2, z); this.scene.add(light);
    this.lamps.push({ bulb, light }); this.obstacles.push({ x, z, r: 0.3 });
  }
  label(text, w = 512, hgt = 128, bgA = '#6fd8ff', bgB = '#0a86e6') {
    const tex = canvasTex('lbl:' + text, w, hgt, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, hgt); gr.addColorStop(0, bgA); gr.addColorStop(1, bgB);
      g.fillStyle = gr; g.beginPath(); g.roundRect(4, 4, w - 8, hgt - 8, hgt / 2.4); g.fill(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.roundRect(14, 8, w - 28, hgt * 0.4, hgt / 4); g.fill();
      g.font = `bold ${hgt * 0.45}px "Trebuchet MS",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,40,100,0.6)'; g.shadowBlur = 6; g.fillText(text, w / 2, hgt / 2 + 3);
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(w / 128, hgt / 128), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
  }
  station(x, z, r, name, prompt, action) { this.stations.push({ x, z, r, name, prompt, action }); }
  voteBoard(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(8.4, 4.4, 0.3), gloss('#ffffff')); frame.position.y = 3.2; frame.castShadow = true; g.add(frame);
    const tex = canvasTex('voteboard', 1024, 512, (c) => {
      const gr = c.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#d8f6ff'); gr.addColorStop(1, '#4fc3ff'); c.fillStyle = gr; c.fillRect(0, 0, 1024, 512);
      c.font = 'bold 64px "Trebuchet MS"'; c.fillStyle = '#0a4f9e'; c.textAlign = 'center'; c.fillText('VOTE FOR THE NEXT SPORT', 512, 90);
      SPORTS.forEach((s, i) => { const cx = 112 + i * 200; c.font = '110px serif'; c.fillText(SPORT_ICON[s], cx, 290); c.font = 'bold 34px "Trebuchet MS"'; c.fillText(SPORT_NAMES[s], cx, 380); });
      c.font = 'bold 36px "Trebuchet MS"'; c.fillStyle = '#ffffff'; c.fillText('walk up and press E', 512, 470);
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshBasicMaterial({ map: tex })); screen.position.set(0, 3.2, 0.16); g.add(screen);
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.4, 12), gloss('#e0f2ff')); leg.position.set(s * 3, 0.7, 0); g.add(leg); }
    this.scene.add(g); this.obstacles.push({ x: x - 2, z, r: 1.3 }, { x: x + 2, z, r: 1.3 }, { x, z, r: 1.3 });
    this.station(x, z + 2.5, 3.2, 'vote', 'Vote for the next sport', () => this.openVote());
  }
  wardrobeBooth(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.PI / 2;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xc9f1ff, transmission: 0.7, roughness: 0.05, transparent: true, opacity: 0.5, side: THREE.DoubleSide, clearcoat: 1 }));
    g.add(dome);
    const mirror = new THREE.Mesh(new THREE.CapsuleGeometry(0.7, 1.4, 8, 24), new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.02 })); mirror.scale.z = 0.1; mirror.position.set(0, 1.5, -2); g.add(mirror);
    const lbl = this.label('Wardrobe', 512, 128, '#c3a6ff', '#7a4fff'); lbl.position.set(0, 3.6, 0.8); g.add(lbl);
    const rack = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 32, Math.PI), gloss('#ffd24a', { metal: 1 })); rack.position.set(1.6, 1.8, -1); g.add(rack);
    this.scene.add(g); this.wardrobePos = new THREE.Vector3(x + 1, 0, z);
    this.station(x + 1.5, z, 3.2, 'wardrobe', 'Customize your look', () => this.openWardrobe(false));
  }
  boutique(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -Math.PI / 2;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.2, 0.3, 40), gloss('#ffffff')); base.position.y = 0.15; g.add(base);
    const roof = new THREE.Mesh(new THREE.SphereGeometry(3.4, 32, 12, 0, Math.PI * 2, 0, 0.9), gloss('#ff7ac0')); roof.position.y = 1.6; roof.scale.y = 0.6; roof.castShadow = true; g.add(roof);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.4, 8), gloss('#fff')); p.position.set(Math.cos(a) * 2.8, 1.7, Math.sin(a) * 2.8); g.add(p); }
    // display pedestals with hats
    const items = [['#ffd24a', 'crown'], ['#29a8ff', 'cap'], ['#1d1d28', 'top']];
    items.forEach(([c, k], i) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1, 20), gloss('#e9f6ff')); p.position.set((i - 1) * 1.3, 0.8, -1); g.add(p); const hat = new THREE.Mesh(k === 'top' ? new THREE.CylinderGeometry(0.2, 0.2, 0.36, 20) : k === 'crown' ? new THREE.CylinderGeometry(0.22, 0.2, 0.18, 20, 1, true) : new THREE.SphereGeometry(0.25, 20, 10, 0, 6.28, 0, 1.4), gloss(c, { metal: k === 'crown' ? 1 : 0 })); hat.position.set((i - 1) * 1.3, 1.45, -1); g.add(hat); this.spinners = (this.spinners || []).concat(hat); });
    const lbl = this.label('Boutique', 512, 128, '#ffb3d6', '#e6308a'); lbl.position.set(0, 3.6, 0.5); g.add(lbl);
    this.scene.add(g); this.obstacles.push({ x, z, r: 2.4 });
    this.station(x - 3, z, 2.4, 'shop', 'Browse the Boutique', () => this.openWardrobe(true));
  }
  gamblingCorner(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); this.scene.add(g);
    // glossy dark platform with neon edge
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(8, 8.2, 0.25, 64), gloss('#1b1f4a', { rough: 0.2 })); deck.position.y = 0.12; deck.receiveShadow = true; g.add(deck);
    const neon = new THREE.Mesh(new THREE.TorusGeometry(8.05, 0.06, 8, 96), new THREE.MeshStandardMaterial({ color: 0xff4fd8, emissive: 0xff4fd8, emissiveIntensity: 2 })); neon.rotation.x = Math.PI / 2; neon.position.y = 0.26; g.add(neon);
    const sign = this.label('★ Gambling Corner ★', 1024, 160, '#ffd27a', '#e04fd0'); sign.position.set(0, 5.2, 6.5); sign.rotation.y = Math.PI; g.add(sign);
    const sign2 = sign.clone(); sign2.position.set(0, 5.2, -6.6); sign2.rotation.y = 0; g.add(sign2);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 5, 8), gloss('#fff')); p.position.set(s * 4, 2.5, -6.6); g.add(p); const p2 = p.clone(); p2.position.z = 6.5; g.add(p2); }
    const casinoLight = new THREE.PointLight(0xff7ae0, 6, 16, 1.5); casinoLight.position.set(0, 4, 0); g.add(casinoLight); this.casinoLight = casinoLight;
    // roulette table
    const rt = new THREE.Group(); rt.position.set(-4, 0, 1); g.add(rt);
    const table = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.2, 40), new THREE.MeshStandardMaterial({ color: 0x0f8a5a, roughness: 0.8 })); table.position.y = 1; table.scale.x = 1.5; rt.add(table);
    const rleg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 1, 16), gloss('#3a2a1a')); rleg.position.y = 0.5; rt.add(rleg);
    const wheelTex = canvasTex('wheel', 512, 512, (c) => { const n = 37; for (let i = 0; i < n; i++) { c.beginPath(); c.moveTo(256, 256); c.arc(256, 256, 250, i / n * 6.283, (i + 1) / n * 6.283); c.fillStyle = i === 0 ? '#12a24a' : i % 2 ? '#d61a3a' : '#1a1a22'; c.fill(); } c.beginPath(); c.arc(256, 256, 130, 0, 7); c.fillStyle = '#c9971c'; c.fill(); });
    this.wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.12, 48), [gloss('#5a3a1a'), new THREE.MeshPhysicalMaterial({ map: wheelTex, clearcoat: 1 }), gloss('#5a3a1a')]);
    this.wheel.position.set(-1, 1.16, 0); rt.add(this.wheel);
    // blackjack table (half-moon)
    const bj = new THREE.Group(); bj.position.set(4, 0, 1); bj.rotation.y = -0.3; g.add(bj);
    const felt = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.2, 40, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x0b6ea8, roughness: 0.8 })); felt.position.y = 1; felt.rotation.y = Math.PI / 2; bj.add(felt);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.1, 10, 40, Math.PI), gloss('#5a3a1a')); rim.position.y = 1.08; rim.rotation.set(Math.PI / 2, 0, Math.PI / 2 + Math.PI); bj.add(rim);
    const bleg = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1, 0.5), gloss('#3a2a1a')); bleg.position.set(0, 0.5, -0.4); bj.add(bleg);
    for (let i = 0; i < 4; i++) { const cd = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.01, 0.32), new THREE.MeshStandardMaterial({ color: 0xffffff })); cd.position.set(-0.6 + i * 0.4, 1.11, 0.5 + (i % 2) * 0.1); cd.rotation.y = (i - 1.5) * 0.15; bj.add(cd); }
    // slot machines
    this.slotScreens = [];
    for (let i = 0; i < 3; i++) {
      const sm = new THREE.Group(); sm.position.set((i - 1) * 1.6, 0, -4); g.add(sm);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.6, 1.2, 8, 16), gloss(['#ff4fa3', '#1fa8ff', '#ffb31a'][i])); body.scale.z = 0.7; body.position.y = 1.2; body.castShadow = true; sm.add(body);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.45), new THREE.MeshBasicMaterial({ map: canvasTex('slotscr' + i, 256, 128, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 128); c.font = '64px serif'; c.textAlign = 'center'; c.fillText(['🫧🐬7', '💎💎💎', '🌴⭐🍀'][i], 128, 88); }) }));
      scr.position.set(0, 1.45, 0.43); sm.add(scr); this.slotScreens.push(scr);
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6), gloss('#ccc', { metal: 1 })); lever.position.set(0.68, 1.5, 0); sm.add(lever);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), gloss('#ff2d55')); knob.position.set(0.68, 1.82, 0); sm.add(knob);
      const topL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffee88, emissive: 0xffcc33, emissiveIntensity: 1 })); topL.position.set(0, 2.25, 0); sm.add(topL);
      this.obstacles.push({ x: x + (i - 1) * 1.6, z: z - 4, r: 0.7 });
    }
    this.obstacles.push({ x: x - 4, z: z + 1, r: 2.1 }, { x: x + 4, z: z + 1, r: 1.8 });
    this.station(x - 4, z + 3.6, 2.2, 'roulette', 'Play Roulette', () => openRoulette(this.app, this));
    this.station(x + 4, z + 3.4, 2.2, 'blackjack', 'Play Blackjack', () => openBlackjack(this.app, this));
    this.station(x, z - 2.6, 2.6, 'slots', 'Play the Slots', () => openSlots(this.app, this));
  }
  allAvatars() { return [this.me, ...[...this.others.values()].map(o => o.av)]; }
  // ----------------------------------------------------- lifecycle
  enter() {
    const app = this.app, net = this.net;
    this.nature = app.audio.loop('nature'); this.waves = app.audio.loop('waves'); this.waves.set(0.6);
    this.buildUI();
    this.unsubs = [
      net.on('room', r => this.onRoom(r)),
      net.on('pos', m => this.onPos(m)),
      net.on('look', m => { const o = this.others.get(m.id); if (o) o.av.setLook(m.look); }),
      net.on('ping', rtt => { if (this.pingEl) this.pingEl.textContent = `Room ${net.room?.code} · ${Math.round(rtt)} ms`; }),
    ];
    this.onRoom(net.room);
    this.net.setLook(app.profile.look);
    this.updateMusic(true);
  }
  exit() { this.unsubs.forEach(u => u()); Hub.time = this.sky.time; this.modal?.close?.(); }
  updateMusic(force) {
    const night = this.sky.isNight, track = this.inCasino ? 'casino' : night ? 'hub_night' : 'hub_day';
    if (force || track !== this.track) { this.track = track; this.app.playMusic(track); }
  }
  onRoom(r) {
    if (!r) return;
    for (const p of r.players) {
      if (p.id === this.net.id) continue;
      if (!this.others.has(p.id)) {
        const av = new Avatar(p.look || {}, p.name); av.group.position.set((Math.random() - 0.5) * 6, 0, 6); this.scene.add(av.group);
        this.others.set(p.id, { av, target: av.group.position.clone(), ry: 0, moving: 0 });
      } else if (p.look) { const o = this.others.get(p.id); if (JSON.stringify(o.av.look) !== JSON.stringify(p.look)) o.av.setLook(p.look); }
    }
    for (const [id, o] of this.others) if (!r.players.find(p => p.id === id)) { this.scene.remove(o.av.group); this.others.delete(id); }
    this.renderPlayers(); this.renderVoteChip();
    if (this.voteModal) this.renderVoteTiles();
  }
  onPos(m) { const o = this.others.get(m.id); if (!o) return; o.target.set(m.x, m.y || 0, m.z); o.ry = m.r; o.moving = m.m; }
  onChat(m) { if (!this.chatLog) return; this.chatLog.append(h('div', {}, h('b', {}, m.from + ': '), m.text)); this.chatLog.scrollTop = 1e9; this.app.audio.play('bubble', { vol: 0.5 }); }
  // ----------------------------------------------------- UI
  buildUI() {
    const app = this.app, L = layer();
    $ui().append(app.coinChip());
    this.pingEl = h('div', { cls: 'chip ping' }, this.net.online ? `Room ${this.net.room?.code}` : 'Offline · bots');
    $ui().append(this.pingEl);
    this.playersEl = h('div', { cls: 'panel players auto' }); $ui().append(this.playersEl);
    this.voteChip = h('div', { cls: 'hud-top' }); $ui().append(this.voteChip);
    this.promptEl = h('div', { cls: 'chip prompt', style: { display: 'none' } }); L.append(this.promptEl);
    L.append(h('div', { cls: 'hint chip' }, h('kbd', {}, 'WASD'), ' move  ', h('kbd', {}, 'Space'), ' jump  ', h('kbd', {}, 'Right-drag'), ' camera  ', h('kbd', {}, 'E'), ' interact  ', h('kbd', {}, 'Enter'), ' chat'));
    const input = h('input', { type: 'text', placeholder: 'Say something…', maxlength: 200, onKeydown: e => { if (e.key === 'Enter') { if (input.value.trim()) this.net.chat(input.value.trim()); input.value = ''; input.blur(); } if (e.key === 'Escape') input.blur(); } });
    this.chatLog = h('div', { cls: 'log' }); this.chatInput = input;
    $ui().append(h('div', { cls: 'chat' }, this.chatLog, input));
    $ui().append(h('div', { style: { position: 'fixed', right: '16px', bottom: '16px', display: 'flex', gap: '8px' } }, btn('DEV', () => this.openDev(), 'small grey'), btn('⚙', () => settings(), 'small grey'), btn('Leave', () => this.app.toTitle(), 'small pink')));
  }
  renderPlayers() {
    const el = this.playersEl; if (!el) return; el.innerHTML = '';
    const r = this.net.room; el.append(h('h3', {}, `Players (${r.players.length})`));
    r.players.forEach(p => el.append(h('div', { cls: 'p' }, h('span', { cls: 'dot', style: { background: p.look?.color || '#3fb7ff' } }), p.name, r.host === p.id ? ' 👑' : '', p.id === this.net.id ? ' (you)' : '')));
    if (r.botCount) el.append(h('div', { cls: 'p mini' }, `+ ${r.botCount} bot${r.botCount > 1 ? 's' : ''} (${diffName(r.botDiff)})`));
    if (this.net.isHost) {
      let n = r.botCount, d = r.botDiff;
      const nl = h('b', {}, String(n));
      el.append(h('div', { cls: 'col', style: { marginTop: '8px', gap: '6px' } },
        h('div', { cls: 'row mini' }, 'Bots', h('input', { type: 'range', min: 0, max: 7, value: n, style: { width: '100px' }, onChange: e => { n = +e.target.value; nl.textContent = n; this.net.setBots(n, d); } }), nl),
        h('select', { onChange: e => { d = +e.target.value; this.net.setBots(n, d); } }, [['Easy', 0.2], ['Normal', 0.5], ['Pro', 0.75], ['Champion', 0.95]].map(([l, v]) => h('option', { value: v, selected: Math.abs(v - d) < 0.01 }, l)))));
    }
  }
  renderVoteChip() {
    const v = this.net.room?.vote, el = this.voteChip; if (!el) return; el.innerHTML = '';
    clearInterval(this.voteTimer);
    if (v) {
      const t = h('span', {}); const upd = () => { const s = Math.max(0, Math.ceil((v.endsAt - this.net.now()) / 1000)); t.textContent = `Vote ends in ${s}s · ${Object.keys(v.votes).length} voted`; };
      upd(); this.voteTimer = setInterval(upd, 250);
      el.append(h('div', { cls: 'chip' }, '🗳 ', t), btn('Vote!', () => this.openVote(), 'small orange'));
      if (!this.voteModal && !v.votes[this.net.id]) this.openVote();
    } else el.append(btn('🗳 Start a Sport Vote', () => this.net.startVote(), 'small orange'));
  }
  openVote() {
    if (this.voteModal) return;
    const box = h('div', { cls: 'panel col', style: { alignItems: 'center', width: 'min(780px,94vw)' } });
    this.voteTiles = h('div', { cls: 'row', style: { justifyContent: 'center', gap: '16px', margin: '10px 0' } });
    this.voteInfo = h('div', { cls: 'mini' });
    box.append(h('h2', {}, 'Choose the next sport'), this.voteTiles, this.voteInfo);
    if (!this.net.online) box.append(h('div', { cls: 'row' }, h('span', { cls: 'mini' }, 'Or skip the vote:'), ...SPORTS.map(s => btn(SPORT_ICON[s] + ' ' + SPORT_NAMES[s], () => { this.voteModal.close(); this.net.launch(s); }, 'small grey'))));
    this.voteModal = modal(box, () => { this.voteModal = null; });
    this.renderVoteTiles();
  }
  renderVoteTiles() {
    const v = this.net.room?.vote, el = this.voteTiles; if (!el) return; el.innerHTML = '';
    const counts = {}; if (v) Object.values(v.votes).forEach(s => counts[s] = (counts[s] || 0) + 1);
    SPORTS.forEach(s => el.append(h('div', { cls: 'sport-tile' + (v?.votes[this.net.id] === s ? ' mine' : ''), style: { background: SPORT_BG[s] }, onClick: () => { this.app.audio.play('ui_click'); if (!this.net.room.vote) this.net.startVote(); setTimeout(() => this.net.vote(s), this.net.online ? 120 : 10); } },
      h('div', { cls: 'ico' }, SPORT_ICON[s]), SPORT_NAMES[s], counts[s] ? h('div', { cls: 'votes' }, String(counts[s])) : null)));
    this.voteInfo.textContent = v ? 'Most votes wins — ties are broken at random. The match starts when everyone has voted or the timer runs out.' : 'Pick a sport to start a vote for everyone in the room.';
  }
  // equipment items aren't worn, so the preview puts them in the character's hand
  async previewHeld(cat, id) {
    const me = this.me; me.hold(null); me.handR.rotation.set(0, 0, 0);
    if (!['ball', 'cue', 'paddle', 'club'].includes(cat)) return;
    const tag = cat + ':' + id; this._heldTag = tag;
    let obj;
    if (cat === 'ball') { const m = await import('./sports/bowling.js'); obj = new THREE.Mesh(new THREE.SphereGeometry(0.11, 32, 24), m.ballMat(item('ball', id))); obj.position.set(0, 0.02, 0.06); }
    else if (cat === 'cue') { const m = await import('./sports/pool.js'); obj = m.cueMesh(id); obj.rotation.x = -Math.PI / 2; obj.rotation.z = 0.12; obj.position.y = 1.15; }
    else if (cat === 'paddle') { const m = await import('./sports/pingpong.js'); obj = m.paddleMesh(id); obj.position.set(0, 0.12, 0.05); obj.scale.setScalar(1.6); }
    else { const m = await import('./sports/golf.js'); obj = m.clubMesh(id); obj.rotation.z = 0.15; obj.position.y = 0.42; }
    if (this._heldTag === tag) me.hold(obj);
  }
  openWardrobe(shopMode, devMode = false) {
    this.closeUp = true; const app = this.app, P = app.profile;
    let cat = shopMode ? 'hat' : 'color';
    const preview = { ...P.look }; let focus = null; // {cat, id} currently being previewed
    const tabs = h('div', { cls: 'tabs' }), grid = h('div', { cls: 'grid' }), detail = h('div', { cls: 'col', style: { marginTop: '10px', gap: '8px' } });
    const title = devMode ? '🛠 Dev Wardrobe' : shopMode ? '🛍 Boutique' : '👕 Wardrobe';
    const sub = devMode ? 'Dev mode: anything equips for free, nothing is bought.' : 'Click any item to try it on — your character updates live. Buy or equip when you like it.';
    const panel = h('div', { cls: 'panel col', style: { position: 'fixed', right: '20px', top: '50%', transform: 'translateY(-50%)', width: 'min(460px,48vw)' } }, h('h2', {}, title), h('div', { cls: 'mini' }, sub), tabs, grid, detail);
    const swatch = (c, it) => {
      if (c === 'color' || c === 'skin') return h('div', { cls: 'sw', style: { background: it.id } });
      if (it.colors) return h('div', { cls: 'sw', style: { background: `linear-gradient(135deg, ${it.colors[0]} 50%, ${it.colors[1]} 50%)` } });
      const ico = { hat: { none: '∅', cap: '🧢', beanie: '🧶', party: '🎉', headphones: '🎧', tophat: '🎩', propeller: '🌀', horns: '🤘', crown: '👑', bubble: '🫧', halo: '😇' }, eyes: { dot: '👀', happy: '😊', sleepy: '😌', sparkle: '✨', shades: '😎' }, shirt: { plain: '👕', stripes: '⚓', dots: '🔵', aero: '🌊', checker: '🏁', stars: '🌌', tropic: '🌺', gold: '🥇' } }[c]?.[it.id] || '★';
      return h('div', { cls: 'sw', style: { background: 'linear-gradient(#fff,#cdeeff)' } }, ico);
    };
    const applyPreview = () => { this.me.setLook(preview); };
    const commit = (c, id) => { // equip for real and sync to other players
      if (devMode) P.look[c] = id; else P.equip(c, id);
      P.save(); preview[c] = id; this.me.setLook(preview); this.net.setLook(P.look);
    };
    const coinsEl = () => { const el = document.getElementById('coinval'); if (el) el.textContent = P.coins; };
    const render = () => {
      tabs.innerHTML = ''; grid.innerHTML = ''; detail.innerHTML = '';
      Object.keys(CATALOG).forEach(c => tabs.append(h('div', { cls: 'tab' + (c === cat ? ' on' : ''), onClick: () => { cat = c; app.audio.play('ui_click'); render(); } }, CAT_LABEL[c])));
      let list = CATALOG[cat]; if (shopMode && !devMode) list = list.filter(i => i.price > 0);
      list.forEach(it => {
        const owned = devMode || P.owns(cat, it.id), equipped = P.look[cat] === it.id, trying = preview[cat] === it.id && !equipped;
        grid.append(h('div', { cls: 'card' + (equipped || trying ? ' sel' : '') + (owned ? '' : ' locked'), onClick: () => {
          app.audio.play('ui_click'); focus = { cat, id: it.id }; preview[cat] = it.id; applyPreview(); this.previewHeld(cat, it.id); render();
        } }, swatch(cat, it), it.name, h('div', { cls: 'price' }, equipped ? '✔ Equipped' : trying ? '👁 Trying on' : owned ? 'Owned' : `🪙 ${it.price}`)));
      });
      // detail bar for the focused item
      if (focus && focus.cat === cat) {
        const it = item(focus.cat, focus.id), owned = devMode || P.owns(focus.cat, focus.id), equipped = P.look[focus.cat] === focus.id;
        const row = h('div', { cls: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, it.name));
        if (equipped) row.append(h('span', { cls: 'chip' }, '✔ Equipped'));
        else if (owned) row.append(btn('Equip', () => { commit(focus.cat, focus.id); render(); }, 'green small'));
        else {
          const can = P.coins >= it.price;
          const b = btn(`Buy 🪙${it.price}`, () => { if (!P.buy(focus.cat, focus.id)) return; app.audio.play('cash'); toast(`Bought ${it.name}!`); commit(focus.cat, focus.id); coinsEl(); render(); }, 'orange small');
          if (!can) { b.disabled = true; row.append(h('span', { cls: 'mini' }, `Need ${it.price - P.coins} more`)); }
          row.append(b);
        }
        detail.append(row);
      }
      detail.append(h('div', { cls: 'row', style: { justifyContent: 'space-between' } },
        h('span', { cls: 'chip' }, h('span', { cls: 'coin-ico' }), String(P.coins)),
        h('div', { cls: 'row' }, btn('Reset preview', () => { Object.assign(preview, P.look); focus = null; applyPreview(); this.me.hold(null); render(); }, 'grey small'), btn('Done', () => this.modal.close(), 'green small'))));
    };
    render();
    this.modal = modal(panel, () => { this.closeUp = false; this.modal = null; this._heldTag = null; this.me.hold(null); this.me.setLook(P.look); });
    this.modal.el.style.background = 'transparent';
  }
  // ----------------------------------------------------- DEV menu (password-gated)
  openDev() {
    let ok = false; try { ok = sessionStorage.getItem('aero.dev') === '1'; } catch { }
    if (ok) return this.devPanel();
    const input = h('input', { type: 'password', placeholder: 'Dev password', style: { font: 'inherit', fontSize: '17px', padding: '10px 16px', borderRadius: '999px', border: '1px solid #9fd4f5' } });
    const msg = h('div', { cls: 'mini' });
    const tryPw = () => {
      if (input.value === 'BINGUS') { try { sessionStorage.setItem('aero.dev', '1'); } catch { } m.close(); this.app.audio.play('jingle_win', { vol: 0.5 }); setTimeout(() => this.devPanel(), 50); }
      else { msg.textContent = 'Wrong password.'; this.app.audio.play('jingle_lose', { vol: 0.5 }); input.value = ''; }
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') tryPw(); });
    const m = modal(h('div', { cls: 'panel col', style: { width: 'min(360px,92vw)' } }, h('h2', {}, '🔒 Developer Access'), input, msg, btn('Unlock', tryPw, 'orange')));
    this.devModal = m;
    setTimeout(() => input.focus(), 50);
  }
  async devPanel() {
    const app = this.app, P = app.profile, net = this.net;
    const { SFX_NAMES } = await import('./audio.js');
    const sec = (t, ...kids) => h('div', { cls: 'col', style: { gap: '6px', padding: '8px 0', borderTop: '1px solid #cfe9fa' } }, h('b', {}, t), h('div', { cls: 'row' }, ...kids));
    const coins = () => { const el = document.getElementById('coinval'); if (el) el.textContent = P.coins; };
    const all = () => Object.entries(CATALOG).flatMap(([c, l]) => l.map(i => c + ':' + i.id));
    const tod = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: this.sky.time, onInput: e => { this.sky.time = +e.target.value; } });
    const snd = h('select', {}, SFX_NAMES.map(n => h('option', { value: n }, n)));
    const canLaunch = !net.online || net.isHost;
    const panel = h('div', { cls: 'panel col', style: { width: 'min(560px,94vw)', maxHeight: '86vh', overflowY: 'auto' } },
      h('h2', {}, '🛠 Developer Menu'),
      h('div', { cls: 'mini' }, 'Testing tools. Changes to coins and items are saved to this browser.'),
      sec('Coins', btn('+1,000', () => { P.add(1000, 'Dev'); coins(); }, 'small'), btn('+10,000', () => { P.add(10000, 'Dev'); coins(); }, 'small'), btn('Set to 0', () => { P.coins = 0; P.save(); coins(); }, 'small grey')),
      sec('Items', btn('Unlock everything', () => { all().forEach(k => P.owned.add(k)); P.save(); toast('All items unlocked'); }, 'small green'), btn('Re-lock all', () => { P.owned.clear(); for (const c in P.look) if (!P.owns(c, P.look[c])) P.look[c] = CATALOG[c][0].id; P.save(); this.me.setLook(P.look); net.setLook(P.look); toast('Shop items locked again'); }, 'small grey'), btn('Free try-on wardrobe', () => { dm.close(); setTimeout(() => this.openWardrobe(true, true), 50); }, 'small orange')),
      sec('Launch a sport now' + (canLaunch ? '' : ' (host only)'), ...SPORTS.map(s => { const b = btn(SPORT_ICON[s] + ' ' + SPORT_NAMES[s], () => { dm.close(); net.devLaunch(s); }, 'small'); b.disabled = !canLaunch; return b; })),
      sec('Game speed', ...[1, 2, 4].map(n => btn(n + '×', () => { app.timeScale = n; toast(`Game speed ${n}×`); }, 'small grey'))),
      sec('Hub time of day', tod, btn(this.sky.cycle ? 'Freeze cycle' : 'Resume cycle', (e) => { this.sky.cycle = this.sky.cycle ? 0 : 300; e.target.textContent = this.sky.cycle ? 'Freeze cycle' : 'Resume cycle'; }, 'small grey')),
      sec('Sound tester', snd, btn('▶ Play', () => app.audio.play(snd.value), 'small')),
      sec('Display', btn(app.showFps ? 'Hide FPS' : 'Show FPS', (e) => { app.showFps = !app.showFps; e.target.textContent = app.showFps ? 'Hide FPS' : 'Show FPS'; }, 'small grey'), btn('Lifeline reset', () => { P.lastLifeline = 0; P.save(); toast('Lifeline timer reset'); }, 'small grey')),
      h('div', { cls: 'row', style: { justifyContent: 'space-between', marginTop: '6px' } }, btn('Lock dev menu', () => { try { sessionStorage.removeItem('aero.dev'); } catch { } dm.close(); }, 'small pink'), btn('Close', () => dm.close(), 'green')));
    const dm = modal(panel, () => { this.devModal = null; }); this.devModal = dm;
  }
  // ----------------------------------------------------- frame
  update(dt) {
    const app = this.app, inp = app.input, me = this.me; this.t += dt;
    this.sky.update(dt); this.sky.follow(me.group.position);
    const night = 1 - this.sky.daylight;
    this.lamps.forEach(l => { l.bulb.material.emissiveIntensity = night * 2.5; l.light.intensity = night * 18; });
    this.nature?.set(this.sky.daylight, 1); this.updateMusic();
    // input
    const typing = document.activeElement === this.chatInput || document.activeElement?.type === 'password', blocked = typing || this.modal || this.voteModal || this.casinoOpen || (this.devModal && this.devModal.el.isConnected);
    if (inp.hit('Backquote') && !typing) this.openDev();
    if (!typing && inp.hit('Enter') && !blocked) { this.chatInput.focus(); }
    if (inp.m.rdown && !blocked) { this.camYaw -= inp.m.dx * 0.005; this.camPitch = THREE.MathUtils.clamp(this.camPitch + inp.m.dy * 0.004, 0.05, 1.2); }
    if (!blocked) { if (inp.key('KeyQ')) this.camYaw += dt * 2; if (inp.key('KeyR')) this.camYaw -= dt * 2; }
    this.camDist = THREE.MathUtils.clamp(this.camDist + inp.m.wheel * 0.6, 4, 16);
    const fwd = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const mv = new THREE.Vector3();
    if (!blocked) { if (inp.key('KeyW', 'ArrowUp')) mv.add(fwd); if (inp.key('KeyS', 'ArrowDown')) mv.sub(fwd); if (inp.key('KeyD', 'ArrowRight')) mv.add(right); if (inp.key('KeyA', 'ArrowLeft')) mv.sub(right); }
    const speed = inp.key('ShiftLeft') ? 7.5 : 4.6;
    if (mv.lengthSq()) mv.normalize().multiplyScalar(speed);
    this.vel.lerp(mv, 1 - Math.exp(-dt * 10));
    const p = me.group.position; p.addScaledVector(this.vel, dt);
    if (!blocked && inp.hit('Space') && p.y <= 0.001) { this.vy = 6; app.audio.play('jump'); }
    this.vy -= 18 * dt; p.y = Math.max(0, p.y + this.vy * dt); if (p.y === 0) this.vy = 0;
    // collisions
    const rr = Math.hypot(p.x, p.z); if (rr > R - 1) { p.x *= (R - 1) / rr; p.z *= (R - 1) / rr; }
    for (const o of this.obstacles) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + 0.4; if (d < m && d > 0) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; } }
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp > 0.3) { const ty = Math.atan2(this.vel.x, this.vel.z); me.group.rotation.y = lerpAngle(me.group.rotation.y, ty, 1 - Math.exp(-dt * 12)); }
    me.update(dt, Math.min(1, sp / 4.6));
    if (sp > 0.5 && p.y === 0) { this.stepT = (this.stepT || 0) + dt * sp; if (this.stepT > 1.6) { this.stepT = 0; app.audio.play('step', { vol: 0.5 }); } }
    // casino zone
    const inCasino = Math.hypot(p.x - 0, p.z - 17) < 8.5; if (inCasino !== this.inCasino) { this.inCasino = inCasino; this.updateMusic(true); }
    // stations
    let near = null; for (const s of this.stations) if (Math.hypot(p.x - s.x, p.z - s.z) < s.r) near = s;
    if (near && !blocked) { this.promptEl.style.display = ''; this.promptEl.innerHTML = ''; this.promptEl.append(h('kbd', {}, 'E'), ' ' + near.prompt); if (inp.hit('KeyE')) near.action(); }
    else this.promptEl.style.display = 'none';
    // network position at 12 Hz
    this.sendT = (this.sendT || 0) + dt;
    if (this.sendT > 1 / 12) { this.sendT = 0; this.net.pos({ x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), r: +me.group.rotation.y.toFixed(2), m: +(Math.min(1, sp / 4.6)).toFixed(2) }); }
    // remote players: smooth interpolation toward the latest snapshot
    for (const o of this.others.values()) { const g = o.av.group; g.position.lerp(o.target, 1 - Math.exp(-dt * 12)); g.rotation.y = lerpAngle(g.rotation.y, o.ry, 1 - Math.exp(-dt * 10)); o.av.update(dt, o.moving); }
    // ambience
    this.wheel.rotation.y += dt * (this.wheelSpin || 0.3);
    this.orb.position.y = 2.4 + Math.sin(this.t * 1.3) * 0.15; this.orb.rotation.y += dt * 0.3;
    (this.spinners || []).forEach(s => s.rotation.y += dt);
    this.casinoLight.intensity = 3 + Math.sin(this.t * 3) * 1.5 + night * 6;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Sv = new THREE.Vector3();
    this.bubbleData.forEach((b, i) => { b.y += dt * b.v; if (b.y > 7) b.y = 0.3; const s = b.s * (0.5 + b.y / 7) * 0.7; M.compose(new THREE.Vector3(Math.cos(b.a + this.t * 0.2) * b.r * 0.5, b.y + 0.3, Math.sin(b.a + this.t * 0.2) * b.r * 0.5), Q, Sv.set(s, s, s)); this.bubbles.setMatrixAt(i, M); });
    this.bubbles.instanceMatrix.needsUpdate = true;
    this.water.position.y = -1.2 + Math.sin(this.t * 0.6) * 0.05;
    // camera
    const target = p.clone().add(new THREE.Vector3(0, 1.3, 0));
    if (this.closeUp) {
      // frame the character on the left half of the screen (the shop panel covers the right)
      const front = new THREE.Vector3(Math.sin(me.group.rotation.y), 0, Math.cos(me.group.rotation.y));
      const want = p.clone().addScaledVector(front, 3.4).add(new THREE.Vector3(0, 1.35, 0));
      this.camera.position.lerp(want, 1 - Math.exp(-dt * 5));
      const fwd = p.clone().sub(this.camera.position).setY(0).normalize(), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      this.camera.lookAt(p.clone().add(new THREE.Vector3(0, 0.95, 0)).addScaledVector(right, 1.15));
    } else {
      const off = new THREE.Vector3(Math.sin(this.camYaw) * Math.cos(this.camPitch), Math.sin(this.camPitch), Math.cos(this.camYaw) * Math.cos(this.camPitch)).multiplyScalar(this.camDist);
      this.camera.position.lerp(target.clone().add(off), 1 - Math.exp(-dt * 8)); this.camera.lookAt(target);
    }
  }
}
function diffName(d) { return d < 0.35 ? 'Easy' : d < 0.6 ? 'Normal' : d < 0.85 ? 'Pro' : 'Champion'; }
export function lerpAngle(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
