import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { players } from "@/db/schema";
import {
  apiError,
  cleanSkin,
  findPlayer,
  makePrivateCode,
  normalizeCode,
  normalizeUsername,
} from "@/lib/server-game";

export async function POST(request: Request) {
  const payload = (await request.json().catch(() => null)) as
    | { username?: unknown; privateCode?: unknown; skin?: unknown }
    | null;
  const normalized = normalizeUsername(payload?.username);
  if (!normalized) {
    return apiError("Use 3–18 letters, numbers, underscores, or dashes.");
  }

  const skin = cleanSkin(payload?.skin);
  const suppliedCode = normalizeCode(payload?.privateCode);
  const db = getDb();
  const existing = await findPlayer(normalized.usernameKey);

  if (existing) {
    if (!suppliedCode || suppliedCode !== existing.privateCode) {
      return apiError("That player name is taken. Enter its private code.", 401);
    }
    await db
      .update(players)
      .set({ skin, updatedAt: Date.now() })
      .where(eq(players.id, existing.id));
    return Response.json({
      player: { username: existing.username, skin, bestScore: existing.bestScore },
      newPlayer: false,
    });
  }

  const now = Date.now();
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const privateCode = makePrivateCode();
    try {
      await db.insert(players).values({
        id: crypto.randomUUID(),
        username: normalized.username,
        usernameKey: normalized.usernameKey,
        privateCode,
        skin,
        bestScore: 0,
        createdAt: now,
        updatedAt: now,
      });
      return Response.json(
        {
          player: { username: normalized.username, skin, bestScore: 0 },
          privateCode,
          newPlayer: true,
        },
        { status: 201 }
      );
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }

  return apiError("Could not create the player. Try again.", 500);
}
