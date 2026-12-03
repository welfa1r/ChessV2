import { type Move, type Sq } from "@/lib/chess4";
import {
  RoomError,
  claimVictory,
  sendTeamNote,
  joinRoom,
  leaveSeat,
  loadRoom,
  playMove,
  rematch,
  resignGame,
  startGame,
  toPublic,
} from "@/lib/rooms";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

function tokenOf(req: Request): string | null {
  return req.headers.get("x-player-token");
}

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const room = await loadRoom(id);
  if (!room) return Response.json({ error: "La sala no existe o ha caducado." }, { status: 404 });
  const headers = { "Cache-Control": "no-store" };
  const since = new URL(req.url).searchParams.get("since");
  if (since === String(room.version)) return new Response(null, { status: 204, headers });
  return Response.json(toPublic(room, tokenOf(req)), { headers });
}

type Body =
  | { action: "join"; name: string; seat?: number }
  | { action: "team"; text: string; arrow?: { from: Sq; to: Sq } }
  | { action: "leave" }
  | { action: "start" }
  | { action: "move"; move: Move }
  | { action: "resign" }
  | { action: "rematch" | "claim" };

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const token = tokenOf(req);
  if (!token || token.length < 16) return Response.json({ error: "Falta el token del jugador." }, { status: 400 });
  try {
    const body = (await req.json()) as Body;
    let room;
    switch (body.action) {
      case "join":
        room = await joinRoom(id, token, body.name, body.seat);
        break;
      case "leave":
        room = await leaveSeat(id, token);
        break;
      case "start":
        room = await startGame(id, token);
        break;
      case "move":
        room = await playMove(id, token, body.move);
        break;
      case "resign":
        room = await resignGame(id, token);
        break;
      case "team":
        room = await sendTeamNote(id, token, body.text, body.arrow);
        break;
      case "claim":
        room = await claimVictory(id, token);
        break;
      case "rematch":
        room = await rematch(id, token);
        break;
      default:
        return Response.json({ error: "Acción desconocida." }, { status: 400 });
    }
    return Response.json(toPublic(room, token));
  } catch (e) {
    const status = e instanceof RoomError ? e.status : 500;
    return Response.json({ error: e instanceof Error ? e.message : "Error" }, { status });
  }
}
