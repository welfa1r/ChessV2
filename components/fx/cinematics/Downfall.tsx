"use client";

// "Caída": se captura una Dama (o una Torre, versión corta). Fases encadenadas
// (ver scripts/blender/REFERENCIAS_VFX.md): la pieza en el centro → embiste el atacante →
// impacto (flash y rayos del atacante, temblor) → grietas que crecen → estalla en esquirlas
// del color de la víctima → texto. Rayos, grietas y esquirlas renderizados con Blender (render_vfx.py).

import { useEffect } from "react";
import { PLAYER_COLORS, PLAYER_NAMES } from "@/lib/chess4";
import type { CinematicProps } from "./types";
import { pieceSrc } from "@/components/PieceSprite";
import "./vfx.css";
import "./downfall.css";

const NAMES: Record<string, { name: string; the: string }> = {
  Q: { name: "Dama", the: "su Dama" },
  R: { name: "Torre", the: "una Torre" },
};

export const DOWNFALL_MS = { Q: 3300, R: 2500 } as const;

export function Downfall({ event, onDone }: CinematicProps) {
  if (event.kind !== "capture") return null;
  return <DownfallScene event={event} onDone={onDone} />;
}

function DownfallScene({
  event,
  onDone,
}: {
  event: Extract<CinematicProps["event"], { kind: "capture" }>;
  onDone: () => void;
}) {
  const victim = event.victim === "R" ? "R" : "Q";
  const total = DOWNFALL_MS[victim];
  const scale = victim === "Q" ? 1 : 0.76;
  const victimColor = PLAYER_COLORS[event.victimOwner];
  const attackerColor = PLAYER_COLORS[event.by];
  const label = NAMES[victim];

  useEffect(() => {
    const t = setTimeout(onDone, total);
    return () => clearTimeout(t);
  }, [onDone, total]);

  return (
    <div
      className="vfx fall"
      style={
        { "--c": victimColor, "--ac": attackerColor, "--s": scale, "--total": `${3300}ms` } as React.CSSProperties
      }
    >
      <div className="vfxVeil" />
      <div className="vfxStage fallStage">
        <img className="vfxPiece fallAttacker" src={pieceSrc(event.by, event.attacker)} alt="" />
        <div className="fallTarget">
          <img className="vfxPiece fallVictim" src={pieceSrc(event.victimOwner, victim)} alt={label.name} />
          <div className="vfxSheet vfxCracks fallCracks" />
        </div>
        <div className="vfxSheet vfxRays fallImpactRays" style={{ "--tint": attackerColor } as React.CSSProperties} />
        <div className="vfxFlash fallImpactFlash" style={{ "--fc": attackerColor } as React.CSSProperties} />
        <div className="vfxSheet vfxShards fallShards" style={{ "--tint": victimColor } as React.CSSProperties} />
        <div className="vfxFlash fallBreakFlash" />
      </div>
      <div className="vfxText fallText">
        <strong>¡{label.name} derribada!</strong>
        <span>
          {PLAYER_NAMES[event.victimOwner]} pierde {label.the}
        </span>
      </div>
    </div>
  );
}
