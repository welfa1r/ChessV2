"use client";

// Panel de pruebas para ver los efectos sin jugar una partida entera.
// Solo aparece en local (npm run dev) o añadiendo ?test a la URL de la sala.
// Todo pasa en tu navegador: no envía nada al servidor ni cambia la partida.

import { useEffect, useState } from "react";
import { PLAYER_COLORS, PLAYER_NAMES, Player, PieceType } from "@/lib/chess4";
import { sfx, unlockAudio } from "./fx/sfx";
import { speak } from "./fx/voice";
import { uid } from "./uid";
import type { FxInject } from "./fx/useGameFx";

const AT = { r: 7, c: 6 };

export default function TestPanel({
  inject,
  roomId,
  emptySeats,
  seated,
  playing,
}: {
  inject: FxInject;
  roomId: string;
  emptySeats: number[];
  seated: boolean;
  playing: boolean;
}) {
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(true);
  const [p, setP] = useState<Player>(0);

  useEffect(() => {
    const local = process.env.NODE_ENV !== "production";
    setShow(local || new URLSearchParams(location.search).has("test"));
  }, []);
  if (!show) return null;

  // Sienta "bots" de prueba en los puestos libres usando la API normal de la sala (cada uno con su token).
  async function fillSeats() {
    for (const seat of emptySeats) {
      await fetch(`/api/rooms/${roomId}`, {
        method: "POST",
        headers: {
          "x-player-token": `prueba-${seat}-${uid()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "join",
          name: `Prueba ${PLAYER_NAMES[seat as Player]}`,
          seat,
        }),
      });
    }
  }

  const color = PLAYER_COLORS[p];
  const other = ((p + 2) % 4) as Player;
  const name = PLAYER_NAMES[p];

  const capture = (victim: PieceType, attacker: PieceType = "N") =>
    inject((key) => ({
      shake: key,
      burst: { key, at: AT, color: PLAYER_COLORS[other] },
      cinematic: {
        key,
        kind: "capture",
        attacker,
        victim,
        by: p,
        victimOwner: other,
        at: AT,
        color,
      },
    }));
  const promote = (to: PieceType) => {
    sfx.promote();
    setTimeout(() => speak("promote"), 250);
    inject((key) => ({
      banner: { key, text: "¡Coronación!", color, kind: "promo" },
      cinematic: { key, kind: "promotion", to, by: p, at: AT, color },
    }));
  };

  const actions: [string, () => void][] = [
    [
      "Inicio",
      () => {
        sfx.start();
        setTimeout(() => speak("start"), 300);
        inject((key) => ({
          intro: key,
          banner: { key, text: "¡A jugar!", color: "#ffffff", kind: "start" },
          cinematic: { key, kind: "start", color: "#ffffff" },
        }));
      },
    ],
    ["Mover", () => sfx.move()],
    ["Tu turno", () => sfx.yourTurn()],
    ["Captura peón", () => (sfx.capture(), capture("P"))],
    ["Captura torre", () => (sfx.capture(), capture("R", "B"))],
    ["Captura dama", () => (sfx.capture(), capture("Q", "R"))],
    [
      "Jaque",
      () => {
        setTimeout(sfx.check, 100);
        setTimeout(() => speak("check"), 200);
        inject((key) => ({
          banner: { key, text: `¡Jaque a ${name}!`, color, kind: "check" },
          cinematic: { key, kind: "check", target: p, color },
        }));
      },
    ],
    ["Corona → Dama", () => promote("Q")],
    ["Corona → Torre", () => promote("R")],
    ["Corona → Caballo", () => promote("N")],
    [
      "Eliminado",
      () => {
        setTimeout(sfx.eliminated, 100);
        setTimeout(() => speak("eliminated"), 300);
        inject((key) => ({
          shake: key,
          banner: { key, text: `${name} eliminado`, color, kind: "out" },
          cinematic: { key, kind: "eliminated", player: p, color },
        }));
      },
    ],
    [
      "Victoria",
      () => {
        setTimeout(sfx.win, 300);
        setTimeout(() => speak("win"), 1500);
        inject((key) => ({
          confetti: { key, color },
          banner: { key, text: `¡Gana ${name}!`, color, kind: "win" },
          cinematic: { key, kind: "win", player: p, color },
        }));
      },
    ],
  ];

  return (
    <div className="testPanel">
      <button className="testToggle" onClick={() => setOpen(!open)}>
        🧪 Pruebas {open ? "▾" : "▸"}
      </button>
      {open && (
        <>
          {!playing && emptySeats.length > 0 && (
            <button onClick={fillSeats}>
              Rellenar sala con jugadores de prueba
            </button>
          )}
          {!playing && !seated && (
            <p className="testNote">
              Siéntate primero; después podrás rellenar la sala.
            </p>
          )}
          {playing && (
            <>
              <div className="testColors">
                {([0, 1, 2, 3] as Player[]).map((i) => (
                  <button
                    key={i}
                    title={PLAYER_NAMES[i]}
                    className={i === p ? "on" : ""}
                    style={{ background: PLAYER_COLORS[i] }}
                    onClick={() => setP(i)}
                  />
                ))}
              </div>
              <div className="testActions">
                {actions.map(([label, run]) => (
                  <button
                    key={label}
                    onClick={() => {
                      unlockAudio();
                      run();
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="testNote">
                Solo en tu pantalla. No cambia la partida.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
