// Procedural sky domes: gradient + sun/moon + fbm clouds + stars + optional aurora, with a day/night cycle.
import * as THREE from 'three';

const vert = `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix*vec4(position,0.0)).xyz); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }`;
const frag = `
uniform vec3 top, mid, bottom, sunColor; uniform vec3 sunDir; uniform float time, clouds, stars, aurora, night, cloudSpeed; uniform vec3 cloudTint;
varying vec3 vDir;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*n2(p); p*=2.03; a*=0.5; } return v; }
void main(){
  vec3 d = normalize(vDir); float y = d.y;
  vec3 col = y > 0.0 ? mix(mid, top, pow(clamp(y,0.0,1.0), 0.55)) : mix(mid, bottom, pow(clamp(-y*3.0,0.0,1.0),0.6));
  float sd = max(dot(d, normalize(sunDir)), 0.0);
  col += sunColor * (pow(sd, 900.0)*4.0 + pow(sd, 12.0)*0.35 + pow(sd,3.0)*0.12) * (1.0-night*0.85);
  // moon opposite to sun
  float md = max(dot(d, -normalize(sunDir)), 0.0); col += vec3(0.85,0.9,1.0) * pow(md, 1600.0) * 2.0 * night;
  if (y > 0.0) {
    // stars
    vec3 sp = d*220.0; float s = h(floor(sp.xz)+floor(sp.y)); s = step(0.996, s) * (0.6+0.4*sin(time*3.0+s*100.0));
    col += vec3(s) * stars * smoothstep(0.0,0.25,y);
    // aurora ribbons
    if (aurora > 0.0) { float a = fbm(vec2(d.x*3.0 + time*0.03, d.z*3.0)); float band = smoothstep(0.45,0.75,a) * smoothstep(0.05,0.35,y) * (1.0-smoothstep(0.5,0.9,y));
      col += mix(vec3(0.1,1.0,0.6), vec3(0.6,0.2,1.0), a) * band * aurora * 0.8; }
    // clouds (projected plane)
    vec2 uv = d.xz / (y + 0.12) * 1.3 + vec2(time*cloudSpeed, time*cloudSpeed*0.4);
    float c = fbm(uv); c = smoothstep(1.0-clouds, 1.0-clouds+0.35, c) * smoothstep(0.0, 0.2, y);
    vec3 cc = mix(cloudTint, vec3(1.0), 0.4) + sunColor*pow(sd,4.0)*0.6;
    col = mix(col, cc, c*0.85);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

// Keyframed palettes for time of day (0=midnight, .25=sunrise, .5=noon, .75=sunset)
const PAL = {
  night: { top: '#050a24', mid: '#1b2a5a', bottom: '#0b1230', sun: '#6080ff', cloud: '#26305a' },
  dawn: { top: '#3a6fd8', mid: '#ffb38a', bottom: '#5a4a7a', sun: '#ffb070', cloud: '#ffc2a8' },
  day: { top: '#1d8fff', mid: '#bfeaff', bottom: '#8fd3ff', sun: '#fff6d8', cloud: '#ffffff' },
  dusk: { top: '#2a3a9a', mid: '#ff8a5c', bottom: '#4a2a5a', sun: '#ff7a40', cloud: '#ff9a8a' },
};
const C = (s) => new THREE.Color(s);

export class Sky {
  // opts: {time:0..1, cycle:seconds per day (0 = fixed), clouds, aurora, palette overrides, cloudSpeed}
  constructor(scene, opts = {}) {
    this.opts = opts; this.time = opts.time ?? 0.45; this.cycle = opts.cycle || 0;
    this.uni = { top: { value: C('#000') }, mid: { value: C('#000') }, bottom: { value: C('#000') }, sunColor: { value: C('#fff') }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, time: { value: 0 }, clouds: { value: opts.clouds ?? 0.5 }, stars: { value: 0 }, aurora: { value: opts.aurora || 0 }, night: { value: 0 }, cloudTint: { value: C('#fff') }, cloudSpeed: { value: opts.cloudSpeed ?? 0.01 } };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.uni, side: THREE.BackSide, depthWrite: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -1; scene.add(this.mesh);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.4); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.02;
    const s = opts.shadowSize || 30; Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 200 });
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfe6ff, 0x6a8a5a, 1.0); scene.add(this.hemi);
    this.scene = scene; scene.fog = new THREE.Fog(0xffffff, opts.fogNear ?? 80, opts.fogFar ?? 400);
    this.shadowCenter = new THREE.Vector3(); this.update(0);
  }
  get isNight() { return this.uni.night.value > 0.5; }
  get daylight() { return 1 - this.uni.night.value; }
  update(dt) {
    if (this.cycle) this.time = (this.time + dt / this.cycle) % 1;
    const t = this.time, o = this.opts;
    this.uni.time.value += dt;
    // sun angle
    const ang = (t - 0.25) * Math.PI * 2; const elev = Math.sin(ang), az = Math.cos(ang);
    const dir = new THREE.Vector3(az * 0.8, elev, 0.45).normalize(); this.uni.sunDir.value.copy(dir);
    // blend palettes
    let a, b, k;
    const keys = [[0, 'night'], [0.22, 'night'], [0.28, 'dawn'], [0.36, 'day'], [0.66, 'day'], [0.74, 'dusk'], [0.8, 'night'], [1, 'night']];
    for (let i = 0; i < keys.length - 1; i++) if (t >= keys[i][0] && t <= keys[i + 1][0]) { a = PAL[keys[i][1]]; b = PAL[keys[i + 1][1]]; k = (t - keys[i][0]) / (keys[i + 1][0] - keys[i][0] || 1); break; }
    const ov = o.palette || {};
    const mix = (f) => C(ov[f] && o.fixedPalette ? ov[f] : a[f]).lerp(C(ov[f] && o.fixedPalette ? ov[f] : b[f]), k);
    this.uni.top.value.copy(mix('top')); this.uni.mid.value.copy(mix('mid')); this.uni.bottom.value.copy(mix('bottom'));
    this.uni.sunColor.value.copy(mix('sun')); this.uni.cloudTint.value.copy(mix('cloud'));
    const night = THREE.MathUtils.clamp(1 - (elev + 0.12) / 0.3, 0, 1); this.uni.night.value = night;
    this.uni.stars.value = night * (o.starBoost || 1);
    // lights follow
    const lightDir = elev > -0.05 ? dir : dir.clone().negate(); // moonlight at night
    this.sun.position.copy(this.shadowCenter).addScaledVector(lightDir, 80); this.sun.target.position.copy(this.shadowCenter);
    this.sun.color.copy(night > 0.5 ? C('#9fb4ff') : this.uni.sunColor.value);
    this.sun.intensity = THREE.MathUtils.lerp(2.6, 0.45, night) * (o.sunScale ?? 1);
    this.hemi.color.copy(this.uni.top.value).lerp(C('#ffffff'), 0.5); this.hemi.groundColor.set(o.ground || '#6a8a5a');
    this.hemi.intensity = THREE.MathUtils.lerp(1.1, 0.45, night) * (o.hemiScale ?? 1);
    this.scene.fog.color.copy(this.uni.mid.value);
  }
  follow(v) { this.shadowCenter.copy(v); }
}
