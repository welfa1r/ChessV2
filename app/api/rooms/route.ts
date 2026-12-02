import { createRoom } from "@/lib/rooms";

export async function POST() {
  const room = await createRoom();
  return Response.json({ id: room.id });
}
