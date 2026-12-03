// Efectos 3D en tiempo real dentro del tablero (arte propio, procedural):
// rayos que caen del cielo con ramas y parpadeo, destello de luz, ondas expansivas,
// cúpula de energía, carga de partículas en espiral, chispas eléctricas y temblor de cámara.
// Estilo inspirado en VFX de anime/juego (rayos azulados, ondas, polvo), sin recursos de terceros.

import * as THREE from "three";

type Upd = (dt: number) => boolean; // devuelve false cuando termina

const WHITE = new THREE.Color(0xffffff);

function glowTexture() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.25, "rgba(255,255,255,0.55)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

// Camino quebrado de un rayo (desplazamiento del punto medio).
function boltPath(a: THREE.Vector3, b: THREE.Vector3, rough: number, depth = 6): THREE.Vector3[] {
  let pts = [a.clone(), b.clone()];
  let off = rough;
  for (let d = 0; d < depth; d++) {
    const next: THREE.Vector3[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const m = p.clone().lerp(q, 0.5);
      m.x += (Math.random() - 0.5) * off;
      m.z += (Math.random() - 0.5) * off;
      m.y += (Math.random() - 0.5) * off * 0.3;
      next.push(p, m);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
    off *= 0.55;
  }
  return pts;
}

function tubeFrom(pts: THREE.Vector3[], radius: number) {
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  return new THREE.TubeGeometry(path, pts.length * 2, radius, 5, false);
}

const fresnelVS = `
varying vec3 vN; varying vec3 vV;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`;
const fresnelFS = `
uniform vec3 uColor; uniform float uAlpha; varying vec3 vN; varying vec3 vV;
void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2); gl_FragColor = vec4(uColor * (0.4 + 1.6*f), (0.15 + f) * uAlpha); }`;

export class Fx3D {
  private ups: Upd[] = [];
  private glowTex = glowTexture();
  trauma = 0;
  exposureKick = 0;

  private lights: THREE.PointLight[] = [];
  private nextLight = 0;
  private parts: { update: (dt: number) => boolean; dispose: () => void; points: THREE.Object3D }[] = [];

  constructor(private scene: THREE.Scene) {
    // Pool fijo de luces: añadir o quitar luces obliga a recompilar los shaders (tirones de 300 ms).
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 14, 1.6);
      scene.add(l);
      this.lights.push(l);
    }
  }

  // Sistema de partículas en GPU (GpuParticles u otro con la misma forma).
  particles(p: { update: (dt: number) => boolean; dispose: () => void; points: THREE.Object3D }) {
    this.scene.add(p.points);
    this.add((dt) => {
      if (p.update(dt)) return true;
      this.scene.remove(p.points);
      p.dispose();
      return false;
    });
  }

  // Cualquier cosa con update/dispose que viva en la escena (esquirlas, etc.).
  object(o: THREE.Object3D, update: (dt: number) => boolean, dispose: () => void) {
    this.scene.add(o);
    this.add((dt) => {
      if (update(dt)) return true;
      this.scene.remove(o);
      dispose();
      return false;
    });
  }

  add(u: Upd) {
    this.ups.push(u);
  }

  rdt = 0; // tiempo real del fotograma (sin cámara lenta)
  update(dt: number, rdt = dt) {
    this.rdt = rdt;
    // Lo que se añada durante este recorrido (p. ej. un later() que lanza un destello) no se puede perder.
    const cur = this.ups;
    this.ups = [];
    const keep = cur.filter((u) => u(dt));
    this.ups = keep.concat(this.ups);
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    this.exposureKick = Math.max(0, this.exposureKick - rdt * 3);
  }

  // Desplazamiento de cámara para el temblor (trauma²: suave al final, violento al principio).
  shakeOffset(time: number) {
    const s = this.trauma * this.trauma;
    if (s <= 0) return null;
    const n = (f: number, o: number) => Math.sin(time * f + o) * 0.6 + Math.sin(time * f * 2.3 + o * 1.7) * 0.4;
    return { x: n(47, 1) * s * 0.9, y: n(53, 5) * s * 0.7, roll: n(41, 9) * s * 0.04 };
  }

  addTrauma(v: number) {
    this.trauma = Math.min(1, this.trauma + v);
  }

  // ---------- Piezas básicas ----------

  bolt(from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color, dur = 0.45, width = 1, branches = 3) {
    const group = new THREE.Group();
    const core = new THREE.MeshBasicMaterial({ color: WHITE, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const glow = new THREE.MeshBasicMaterial({ color: color.clone().lerp(WHITE, 0.15).multiplyScalar(2), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const haze = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.5), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.scene.add(group);
    let t = 0, regen = 0;
    const build = () => {
      group.children.forEach((c) => (c as THREE.Mesh).geometry.dispose());
      group.clear();
      const main = boltPath(from, to, from.distanceTo(to) * 0.22);
      group.add(new THREE.Mesh(tubeFrom(main, 0.035 * width), core));
      group.add(new THREE.Mesh(tubeFrom(main, 0.17 * width), glow));
      group.add(new THREE.Mesh(tubeFrom(main, 0.55 * width), haze));
      for (let b = 0; b < branches; b++) {
        const i = 4 + Math.floor(Math.random() * (main.length - 12));
        const s = main[i];
        const e = s.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, -1 - Math.random() * 2.5, (Math.random() - 0.5) * 3));
        const br = boltPath(s, e, 0.8, 4);
        group.add(new THREE.Mesh(tubeFrom(br, 0.02 * width), core));
        group.add(new THREE.Mesh(tubeFrom(br, 0.07 * width), glow));
      }
    };
    build();
    this.add((dt) => {
      t += dt;
      regen -= dt;
      if (regen <= 0) {
        build(); // parpadeo: el rayo cambia de forma varias veces
        regen = 0.045 + Math.random() * 0.04;
      }
      const k = t / dur;
      const flick = 0.6 + Math.random() * 0.4;
      const fade = k < 0.15 ? 1 : Math.max(0, 1 - (k - 0.15) / 0.85);
      core.opacity = fade * flick;
      glow.opacity = 0.7 * fade * flick;
      haze.opacity = 0.2 * fade;
      if (k >= 1) {
        group.children.forEach((c) => (c as THREE.Mesh).geometry.dispose());
        this.scene.remove(group);
        return false;
      }
      return true;
    });
  }

  flash(at: THREE.Vector3, color: THREE.Color, power = 120, dur = 0.4) {
    // Valentin lo veía demasiado blanco: todos los destellos a la mitad de fuerza.
    power *= 0.5;
    const l = this.lights[this.nextLight++ % this.lights.length];
    l.color.copy(color).lerp(WHITE, 0.4);
    l.intensity = power;
    l.position.copy(at).add(new THREE.Vector3(0, 1.2, 0));
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: color.clone().lerp(WHITE, 0.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    spr.position.copy(l.position);
    spr.scale.setScalar(1.5);
    this.scene.add(spr);
    let t = 0;
    // El destello va en tiempo real: aunque el juego esté a cámara lenta, la luz es un golpe corto.
    this.add(() => {
      t += this.rdt;
      const k = Math.min(1, t / dur);
      l.intensity = power * Math.pow(1 - k, 3);
      spr.material.opacity = 0.38 * Math.pow(1 - k, 2);
      spr.scale.setScalar(1.5 + k * 2.5);
      if (k >= 1) {
        l.intensity = 0;
        this.scene.remove(spr);
        spr.material.dispose();
        return false;
      }
      return true;
    });
  }

  shockwave(at: THREE.Vector3, color: THREE.Color, maxR = 4, dur = 0.55, delay = 0) {
    const mat = new THREE.MeshBasicMaterial({ color: color.clone().lerp(WHITE, 0.3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 72).rotateX(-Math.PI / 2), mat);
    m.position.copy(at).setY(0.16);
    this.scene.add(m);
    let t = -delay;
    this.add((dt) => {
      t += dt;
      if (t < 0) return true;
      const k = Math.min(1, t / dur);
      const e = 1 - Math.pow(1 - k, 3);
      m.scale.setScalar(0.2 + e * maxR);
      mat.opacity = (1 - k) * 0.9;
      if (k >= 1) {
        this.scene.remove(m);
        m.geometry.dispose();
        mat.dispose();
        return false;
      }
      return true;
    });
  }

  dome(at: THREE.Vector3, color: THREE.Color, maxR = 3, dur = 0.7) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color.clone().lerp(WHITE, 0.25) }, uAlpha: { value: 1 } },
      vertexShader: fresnelVS,
      fragmentShader: fresnelFS,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    m.position.copy(at).setY(0.1);
    this.scene.add(m);
    let t = 0;
    this.add((dt) => {
      t += dt;
      const k = Math.min(1, t / dur);
      const e = 1 - Math.pow(1 - k, 4);
      m.scale.set(0.3 + e * maxR, (0.3 + e * maxR) * 0.85, 0.3 + e * maxR);
      mat.uniforms.uAlpha.value = Math.pow(1 - k, 1.4);
      if (k >= 1) {
        this.scene.remove(m);
        m.geometry.dispose();
        mat.dispose();
        return false;
      }
      return true;
    });
  }

  // Chispas eléctricas: salen disparadas, caen con gravedad y rebotan en el tablero.
  sparks(at: THREE.Vector3, color: THREE.Color, n = 90, power = 1) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos.set([at.x, 0.4, at.z], i * 3);
      const a = Math.random() * Math.PI * 2, sp = (1.5 + Math.random() * 6) * power;
      vel.set([Math.cos(a) * sp, (1.5 + Math.random() * 6) * power, Math.sin(a) * sp], i * 3);
      const c = Math.random() < 0.35 ? WHITE : color.clone().lerp(WHITE, 0.3);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 0.13, vertexColors: true, map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const pts = new THREE.Points(g, mat);
    this.scene.add(pts);
    let life = 1.2;
    this.add((dt) => {
      life -= dt;
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) {
        vel[i * 3 + 1] -= 14 * dt;
        p.array[i * 3] += vel[i * 3] * dt;
        p.array[i * 3 + 1] += vel[i * 3 + 1] * dt;
        p.array[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (p.array[i * 3 + 1] < 0.12) {
          p.array[i * 3 + 1] = 0.12;
          vel[i * 3 + 1] *= -0.35;
          vel[i * 3] *= 0.6;
          vel[i * 3 + 2] *= 0.6;
        }
      }
      p.needsUpdate = true;
      mat.opacity = Math.min(1, life / 0.5);
      if (life <= 0) {
        this.scene.remove(pts);
        g.dispose();
        mat.dispose();
        return false;
      }
      return true;
    });
  }

  // Energía que se arremolina y converge hacia un punto (carga antes del golpe).
  charge(at: THREE.Vector3, color: THREE.Color, dur = 0.7, n = 160) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const seed = Array.from({ length: n }, () => ({ a: Math.random() * Math.PI * 2, r: 2.5 + Math.random() * 3.5, h: Math.random() * 4, s: 0.7 + Math.random() * 0.6 }));
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ size: 0.12, color: color.clone().lerp(WHITE, 0.4), map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const pts = new THREE.Points(g, mat);
    this.scene.add(pts);
    let t = 0;
    this.add((dt) => {
      t += dt;
      const k = Math.min(1, t / dur);
      const e = k * k;
      seed.forEach((s, i) => {
        const a = s.a + k * 6 * s.s;
        const r = s.r * (1 - e);
        pos[i * 3] = at.x + Math.cos(a) * r;
        pos[i * 3 + 1] = 0.6 + s.h * (1 - e);
        pos[i * 3 + 2] = at.z + Math.sin(a) * r;
      });
      g.attributes.position.needsUpdate = true;
      mat.opacity = Math.min(1, k * 3);
      if (k >= 1) {
        this.scene.remove(pts);
        g.dispose();
        mat.dispose();
        return false;
      }
      return true;
    });
  }

  // Arcos eléctricos que chisporrotean alrededor de un punto (jaque).
  crackle(at: THREE.Vector3, color: THREE.Color, dur = 1.2) {
    let t = 0, next = 0;
    this.add((dt) => {
      t += dt;
      next -= dt;
      if (next <= 0 && t < dur) {
        const a = Math.random() * Math.PI * 2;
        const from = at.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, 0.3 + Math.random() * 1.8, Math.sin(a) * 0.9));
        const to = at.clone().add(new THREE.Vector3(Math.cos(a + 2) * 0.9, 0.3 + Math.random() * 1.8, Math.sin(a + 2) * 0.9));
        this.bolt(from, to, color, 0.16, 0.45, 0);
        next = 0.06 + Math.random() * 0.08;
      }
      return t < dur;
    });
  }

  later(sec: number, fn: () => void) {
    let t = 0;
    this.add((dt) => {
      t += dt;
      if (t >= sec) {
        fn();
        return false;
      }
      return true;
    });
  }

  // ---------- Combinaciones ----------

  // Golpe de rayo sobre una casilla. big = versión para dama, coronación o victoria.
  strike(at: THREE.Vector3, color: THREE.Color, big = false) {
    const sky = (spread: number) => at.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, 12 + Math.random() * 3, (Math.random() - 0.5) * spread));
    const target = at.clone().setY(0.2);
    const hit = () => {
      this.bolt(sky(4), target, color, big ? 0.6 : 0.4, big ? 1.6 : 1, big ? 5 : 3);
      this.flash(at, color, big ? 260 : 110, big ? 0.55 : 0.35);
      this.shockwave(at, color, big ? 6 : 3.2, big ? 0.7 : 0.45);
      this.sparks(at, color, big ? 170 : 80, big ? 1.4 : 1);
      this.addTrauma(big ? 0.85 : 0.45);
      this.exposureKick = big ? 1.2 : 0.5;
    };
    if (!big) return hit();
    // Carga → golpe principal → réplicas → cúpula y segunda onda
    this.charge(at, color, 0.75);
    this.crackle(at, color, 0.75);
    this.later(0.75, () => {
      hit();
      this.dome(at, color, 3.6, 0.8);
      this.shockwave(at, WHITE, 8, 0.9, 0.12);
    });
    this.later(0.95, () => this.bolt(sky(6), target, color, 0.35, 1, 2));
    this.later(1.1, () => {
      this.bolt(sky(6), target, color, 0.3, 0.9, 2);
      this.addTrauma(0.3);
    });
  }

  // Tormenta para la victoria: rayos por todo el tablero.
  storm(color: THREE.Color, center: THREE.Vector3) {
    for (let i = 0; i < 9; i++)
      this.later(i * 0.16, () => {
        const p = new THREE.Vector3((Math.random() - 0.5) * 11, 0, (Math.random() - 0.5) * 11);
        this.bolt(p.clone().setY(13), p.clone().setY(0.2), color, 0.35, 1.1, 2);
        this.flash(p, color, 90, 0.3);
        this.shockwave(p, color, 2.5, 0.4);
        this.addTrauma(0.2);
      });
    this.later(1.5, () => this.strike(center, color, true));
  }
}
