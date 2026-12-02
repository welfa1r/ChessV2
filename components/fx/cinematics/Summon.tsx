"use client";

// Cinemática de "invocación" al coronar o ganar, inspirada en el estilo de Master Duel
// (arte propio): la pieza cae girando desde lo alto, rebota al asentarse y estalla un
// anillo de energía renderizado con Blender (scripts/blender/render_ring.py → /fx/ring-sheet.webp).
// Tiempos sacados de ANIMACIONES_YGO_VFX.md.

import { useEffect } from "react";
import type { CinematicProps } from "./types";
import { pieceSrc } from "@/components/PieceSprite";
import "./summon.css";

const NAMES: Record<string, string> = { K: "Rey", Q: "Dama", R: "Torre", B: "Alfil", N: "Caballo", P: "Peón" };

export function Summon({ event, color, onDone }: CinematicProps) {
  const isWin = event.kind === "win";
  const owner = event.kind === "promotion" ? event.by : event.kind === "win" ? event.player : 0;
  const type = event.kind === "promotion" ? event.to : "K";
  const title = isWin ? "¡Victoria!" : "¡Coronación!";
  const sub = isWin ? "Último reino en pie" : NAMES[type];

  useEffect(() => {
    const t = setTimeout(onDone, isWin ? 3000 : 2500);
    return () => clearTimeout(t);
  }, [onDone, isWin]);

  return (
    <div className={`summon ${isWin ? "win" : ""}`} style={{ "--c": color } as React.CSSProperties}>
      <div className="summonVeil" />
      <div className="summonStage">
        <div className="summonShadow" />
        <div className="summonRing" />
        <img className="summonPiece" src={pieceSrc(owner, type)} alt={NAMES[type]} />
        <div className="summonFlash" />
      </div>
      <div className="summonText">
        <strong>{title}</strong>
        <span>{sub}</span>
      </div>
    </div>
  );
}
