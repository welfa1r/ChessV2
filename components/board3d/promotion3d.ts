// Coronación "premium" en el tablero 3D (arte propio hecho en Blender: scripts/blender/promotion_assets.py
// → public/models/promotion.glb con el círculo rúnico, la cinta de energía y la corona de oro).
//
// Fases (segundos de juego; el tiempo va a cámara lenta en la carga y en el estallido):
//   1. Carga (0–0,9): el círculo rúnico se dibuja bajo la casilla y gira; motas doradas suben en espiral;
//      tres cintas de energía del color del reino crecen enroscándose alrededor.
//   2. Transformación (0,9–1,35): la corona de oro baja girando; la pieza nueva nace dentro de las cintas.
//   3. Revelación (1,35): la corona se posa y estalla en chispas de oro, onda y destello cortos, título.
//   4. Recuperación (1,35–3,2): purpurina que cae despacio y el círculo se apaga girando.
// Sin pantallazo blanco: destello corto y pequeño, partículas finas (≤ 0,12) y materiales sin sobreexponer.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Player } from "@/lib/chess4";
import type { Fx3D } from "./fx3d";
import { GpuParticles } from "./cine3d";
import type { VfxLib } from "./vfxModels";

export interface PromotionCtx {
  scene: THREE.Scene;
  fx: Fx3D;
  diveTo: (at: THREE.Vector3, hold: number) => void;
  slowMo: (target: number, ramp: number) => void;
  setTitle: (t: { key: number; text: string; sub: string; color: string }) => void;
  vfx?: VfxLib;
}

export interface PromotionOpts {
  at: THREE.Vector3; // centro de la casilla (y = 0; las casillas tienen la cara a 0,1)
  owner: Player;
  to: "Q" | "R" | "B" | "N";
  hex: string; // color del reino
  piece?: THREE.Object3D; // la pieza nueva ya colocada en la casilla
}

const SUBTITLE: Record<PromotionOpts["to"], string> = {
  Q: "Nace una Dama",
  R: "Se alza una Torre",
  B: "Un Alfil toma el báculo",
  N: "Un Caballo se une a la carga",
};

const GOLD = new THREE.Color(0xffd37a);
const WARM = new THREE.Color(0xfff1c8);

// ---------- Recursos de Blender (se cargan una vez al importar el módulo) ----------
interface Assets {
  circle: THREE.Mesh;
  ribbon: THREE.Mesh;
  crown: THREE.Object3D;
}
let assets: Assets | null = null;
if (typeof window !== "undefined") {
  new GLTFLoader().load(
    "/models/promotion.glb",
    (g) => {
      const find = (n: string) => g.scene.getObjectByName(n);
      const circle = find("Circulo") as THREE.Mesh | undefined;
      const ribbon = find("Cinta") as THREE.Mesh | undefined;
      const crown = find("Corona");
      if (circle && ribbon && crown) assets = { circle, ribbon, crown };
    },
    undefined,
    () => {}, // sin recursos, la coronación sigue con partículas
  );
}

const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOutBack = (k: number) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

// Material que suma luz, teñido, con la textura blanca + alfa de Blender.
function glowMat(src: THREE.Material | THREE.Material[], color: THREE.Color, opacity: number) {
  // Blender exporta la textura como emisiva (emissiveMap), no como color base.
  const m0 = (Array.isArray(src) ? src[0] : src) as THREE.MeshStandardMaterial;
  const map = m0.map ?? m0.emissiveMap ?? null;
  return new THREE.MeshBasicMaterial({
    map: map ? map.clone() : null,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export function playPromotion(ctx: PromotionCtx, o: PromotionOpts): void {
  const { scene, fx } = ctx;
  const col = new THREE.Color(o.hex);
  const tint = col.clone().lerp(WARM, 0.25);
  const at = o.at.clone();
  const disposers: (() => void)[] = [];
  const group = new THREE.Group();
  group.position.copy(at);
  scene.add(group);

  ctx.diveTo(at, 2.8);
  ctx.slowMo(0.55, 0.2);

  // La pieza nueva espera escondida hasta la transformación.
  // El tablero hace aparecer el modelo nuevo con su propio "pop" de escala; para que no se adelante,
  // la pieza queda invisible hasta la transformación y luego manda esta animación (escala final 1).
  const piece = o.piece;
  const pieceScale = piece ? new THREE.Vector3(1, 1, 1) : null;
  let pieceTop = 1.1; // altura de la pieza (para posar la corona encima)
  if (piece) {
    // Altura propia de la pieza, medida en su espacio local con escala 1 (no vale la caja en el mundo:
    // la pieza puede seguir en el aire terminando el salto o con la escala del "pop" de aparición).
    piece.updateMatrixWorld(true);
    const inv = piece.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    piece.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox!.clone().applyMatrix4(inv.clone().multiply(mesh.matrixWorld));
      box.union(b);
    });
    if (Number.isFinite(box.max.y)) pieceTop = Math.min(2.4, Math.max(0.5, box.max.y));
    piece.visible = false;
  }

  // ---------- 1) Carga ----------
  let circle: THREE.Mesh | null = null;
  let circleMat: THREE.MeshBasicMaterial | null = null;
  const ribbons: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }[] = [];
  let crown: THREE.Object3D | null = null;

  if (assets) {
    // Círculo rúnico (en Blender es un plano XY de 2×2; el GLB ya viene con Y arriba → plano XZ)
    circleMat = glowMat(assets.circle.material, tint.clone().multiplyScalar(3), 0); // sobre casillas claras hace falta más luz
    circle = new THREE.Mesh(assets.circle.geometry, circleMat);
    circle.position.y = 0.14; // justo encima de las casillas (su cara superior está a 0,1)
    circle.scale.setScalar(0.2);
    circle.renderOrder = 2;
    group.add(circle);
    disposers.push(() => { circleMat!.map?.dispose(); circleMat!.dispose(); });

    // Tres cintas de energía enroscadas, desfasadas 120°
    for (let i = 0; i < 3; i++) {
      const mat = glowMat(assets.ribbon.material, col.clone().multiplyScalar(2.4).lerp(GOLD, 0.15), 0);
      if (mat.map) {
        mat.map.wrapT = THREE.RepeatWrapping;
        mat.map.needsUpdate = true;
      }
      const m = new THREE.Mesh(assets.ribbon.geometry, mat);
      m.rotation.y = (i * Math.PI * 2) / 3;
      m.scale.set(1, 0.001, 1);
      m.renderOrder = 3;
      group.add(m);
      ribbons.push({ m, mat, phase: i / 3 });
      disposers.push(() => { mat.map?.dispose(); mat.dispose(); });
    }

    // Corona de oro (material de Blender: oro metálico; el entorno del tablero le da los reflejos)
    crown = assets.crown.clone(true);
    crown.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (mesh.isMesh) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        m.emissive = GOLD.clone().multiplyScalar(0.25);
        m.envMapIntensity = 1.6;
        mesh.material = m;
        disposers.push(() => m.dispose());
      }
    });
    crown.position.y = 9; // se coloca al aparecer
    crown.scale.setScalar(1.05);
    crown.visible = false;
    group.add(crown);
  }

  // Motas doradas que suben en espiral
  fx.particles(new GpuParticles(at.clone().setY(at.y + 0.1), {
    n: 320, speed: [0.2, 0.8], up: [1.2, 3.2], life: [0.8, 1.7], gravity: -0.8, drag: 0.5, size: 0.07, swirl: 1.3, spread: 1.2,
    colorA: GOLD, colorB: col, dir: "up", delay: 0.6,
  }));

  // ---------- Línea de tiempo ----------
  let HEIGHT = pieceTop + 0.12; // la corona se posa justo sobre la cabeza de la pieza nueva
  const START = HEIGHT + 1.4;
  const box = new THREE.Box3();
  // Cabeza real de la pieza en el mundo (relativa a la casilla), cuando ya es visible.
  const headY = () => {
    if (!piece || !piece.visible) return null;
    box.setFromObject(piece);
    return Number.isFinite(box.max.y) ? box.max.y - at.y : null;
  };
  let t = 0;
  let revealed = false;
  let crownShown = false;

  fx.add((dt) => {
    t += dt;

    if (circle && circleMat) {
      const grow = easeOut(clamp01(t / 0.55));
      circle.scale.setScalar(0.2 + grow * 1.15);
      circle.rotation.y += dt * (t < 1.35 ? 0.9 : 0.35);
      const fadeOut = t > 2.3 ? clamp01(1 - (t - 2.3) / 0.9) : 1;
      const pulse = t > 1.35 && t < 1.6 ? 0.35 * (1 - (t - 1.35) / 0.25) : 0;
      circleMat.opacity = (0.85 * clamp01(t / 0.35) + pulse) * fadeOut;
    }

    for (const r of ribbons) {
      const grow = easeOut(clamp01((t - 0.15 - r.phase * 0.12) / 0.6));
      const collapse = t > 1.15 ? easeInOut(clamp01((t - 1.15) / 0.3)) : 0;
      const w = 1 - collapse * 0.8;
      r.m.scale.set(w, Math.max(0.001, grow * (1 - collapse * 0.3)), w);
      r.m.rotation.y += dt * (2.2 + collapse * 6);
      r.mat.opacity = grow * (1 - collapse);
      if (r.mat.map) r.mat.map.offset.y = -t * 0.9;
      r.m.visible = r.mat.opacity > 0.01;
    }

    // Transformación: la pieza nace dentro de las cintas
    if (piece && pieceScale) {
      if (t <= 1.0) piece.visible = false;
      else {
        piece.visible = true;
        const k = clamp01((t - 1.0) / 0.5);
        piece.scale.copy(pieceScale).multiplyScalar(Math.max(0.001, easeOutBack(k)));
      }
    }

    // La corona baja girando y se posa a 1,35
    if (crown) {
      if (t > 0.75 && !crownShown) {
        crown.visible = true;
        crownShown = true;
      }
      if (crownShown && !revealed) {
        const k = clamp01((t - 0.75) / 0.6);
        const h = headY();
        if (h !== null && t > 1.25) HEIGHT = h + 0.05; // al final se ajusta a la pieza ya crecida
        crown.position.y = START + (HEIGHT - START) * easeInOut(k);
        crown.rotation.y += dt * (4 - 3 * k);
      }
    }

    if (!revealed && t >= 1.35) {
      revealed = true;
      reveal();
    }

    const done = t > 3.3;
    if (done) {
      scene.remove(group);
      disposers.forEach((d) => d());
      if (piece && pieceScale) {
        piece.visible = true;
        piece.scale.copy(pieceScale);
      }
    }
    return !done;
  });

  // ---------- 3) Revelación ----------
  function reveal() {
    ctx.slowMo(0.35, 0.01);
    const top = at.clone().setY(at.y + HEIGHT);

    if (crown) crown.visible = false;
    // Sin destello de pantalla: con la cámara tan cerca y el bloom, lo blanqueaba todo.
    fx.shockwave(at, tint, 3, 0.6);
    fx.addTrauma(0.45);
    // La corona estalla en chispas de oro
    fx.particles(new GpuParticles(top, {
      n: 520, speed: [1.5, 6], up: [0.5, 4], life: [0.5, 1.2], gravity: 5, drag: 1.2, size: 0.1, swirl: 0.15, spread: 0.35,
      colorA: WARM, colorB: GOLD, dir: "sphere",
    }));
    // Purpurina del color del reino que cae despacio (recuperación)
    fx.particles(new GpuParticles(top, {
      n: 260, speed: [0.6, 2.4], up: [1.5, 3.5], life: [1.6, 2.6], gravity: 1.1, drag: 1.6, size: 0.06, swirl: 0.6, spread: 0.6,
      colorA: GOLD, colorB: col, dir: "sphere", delay: 0.2,
    }));
    fx.later(0.2, () => ctx.slowMo(1, 1.1));
    ctx.setTitle({ key: Date.now(), text: "¡CORONACIÓN!", sub: SUBTITLE[o.to], color: o.hex });
  }
}
