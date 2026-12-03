"use client";

import { useEffect, useMemo, useRef } from "react";
import { initialBoard, onBoard, PLAYER_COLORS, SIZE } from "@/lib/chess4";
import { pieceSrc } from "@/components/PieceSprite";
import "./boardIntro.css";

// Escena de la intro: el tablero en cruz en perspectiva. Los cuatro ejércitos
// entran por turnos (Rojo, Azul, Amarillo, Verde) y el trono del centro se enciende.
// mode "intro" reproduce la animación; "menu" lo deja quieto y tenue detrás del menú.
//
// Las piezas NO van dentro del tablero inclinado: algunos navegadores aplanan los hijos de un
// elemento con preserve-3d y las piezas salían tumbadas. Van en una capa plana encima, colocadas
// cada fotograma sobre el centro proyectado de su casilla, así siempre se ven de pie.
export default function BoardIntro({ mode }: { mode: "gate" | "intro" | "menu" }) {
  const layer = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);

  const { cells, pieces } = useMemo(() => {
    const b = initialBoard();
    const seq = [0, 0, 0, 0];
    const cells: React.ReactNode[] = [];
    const pieces: React.ReactNode[] = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (!onBoard(r, c)) {
          cells.push(<div key={`${r}-${c}`} />);
          continue;
        }
        const piece = b[r][c];
        const throne = r >= 6 && r <= 7 && c >= 6 && c <= 7;
        cells.push(<div key={`${r}-${c}`} data-sq={`${r}-${c}`} className={`biSq ${(r + c) % 2 ? "dk" : "lt"}${throne ? " biThrone" : ""}`} />);
        if (piece)
          pieces.push(
            <span
              key={`${r}-${c}`}
              data-at={`${r}-${c}`}
              className="biPiece"
              style={{ color: PLAYER_COLORS[piece.o], "--army": piece.o, "--n": seq[piece.o]++ } as React.CSSProperties}
            >
              <img src={pieceSrc(piece.o, piece.t)} alt="" draggable={false} />
            </span>,
          );
      }
    }
    return { cells, pieces };
  }, []);

  // Coloca cada pieza sobre su casilla. Mientras el tablero se alza (animación), en cada fotograma;
  // luego solo al cambiar el tamaño de la ventana.
  useEffect(() => {
    const L = layer.current, B = board.current;
    if (!L || !B) return;
    const sq = new Map<string, HTMLElement>();
    B.querySelectorAll<HTMLElement>("[data-sq]").forEach((el) => sq.set(el.dataset.sq!, el));
    const items = [...L.querySelectorAll<HTMLElement>("[data-at]")].map((el) => ({ el, cell: sq.get(el.dataset.at!)! }));
    const place = () => {
      const base = L.getBoundingClientRect();
      for (const { el, cell } of items) {
        const r = cell.getBoundingClientRect();
        const w = r.width * 1.7;
        el.style.left = `${r.left - base.left + r.width / 2 - w / 2}px`;
        el.style.top = `${r.top - base.top + r.height * 0.62 - w}px`; // la peana apoyada en el centro de la casilla
        el.style.width = `${w}px`;
        el.style.height = `${w}px`;
        el.style.zIndex = String(Math.round(r.top));
      }
    };
    let raf = 0;
    const until = performance.now() + 1800;
    const loop = () => {
      place();
      if (performance.now() < until) raf = requestAnimationFrame(loop);
    };
    loop();
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
    };
  }, [mode]);

  return (
    <div className={`boardIntro bi-${mode}`} aria-hidden>
      <div className="biBoard" ref={board}>
        {cells}
      </div>
      <div className="biPieces" ref={layer}>
        {pieces}
      </div>
    </div>
  );
}
