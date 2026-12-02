import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// Efectos animados hechos en Blender/Sketchfab (GLB con animación). Se cargan una vez y
// cada uso crea una copia con sus propios materiales para poder teñirla y desvanecerla.

export type VfxName = "explosion" | "ring" | "aperture" | "tomes";

const FILES: Record<VfxName, string> = {
  explosion: "/models/explosion.glb",
  ring: "/models/magic-ring-red.glb",
  aperture: "/models/aperture.glb",
  tomes: "/models/tomes.glb",
};

interface Tpl {
  scene: THREE.Object3D;
  clip: THREE.AnimationClip | null;
}

export interface VfxOpts {
  at: THREE.Vector3;
  scale: number;
  speed?: number; // velocidad de reproducción
  loop?: boolean;
  tint?: THREE.Color | null; // mezcla el color de los materiales hacia este
  tintAmount?: number;
  additive?: boolean;
  intensity?: number; // multiplicador de brillo (color/emisivo)
  only?: (o: THREE.Object3D) => boolean; // mallas a mostrar (p. ej. un solo tomo del conjunto)
  recenter?: boolean; // centra en X/Z lo que queda visible
  lift?: number;
}

export interface VfxHandle {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  action: THREE.AnimationAction | null;
  mats: THREE.Material[];
  duration: number;
  fade: number; // 0..1, opacidad global
  glow: number; // multiplicador de brillo en vivo
  update(dt: number): void;
  dispose(): void;
}

export class VfxLib {
  private tpls = new Map<VfxName, Tpl>();
  private waiting = new Map<VfxName, ((t: Tpl) => void)[]>();

  constructor() {
    const loader = new GLTFLoader();
    (Object.keys(FILES) as VfxName[]).forEach((n) =>
      loader.load(
        FILES[n],
        (g) => {
          const t = { scene: g.scene, clip: g.animations[0] ?? null };
          this.tpls.set(n, t);
          (this.waiting.get(n) ?? []).forEach((f) => f(t));
          this.waiting.delete(n);
        },
        undefined,
        () => {}, // si falta un modelo, el juego sigue con los efectos procedurales
      ),
    );
  }

  ready(n: VfxName) {
    return this.tpls.has(n);
  }

  // Llama a cb cuando el modelo esté cargado (o ya, si lo está).
  when(n: VfxName, cb: () => void) {
    if (this.tpls.has(n)) cb();
    else this.waiting.set(n, [...(this.waiting.get(n) ?? []), () => cb()]);
  }

  spawn(n: VfxName, o: VfxOpts): VfxHandle | null {
    const tpl = this.tpls.get(n);
    if (!tpl) return null;
    const inner = tpl.scene.clone(true);
    const mats: THREE.Material[] = [];
    const base = new Map<THREE.Material, { color?: THREE.Color; emissive?: THREE.Color; opacity: number }>();
    inner.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      if (o.only && !o.only(m)) {
        m.visible = false;
        return;
      }
      m.frustumCulled = false;
      const list = (Array.isArray(m.material) ? m.material : [m.material]).map((src) => {
        const mat = src.clone() as THREE.MeshStandardMaterial;
        mat.transparent = true;
        mat.depthWrite = !o.additive && !src.transparent ? src.depthWrite : false;
        if (o.additive) mat.blending = THREE.AdditiveBlending;
        mat.side = THREE.DoubleSide;
        if (o.tint && mat.color) mat.color.lerp(o.tint, o.tintAmount ?? 0.6);
        if (o.tint && mat.emissive) mat.emissive.lerp(o.tint, o.tintAmount ?? 0.6);
        base.set(mat, { color: mat.color?.clone(), emissive: mat.emissive?.clone(), opacity: mat.opacity });
        mats.push(mat);
        return mat;
      });
      m.material = Array.isArray(m.material) ? list : list[0];
    });
    const root = new THREE.Group();
    root.add(inner);
    inner.scale.setScalar(o.scale);
    if (o.recenter) {
      inner.updateMatrixWorld(true);
      const box = new THREE.Box3();
      inner.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.visible) box.expandByObject(obj);
      });
      if (!box.isEmpty()) {
        const c = box.getCenter(new THREE.Vector3());
        inner.position.set(-c.x, -box.min.y, -c.z);
      }
    }
    root.position.copy(o.at);
    if (o.lift) root.position.y += o.lift;

    let mixer: THREE.AnimationMixer | null = null;
    let action: THREE.AnimationAction | null = null;
    if (tpl.clip) {
      mixer = new THREE.AnimationMixer(inner);
      action = mixer.clipAction(tpl.clip);
      action.setLoop(o.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      action.clampWhenFinished = true;
      action.timeScale = o.speed ?? 1;
      action.play();
    }
    const intensity = o.intensity ?? 1;
    const h: VfxHandle = {
      root,
      mixer,
      action,
      mats,
      duration: tpl.clip ? tpl.clip.duration / (o.speed ?? 1) : 2,
      fade: 1,
      glow: 1,
      update(dt) {
        mixer?.update(dt);
        const g = intensity * h.glow;
        for (const m of mats) {
          const b = base.get(m)!;
          const sm = m as THREE.MeshStandardMaterial;
          if (b.color && sm.color) sm.color.copy(b.color).multiplyScalar(Math.min(g, 1.6));
          if (b.emissive && sm.emissive) sm.emissive.copy(b.emissive).multiplyScalar(g);
          m.opacity = b.opacity * h.fade;
        }
      },
      dispose() {
        root.removeFromParent();
        mats.forEach((m) => m.dispose());
        mixer?.stopAllAction();
      },
    };
    h.update(0);
    return h;
  }
}
