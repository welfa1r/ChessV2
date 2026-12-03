"use client";

import { useMemo } from "react";
import { initialBoard, onBoard, PLAYER_COLORS, SIZE } from "@/lib/chess4";
import { pieceSrc } from "@/components/PieceSprite";
import "./boardIntro.css";

// Escena de la intro: el tablero en cruz en perspectiva. Los cuatro ejércitos
// entran por turnos (Rojo, Azul, Amarillo, Verde) y el trono del centro se enciende.
// mode "intro" reproduce la animación; "menu" lo deja quieto y tenue detrás del menú.
export default function BoardIntro({ mode }: { mode: "gate" | "intro" | "menu" }) {
  const cells = useMemo(() => {
    const board = initialBoard();
    const seq = [0, 0, 0, 0];
    const out: React.ReactNode[] = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (!onBoard(r, c)) {
          out.push(<div key={`${r}-${c}`} />);
          continue;
        }
        const piece = board[r][c];
        const throne = r >= 6 && r <= 7 && c >= 6 && c <= 7;
        out.push(
          <div key={`${r}-${c}`} className={`biSq ${(r + c) % 2 ? "dk" : "lt"}${throne ? " biThrone" : ""}`}>
            {piece && (
              <span
                className="biPiece"
                style={{ color: PLAYER_COLORS[piece.o], "--army": piece.o, "--n": seq[piece.o]++ } as React.CSSProperties}
              >
                <img src={pieceSrc(piece.o, piece.t)} alt="" draggable={false} />
              </span>
            )}
          </div>,
        );
      }
    }
    return out;
  }, []);

  return (
    <div className={`boardIntro bi-${mode}`} aria-hidden>
      <div className="biBoard">{cells}</div>
    </div>
  );
}
