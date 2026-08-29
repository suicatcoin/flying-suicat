import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { players, runs } from "@/db/schema";
import { MAX_RUN_FRAMES, STEP_MS, replayRun } from "@/lib/game-engine";
import { apiError, requirePlayer } from "@/lib/server-game";

export async function POST(request: Request) {
  const payload = (await request.json().catch(() => null)) as
    | {
        username?: unknown;
        privateCode?: unknown;
        runId?: unknown;
        score?: unknown;
        durationFrames?: unknown;
        flapFrames?: unknown;
      }
    | null;

  const player = await requirePlayer(payload?.username, payload?.privateCode);
  if (!player) return apiError("Player name or private code is incorrect.", 401);
  if (typeof payload?.runId !== "string") return apiError("Missing run.");
  if (!Number.isInteger(payload.score) || (payload.score as number) < 0) {
    return apiError("Invalid score.");
  }
  if (
    !Number.isInteger(payload.durationFrames) ||
    (payload.durationFrames as number) < 1 ||
    (payload.durationFrames as number) > MAX_RUN_FRAMES
  ) {
    return apiError("Invalid run duration.");
  }
  if (!Array.isArray(payload.flapFrames) || payload.flapFrames.length > 8_000) {
    return apiError("Invalid flight data.");
  }

  const durationFrames = payload.durationFrames as number;
  const score = payload.score as number;
  const flapFrames = payload.flapFrames.filter(
    (frame): frame is number => Number.isInteger(frame) && frame > 0 && frame <= durationFrames
  );
  if (flapFrames.length !== payload.flapFrames.length) return apiError("Invalid flight data.");
  for (let index = 1; index < flapFrames.length; index += 1) {
    if (flapFrames[index] <= flapFrames[index - 1]) return apiError("Flight data is out of order.");
  }

  const db = getDb();
  const [run] = await db
    .select()
    .from(runs)
    .where(and(eq(runs.id, payload.runId), eq(runs.playerId, player.id)))
    .limit(1);
  if (!run || run.status !== "active") return apiError("This run is no longer active.", 409);

  const requiredElapsed = durationFrames * STEP_MS;
  const wallElapsed = Date.now() - run.startedAt;
  if (wallElapsed + 1_500 < requiredElapsed * 0.82) {
    return apiError("Run timing failed verification.", 422);
  }

  const replayed = replayRun(run.seed, flapFrames, durationFrames);
  if (replayed.frame !== durationFrames || replayed.alive || replayed.score !== score) {
    await db
      .update(runs)
      .set({ status: "rejected", completedAt: Date.now() })
      .where(eq(runs.id, run.id));
    return apiError("Score verification failed.", 422);
  }

  const now = Date.now();
  const newBest = Math.max(player.bestScore, score);
  await db.batch([
    db
      .update(runs)
      .set({ status: "verified", completedAt: now, durationFrames, score })
      .where(eq(runs.id, run.id)),
    db
      .update(players)
      .set({ bestScore: newBest, updatedAt: now })
      .where(eq(players.id, player.id)),
  ]);

  return Response.json({ verified: true, score, bestScore: newBest, isNewBest: score > player.bestScore });
}
