import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { players } from "@/db/schema";

export type Skin = "cat" | "runner";

export function cleanSkin(value: unknown): Skin {
  return value === "runner" ? "runner" : "cat";
}

export function normalizeUsername(value: unknown) {
  if (typeof value !== "string") return null;
  const username = value.trim().normalize("NFKC");
  if (!/^[\p{L}\p{N}_-]{3,18}$/u.test(username)) return null;
  return { username, usernameKey: username.toLocaleLowerCase("en-US") };
}

export function normalizeCode(value: unknown) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

export function makePrivateCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const body = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  return `SF-${body.slice(0, 4)}-${body.slice(4)}`;
}

export async function findPlayer(usernameKey: string) {
  const db = getDb();
  const [player] = await db
    .select()
    .from(players)
    .where(eq(players.usernameKey, usernameKey))
    .limit(1);
  return player ?? null;
}

export async function requirePlayer(usernameValue: unknown, codeValue: unknown) {
  const normalized = normalizeUsername(usernameValue);
  const privateCode = normalizeCode(codeValue);
  if (!normalized || !privateCode) return null;

  const db = getDb();
  const [player] = await db
    .select()
    .from(players)
    .where(
      and(
        eq(players.usernameKey, normalized.usernameKey),
        eq(players.privateCode, privateCode)
      )
    )
    .limit(1);
  return player ?? null;
}

export function apiError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}
