"use client";

// Bots para jugar sin amigos. Todo ocurre en el navegador del anfitrión: cada bot se sienta en la sala
// con su propio token (como un jugador más) y, cuando es su turno, elige jugada y la manda por la API
// normal. El motor (lib/chess4) solo se usa para leer: jugadas legales y cómo quedaría el tablero.

import { useEffect, useRef } from "react";
import {
  PLAYER_NAMES,
  SIZE,
  applyMove,
  inCheck,
  isAttacked,
  isPromotion,
  legalMovesFrom,
  opponents,
  type Board,
  type GameState,
  type Move,
  type Player,
  type Sq,
} from "@/lib/chess4";
import type { PublicRoom } from "@/lib/rooms";
import { uid } from "./uid";

export type BotLevel = "facil" | "normal";

const VALUE: Record<string, number> = { P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 40 };

// ---------- Fichas de los bots de cada sala (en este navegador) ----------
interface BotInfo {
  token: string;
  level: BotLevel;
}
type BotMap = Partial<Record<Player, BotInfo>>;

const storeKey = (roomId: string) => `chess-v2-bots-${roomId}`;

export function getBots(roomId: string): BotMap {
  try {
    return JSON.parse(localStorage.getItem(storeKey(roomId)) || "{}");
  } catch {
    return {};
  }
}

function saveBots(roomId: string, bots: BotMap) {
  try {
    localStorage.setItem(storeKey(roomId), JSON.stringify(bots));
  } catch {}
}

async function post(roomId: string, token: string, body: object) {
  const r = await fetch(`/api/rooms/${roomId}`, {
    method: "POST",
    headers: { "x-player-token": token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error ?? "Error");
  return r.json();
}

/** Sienta un bot en ese color. */
export async function addBot(roomId: string, seat: Player, level: BotLevel) {
  const token = `bot-${seat}-${uid()}`;
  const name = `🤖 Bot ${PLAYER_NAMES[seat]}${level === "facil" ? " (fácil)" : ""}`;
  await post(roomId, token, { action: "join", name, seat });
  saveBots(roomId, { ...getBots(roomId), [seat]: { token, level } });
}

/** Levanta al bot de ese color (solo en la sala de espera). */
export async function removeBot(roomId: string, seat: Player) {
  const bots = getBots(roomId);
  const b = bots[seat];
  if (!b) return;
  await post(roomId, b.token, { action: "leave" }).catch(() => {});
  delete bots[seat];
  saveBots(roomId, bots);
}

// ---------- IA ----------
function allMoves(g: GameState, p: Player): Move[] {
  const out: Move[] = [];
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      const pc = g.board[r][c];
      if (!pc || pc.o !== p) continue;
      for (const to of legalMovesFrom(g.board, { r, c }, g.alive, g.passes)) out.push({ from: { r, c }, to });
    }
  return out;
}

// Valor de lo que este jugador deja atacado y sin defender tras su jugada (lo que perdería).
function hanging(board: Board, p: Player, alive: boolean[]): number {
  const enemies = opponents(p, alive);
  let worst = 0;
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      const pc = board[r][c];
      if (!pc || pc.o !== p || pc.t === "K") continue;
      const sq: Sq = { r, c };
      if (isAttacked(board, sq, enemies)) {
        const defended = isAttacked(board, sq, [p]);
        worst = Math.max(worst, defended ? VALUE[pc.t] * 0.35 : VALUE[pc.t]);
      }
    }
  return worst;
}

function score(g: GameState, p: Player, m: Move): number {
  const { board, captured } = applyMove(g.board, m, g.passes ?? []);
  let s = captured ? VALUE[captured.t] * 10 : 0;
  if (isPromotion(g.board, m)) s += 80;
  // Dar jaque a algún rival
  for (const e of opponents(p, g.alive)) if (inCheck(board, e, g.alive)) s += 6;
  // No dejar piezas colgadas
  s -= hanging(board, p, g.alive) * 9;
  // Avanzar hacia el centro, un poco
  const center = Math.abs(m.to.r - 6.5) + Math.abs(m.to.c - 6.5);
  s += (13 - center) * 0.15;
  return s + Math.random() * 1.5;
}

export function chooseMove(g: GameState, p: Player, level: BotLevel): Move | null {
  const moves = allMoves(g, p);
  if (!moves.length) return null;
  let pick: Move;
  if (level === "facil") {
    const caps = moves.filter((m) => g.board[m.to.r][m.to.c]);
    pick = caps.length && Math.random() < 0.6 ? caps[Math.floor(Math.random() * caps.length)] : moves[Math.floor(Math.random() * moves.length)];
  } else {
    const scored = moves.map((m) => ({ m, s: score(g, p, m) }));
    pick = scored.reduce((a, b) => (b.s > a.s ? b : a)).m;
  }
  return isPromotion(g.board, pick) ? { ...pick, promo: "Q" } : pick;
}

// ---------- Quien mueve a los bots: el navegador del anfitrión ----------
export function useBots(room: PublicRoom | null) {
  const busy = useRef(false);
  useEffect(() => {
    if (!room || room.status !== "playing" || !room.game || !room.isHost) return;
    const g = room.game;
    if (g.winner !== null) return;
    const bot = getBots(room.id)[g.turn];
    if (!bot || busy.current) return;
    busy.current = true;
    const delay = 600 + Math.random() * 600;
    const t = setTimeout(async () => {
      try {
        const m = chooseMove(g, g.turn, bot.level);
        if (m) await post(room.id, bot.token, { action: "move", move: m });
      } catch {
        // Si falla (p. ej. la partida cambió), lo reintenta en el siguiente sondeo.
      } finally {
        busy.current = false;
      }
    }, delay);
    return () => {
      clearTimeout(t);
      busy.current = false;
    };
  }, [room?.id, room?.version, room?.status, room?.isHost]); // eslint-disable-line react-hooks/exhaustive-deps
}
