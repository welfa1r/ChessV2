import { createRoom, RoomError, toPublic } from "@/lib/rooms";

export async function POST(req: Request) {
  const token = req.headers.get("x-player-token");
  if (!token || token.length < 16) return Response.json({ error: "Falta el token del jugador." }, { status: 400 });
  const body = await req.json().catch(() => null);
  try {
    const room = await createRoom(token, body?.name, body?.mode, body?.rhythm);
    return Response.json(toPublic(room, token), { status: 201 });
  } catch (e) {
    if (e instanceof RoomError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
