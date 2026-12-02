import { GameState, Move, Player, makeMove, newGame, resign } from "./chess4";
import { getRaw, setRaw, withLock } from "./store";

export interface Seat {
  name: string;
  token: string;
}

export interface Room {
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
  id: string;
  status: Room["status"];
  seats: ({ name: string } | null)[];
  game: GameState | null;
  version: number;
  you: Player | null;
  isHost: boolean;
}

const key = (id: string) => `room:${id}`;

export function newRoomId(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export async function loadRoom(id: string): Promise<Room | null> {
  const raw = await getRaw(key(id));
  return raw ? (JSON.parse(raw) as Room) : null;
}

async function saveRoom(room: Room): Promise<void> {
  room.version++;
  await setRaw(key(room.id), JSON.stringify(room));
}

export async function createRoom(): Promise<Room> {
  const room: Room = {
    id: newRoomId(),
    status: "lobby",
    seats: [null, null, null, null],
    hostToken: null,
    game: null,
    version: 0,
    createdAt: Date.now(),
  };
  await saveRoom(room);
  return room;
}

export function seatOf(room: Room, token: string | null | undefined): Player | null {
  if (!token) return null;
  const i = room.seats.findIndex((s) => s?.token === token);
  return i < 0 ? null : (i as Player);
}

export function toPublic(room: Room, token?: string | null): PublicRoom {
  return {
    id: room.id,
    status: room.status,
    seats: room.seats.map((s) => (s ? { name: s.name } : null)),
    game: room.game,
    version: room.version,
    you: seatOf(room, token),
    isHost: !!token && room.hostToken === token,
  };
}

export class RoomError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

async function mutate(id: string, fn: (room: Room) => void): Promise<Room> {
  return withLock(key(id), async () => {
    const room = await loadRoom(id);
    if (!room) throw new RoomError("La sala no existe o ha caducado.", 404);
    fn(room);
    await saveRoom(room);
    return room;
  });
}

export function joinRoom(id: string, token: string, name: string, seat?: number) {
  return mutate(id, (room) => {
    const clean = name.trim().slice(0, 20) || "Jugador";
    const current = seatOf(room, token);
    if (current !== null) {
      room.seats[current]!.name = clean;
      return;
    }
    if (room.status !== "lobby") throw new RoomError("La partida ya ha empezado.");
    const target =
      seat !== undefined && seat >= 0 && seat < 4 && !room.seats[seat] ? seat : room.seats.findIndex((s) => !s);
    if (target < 0) throw new RoomError("La sala está llena.");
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
    room.game = newGame(seated);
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
    room.game = res.state;
    if (res.state.winner !== null) room.status = "finished";
  });
}

export function resignGame(id: string, token: string) {
  return mutate(id, (room) => {
    if (room.status !== "playing" || !room.game) throw new RoomError("La partida no está en juego.");
    const p = seatOf(room, token);
    if (p === null) throw new RoomError("No estás sentado en esta sala.", 403);
    room.game = resign(room.game, p);
    if (room.game.winner !== null) room.status = "finished";
  });
}

export function rematch(id: string, token: string) {
  return mutate(id, (room) => {
    if (room.hostToken !== token) throw new RoomError("Solo el anfitrión puede reiniciar.", 403);
    room.status = "lobby";
    room.game = null;
  });
}
