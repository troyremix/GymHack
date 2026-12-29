import { sqliteTable, text, integer, uniqueIndex, index } from "drizzle-orm/sqlite-core"

export const entries = sqliteTable(
  "entries",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    owner: text("owner").notNull(),
    id: text("id").notNull(),
    rev: text("rev").notNull(),
    payload: text("payload").notNull(),
  },
  (t) => [uniqueIndex("owner_id").on(t.owner, t.id), index("owner_seq").on(t.owner, t.seq)],
)
