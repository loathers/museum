import { type Kysely, sql } from "kysely";

import type { Database } from "../db.types";

export async function normaliseData(db: Kysely<Database>) {
  const seen = await db
    .insertInto("ItemSeen")
    .columns(["itemid", "when"])
    .expression(
      db
        .selectFrom("Collection as c")
        .leftJoin("ItemSeen as s", "s.itemid", "c.itemid")
        .select(["c.itemid", sql`CURRENT_DATE`.as("when")])
        .distinctOn("c.itemid")
        .where("s.itemid", "is", null),
    )
    .executeTakeFirst();
  console.timeLog(
    "etl",
    `Marked ${seen?.numInsertedOrUpdatedRows ?? 0} items seen for the first time`,
  );

  const ambiguous = await db
    .updateTable("Item")
    .set({ ambiguous: true })
    .from(
      db
        .selectFrom("Item")
        .innerJoin("ItemSeen", "ItemSeen.itemid", "Item.itemid")
        .select(["name"])
        .select((eb) => eb.fn.countAll().as("count"))
        .groupBy("name")
        .as("s"),
    )
    .whereRef("s.name", "=", "Item.name")
    .where("s.count", ">", "1")
    .executeTakeFirst();
  console.timeLog(
    "etl",
    `Marked ${ambiguous?.numUpdatedRows ?? 0} items as ambiguously named`,
  );
}
