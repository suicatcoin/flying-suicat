import { getDb } from "@/db";
import { runs } from "@/db/schema";
import { apiError, requirePlayer } from "@/lib/server-game";

export async function POST(request: Request) {
  const payload = (await request.json().catch(() => null)) as
    | { username?: unknown; privateCode?: unknown }
    | null;
  const player = await requirePlayer(payload?.username, payload?.privateCode);
  if (!player) return apiError("Player name or private code is incorrect.", 401);

  const seedBytes = new Uint32Array(1);
  crypto.getRandomValues(seedBytes);
  const seed = seedBytes[0] & 0x7fffffff;
  const runId = crypto.randomUUID();
  const startedAt = Date.now();

  await getDb().insert(runs).values({
    id: runId,
    playerId: player.id,
    seed,
    startedAt,
    status: "active",
  });

  return Response.json({ runId, seed, startedAt });
}
