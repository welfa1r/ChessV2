"use client";

import { useMemo, useState } from "react";
import Board3D from "@/components/board3d/Board3D";
import BoardIntro from "./BoardIntro";
import { initialBoard } from "@/lib/chess4";
import "@/components/boardCamera.css";
import "./boardIntro.css";

// Portada con el tablero 3D de verdad: vacío antes de entrar, los ejércitos caen por turnos
// en la intro y luego la cámara gira despacio detrás del menú. Sin WebGL, vuelve a la versión plana.
export default function MenuBoard3D({ mode }: { mode: "gate" | "intro" | "menu" }) {
  const board = useMemo(() => initialBoard(), []);
  const [ok, setOk] = useState(true);
  if (!ok) return <BoardIntro mode={mode} />;
  return (
    <div className={`menu3d m3d-${mode}`} aria-hidden>
      <Board3D
        board={board}
        lastMove={null}
        turn={0}
        view={0}
        selected={null}
        targets={[]}
        checks={[]}
        mine={null}
        mode="fixed"
        camCmd={null}
        intro={mode === "intro" ? 1 : 0}
        attract={mode}
        shake={0}
        burst={null}
        event={null}
        onSquare={() => {}}
        onError={() => setOk(false)}
      />
    </div>
  );
}
