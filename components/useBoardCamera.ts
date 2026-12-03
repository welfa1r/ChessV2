"use client";

// Punto de vista del tablero 3D para cada jugador.
//  - "fixed": cámara fija detrás de tu lado.
//  - "free": cámara libre: arrastra para girar, rueda para acercar.
// Se guarda en el navegador de cada jugador. Solo es presentación: no cambia nada del juego.

import { readStoredValue } from "@/lib/browserStorage";
import { useCallback, useEffect, useRef, useState } from "react";

export type ViewMode = "fixed" | "free";
export type CamCmd = { key: number; kind: "turn" | "reset"; deg?: number };

const KEY = "chess-v2-view";

export function useBoardCamera() {
  const [mode, setModeState] = useState<ViewMode>("fixed");
  const [cmd, setCmd] = useState<CamCmd | null>(null);
  const n = useRef(0);

  useEffect(() => {
    try {
      const saved = JSON.parse(readStoredValue(localStorage, KEY) || "null");
      if (saved?.mode === "free" || saved?.mode === "fixed") setModeState(saved.mode);
    } catch {}
  }, []);

  const setMode = useCallback((m: ViewMode) => {
    setModeState(m);
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode: m }));
    } catch {}
  }, []);

  const turn = useCallback((deg: number) => setCmd({ key: ++n.current, kind: "turn", deg }), []);
  const reset = useCallback(() => setCmd({ key: ++n.current, kind: "reset" }), []);

  return { mode, setMode, turn, reset, cmd };
}
