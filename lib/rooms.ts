import { type GameState, type Mode, canClaimVictory, claimPoints, type Move, type Sq, onBoard, type Player, makeMove, newGame, resign } from "./chess4.ts";
import { getRaw, insertRaw, setRaw, withLock } from "./store.ts";

export interface Seat {
  name: string;
  token: string;
}

import { RHYTHMS, type Rhythm } from "./modes.ts";

const rhythmOf = (room: Room) => RHYTHMS[room.rhythm ?? "rapid"];

interface Clock {
  remainingMs: number[];
  turnStartedAt: number;
}

interface TeamNote {
  sender: Player;
  text: string;
  arrow?: { from: Sq; to: Sq };
}
export interface Room {
  teamNotes?: TeamNote[];
  mode?: Mode;
  rhythm?: Rhythm;
  clock?: Clock;
  id: string;
  status: "lobby" | "playing" | "finished";
  seats: (Seat | null)[];
  hostToken: string | null;
  game: GameState | null;
  version: number;
  createdAt: number;
}

// Lo que ve el navegador: sin los tokens secretos de cada jugador.
export interface PublicRoom {
  teamNotes: TeamNote[];
  id: string;
  status: Room["status"];
  seats: ({ name: string } | null)[];
  game: GameState | null;
  version: number;
  you: Player | null;
  isHost: boolean;
  hostSeat: Player | null;
  mode: Mode;
  rhythm: Rhythm;
  timeControlMs: number;
  clock: Clock | null;
}

const key = (id: string) => `room:${id}`;

export function newRoomId(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

async function readRoom(id: string): Promise<Room | null> {
  const raw = await getRaw(key(id));
  return raw ? (JSON.parse(raw) as Room) : null;
}

async function saveRoom(room: Room): Promise<void> {
  room.version++;
  await setRaw(key(room.id), JSON.stringify(room));
}

function playerName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 20) throw new RoomError("Escribe un nombre de entre 1 y 20 caracteres.");
  return name;
}

export async function createRoom(token: string, value: unknown, mode: Mode = "classic", rhythm: Rhythm = "rapid"): Promise<Room> {
  if (!["classic", "ffa", "teams"].includes(mode) || typeof rhythm !== "string" || !Object.hasOwn(RHYTHMS, rhythm))
    throw new RoomError("Modalidad o ritmo no válido.");
  const name = playerName(value);
  for (let attempt = 0; attempt < 10; attempt++) {
    const room: Room = {
      id: newRoomId(), mode, rhythm, status: "lobby", seats: [{ name, token }, null, null, null],
      hostToken: token, game: null, version: 1, createdAt: Date.now(),
    };
    if (await insertRaw(key(room.id), JSON.stringify(room))) return room;
  }
  throw new RoomError("No se pudo reservar el código. Inténtalo otra vez.", 503);
}

function deadline(room: Room): number {
  if (!room.clock || !room.game || room.status !== "playing") return Infinity;
  return room.clock.turnStartedAt + rhythmOf(room).delay * 1000 + room.clock.remainingMs[room.game.turn];
}

async function settleTimeouts(room: Room, now: number) {
  let expires = deadline(room);
  if (now < expires) return;
  while (room.game && room.clock && now >= expires) {
    const player = room.game.turn;
    room.clock.remainingMs[player] = 0;
    room.game = resign(room.game, player, "tiempo agotado");
    if (room.game.winner !== null || room.game.outcome) room.status = "finished";
    room.clock.turnStartedAt = expires;
    expires = deadline(room);
  }
  await saveRoom(room);
}

export async function loadRoom(id: string): Promise<Room | null> {
  const room = await readRoom(id);
  if (!room || Date.now() < deadline(room)) return room;
  return withLock(key(id), async () => {
    const latest = await readRoom(id);
    if (latest) await settleTimeouts(latest, Date.now());
    return latest;
  });
}

export function seatOf(room: Room, token: string | null | undefined): Player | null {
  if (!token) return null;
  const i = room.seats.findIndex((s) => s?.token === token);
  return i < 0 ? null : (i as Player);
}

export function toPublic(room: Room, token?: string | null): PublicRoom {
  const you = seatOf(room, token);
  return {
    teamNotes: (room.teamNotes ?? []).filter(n => you !== null && n.sender % 2 === you % 2),
    id: room.id,
    status: room.status,
    seats: room.seats.map((s) => (s ? { name: s.name } : null)),
    game: room.game ? { ...room.game, repetitions: undefined } : null,
    version: room.version,
    you,
    mode: room.mode ?? "classic",
    rhythm: room.rhythm ?? "rapid",
    timeControlMs: rhythmOf(room).minutes * 60_000,
    clock: room.clock ?? null,
    hostSeat: seatOf(room, room.hostToken),
    isHost: !!token && room.hostToken === token,
  };
}

export class RoomError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

async function mutate(id: string, fn: (room: Room) => void): Promise<Room> {
  return withLock(key(id), async () => {
    const room = await readRoom(id);
    if (!room) throw new RoomError("La sala no existe o ha caducado.", 404);
    const now = Date.now();
    await settleTimeouts(room, now);
    const turn = room.status === "playing" ? room.game?.turn : undefined;
    fn(room);
    if (turn !== undefined && room.clock && (room.game?.turn !== turn || room.status === "finished")) {
      room.clock.remainingMs[turn] -= Math.max(0, now - room.clock.turnStartedAt - rhythmOf(room).delay * 1000);
      room.clock.turnStartedAt = now;
    }
    await saveRoom(room);
    return room;
  });
}

export function joinRoom(id: string, token: string, name: string, seat?: number) {
  return mutate(id, (room) => {
    const clean = playerName(name);
    const current = seatOf(room, token);
    if (seat !== undefined && (!Number.isInteger(seat) || seat < 0 || seat >= room.seats.length)) {
      throw new RoomError("Color no válido.");
    }
    if (current !== null && (seat === undefined || seat === current)) {
      room.seats[current]!.name = clean;
      return;
    }
    if (room.status !== "lobby") throw new RoomError("La partida ya ha empezado.");
    const target = seat ?? room.seats.findIndex(s => !s);
    if (target < 0) throw new RoomError("La sala está llena.");
    if (room.seats[target]) throw new RoomError("Ese color ya está ocupado.", 409);
    if (current !== null) room.seats[current] = null;
    room.seats[target] = { name: clean, token };
    room.hostToken ??= token;
  });
}

export function leaveSeat(id: string, token: string) {
  return mutate(id, (room) => {
    if (room.status !== "lobby") throw new RoomError("No puedes salir con la partida empezada; usa Abandonar.");
    const p = seatOf(room, token);
    if (p === null) return;
    room.seats[p] = null;
    if (room.hostToken === token) room.hostToken = room.seats.find((s) => s)?.token ?? null;
  });
}

export function startGame(id: string, token: string) {
  return mutate(id, (room) => {
    if (room.hostToken !== token) throw new RoomError("Solo el anfitrión puede empezar.", 403);
    if (room.status !== "lobby") throw new RoomError("La partida ya ha empezado.");
    const seated = room.seats.map((s) => !!s);
    if (seated.filter(Boolean).length < 2) throw new RoomError("Hacen falta al menos 2 jugadores.");
    if (room.mode && room.mode !== "classic" && !seated.every(Boolean))
      throw new RoomError("Esta modalidad necesita cuatro jugadores.");
    room.game = newGame(seated, room.mode);
    room.clock = { remainingMs: seated.map(s => s ? rhythmOf(room).minutes * 60_000 : 0), turnStartedAt: Date.now() };
    room.status = "playing";
  });
}

export function playMove(id: string, token: string, move: Move) {
  return mutate(id, (room) => {
    if (room.status !== "playing" || !room.game) throw new RoomError("La partida no está en juego.");
    const p = seatOf(room, token);
    if (p === null) throw new RoomError("No estás sentado en esta sala.", 403);
    const res = makeMove(room.game, p, move);
    if (!res.ok) throw new RoomError(res.error);
    if (room.clock) room.clock.remainingMs[p] += rhythmOf(room).increment * 1000;
    room.game = res.state;
    if (res.state.winner !== null || res.state.outcome) room.status = "finished";
  });
}

export function resignGame(id: string, token: string) {
  return mutate(id, (room) => {
    if (room.status !== "playing" || !room.game) throw new RoomError("La partida no está en juego.");
    const p = seatOf(room, token);
    if (p === null) throw new RoomError("No estás sentado en esta sala.", 403);
    room.game = resign(room.game, p);
    if (room.game.winner !== null || room.game.outcome) room.status = "finished";
  });
}

export function rematch(id: string, token: string) {
  return mutate(id, (room) => {
    if (room.hostToken !== token) throw new RoomError("Solo el anfitrión puede reiniciar.", 403);
    if (room.status !== "finished") throw new RoomError("La partida todavía no ha terminado.");
    room.status = "lobby";
    room.game = null;
    delete room.teamNotes;
    delete room.clock;
  });
}

export function claimVictory(id: string, token: string) {
  return mutate(id, room => {
    const p = seatOf(room, token);
    if (!room.game || room.status !== "playing" || p === null || !canClaimVictory(room.game, p))
      throw new RoomError("No puedes reclamar la victoria en esta posición.");
    room.game = claimPoints(room.game, p);
    room.status = "finished";
  });
}

export function sendTeamNote(id: string, token: string, text: unknown, arrow?: { from: Sq; to: Sq }) {
  return mutate(id, room => {
    const sender = seatOf(room, token);
    if (room.mode !== "teams" || room.status !== "playing" || sender === null)
      throw new RoomError("Canal exclusivo de los equipos en juego.", 403);
    if (typeof text !== "string" || text.trim().length > 160 || (!text.trim() && !arrow))
      throw new RoomError("Escribe hasta 160 caracteres o indica una flecha.");
    if (arrow && (!onBoard(arrow.from?.r, arrow.from?.c) || !onBoard(arrow.to?.r, arrow.to?.c) ||
      (arrow.from.r === arrow.to.r && arrow.from.c === arrow.to.c))) throw new RoomError("Flecha no válida.");
    const note: TeamNote = { sender, text: text.trim() };
    if (arrow) note.arrow = { from: {r:arrow.from.r,c:arrow.from.c}, to: {r:arrow.to.r,c:arrow.to.c} };
    room.teamNotes = [...(room.teamNotes ?? []), note].slice(-60);
  });
}
