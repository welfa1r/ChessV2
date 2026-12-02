"use client";

// Tablero 3D en tiempo real (three.js / WebGL).
// - Tablero en cruz con cuerpo de madera lacada, casillas en relieve, borde que brilla con el color del turno.
// - Piezas 3D de chess.glb (public/models/pieces.glb) teñidas con el color de cada reino.
// - Movimiento con salto en arco, capturas que salen despedidas, caída de las piezas al empezar.
// - Vista fija desde tu lado o cámara libre (arrastrar para girar, rueda para zoom).
// Es solo presentación: los clics se pasan a RoomClient, que habla con el servidor como siempre.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { PLAYER_COLORS, SIZE, onBoard, type Board, type Player, type Sq } from "@/lib/chess4";
import type { BurstFx } from "../fx/useGameFx";
import type { CinematicEvent } from "../fx/cinematics/types";
import { Fx3D } from "./fx3d";
import { GpuParticles, Shards, radialTexture } from "./cine3d";
import type { ViewMode } from "../useBoardCamera";

export interface Board3DProps {
  board: Board;
  lastMove: { from: Sq; to: Sq } | null;
  turn: Player;
  view: Player;
  selected: Sq | null;
  targets: Sq[];
  checks: Sq[];
  mine: Player | null;
  mode: ViewMode;
  camCmd: { key: number; kind: "turn" | "reset"; deg?: number } | null;
  intro: number;
  shake: number;
  burst: BurstFx | null;
  event: (CinematicEvent & { key: number; color: string }) | null;
  onSquare: (sq: Sq) => void;
  onError: () => void;
}

// En pruebas sin GPU se puede subir para ver los efectos a su ritmo real (?dtmax=0.2).
const DT_MAX = typeof window !== "undefined" && process.env.NODE_ENV !== "production" ? Number(new URLSearchParams(window.location.search).get("dtmax")) || 0.05 : 0.05;
const PIECE_SCALE = 7.6;
const H = SIZE / 2 - 0.5; // 6.5
const SQ_TOP = 0.1;
const wx = (c: number) => c - H;
const wz = (r: number) => r - H;
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Hacia dónde está el lado de cada jugador (rojo abajo = +z, luego giro horario).
const HOME_ANGLE = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

type Tween = { t: number; dur: number; step: (k: number) => void; done?: () => void; real?: boolean };
interface PieceObj {
  root: THREE.Group;
  o: Player;
  t: string;
}

function bodyMaterial(hex: string) {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    roughness: 0.36,
    metalness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  // Degradado vertical: oscuro y saturado abajo, más claro arriba (como el modelo original).
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vH;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvH = position.y;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vH;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(0.18, 1.15, smoothstep(0.0, 0.27, vH));");
  };
  return m;
}

function crossShape(m: number) {
  const s = (v: number) => Math.sign(v) * (Math.abs(v) + m);
  const pts = [
    [-4, -7], [4, -7], [4, -4], [7, -4], [7, 4], [4, 4], [4, 7], [-4, 7], [-4, 4], [-7, 4], [-7, -4], [-4, -4],
  ].map(([x, y]) => new THREE.Vector2(s(x), s(y)));
  return new THREE.Shape(pts);
}

export default function Board3D(props: Board3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const api = useRef<{
    sync: (p: Board3DProps, prev: Board3DProps | null) => void;
    setMode: (m: ViewMode, view: Player) => void;
    cmd: (c: NonNullable<Board3DProps["camCmd"]>) => void;
    intro: () => void;
    shake: () => void;
    burst: (b: BurstFx) => void;
    event: (e: NonNullable<Board3DProps["event"]>) => void;
  } | null>(null);
  const prevProps = useRef<Board3DProps | null>(null);
  const [title, setTitle] = useState<{ key: number; text: string; sub: string; color: string } | null>(null);

  // ---------- Montaje de la escena (una vez) ----------
  useEffect(() => {
    const host = hostRef.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      propsRef.current.onError();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0d13);
    scene.fog = new THREE.Fog(0x0c0d13, 30, 70);
    // Estrellas lejanas (el lienzo ya no es transparente por el bloom)
    {
      const n = 900, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(45 + Math.random() * 15);
        v.y = Math.abs(v.y) * 0.8 - 6;
        pos.set([v.x, v.y, v.z], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xaab4ff, size: 0.12, transparent: true, opacity: 0.7, fog: false }));
      scene.add(stars);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.4;

    const fx = new Fx3D(scene);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 11;
    controls.maxDistance = 34;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.target.set(0, 0, 0);

    // Postproceso: bloom (lo que brilla, brilla de verdad) + salida con tone mapping
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.55, 0.85);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    let bloomKick = 0;
    let timeScale = 1, timeTarget = 1, timeRamp = 0;
    let exposureBase = 1.05;

    // ---------- Luces ----------
    scene.add(new THREE.HemisphereLight(0x8fa6ff, 0x1a0f08, 0.25));
    const key = new THREE.DirectionalLight(0xffe2b8, 2.1);
    key.position.set(-8, 16, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = key.shadow.camera.bottom = -10;
    key.shadow.camera.right = key.shadow.camera.top = 10;
    key.shadow.bias = -0.0004;
    key.shadow.radius = 4;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbcd2ff, 1.4);
    rim.position.set(9, 7, -12);
    scene.add(rim);
    const sideLights = PLAYER_COLORS.map((hex, p) => {
      const l = new THREE.PointLight(new THREE.Color(hex), 18, 16, 1.6);
      const a = HOME_ANGLE[p];
      l.position.set(Math.sin(a) * 9.5, 2.2, Math.cos(a) * 9.5);
      scene.add(l);
      return l;
    });

    // ---------- Tablero ----------
    const frameMat = new THREE.MeshPhysicalMaterial({ color: 0x2b170d, roughness: 0.45, clearcoat: 0.9, clearcoatRoughness: 0.12 });
    const frameGeo = new THREE.ExtrudeGeometry(crossShape(0.55), { depth: 0.9, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 3, curveSegments: 1 });
    frameGeo.rotateX(-Math.PI / 2);
    frameGeo.translate(0, -0.9 - 0.12, 0); // la parte de arriba (con bisel) queda en y=0
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.receiveShadow = true;
    frame.castShadow = true;
    scene.add(frame);
    // Zócalo dorado bajo el marco
    const plinth = new THREE.Mesh(
      (() => {
        const g = new THREE.ExtrudeGeometry(crossShape(0.75), { depth: 0.25, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
        g.rotateX(-Math.PI / 2);
        g.translate(0, -1.35, 0);
        return g;
      })(),
      new THREE.MeshPhysicalMaterial({ color: 0x9a7430, metalness: 0.85, roughness: 0.3, clearcoat: 0.4 }),
    );
    plinth.receiveShadow = true;
    scene.add(plinth);

    // Borde que brilla con el color del turno
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, toneMapped: false });
    const glow = new THREE.Group();
    {
      const sh = crossShape(0.42);
      const pts = sh.getPoints();
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const len = a.distanceTo(b);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(len + 0.06, 0.05, 0.06), glowMat);
        bar.position.set((a.x + b.x) / 2, 0.03, -(a.y + b.y) / 2);
        bar.rotation.y = Math.atan2(b.y - a.y, b.x - a.x);
        glow.add(bar);
      }
    }
    scene.add(glow);

    // Casillas en relieve (instanciadas)
    const cells: Sq[] = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (onBoard(r, c)) cells.push({ r, c });
    const cellIndex = new Map(cells.map((s, i) => [s.r * SIZE + s.c, i]));
    const cellGeo = new THREE.BoxGeometry(0.97, 0.16, 0.97);
    cellGeo.translate(0, SQ_TOP - 0.08, 0);
    const cellMat = new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.08 });
    const cellMesh = new THREE.InstancedMesh(cellGeo, cellMat, cells.length);
    cellMesh.receiveShadow = true;
    const LIGHT = new THREE.Color(0xd8c6a0), DARK = new THREE.Color(0x5a3320);
    const m4 = new THREE.Matrix4();
    cells.forEach((s, i) => {
      m4.makeTranslation(wx(s.c), 0, wz(s.r));
      cellMesh.setMatrixAt(i, m4);
      cellMesh.setColorAt(i, (s.r + s.c) % 2 ? DARK : LIGHT);
    });
    scene.add(cellMesh);

    // Marcadores de jugadas posibles
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.85, toneMapped: false });
    const dots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 24), dotMat, 64);
    const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(0.42, 0.045, 8, 40).rotateX(Math.PI / 2), dotMat, 64);
    dots.count = rings.count = 0;
    scene.add(dots, rings);

    // Partículas flotando (polvo mágico con los colores de los reinos)
    const MOTES = 260;
    const moteGeo = new THREE.BufferGeometry();
    const mpos = new Float32Array(MOTES * 3), mcol = new Float32Array(MOTES * 3), mspd = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i++) {
      mpos[i * 3] = (Math.random() - 0.5) * 20;
      mpos[i * 3 + 1] = Math.random() * 7;
      mpos[i * 3 + 2] = (Math.random() - 0.5) * 20;
      const col = new THREE.Color(PLAYER_COLORS[i % 4]).lerp(new THREE.Color(0xffffff), 0.35);
      mcol.set([col.r, col.g, col.b], i * 3);
      mspd[i] = 0.15 + Math.random() * 0.35;
    }
    moteGeo.setAttribute("position", new THREE.BufferAttribute(mpos, 3));
    moteGeo.setAttribute("color", new THREE.BufferAttribute(mcol, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    scene.add(motes);

    // Suelo que recibe la sombra del tablero
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.45 }));
    floor.position.y = -1.42;
    floor.receiveShadow = true;
    scene.add(floor);

    // Aura del color del turno bajo el tablero
    const auraTex = (() => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 128;
      const g = cv.getContext("2d")!;
      const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, "rgba(255,255,255,0.9)");
      grd.addColorStop(0.45, "rgba(255,255,255,0.35)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(cv);
    })();
    const auraMat = new THREE.MeshBasicMaterial({ map: auraTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, toneMapped: false });
    const aura = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), auraMat);
    aura.position.y = -1.4;
    scene.add(aura);

    // ---------- Piezas ----------
    const bodyMats = PLAYER_COLORS.map(bodyMaterial);
    const baseMat = new THREE.MeshPhysicalMaterial({ color: 0x17121c, metalness: 0.7, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.05 });
    const templates = new Map<string, THREE.Object3D>();
    const pieces = new Map<number, PieceObj>();
    const pieceLayer = new THREE.Group();
    scene.add(pieceLayer);

    function makePiece(o: Player, t: string): PieceObj {
      const root = new THREE.Group();
      const tpl = templates.get(t);
      if (tpl) {
        const m = tpl.clone(true);
        m.position.set(0, 0, 0);
        m.rotation.set(0, 0, 0);
        m.traverse((ch) => {
          const mesh = ch as THREE.Mesh;
          if (!mesh.isMesh) return;
          const name = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? "";
          mesh.material = name.startsWith("base") ? baseMat : bodyMats[o];
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        });
        m.scale.setScalar(PIECE_SCALE);
        // Cada ejército mira hacia el centro del tablero
        m.rotation.y = HOME_ANGLE[o] + Math.PI;
        root.add(m);
      }
      root.userData = { o, t };
      return { root, o, t };
    }

    // ---------- Animaciones ----------
    let tweens: Tween[] = [];
    const tween = (dur: number, step: Tween["step"], done?: () => void, real = false) => {
      const tw: Tween = { t: 0, dur: reduced() ? Math.min(dur, 0.05) : dur, step, done, real };
      tweens.push(tw);
      return tw;
    };
    const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    const easeOutBack = (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);

    function removeWithFx(obj: PieceObj, kind: "captured" | "vanish") {
      const r = obj.root;
      const start = r.position.clone();
      const dir = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
      tween(
        kind === "captured" ? 0.7 : 1.1,
        (k) => {
          if (kind === "captured") {
            r.position.set(start.x + dir.x * k * 3, start.y + Math.sin(k * Math.PI) * 2.2 - k * k * 1.5, start.z + dir.z * k * 3);
            r.rotation.x = k * 5;
            r.rotation.z = k * 3;
            r.scale.setScalar(1 - k * 0.9);
          } else {
            r.position.y = start.y - k * 1.2;
            r.scale.setScalar(1 - k * 0.6);
          }
        },
        () => pieceLayer.remove(r),
      );
    }

    function placeAll(b: Board) {
      for (const [, obj] of pieces) pieceLayer.remove(obj.root);
      pieces.clear();
      b.forEach((row, r) =>
        row.forEach((p, c) => {
          if (!p) return;
          const obj = makePiece(p.o, p.t);
          obj.root.position.set(wx(c), SQ_TOP, wz(r));
          pieceLayer.add(obj.root);
          pieces.set(r * SIZE + c, obj);
        }),
      );
    }

    // Reconciliación: anima lo que ha cambiado entre dos tableros.
    function syncBoard(b: Board, lm: Board3DProps["lastMove"], prevLm: Board3DProps["lastMove"]) {
      const next = new Map<number, PieceObj>();
      const moved = lm && (!prevLm || prevLm.from.r !== lm.from.r || prevLm.from.c !== lm.from.c || prevLm.to.r !== lm.to.r || prevLm.to.c !== lm.to.c);
      if (moved && lm) {
        const fromK = lm.from.r * SIZE + lm.from.c, toK = lm.to.r * SIZE + lm.to.c;
        const mover = pieces.get(fromK);
        const victim = pieces.get(toK);
        const now = b[lm.to.r][lm.to.c];
        if (victim && victim !== mover) {
          pieces.delete(toK);
          // La víctima espera a su efecto (evento de captura); si no llega, se rompe sola.
          pendingVictim.set(toK, victim);
          setTimeout(() => {
            if (pendingVictim.get(toK) === victim) {
              pendingVictim.delete(toK);
              fx.later(0.28, () => shatter(victim, new THREE.Vector3(wx(lm.to.c), SQ_TOP, wz(lm.to.r)), 0.8));
            }
          }, 150);
        }
        if (mover && now) {
          pieces.delete(fromK);
          let obj = mover;
          const sx = wx(lm.from.c), sz = wz(lm.from.r), ex = wx(lm.to.c), ez = wz(lm.to.r);
          const dist = Math.hypot(ex - sx, ez - sz);
          const arc = mover.t === "N" ? 1.6 : 0.35 + dist * 0.12;
          const dur = 0.32 + Math.min(dist, 8) * 0.035;
          tween(dur, (k) => {
            const e = easeInOut(k);
            obj.root.position.set(sx + (ex - sx) * e, SQ_TOP + Math.sin(Math.PI * e) * arc, sz + (ez - sz) * e);
            const sq = 1 + Math.sin(Math.PI * k) * 0.08;
            obj.root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
          }, () => {
            // Pequeño rebote al aterrizar
            tween(0.18, (k) => {
              const s = 1 - Math.sin(Math.PI * k) * 0.08;
              obj.root.scale.set(1 + (1 - s) * 0.6, s, 1 + (1 - s) * 0.6);
            });
            if (now.t !== obj.t) {
              // Coronación: cambia el modelo
              const np = makePiece(now.o, now.t);
              np.root.position.copy(obj.root.position);
              pieceLayer.remove(obj.root);
              pieceLayer.add(np.root);
              const key = lm.to.r * SIZE + lm.to.c;
              if (pieces.get(key) === obj) pieces.set(key, np);
              obj = np;
              tween(0.5, (k) => np.root.scale.setScalar(easeOutBack(k)));
            }
          });
          next.set(toK, obj);
        }
      }
      b.forEach((row, r) =>
        row.forEach((p, c) => {
          if (!p) return;
          const k = r * SIZE + c;
          if (next.has(k)) return;
          const cur = pieces.get(k);
          if (cur && cur.o === p.o && cur.t === p.t) {
            next.set(k, cur);
            pieces.delete(k);
            return;
          }
          const obj = makePiece(p.o, p.t);
          obj.root.position.set(wx(c), SQ_TOP, wz(r));
          pieceLayer.add(obj.root);
          obj.root.scale.setScalar(0.01);
          tween(0.35, (kk) => obj.root.scale.setScalar(Math.max(0.01, easeOutBack(kk))));
          next.set(k, obj);
        }),
      );
      // Lo que queda ya no existe: piezas de un jugador eliminado o capturas no vistas
      for (const [, obj] of pieces) removeWithFx(obj, "vanish");
      pieces.clear();
      for (const [k, v] of next) pieces.set(k, v);
    }

    // ---------- Esquirlas pre-fracturadas en Blender (scripts/blender/fracture_pieces.py) ----------
    const shardTpl = new Map<string, { obj: THREE.Object3D; center: THREE.Vector3 }[]>();
    const pendingVictim = new Map<number, PieceObj>();
    const innerMat = (hex: string) =>
      new THREE.MeshStandardMaterial({ color: 0x220a04, emissive: new THREE.Color(hex).lerp(new THREE.Color(0xffd9a0), 0.45), emissiveIntensity: 6, roughness: 0.6, transparent: true });

    // Rompe una pieza en esquirlas reales con física. power: fuerza de la explosión.
    function shatter(obj: PieceObj | { o: Player; t: string; root?: THREE.Object3D }, at: THREE.Vector3, power: number) {
      if (obj.root) pieceLayer.remove(obj.root);
      const tpls = shardTpl.get(obj.t);
      const col = new THREE.Color(PLAYER_COLORS[obj.o]);
      if (!tpls) return;
      const body = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, emissive: col, emissiveIntensity: 1.2, transparent: true });
      const base = new THREE.MeshPhysicalMaterial({ color: 0x17121c, metalness: 0.7, roughness: 0.28, clearcoat: 1, transparent: true, emissive: col, emissiveIntensity: 0.6 });
      const inner = innerMat(PLAYER_COLORS[obj.o]);
      const rot = new THREE.Euler(0, HOME_ANGLE[obj.o] + Math.PI, 0);
      const pieces3 = tpls.map(({ obj: tpl, center }) => {
        const holder = new THREE.Group();
        const m = tpl.clone(true);
        m.position.set(0, 0, 0);
        m.traverse((ch) => {
          const mesh = ch as THREE.Mesh;
          if (!mesh.isMesh) return;
          const name = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? "";
          mesh.material = name.startsWith("inner") ? inner : name.startsWith("base") ? base : body;
          mesh.castShadow = true;
        });
        m.scale.setScalar(PIECE_SCALE);
        m.rotation.copy(rot);
        holder.add(m);
        return { obj: holder, center: center.clone().multiplyScalar(PIECE_SCALE).applyEuler(rot) };
      });
      const sh = new Shards(pieces3, at, power, SQ_TOP + 0.05, [
        { m: body, glow: 1.2 },
        { m: base, glow: 0.6 },
        { m: inner, glow: 6 },
      ]);
      fx.object(sh.group, (dt) => sh.update(dt), () => sh.dispose());
    }

    // Marca incandescente con grietas en el suelo, que se enfría.
    // Marca de quemado: mancha oscura que se queda un rato + núcleo al rojo que se enfría rápido.
    function scorch(at: THREE.Vector3, hex: string, size = 4) {
      const darkTex = radialTexture([[0, "rgba(10,6,4,0.85)"], [0.45, "rgba(20,10,6,0.55)"], [1, "rgba(0,0,0,0)"]]);
      const dark = new THREE.MeshBasicMaterial({ map: darkTex, transparent: true, depthWrite: false, opacity: 0 });
      const hotTex = radialTexture([[0, "rgba(255,220,170,1)"], [0.35, "rgba(255,120,40,0.5)"], [1, "rgba(0,0,0,0)"]]);
      const hot = new THREE.MeshBasicMaterial({ map: hotTex, color: new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      const g = new THREE.Group();
      const md = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.55, size * 0.55).rotateX(-Math.PI / 2), dark);
      const mh = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.3, size * 0.3).rotateX(-Math.PI / 2), hot);
      mh.position.y = 0.004;
      g.add(md, mh);
      g.position.copy(at).setY(SQ_TOP + 0.012);
      g.rotation.y = Math.random() * Math.PI;
      let t = 0;
      fx.object(g, (dt) => {
        t += dt;
        dark.opacity = Math.min(1, t / 0.15) * Math.max(0, 1 - Math.max(0, t - 2) / 1.5);
        hot.opacity = t < 0.05 ? t / 0.05 * 0.8 : 0.8 * Math.max(0, 1 - (t - 0.05) / 0.7) ** 2;
        return t < 3.5;
      }, () => { md.geometry.dispose(); mh.geometry.dispose(); dark.dispose(); hot.dispose(); darkTex.dispose(); hotTex.dispose(); });
    }

    // Columna de luz (ascensión).
    function pillar(at: THREE.Vector3, hex: string, dur = 1.4) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.45), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 14, 32, 1, true), mat);
      m.position.copy(at).setY(7);
      let t = 0;
      fx.object(m, (dt) => {
        t += dt;
        const k = t / dur;
        mat.opacity = k < 0.2 ? k / 0.2 * 0.75 : Math.max(0, 0.75 * (1 - (k - 0.2) / 0.8));
        const w = k < 0.6 ? 0.4 + k : 1 + (k - 0.6) * 1.5;
        m.scale.set(w, 1, w);
        return k < 1;
      }, () => { m.geometry.dispose(); mat.dispose(); });
    }

    function slowMo(target: number, ramp: number) {
      timeTarget = target;
      timeRamp = Math.max(0.01, ramp);
      if (ramp <= 0.01) timeScale = target;
    }

    // Cámara de cinemática: se acerca a la casilla y luego vuelve a la vista del jugador.
    function diveTo(at: THREE.Vector3, hold: number) {
      const cur = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      flyTo(new THREE.Spherical(11.5, 0.95, cur.theta + 0.35), 0.7, at.clone().setY(0.6));
      setTimeout(() => {
        if (mode === "fixed") flyTo(fixedPose(view), 1.1);
        else flyTo(new THREE.Spherical(cur.radius, cur.phi, cur.theta), 1.1);
      }, hold * 1000);
    }

    const WARM = new THREE.Color(0xfff1c8);

    // CAÍDA (captura de dama o torre). Fases: anticipación → impacto → recuperación.
    function downfall(at: THREE.Vector3, victim: { o: Player; t: string; root?: THREE.Object3D }, atkHex: string, big: boolean) {
      const vCol = new THREE.Color(PLAYER_COLORS[victim.o]);
      const aCol = new THREE.Color(atkHex);
      // 1) Anticipación: cámara entra, el tiempo se frena, energía que converge y la víctima tiembla
      diveTo(at, big ? 2.6 : 1.9);
      slowMo(big ? 0.3 : 0.45, 0.25);
      exposureBase = 0.8;
      fx.charge(at, aCol, 0.32, big ? 260 : 140);
      fx.crackle(at, aCol, 0.32);
      if (victim.root) {
        const r = victim.root, x0 = r.position.x, z0 = r.position.z;
        tween(0.32, (k) => {
          const a = 0.05 * k;
          r.position.x = x0 + (Math.random() - 0.5) * a;
          r.position.z = z0 + (Math.random() - 0.5) * a;
        });
      }
      // 2) Impacto
      fx.later(0.32, () => {
        exposureBase = 1.05;
        slowMo(0.22, 0.01);
        fx.bolt(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 14, (Math.random() - 0.5) * 3)), at.clone().setY(0.25), aCol, 0.5, big ? 1.8 : 1.3, 5);
        shatter(victim, at.clone().setY(SQ_TOP), big ? 1.25 : 1);
        fx.flash(at, aCol, big ? 140 : 100, 0.5);
        fx.exposureKick = big ? 0.45 : 0.3;
        bloomKick = big ? 0.9 : 0.6;
        fx.addTrauma(big ? 1 : 0.75);
        fx.shockwave(at, aCol, big ? 7 : 5, 0.7);
        fx.shockwave(at, WARM, big ? 10 : 7, 1.0, 0.1);
        if (big) fx.dome(at, aCol, 4, 0.9);
        scorch(at, atkHex, big ? 5 : 3.6);
        // brasas: miles de partículas en la GPU
        fx.particles(new GpuParticles(at.clone().setY(0.9), {
          n: big ? 1400 : 800, speed: [2, 11], up: [1, 7], life: [0.6, 1.8], gravity: 7, drag: 1.4, size: 0.11, swirl: 0.25, spread: 0.4,
          colorA: WARM, colorB: vCol.clone().lerp(aCol, 0.4), dir: "sphere",
        }));
        // polvo a ras de suelo
        fx.particles(new GpuParticles(at.clone().setY(0.25), {
          n: 700, speed: [3, 9], up: [0, 0.8], life: [1, 2.2], gravity: 0, drag: 2.2, size: 0.45, spread: 0.5,
          colorA: new THREE.Color(0x4a443c), colorB: new THREE.Color(0x15120f), dir: "ring", blend: "normal", alpha: 0.35,
        }));
        // 3) Recuperación: el tiempo vuelve, chispas que suben y humo que se apaga
        fx.later(0.12, () => slowMo(1, 1.3));
        fx.later(0.25, () => {
          fx.particles(new GpuParticles(at.clone().setY(0.4), {
            n: 400, speed: [0.2, 1.2], up: [0.6, 2.2], life: [1.5, 3.2], gravity: -0.5, drag: 0.6, size: 0.1, swirl: 0.5, spread: 1.2,
            colorA: aCol.clone().lerp(WARM, 0.5), colorB: new THREE.Color(0x221510), dir: "up", delay: 0.8,
          }));
        });
        setTitle({ key: Date.now(), text: big ? "¡DAMA DERRIBADA!" : "¡TORRE DERRIBADA!", sub: "", color: atkHex });
      });
    }

    // ASCENSIÓN (peón que corona en dama). Fases: carga → aparición → recuperación.
    function ascension(at: THREE.Vector3, hex: string) {
      const col = new THREE.Color(hex);
      diveTo(at, 2.6);
      slowMo(0.4, 0.2);
      exposureBase = 0.75;
      // 1) Carga: energía en espiral que sube y columna de luz
      fx.particles(new GpuParticles(at.clone().setY(0.2), {
        n: 900, speed: [0.3, 1.2], up: [2, 7], life: [0.6, 1.4], gravity: -2, drag: 0.4, size: 0.1, swirl: 1.1, spread: 1.6,
        colorA: WARM, colorB: col, dir: "up", delay: 0.4,
      }));
      fx.crackle(at, col, 0.5);
      pillar(at, hex, 1.3);
      // 2) Aparición: estallido
      fx.later(0.5, () => {
        exposureBase = 1.05;
        slowMo(0.25, 0.01);
        fx.flash(at, col, 140, 0.6);
        fx.exposureKick = 0.4;
        bloomKick = 0.9;
        fx.addTrauma(0.85);
        fx.shockwave(at, col, 8, 0.8);
        fx.shockwave(at, WARM, 11, 1.1, 0.12);
        fx.dome(at, col, 3.5, 0.9);
        scorch(at, hex, 4.5);
        for (let i = 0; i < 3; i++) fx.later(i * 0.06, () => fx.bolt(at.clone().setY(0.4), at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 9, 0.3, (Math.random() - 0.5) * 9)), col, 0.35, 0.9, 2));
        fx.particles(new GpuParticles(at.clone().setY(1.2), {
          n: 1400, speed: [3, 12], up: [2, 9], life: [0.7, 2], gravity: 5, drag: 1.3, size: 0.11, swirl: 0.3, spread: 0.3,
          colorA: WARM, colorB: col, dir: "sphere",
        }));
        fx.later(0.15, () => slowMo(1, 1.3));
        setTitle({ key: Date.now(), text: "¡ASCENSIÓN!", sub: "El peón se convierte en Dama", color: hex });
      });
    }

    // ---------- Cámara ----------
    let mode: ViewMode = "fixed";
    let view: Player = 0;
    let camTween: Tween | null = null;
    const sph = new THREE.Spherical(24, 0.72, 0);
    function fixedPose(v: Player) {
      return new THREE.Spherical(25, 0.56, HOME_ANGLE[v]);
    }
    function flyTo(target: THREE.Spherical, dur = 0.9, center = new THREE.Vector3()) {
      const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      const c0 = controls.target.clone();
      let dTheta = target.theta - from.theta;
      dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
      if (camTween) camTween.t = camTween.dur;
      camTween = tween(dur, (k) => {
        const e = easeInOut(k);
        sph.set(from.radius + (target.radius - from.radius) * e, from.phi + (target.phi - from.phi) * e, from.theta + dTheta * e);
        controls.target.lerpVectors(c0, center, e);
        camera.position.setFromSpherical(sph).add(controls.target);
        camera.lookAt(controls.target);
      }, () => (camTween = null), true);
    }
    camera.position.setFromSpherical(fixedPose(0));
    camera.lookAt(0, 0, 0);

    // ---------- Interacción ----------
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SQ_TOP);
    let down: { x: number; y: number } | null = null;
    let hover: Sq | null = null;
    function pick(e: PointerEvent): Sq | null {
      const rect = renderer.domElement.getBoundingClientRect();
      ptr.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
      // Casilla bajo el puntero en el plano del tablero
      const p = new THREE.Vector3();
      let planeSq: Sq | null = null;
      if (ray.ray.intersectPlane(plane, p)) {
        const sq = { r: Math.round(p.z + H), c: Math.round(p.x + H) };
        if (onBoard(sq.r, sq.c)) planeSq = sq;
      }
      // Si en esa casilla hay pieza o es una jugada posible, manda la casilla: así se puede
      // pinchar la base de una pieza aunque otra más alta, delante, la tape en parte.
      const pr = propsRef.current;
      if (planeSq && (pr.board[planeSq.r]?.[planeSq.c] || pr.targets.some((t) => t.r === planeSq!.r && t.c === planeSq!.c))) return planeSq;
      // Si no, la pieza que haya bajo el puntero (por ejemplo al pinchar en su cabeza)
      const hit = ray.intersectObjects(pieceLayer.children, true)[0];
      if (hit) {
        let o: THREE.Object3D | null = hit.object;
        while (o && o.parent !== pieceLayer) o = o.parent;
        for (const [k, v] of pieces) if (v.root === o) return { r: Math.floor(k / SIZE), c: k % SIZE };
      }
      return planeSq;
    }
    const el = renderer.domElement;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
        const sq = pick(e);
        if (sq) propsRef.current.onSquare(sq);
      }
      down = null;
    };
    const onMove = (e: PointerEvent) => {
      if (down) return;
      hover = pick(e);
      el.style.cursor = hover ? "pointer" : mode === "free" ? "grab" : "default";
    };
    const onLeave = () => (hover = null);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);

    // ---------- Colores de casillas (selección, última jugada, jaque, hover) ----------
    const SEL = new THREE.Color(0x5aa0ff), LAST = new THREE.Color(0xf2c94c), CHECK = new THREE.Color(0xff3030), HOVER = new THREE.Color(0xffffff);
    const tmp = new THREE.Color();
    function paintCells(time: number) {
      const p = propsRef.current;
      cells.forEach((s, i) => {
        tmp.copy((s.r + s.c) % 2 ? DARK : LIGHT);
        const lm = p.lastMove;
        if (lm && ((lm.from.r === s.r && lm.from.c === s.c) || (lm.to.r === s.r && lm.to.c === s.c))) tmp.lerp(LAST, 0.45);
        if (p.selected && p.selected.r === s.r && p.selected.c === s.c) tmp.lerp(SEL, 0.65);
        if (p.checks.some((k) => k.r === s.r && k.c === s.c)) tmp.lerp(CHECK, 0.55 + 0.3 * Math.sin(time * 8));
        if (hover && hover.r === s.r && hover.c === s.c) tmp.lerp(HOVER, 0.18);
        cellMesh.setColorAt(i, tmp);
      });
      cellMesh.instanceColor!.needsUpdate = true;
    }
    function placeMarkers(time: number) {
      const p = propsRef.current;
      let nd = 0, nr = 0;
      const bob = 1 + Math.sin(time * 5) * 0.12;
      for (const t of p.targets) {
        const occupied = !!p.board[t.r]?.[t.c];
        m4.compose(new THREE.Vector3(wx(t.c), SQ_TOP + 0.02, wz(t.r)), new THREE.Quaternion(), new THREE.Vector3(bob, 1, bob));
        if (occupied) rings.setMatrixAt(nr++, m4);
        else dots.setMatrixAt(nd++, m4);
      }
      dots.count = nd;
      rings.count = nr;
      dots.instanceMatrix.needsUpdate = rings.instanceMatrix.needsUpdate = true;
    }

    // ---------- Bucle de render (60 fps o lo que dé la pantalla) ----------
    const timer = new THREE.Timer();
    const turnCol = new THREE.Color();
    renderer.setAnimationLoop(() => {
      timer.update();
      const dt = Math.min(timer.getDelta(), DT_MAX);
      const time = timer.getElapsed();
      const p = propsRef.current;
      // tweens
      const live: Tween[] = [];
      // cámara lenta: el tiempo de juego va más despacio, la cámara no
      if (timeRamp > 0) {
        timeScale += (timeTarget - timeScale) * Math.min(1, dt / timeRamp);
        if (Math.abs(timeTarget - timeScale) < 0.01) { timeScale = timeTarget; timeRamp = 0; }
      }
      const gdt = dt * timeScale;
      for (const tw of tweens) {
        tw.t += tw.real ? dt : gdt;
        const k = Math.min(1, tw.t / tw.dur);
        tw.step(k);
        if (k >= 1) tw.done?.();
        else live.push(tw);
      }
      tweens = live;
      // polvo flotante
      const mp = moteGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < MOTES; i++) {
        mp.array[i * 3 + 1] += mspd[i] * dt;
        mp.array[i * 3] += Math.sin(time * 0.6 + i) * 0.003;
        if (mp.array[i * 3 + 1] > 7) mp.array[i * 3 + 1] = 0;
      }
      mp.needsUpdate = true;
      // borde y luz del turno
      turnCol.set(PLAYER_COLORS[p.turn]);
      glowMat.color.copy(turnCol).multiplyScalar(1.4 + Math.sin(time * 3) * 0.4);
      auraMat.color.lerp(turnCol, Math.min(1, dt * 3));
      auraMat.opacity = 0.32 + Math.sin(time * 1.5) * 0.06;
      sideLights.forEach((l, i) => (l.intensity += ((i === p.turn ? 40 : 10) - l.intensity) * Math.min(1, dt * 4)));
      paintCells(time);
      placeMarkers(time);
      if (mode === "free" && !camTween) controls.update();
      // efectos 3D y temblor de cámara
      fx.update(gdt, dt);
      renderer.toneMappingExposure = exposureBase + fx.exposureKick;
      bloomKick = Math.max(0, bloomKick - dt * 1.6);
      bloom.strength = 0.5 + bloomKick;
      const sh = fx.shakeOffset(time);
      let savedPos: THREE.Vector3 | null = null, savedQ: THREE.Quaternion | null = null;
      if (sh) {
        savedPos = camera.position.clone();
        savedQ = camera.quaternion.clone();
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        camera.position.addScaledVector(right, sh.x).addScaledVector(up, sh.y);
        camera.rotateZ(sh.roll);
      }
      composer.render();
      if (savedPos && savedQ) {
        camera.position.copy(savedPos);
        camera.quaternion.copy(savedQ);
      }
    });

    // ---------- Tamaño ----------
    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      composer.setSize(w, h);
      composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      camera.aspect = w / h;
      // En pantallas estrechas alejamos la cámara para que quepa el tablero
      camera.fov = w / h < 1 ? 38 + (1 - w / h) * 30 : 38;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    // ---------- API para los efectos de React ----------
    let ready = false;
    api.current = {
      sync: (np, prev) => {
        if (!ready) return;
        if (!prev) placeAll(np.board);
        else syncBoard(np.board, np.lastMove, prev.lastMove);
      },
      setMode: (m, v) => {
        const changedView = v !== view;
        mode = m;
        view = v;
        controls.enabled = m === "free";
        el.style.cursor = m === "free" ? "grab" : "default";
        if (m === "fixed" || changedView) flyTo(fixedPose(v));
      },
      cmd: (c) => {
        if (c.kind === "reset") return flyTo(fixedPose(view));
        const cur = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
        flyTo(new THREE.Spherical(cur.radius, cur.phi, cur.theta + ((c.deg ?? 90) * Math.PI) / 180), 0.7);
      },
      intro: () => {
        let i = 0;
        const bounce = (x: number) => {
          const n = 7.5625, d = 2.75;
          if (x < 1 / d) return n * x * x;
          if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
          if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
          return n * (x -= 2.625 / d) * x + 0.984375;
        };
        for (const [, obj] of pieces) {
          const r = obj.root, delay = (i++ % 64) * 0.014, total = 0.8 + delay;
          r.position.y = SQ_TOP + 9;
          tween(total, (k) => {
            const kk = Math.max(0, (k * total - delay) / 0.8);
            r.position.y = SQ_TOP + (1 - bounce(Math.min(1, kk))) * 9;
          });
        }
      },
      shake: () => fx.addTrauma(0.3),
      burst: (b) => fx.sparks(new THREE.Vector3(wx(b.at.c), 0, wz(b.at.r)), new THREE.Color(b.color), 60, 0.8),
      event: (e) => {
        const col = new THREE.Color(e.color);
        const pos = (q: Sq) => new THREE.Vector3(wx(q.c), 0, wz(q.r));
        const kingOf = (pl: Player): Sq | null => {
          const b = propsRef.current.board;
          for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (b[r][c]?.o === pl && b[r][c]?.t === "K") return { r, c };
          return null;
        };
        switch (e.kind) {
          case "capture": {
            const key = e.at.r * SIZE + e.at.c;
            const real = pendingVictim.get(key);
            pendingVictim.delete(key);
            // Sin jugada real (panel de pruebas): una víctima de mentira en la casilla
            let victim: { o: Player; t: string; root?: THREE.Object3D } = real ?? { o: e.victimOwner, t: e.victim };
            if (!real) {
              const tmp = makePiece(e.victimOwner, e.victim);
              tmp.root.position.set(wx(e.at.c), SQ_TOP, wz(e.at.r));
              pieceLayer.add(tmp.root);
              victim = tmp;
            }
            if (e.victim === "Q" || e.victim === "R") downfall(pos(e.at), victim, e.color, e.victim === "Q");
            else
              fx.later(0.28, () => {
                fx.strike(pos(e.at), col);
                shatter(victim, pos(e.at).setY(SQ_TOP), 0.85);
                bloomKick = 0.9;
                fx.particles(new GpuParticles(pos(e.at).setY(0.8), {
                  n: 900, speed: [2, 8], up: [1, 5], life: [0.5, 1.4], gravity: 8, drag: 1.5, size: 0.17, spread: 0.3,
                  colorA: WARM, colorB: col, dir: "sphere",
                }));
              });
            break;
          }
          case "promotion":
            if (e.to === "Q") ascension(pos(e.at), e.color);
            else fx.later(0.35, () => fx.strike(pos(e.at), col));
            break;
          case "check": {
            const k = kingOf(e.target);
            if (k) {
              fx.crackle(pos(k), col, 1.3);
              fx.bolt(pos(k).setY(12), pos(k).setY(0.2), col, 0.3, 0.8, 2);
              fx.flash(pos(k), col, 70, 0.3);
              fx.addTrauma(0.3);
            }
            break;
          }
          case "eliminated":
            for (let i = 0; i < 4; i++)
              fx.later(i * 0.18, () => {
                const a = HOME_ANGLE[e.player];
                const p = new THREE.Vector3(Math.sin(a) * 5.8 + (Math.random() - 0.5) * 6 * Math.cos(a), 0, Math.cos(a) * 5.8 + (Math.random() - 0.5) * 6 * Math.sin(a));
                fx.strike(p, col);
              });
            break;
          case "win": {
            const k = kingOf(e.player);
            fx.storm(col, k ? pos(k) : new THREE.Vector3());
            break;
          }
          case "start":
            fx.flash(new THREE.Vector3(), new THREE.Color(0xbfe0ff), 160, 0.6);
            fx.shockwave(new THREE.Vector3(), new THREE.Color(0xbfe0ff), 10, 1);
            fx.later(0.75, () => fx.addTrauma(0.35));
            break;
        }
      },
    };

    // Solo en desarrollo: para las pruebas automáticas (pasar de casilla a píxel en pantalla).
    if (process.env.NODE_ENV !== "production")
      Object.assign(window, { __dbg: () => ({ exp: renderer.toneMappingExposure, bloom: bloom.strength, timeScale, kids: scene.children.map((o) => `${o.type}:${o.name}:${(o as THREE.Mesh).material ? ((o as THREE.Mesh).material as THREE.Material).type : ""}:${o.visible}`), lights: (() => { const a: string[] = []; scene.traverse((o) => { if ((o as THREE.Light).isLight) a.push(`${o.type}:${(o as THREE.Light).intensity.toFixed(1)}`); }); return a; })() }) });
    if (process.env.NODE_ENV !== "production")
      (window as unknown as { __b3d?: unknown }).__b3d = (r: number, c: number) => {
        const v = new THREE.Vector3(wx(c), SQ_TOP, wz(r)).project(camera);
        const rect = el.getBoundingClientRect();
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
      };

    new GLTFLoader().load("/models/shards.glb", (gltf) => {
      for (const o of [...gltf.scene.children]) {
        const t = o.name.split("_")[0];
        const list = shardTpl.get(t) ?? [];
        list.push({ obj: o, center: o.position.clone() });
        shardTpl.set(t, list);
      }
    });

    new GLTFLoader().load(
      "/models/pieces.glb",
      (gltf) => {
        for (const t of ["K", "Q", "R", "B", "N", "P"]) {
          const o = gltf.scene.getObjectByName(t);
          if (o) templates.set(t, o);
        }
        ready = true;
        const p = propsRef.current;
        placeAll(p.board);
        api.current?.setMode(p.mode, p.view);
      },
      undefined,
      () => propsRef.current.onError(),
    );

    return () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      controls.dispose();
      pmrem.dispose();
      renderer.dispose();
      host.removeChild(el);
      api.current = null;
    };
  }, []);

  // ---------- Reaccionar a cambios ----------
  useEffect(() => {
    api.current?.sync(props, prevProps.current);
    prevProps.current = props;
  }, [props.board]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api.current?.setMode(props.mode, props.view);
  }, [props.mode, props.view]);

  useEffect(() => {
    if (props.camCmd) api.current?.cmd(props.camCmd);
  }, [props.camCmd]);

  useEffect(() => {
    if (props.intro) api.current?.intro();
  }, [props.intro]);

  useEffect(() => {
    if (props.shake) api.current?.shake();
  }, [props.shake]);

  useEffect(() => {
    if (props.burst) api.current?.burst(props.burst);
  }, [props.burst]);

  useEffect(() => {
    if (props.event) api.current?.event(props.event);
  }, [props.event]);

  return (
    <>
      <div ref={hostRef} className="board3d" />
      {title && (
        <div key={title.key} className="fx3dTitle" style={{ "--c": title.color } as React.CSSProperties} onAnimationEnd={() => setTitle(null)}>
          <strong>{title.text}</strong>
          {title.sub && <span>{title.sub}</span>}
        </div>
      )}
    </>
  );
}
