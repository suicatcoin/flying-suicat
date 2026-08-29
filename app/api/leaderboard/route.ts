import { asc, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { players } from "@/db/schema";

export async function GET() {
  const rows = await getDb()
    .select({
      username: players.username,
      score: players.bestScore,
      skin: players.skin,
      updatedAt: players.updatedAt,
    })
    .from(players)
    .orderBy(desc(players.bestScore), asc(players.updatedAt))
    .limit(100);

  return Response.json(
    { leaderboard: rows },
    { headers: { "Cache-Control": "public, max-age=10" } }
  );
}
