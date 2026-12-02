"use client";

// "Ascensión": un peón corona en Dama. Fases encadenadas (ver scripts/blender/REFERENCIAS_VFX.md):
// el peón aparece → carga de energía (rayos que convergen, chispas, temblor) → columna de luz →
// flash y aparece la Dama → onda (anillo) + rayos hacia fuera + temblor → texto.
// Rayos y anillo renderizados con Blender (render_vfx.py, render_ring.py).

import { useEffect } from "react";
import type { CinematicProps } from "./types";
import { pieceSrc } from "@/components/PieceSprite";
import "./vfx.css";
import "./ascension.css";

const TOTAL = 3400;
const SPARKS = 14;

export function Ascension({ event, color, onDone }: CinematicProps) {
  const owner = event.kind === "promotion" ? event.by : 0;

  useEffect(() => {
    const t = setTimeout(onDone, TOTAL);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className="vfx asc" style={{ "--c": color, "--total": `${TOTAL}ms` } as React.CSSProperties}>
      <div className="vfxVeil" />
      <div className="vfxStage ascStage">
        <div className="vfxSheet vfxRays ascCharge" style={{ "--tint": color } as React.CSSProperties} />
        {Array.from({ length: SPARKS }, (_, i) => (
          <span key={i} className="ascSpark" style={{ "--a": `${(360 / SPARKS) * i + (i % 3) * 9}deg`, "--i": i } as React.CSSProperties} />
        ))}
        <div className="ascColumn" />
        <div className="ascRing" />
        <img className="vfxPiece ascPawn" src={pieceSrc(owner, "P")} alt="" />
        <img className="vfxPiece ascQueen" src={pieceSrc(owner, "Q")} alt="Dama" />
        <div className="vfxSheet vfxRays ascBurst" />
        <div className="vfxFlash ascFlash" />
      </div>
      <div className="vfxText ascText">
        <strong>¡Ascensión!</strong>
        <span>El peón se convierte en Dama</span>
      </div>
    </div>
  );
}
