"use client";

// Detecta qué ha pasado entre dos estados de la partida (jugada, captura, jaque,
// coronación, eliminación, victoria...) y lanza los sonidos y animaciones.
// Todo es de presentación: no cambia las reglas ni lo que se envía al servidor.

import { useCallback, useEffect, useRef, useState } from "react";
import { PLAYER_COLORS, PLAYER_NAMES, Piece, Player, Sq, inCheck } from "@/lib/chess4";
import type { PublicRoom } from "@/lib/rooms";
import { sfx } from "./sfx";
import { speak } from "./voice";
import type { CinematicEvent } from "./cinematics/types";

export interface SlideFx {
  key: number;
  to: Sq;
  from: Sq;
}
export interface BurstFx {
  key: number;
  at: Sq;
  color: string;
}
export interface BannerFx {
  key: number;
  text: string;
  color: string;
  kind: "check" | "promo" | "out" | "win" | "start" | "turn";
}
export interface GhostFx {
  key: number;
  pieces: { sq: Sq; piece: Piece }[];
}

export interface GameFx {
  slide: SlideFx | null;
  burst: BurstFx | null;
  banner: BannerFx | null;
  ghosts: GhostFx | null;
  shake: number;
  intro: number;
  confetti: { key: number; color: string } | null;
  // Evento para las cinemáticas (pendiente, ver components/fx/cinematics).
  cinematic: (CinematicEvent & { key: number; color: string }) | null;
}

const EMPTY: GameFx = { slide: null, burst: null, banner: null, ghosts: null, shake: 0, intro: 0, confetti: null, cinematic: null };

// Para el panel de pruebas: lanza efectos a mano. Cada valor recibe una clave nueva.
export type FxInject = (make: (key: number) => Partial<GameFx>) => void;

export function useGameFx(room: PublicRoom | null): GameFx & { inject: FxInject } {
  const prev = useRef<PublicRoom | null>(null);
  const counter = useRef(0);
  const [fx, setFx] = useState<GameFx>(EMPTY);

  useEffect(() => {
    const before = prev.current;
    prev.current = room;
    if (!room || !before || before.version === room.version) return;

    const k = ++counter.current;
    const next: Partial<GameFx> = {};
    const name = (p: Player) => room.seats[p]?.name ?? PLAYER_NAMES[p];

    // Alguien se sienta en la sala.
    if (room.seats.filter(Boolean).length > before.seats.filter(Boolean).length) sfx.join();

    // Empieza la partida.
    if (before.status === "lobby" && room.status === "playing" && room.game) {
      sfx.start();
      setTimeout(() => speak("start"), 300);
      next.intro = k;
      next.banner = { key: k, text: "¡A jugar!", color: "#ffffff", kind: "start" };
      next.cinematic = { key: k, kind: "start", color: "#ffffff" };
      if (room.you === room.game.turn) setTimeout(() => sfx.yourTurn(), 900);
      setFx((f) => ({ ...f, ...next }));
      return;
    }

    const g0 = before.game;
    const g1 = room.game;
    if (!g0 || !g1) return;

    const lm = g1.lastMove;
    const moved =
      !!lm &&
      (!g0.lastMove ||
        g0.lastMove.from.r !== lm.from.r ||
        g0.lastMove.from.c !== lm.from.c ||
        g0.lastMove.to.r !== lm.to.r ||
        g0.lastMove.to.c !== lm.to.c ||
        g0.turn !== g1.turn);

    let sound: () => void = () => {};
    if (moved && lm) {
      const mover = g0.board[lm.from.r][lm.from.c];
      const captureAt = lm.captureAt ?? lm.to;
      const victim = g0.board[captureAt.r][captureAt.c];
      const after = g1.board[lm.to.r][lm.to.c];
      next.slide = { key: k, from: lm.from, to: lm.to };
      if (victim) {
        sound = sfx.capture;
        next.burst = { key: k, at: captureAt, color: PLAYER_COLORS[victim.o] };
        if (mover)
          next.cinematic = {
            key: k,
            kind: "capture",
            attacker: mover.t,
            victim: victim.t,
            by: mover.o,
            victimOwner: victim.o,
            at: captureAt, // en la captura al paso, la víctima está detrás de la casilla de destino
            color: PLAYER_COLORS[mover.o],
          };
        next.shake = k;
      } else sound = sfx.move;
      if (mover?.t === "P" && after && after.t !== "P") {
        const prevSound = sound;
        sound = () => {
          prevSound();
          setTimeout(sfx.promote, 120);
          setTimeout(() => speak("promote"), 350);
        };
        next.banner = { key: k, text: "¡Coronación!", color: PLAYER_COLORS[mover.o], kind: "promo" };
        next.cinematic = { key: k, kind: "promotion", to: after.t, by: mover.o, at: lm.to, color: PLAYER_COLORS[mover.o] };
      }
    }
    sound();

    // Jaques nuevos.
    const checked = ([0, 1, 2, 3] as Player[]).filter(
      (p) => g1.alive[p] && inCheck(g1.board, p, g1.alive) && !(g0.alive[p] && inCheck(g0.board, p, g0.alive)),
    );
    if (checked.length) {
      setTimeout(sfx.check, 150);
      setTimeout(() => speak("check"), 250);
      const who = checked[0];
      next.cinematic ??= { key: k, kind: "check", target: who, color: PLAYER_COLORS[who] };
      next.banner = {
        key: k,
        text: room.you === who ? "¡Estás en jaque!" : `¡Jaque a ${name(who)}!`,
        color: PLAYER_COLORS[who],
        kind: "check",
      };
    }

    // Eliminados: sus piezas se desvanecen.
    const out = ([0, 1, 2, 3] as Player[]).filter((p) => g0.alive[p] && !g1.alive[p]);
    if (out.length) {
      const pieces: GhostFx["pieces"] = [];
      g0.board.forEach((row, r) =>
        row.forEach((piece, c) => {
          if (piece && out.includes(piece.o) && !(lm && lm.to.r === r && lm.to.c === c)) pieces.push({ sq: { r, c }, piece });
        }),
      );
      next.ghosts = { key: k, pieces };
      next.shake = k;
      setTimeout(sfx.eliminated, 250);
      setTimeout(() => speak("eliminated"), 500);
      next.cinematic = { key: k, kind: "eliminated", player: out[0], color: PLAYER_COLORS[out[0]] };
      next.banner = {
        key: k,
        text: room.you === out[0] ? "Has sido eliminado" : `${name(out[0])} eliminado`,
        color: PLAYER_COLORS[out[0]],
        kind: "out",
      };
    }

    // Victoria.
    if (g0.winner === null && g1.winner !== null) {
      setTimeout(sfx.win, 600);
      setTimeout(() => speak("win"), 1900);
      next.confetti = { key: k, color: PLAYER_COLORS[g1.winner] };
      next.cinematic = { key: k, kind: "win", player: g1.winner, color: PLAYER_COLORS[g1.winner] };
      next.banner = {
        key: k,
        text: room.you === g1.winner ? "¡Has ganado!" : `¡Gana ${name(g1.winner)}!`,
        color: PLAYER_COLORS[g1.winner],
        kind: "win",
      };
    } else if (g1.winner === null && room.you !== null && g1.turn === room.you && g0.turn !== room.you) {
      setTimeout(sfx.yourTurn, 450);
    }

    setFx((f) => ({ ...f, ...next }));
  }, [room]);

  const inject = useCallback<FxInject>((make) => {
    const k = ++counter.current;
    setFx((f) => ({ ...f, ...make(k) }));
  }, []);

  return { ...fx, inject };
}
