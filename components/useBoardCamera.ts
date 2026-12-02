"use client";

// Punto de vista del tablero para cada jugador.
//  - "fixed": vista fija desde tu lado (plana, como siempre).
//  - "free": cámara libre en 3D. Arrastra para girar e inclinar, rueda para acercar.
// Se guarda en el navegador de cada jugador. Solo es presentación: no cambia nada del juego.

import { useCallback, useEffect, useRef, useState } from "react";

export type ViewMode = "fixed" | "free";
export interface Cam {
  spin: number; // grados alrededor del eje vertical
  tilt: number; // grados de inclinación (0 = desde arriba)
  zoom: number;
}

const KEY = "chess2-view";
export const DEFAULT_CAM: Cam = { spin: 0, tilt: 38, zoom: 0.92 };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function useBoardCamera() {
  const [mode, setModeState] = useState<ViewMode>("fixed");
  const [cam, setCam] = useState<Cam>(DEFAULT_CAM);
  const drag = useRef<{ x: number; y: number; cam: Cam; moved: boolean; id: number } | null>(null);
  const justDragged = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved?.mode === "free" || saved?.mode === "fixed") setModeState(saved.mode);
      if (saved?.cam) setCam({ ...DEFAULT_CAM, ...saved.cam });
    } catch {}
  }, []);

  const save = (m: ViewMode, c: Cam) => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode: m, cam: c }));
    } catch {}
  };

  const setMode = useCallback(
    (m: ViewMode) => {
      setModeState(m);
      save(m, cam);
    },
    [cam],
  );

  const reset = useCallback(() => {
    setCam(DEFAULT_CAM);
    save(mode, DEFAULT_CAM);
  }, [mode]);

  // Gira la cámara un cuarto de vuelta para mirar desde otro lado.
  const turn = useCallback(
    (deg: number) => {
      setCam((c) => {
        const n = { ...c, spin: Math.round((c.spin + deg) / 90) * 90 };
        save(mode, n);
        return n;
      });
    },
    [mode],
  );

  const handlers =
    mode === "free"
      ? {
          onPointerDown: (e: React.PointerEvent) => {
            drag.current = { x: e.clientX, y: e.clientY, cam, moved: false, id: e.pointerId };
          },
          onPointerMove: (e: React.PointerEvent) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (!d.moved && Math.hypot(dx, dy) < 6) return;
            if (!d.moved) {
              d.moved = true;
              (e.currentTarget as HTMLElement).setPointerCapture(d.id);
            }
            setCam({ ...d.cam, spin: d.cam.spin + dx * 0.4, tilt: clamp(d.cam.tilt + dy * 0.25, 0, 62) });
          },
          onPointerUp: () => {
            const d = drag.current;
            drag.current = null;
            if (d?.moved) {
              justDragged.current = true;
              setTimeout(() => (justDragged.current = false), 0);
              setCam((c) => (save(mode, c), c));
            }
          },
          onPointerCancel: () => (drag.current = null),
          onWheel: (e: React.WheelEvent) => {
            setCam((c) => {
              const n = { ...c, zoom: clamp(c.zoom * (e.deltaY > 0 ? 0.93 : 1.07), 0.6, 1.5) };
              save(mode, n);
              return n;
            });
          },
          // Si el gesto fue un arrastre, no cuenta como clic en una casilla.
          onClickCapture: (e: React.MouseEvent) => {
            if (justDragged.current) {
              e.stopPropagation();
              e.preventDefault();
            }
          },
        }
      : {};

  const style =
    mode === "free"
      ? ({
          "--spin": `${cam.spin}deg`,
          "--tilt": `${cam.tilt}deg`,
          "--zoom": cam.zoom,
        } as React.CSSProperties)
      : undefined;

  return { mode, setMode, cam, reset, turn, handlers, style };
}
