import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const players = sqliteTable(
  "players",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull(),
    usernameKey: text("username_key").notNull(),
    privateCode: text("private_code").notNull(),
    skin: text("skin").notNull().default("cat"),
    bestScore: integer("best_score").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("players_username_key_unique").on(table.usernameKey),
    uniqueIndex("players_private_code_unique").on(table.privateCode),
    index("players_leaderboard_idx").on(table.bestScore, table.updatedAt),
  ]
);

export const runs = sqliteTable(
  "runs",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    seed: integer("seed").notNull(),
    startedAt: integer("started_at").notNull(),
    completedAt: integer("completed_at"),
    durationFrames: integer("duration_frames"),
    score: integer("score"),
    status: text("status").notNull().default("active"),
  },
  (table) => [
    index("runs_player_idx").on(table.playerId, table.startedAt),
    index("runs_status_idx").on(table.status, table.startedAt),
  ]
);
