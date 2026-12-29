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

export const healthShortcuts = sqliteTable("health_shortcuts", {
  owner: text("owner").primaryKey(),
  digest: text("digest").notNull().unique(),
  timezone: text("timezone").notNull(),
  linked: integer("linked").notNull(),
  last: integer("last"),
  imported: integer("imported"),
  skipped: integer("skipped"),
  invalid: integer("invalid"),
  weightStatus: text("weight_status"),
  receipt: text("receipt"),
  diagnostics: text("diagnostics"),
})
