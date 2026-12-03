// Piezas de efectos "de cinemática" para el tablero 3D (arte propio, todo procedural):
// - GpuParticles: miles de partículas animadas en la GPU (solo se actualiza un uniform por fotograma).
// - fracture(): rompe una pieza en esquirlas reales (fractura por celdas de su malla).
// - Shards: física sencilla de esquirlas (gravedad, rebote, rozamiento, giro) con brillo en los bordes.
// - scorch / pillar: marca incandescente en el suelo y columna de luz.
// Guía de ritmo (skill vfx-fx, "FX timing brief"): anticipación → pico → cola.

import * as THREE from "three";

const WHITE = new THREE.Color(0xffffff);

// ---------- Partículas en GPU ----------
const PVS = `
attribute vec3 aVel; attribute float aLife; attribute float aSeed; attribute float aDelay;
uniform float uTime; uniform vec3 uOrigin; uniform float uGravity; uniform float uDrag; uniform float uSize; uniform float uSwirl; uniform float uFloor;
varying float vAge; varying float vSeed;
void main(){
  float t = max(0.0, uTime - aDelay);
  float age = clamp(t / aLife, 0.0, 1.0);
  vAge = (uTime < aDelay) ? 1.0 : age; vSeed = aSeed;
  float k = (1.0 - exp(-uDrag * t)) / max(uDrag, 0.001);
  vec3 p = uOrigin + aVel * k;
  p.y -= 0.5 * uGravity * t * t;
  float sw = uSwirl * t;
  p.x += sin(aSeed * 31.0 + t * 3.0) * sw;
  p.z += cos(aSeed * 17.0 + t * 2.6) * sw;
  p.y = max(p.y, uFloor);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * (0.35 + 0.65 * fract(aSeed * 7.13)) * (1.0 - age * 0.7) * (280.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PFS = `
uniform vec3 uColorA; uniform vec3 uColorB; uniform float uFade; uniform float uCore; uniform float uAlpha;
varying float vAge; varying float vSeed;
void main(){
  if (vAge >= 1.0) discard;
  vec2 d = gl_PointCoord - 0.5; float r = length(d);
  float a = smoothstep(0.5, 0.0, r);
  float core = smoothstep(0.18, 0.0, r);
  vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.55, vAge)) + core * uCore;
  gl_FragColor = vec4(col, a * (1.0 - vAge) * uFade * uAlpha);
}`;

export interface ParticleOpts {
  n: number;
  speed: [number, number]; // rapidez
  up: [number, number]; // componente vertical
  life: [number, number];
  gravity: number;
  drag: number;
  size: number;
  swirl?: number;
  spread?: number; // radio inicial
  delay?: number; // retraso máximo aleatorio por partícula
  colorA: THREE.Color; // color al nacer (caliente)
  colorB: THREE.Color; // color al morir
  dir?: "sphere" | "ring" | "up";
  blend?: "add" | "normal"; // humo y polvo: normal (no suma luz)
  alpha?: number;
}

// Multiplicador global de partículas según la calidad elegida en Ajustes.
export const particleScale = { v: 1 };

export class GpuParticles {
  points: THREE.Points;
  mat: THREE.ShaderMaterial;
  t = 0;
  maxLife: number;
  constructor(origin: THREE.Vector3, o: ParticleOpts) {
    o = { ...o, n: Math.max(8, Math.round(o.n * particleScale.v)) };
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(o.n * 3), vel = new Float32Array(o.n * 3), life = new Float32Array(o.n), seed = new Float32Array(o.n), delay = new Float32Array(o.n);
    const r = (a: [number, number]) => a[0] + Math.random() * (a[1] - a[0]);
    for (let i = 0; i < o.n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = r(o.speed);
      let vx = Math.cos(a) * sp, vz = Math.sin(a) * sp, vy = r(o.up);
      if (o.dir === "sphere") {
        const u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u);
        vx = Math.cos(a) * s * sp; vz = Math.sin(a) * s * sp; vy = Math.abs(u) * sp + r(o.up);
      } else if (o.dir === "up") {
        vx *= 0.25; vz *= 0.25;
      }
      const sr = (o.spread ?? 0) * Math.sqrt(Math.random());
      pos.set([Math.cos(a) * sr, Math.random() * (o.spread ?? 0) * 0.5, Math.sin(a) * sr], i * 3);
      vel.set([vx, vy, vz], i * 3);
      life[i] = r(o.life);
      seed[i] = Math.random();
      delay[i] = Math.random() * (o.delay ?? 0);
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aVel", new THREE.BufferAttribute(vel, 3));
    g.setAttribute("aLife", new THREE.BufferAttribute(life, 1));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    g.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOrigin: { value: origin.clone() },
        uGravity: { value: o.gravity },
        uDrag: { value: o.drag },
        uSize: { value: o.size },
        uSwirl: { value: o.swirl ?? 0 },
        uFloor: { value: 0.12 },
        uColorA: { value: o.colorA.clone() },
        uColorB: { value: o.colorB.clone() },
        uFade: { value: 1 },
        uCore: { value: o.blend === "normal" ? 0 : 0.35 },
        uAlpha: { value: o.alpha ?? (o.blend === "normal" ? 0.5 : 0.8) },
      },
      vertexShader: PVS.replace("vec3 p = uOrigin + aVel * k;", "vec3 p = uOrigin + position + aVel * k;"),
      fragmentShader: PFS,
      transparent: true,
      depthWrite: false,
      blending: o.blend === "normal" ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.maxLife = o.life[1] + (o.delay ?? 0);
  }
  update(dt: number) {
    this.t += dt;
    this.mat.uniforms.uTime.value = this.t;
    return this.t < this.maxLife;
  }
  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------- Fractura por celdas ----------
// Reparte los triángulos de la pieza entre N semillas (la más cercana) y crea una esquirla por celda.
export function fracture(src: THREE.Object3D, cells: number): { geo: THREE.BufferGeometry; center: THREE.Vector3; isBase: boolean }[] {
  src.updateMatrixWorld(true);
  const tris: { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; n: THREE.Vector3; base: boolean }[] = [];
  const box = new THREE.Box3();
  src.traverse((ch) => {
    const m = ch as THREE.Mesh;
    if (!m.isMesh) return;
    const name = (Array.isArray(m.material) ? m.material[0] : m.material)?.name ?? "";
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      const b = new THREE.Vector3().fromBufferAttribute(p, i + 1).applyMatrix4(m.matrixWorld);
      const c = new THREE.Vector3().fromBufferAttribute(p, i + 2).applyMatrix4(m.matrixWorld);
      const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
      tris.push({ a, b, c, n, base: name.startsWith("base") });
      box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    }
  });
  const size = box.getSize(new THREE.Vector3());
  const seeds = Array.from({ length: cells }, () =>
    new THREE.Vector3(box.min.x + Math.random() * size.x, box.min.y + Math.random() * size.y, box.min.z + Math.random() * size.z),
  );
  const buckets: (typeof tris)[] = seeds.map(() => []);
  for (const t of tris) {
    const cx = (t.a.x + t.b.x + t.c.x) / 3, cy = (t.a.y + t.b.y + t.c.y) / 3, cz = (t.a.z + t.b.z + t.c.z) / 3;
    let best = 0, bd = Infinity;
    seeds.forEach((s, i) => {
      // celdas algo estiradas en vertical: esquirlas más alargadas, como cristal/laca
      const d = (s.x - cx) ** 2 + ((s.y - cy) * 0.6) ** 2 + (s.z - cz) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    buckets[best].push(t);
  }
  const out: { geo: THREE.BufferGeometry; center: THREE.Vector3; isBase: boolean }[] = [];
  for (const b of buckets) {
    if (b.length < 2) continue;
    const center = new THREE.Vector3();
    b.forEach((t) => center.add(t.a).add(t.b).add(t.c));
    center.divideScalar(b.length * 3);
    const pos = new Float32Array(b.length * 9), nor = new Float32Array(b.length * 9);
    b.forEach((t, i) => {
      [t.a, t.b, t.c].forEach((v, j) => {
        pos.set([v.x - center.x, v.y - center.y, v.z - center.z], i * 9 + j * 3);
        nor.set([t.n.x, t.n.y, t.n.z], i * 9 + j * 3);
      });
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    const baseCount = b.filter((t) => t.base).length;
    out.push({ geo, center, isBase: baseCount > b.length / 2 });
  }
  return out;
}

// ---------- Esquirlas con física ----------
// Física sencilla para juego (skill physics-sim: "debris shard": convexa, masa baja, rozamiento 0.6, rebote bajo).
export class Shards {
  group = new THREE.Group();
  private items: { m: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; rest: number }[] = [];
  private t = 0;
  constructor(
    pieces: { obj: THREE.Object3D; center: THREE.Vector3 }[],
    origin: THREE.Vector3,
    power: number,
    private floorY: number,
    private mats: { m: THREE.Material & { emissiveIntensity?: number; opacity: number }; glow: number }[],
  ) {
    for (const p of pieces) {
      p.obj.position.copy(origin).add(p.center);
      const out = p.center.clone().setY(0);
      if (out.lengthSq() < 1e-4) out.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      out.normalize();
      const v = out.multiplyScalar((1.5 + Math.random() * 4.5) * power);
      v.y = (2 + p.center.y * 2.2 + Math.random() * 3.5) * power;
      const w = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16 * power);
      this.items.push({ m: p.obj, v, w, rest: 0 });
      this.group.add(p.obj);
    }
  }
  update(dt: number) {
    this.t += dt;
    for (const it of this.items) {
      if (it.rest > 0.4) continue;
      it.v.y -= 20 * dt;
      it.m.position.addScaledVector(it.v, dt);
      it.m.rotation.x += it.w.x * dt;
      it.m.rotation.y += it.w.y * dt;
      it.m.rotation.z += it.w.z * dt;
      if (it.m.position.y < this.floorY) {
        it.m.position.y = this.floorY;
        it.v.y *= -0.3;
        it.v.x *= 0.6;
        it.v.z *= 0.6;
        it.w.multiplyScalar(0.5);
        if (Math.abs(it.v.y) < 0.6) it.rest += dt;
      }
    }
    // las caras de corte se enfrían: el brillo baja
    const cool = Math.max(0, 1 - this.t / 1.1);
    for (const { m, glow } of this.mats) if (m.emissiveIntensity !== undefined) m.emissiveIntensity = glow * cool;
    if (this.t > 2.3) {
      const k = Math.min(1, (this.t - 2.3) / 0.7);
      for (const { m } of this.mats) m.opacity = 1 - k;
      for (const it of this.items) it.m.position.y -= dt * 0.35;
    }
    return this.t < 3.0;
  }
  dispose() {
    this.mats.forEach(({ m }) => m.dispose());
  }
}

// ---------- Marca incandescente en el suelo ----------
export function radialTexture(stops: [number, string][]) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const g = cv.getContext("2d")!;
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach(([o, c]) => grd.addColorStop(o, c));
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  // grietas: rayas irregulares desde el centro
  g.globalCompositeOperation = "lighter";
  g.strokeStyle = "rgba(255,255,255,0.55)";
  for (let i = 0; i < 14; i++) {
    let x = 128, y = 128, a = Math.random() * Math.PI * 2;
    g.lineWidth = 1 + Math.random() * 2;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 8; s++) {
      a += (Math.random() - 0.5) * 0.9;
      x += Math.cos(a) * 12;
      y += Math.sin(a) * 12;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return new THREE.CanvasTexture(cv);
}
