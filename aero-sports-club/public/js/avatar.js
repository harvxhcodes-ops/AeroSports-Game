// "Bubbly" characters: smooth, rounded, glossy figures with floating hands and cosmetics.
import * as THREE from 'three';
import { item } from './economy.js';

const texCache = {};
function canvasTex(key, w, h, draw) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texCache[key] = t; return t;
}
export function shirtTexture(pattern, base) {
  return canvasTex('shirt:' + pattern + base, 256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const lighten = 'rgba(255,255,255,0.55)', dark = 'rgba(0,0,0,0.18)';
    if (pattern === 'stripes') { g.fillStyle = lighten; for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 14); }
    else if (pattern === 'dots') { g.fillStyle = lighten; for (let y = 0; y < h; y += 32) for (let x = (y / 32 % 2) * 16; x < w; x += 32) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } }
    else if (pattern === 'checker') { g.fillStyle = dark; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) g.fillRect(x * 32, y * 32, 32, 32); }
    else if (pattern === 'aero') { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#bff3ff'); gr.addColorStop(0.5, base); gr.addColorStop(1, '#0b5fa8'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 6; for (let i = 0; i < 4; i++) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, 60 + i * 50 + Math.sin(x / 40 + i) * 14); g.stroke(); } }
    else if (pattern === 'stars') { g.fillStyle = '#141a4a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; for (let i = 0; i < 70; i++) { g.globalAlpha = Math.random(); g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } g.globalAlpha = 1; g.fillStyle = '#ffe36b'; star(g, 128, 128, 30); star(g, 50, 60, 12); star(g, 200, 200, 14); }
    else if (pattern === 'tropic') { g.fillStyle = '#18b58f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 14; i++) { g.fillStyle = ['#ffef5e', '#ff6f91', '#ffffff', '#0f7d63'][i % 4]; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 30, 12, Math.random() * 3, 0, 7); g.fill(); } }
    else if (pattern === 'gold') { const gr = g.createLinearGradient(0, 0, w, h); ['#fff3b0', '#ffcc33', '#b8860b', '#ffe680', '#c9971c'].forEach((c, i) => gr.addColorStop(i / 4, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    // soft collar shading
    const sh = g.createLinearGradient(0, 0, 0, 40); sh.addColorStop(0, 'rgba(0,0,0,0.15)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(0, 0, w, 40);
  });
}
function star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); }

const gloss = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: o.rough ?? 0.35, metalness: o.metal ?? 0, clearcoat: o.cc ?? 0.8, clearcoatRoughness: 0.15, map: o.map || null, transparent: !!o.opacity, opacity: o.opacity ?? 1, transmission: o.trans || 0, ...(o.extra || {}) });

export class Avatar {
  constructor(look, name) {
    this.group = new THREE.Group(); this.root = new THREE.Group(); this.group.add(this.root);
    this.t = Math.random() * 10; this.walk = 0; this.emote = 0; this.speed = 0;
    // body: capsule torso
    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.36, 8, 24), gloss('#fff'));
    this.body.position.y = 0.62; this.body.castShadow = true; this.root.add(this.body);
    // head
    this.headPivot = new THREE.Group(); this.headPivot.position.y = 1.2; this.root.add(this.headPivot);
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 32, 24), gloss('#fff', { cc: 0.4, rough: 0.5 }));
    this.head.scale.set(1, 0.94, 0.96); this.head.castShadow = true; this.headPivot.add(this.head);
    this.face = new THREE.Group(); this.headPivot.add(this.face);
    // feet (rounded, squashed spheres) & floating hands
    const footG = new THREE.SphereGeometry(0.13, 16, 12);
    this.feet = [-1, 1].map(s => { const f = new THREE.Mesh(footG, gloss('#ffffff')); f.scale.set(1, 0.6, 1.4); f.position.set(s * 0.14, 0.08, 0.04); f.castShadow = true; this.root.add(f); return f; });
    const handG = new THREE.SphereGeometry(0.095, 16, 12);
    this.hands = [-1, 1].map(s => { const h = new THREE.Mesh(handG, gloss('#fff')); h.position.set(s * 0.45, 0.62, 0.05); h.castShadow = true; this.root.add(h); return h; });
    this.handR = this.hands[1]; this.handL = this.hands[0];
    this.hatSlot = new THREE.Group(); this.hatSlot.position.y = 0.22; this.headPivot.add(this.hatSlot);
    this.held = new THREE.Group(); this.handR.add(this.held);
    // blob shadow for cheap grounding
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; this.group.add(sh);
    if (name) this.setName(name);
    this.setLook(look);
  }
  setName(name, color = '#0a5aa8') {
    if (this.tag) { this.group.remove(this.tag); this.tag.material.map.dispose(); }
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
    g.font = 'bold 34px "Trebuchet MS", sans-serif'; const w = Math.min(250, g.measureText(name).width + 34);
    const gr = g.createLinearGradient(0, 0, 0, 60); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(200,235,255,0.9)');
    g.fillStyle = gr; roundRect(g, (256 - w) / 2, 6, w, 50, 25); g.fill(); g.strokeStyle = color; g.lineWidth = 3; g.stroke();
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 128, 32);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    this.tag.scale.set(1.2, 0.3, 1); this.tag.position.y = 2.05; this.tag.renderOrder = 10; this.group.add(this.tag);
  }
  setLook(look) {
    this.look = { ...look };
    const col = item('color', look.color), metal = col.metal;
    const skin = look.skin || '#ffe0c8';
    this.body.material.dispose();
    this.body.material = look.shirt === 'gold' ? gloss('#ffd24a', { metal: 0.9, rough: 0.25 }) : gloss('#fff', { map: shirtTexture(look.shirt || 'plain', look.color) });
    this.head.material.color.set(skin);
    const limb = metal ? gloss(look.color, { metal: 0.9, rough: 0.2 }) : gloss(look.color);
    this.feet.forEach(f => { f.material = limb; }); this.hands.forEach(h => { h.material = gloss(skin, { cc: 0.3, rough: 0.5 }); });
    this.buildFace(look.eyes);
    this.buildHat(look.hat);
  }
  buildFace(type) {
    this.face.clear();
    const black = new THREE.MeshBasicMaterial({ color: 0x1a1a2a }), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const e = new THREE.Group(); e.position.set(s * 0.115, 0.04, 0.29); e.lookAt(s * 0.4, 0.1, 2); this.face.add(e);
      if (type === 'happy' || type === 'sleepy') {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 16, Math.PI), black); arc.rotation.z = type === 'sleepy' ? Math.PI : 0; arc.position.y = type === 'sleepy' ? 0.02 : -0.01; e.add(arc);
      } else if (type === 'shades') {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0x0a2a55, metalness: 0.6, roughness: 0.05, clearcoat: 1 })); lens.scale.set(1.15, 0.8, 0.35); e.add(lens);
      } else {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), black); p.scale.set(0.85, 1.15, 0.5); e.add(p);
        const hl = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), white); hl.position.set(0.015, 0.025, 0.02); e.add(hl);
        if (type === 'sparkle') { const h2 = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), white); h2.position.set(-0.015, -0.02, 0.02); e.add(h2); p.scale.multiplyScalar(1.2); }
      }
      // rosy cheeks
      const ch = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), new THREE.MeshBasicMaterial({ color: 0xff8fa8, transparent: true, opacity: 0.45 }));
      ch.position.set(s * 0.19, -0.07, 0.255); ch.lookAt(s * 0.8, -0.2, 2); this.face.add(ch);
    }
    if (type === 'shades') { const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 0.015), black); br.position.set(0, 0.05, 0.31); this.face.add(br); }
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.013, 6, 16, Math.PI), black);
    mouth.position.set(0, -0.09, 0.3); mouth.rotation.z = Math.PI; mouth.rotation.x = -0.2; this.face.add(mouth); this.mouth = mouth;
  }
  buildHat(type) {
    const s = this.hatSlot; s.clear(); const L = this.look;
    const add = (geo, mat, p = [0, 0, 0], r = [0, 0, 0], sc) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); if (sc) m.scale.set(...sc); m.castShadow = true; s.add(m); return m; };
    const accent = new THREE.Color(L.color).offsetHSL(0.5, 0, 0).getStyle();
    switch (type) {
      case 'cap': add(new THREE.SphereGeometry(0.33, 24, 12, 0, 6.29, 0, 1.4), gloss('#29a8ff'), [0, -0.12, 0], [0, 0, 0], [1.02, 1, 1.02]); add(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 24, 1, false, 0, Math.PI), gloss('#1e88e5'), [0, -0.1, 0.22], [0.1, Math.PI / 2, 0], [1, 1, 1.4]); add(new THREE.SphereGeometry(0.035, 8, 8), gloss('#fff'), [0, 0.2, 0]); break;
      case 'beanie': add(new THREE.SphereGeometry(0.34, 24, 12, 0, 6.29, 0, 1.45), gloss(accent, { rough: 0.9, cc: 0 }), [0, -0.12, 0]); add(new THREE.TorusGeometry(0.31, 0.05, 8, 24), gloss(accent, { rough: 0.9, cc: 0 }), [0, -0.08, 0], [Math.PI / 2, 0, 0]); add(new THREE.SphereGeometry(0.08, 12, 10), gloss('#fff', { rough: 1, cc: 0 }), [0, 0.24, 0]); break;
      case 'party': add(new THREE.ConeGeometry(0.17, 0.42, 24), gloss('#ff4fa3'), [0.05, 0.15, 0], [0, 0, -0.2]); add(new THREE.SphereGeometry(0.05, 8, 8), gloss('#ffe14a'), [0.12, 0.37, 0]); break;
      case 'tophat': add(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 24), gloss('#1d1d28'), [0, 0.12, 0]); add(new THREE.CylinderGeometry(0.33, 0.33, 0.03, 24), gloss('#1d1d28'), [0, -0.05, 0]); add(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 24), gloss('#d42a4a'), [0, 0.0, 0]); break;
      case 'crown': { const g = gloss('#ffd24a', { metal: 1, rough: 0.2 }); add(new THREE.CylinderGeometry(0.22, 0.2, 0.14, 24, 1, true), g, [0, 0.02, 0]); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(new THREE.ConeGeometry(0.05, 0.12, 8), g, [Math.cos(a) * 0.21, 0.14, Math.sin(a) * 0.21]); add(new THREE.SphereGeometry(0.025, 8, 8), gloss(['#ff2d55', '#2d8cff', '#2dff8c'][i % 3]), [Math.cos(a) * 0.22, 0.03, Math.sin(a) * 0.22]); } break; }
      case 'propeller': add(new THREE.SphereGeometry(0.33, 24, 12, 0, 6.29, 0, 1.4), gloss('#ffcf33'), [0, -0.12, 0]); add(new THREE.CylinderGeometry(0.015, 0.015, 0.12), gloss('#888', { metal: 1 }), [0, 0.24, 0]); this.prop = add(new THREE.BoxGeometry(0.5, 0.01, 0.07), gloss('#ff3b3b'), [0, 0.3, 0]); break;
      case 'horns': add(new THREE.SphereGeometry(0.34, 24, 12, 0, 6.29, 0, 1.3), gloss('#9aa3ad', { metal: 0.8, rough: 0.3 }), [0, -0.12, 0]); for (const sd of [-1, 1]) add(new THREE.ConeGeometry(0.06, 0.3, 12), gloss('#fff8e1'), [sd * 0.3, 0.07, 0], [0, 0, -sd * 0.9]); break;
      case 'headphones': { const g = gloss('#222833'); add(new THREE.TorusGeometry(0.34, 0.025, 8, 24, Math.PI), g, [0, -0.15, 0], [0, 0, 0]); for (const sd of [-1, 1]) add(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 20), gloss('#29a8ff'), [sd * 0.34, -0.2, 0], [0, 0, Math.PI / 2]); break; }
      case 'bubble': add(new THREE.SphereGeometry(0.5, 32, 24), new THREE.MeshPhysicalMaterial({ color: 0xcff6ff, transmission: 0.9, roughness: 0.02, thickness: 0.05, transparent: true, opacity: 0.35, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.3 }), [0, -0.22, 0]); break;
      case 'halo': this.halo = add(new THREE.TorusGeometry(0.22, 0.03, 12, 32), new THREE.MeshStandardMaterial({ color: 0xffe680, emissive: 0xffcc33, emissiveIntensity: 1.2, metalness: 0.5 }), [0, 0.28, 0], [Math.PI / 2, 0, 0]); break;
    }
  }
  // hold a mesh in the right hand (club, paddle, cue)
  hold(obj) { this.held.clear(); if (obj) this.held.add(obj); }
  update(dt, moving = 0) {
    this.t += dt; const t = this.t;
    this.walk += dt * moving * 9; const w = this.walk;
    const bob = moving ? Math.abs(Math.sin(w)) * 0.06 : Math.sin(t * 2) * 0.012;
    this.body.position.y = 0.62 + bob; this.headPivot.position.y = 1.2 + bob * 1.1;
    this.body.scale.set(1 + Math.sin(t * 2) * 0.01, 1 - Math.sin(t * 2) * 0.01, 1);
    if (!this.posing) {
      this.feet[0].position.z = 0.04 + Math.sin(w) * 0.16 * moving; this.feet[1].position.z = 0.04 - Math.sin(w) * 0.16 * moving;
      this.feet[0].position.y = 0.08 + Math.max(0, Math.sin(w)) * 0.06 * moving; this.feet[1].position.y = 0.08 + Math.max(0, -Math.sin(w)) * 0.06 * moving;
      this.hands[0].position.set(-0.45, 0.62 + bob + Math.sin(t * 2.2) * 0.02, 0.05 - Math.sin(w) * 0.15 * moving);
      this.hands[1].position.set(0.45, 0.62 + bob + Math.sin(t * 2.2 + 1) * 0.02, 0.05 + Math.sin(w) * 0.15 * moving);
    }
    if (this.emote > 0) { // cheer: jump + hands up
      this.emote -= dt; const k = Math.sin((1 - this.emote / 1.5) * Math.PI * 3);
      this.root.position.y = Math.abs(k) * 0.3; this.hands.forEach((h, i) => h.position.set((i ? 1 : -1) * 0.4, 1.45 + Math.abs(k) * 0.1, 0.05));
      if (this.emote <= 0) this.root.position.y = 0;
    }
    if (this.sad > 0) { this.sad -= dt; this.headPivot.rotation.x = 0.35; if (this.sad <= 0) this.headPivot.rotation.x = 0; }
    if (this.prop) this.prop.rotation.y += dt * 18;
    if (this.halo) this.halo.position.y = 0.28 + Math.sin(t * 2) * 0.02;
  }
  cheer() { this.emote = 1.5; } frown() { this.sad = 2; }
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// Bot looks: deterministic from name
export function botLook(name) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pick = (a) => a[(h = (h * 1103515245 + 12345) >>> 0) % a.length];
  return { color: pick(['#ff7aa8', '#57d68d', '#ffb347', '#a98bff', '#2fd6c9', '#ff5a5a', '#ffd84a']), skin: pick(['#ffe0c8', '#f1c19a', '#c98d62', '#8d5a3b']), eyes: pick(['dot', 'happy', 'sparkle']), hat: pick(['none', 'cap', 'beanie', 'party', 'headphones']), shirt: pick(['plain', 'stripes', 'dots', 'aero']), ball: pick(['azure', 'cherry', 'galaxy']), cue: pick(['maple', 'carbon']), paddle: pick(['red', 'ocean', 'lime']), club: 'steel' };
}
export { gloss, canvasTex };
