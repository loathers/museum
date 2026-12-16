import { type Kysely, sql } from "kysely";

import type { Database } from "../app/db.types";

export async function up(db: Kysely<Database>): Promise<void> {
  await sql`ALTER TABLE "ItemSeen" DROP CONSTRAINT IF EXISTS "ItemSeen_itemid_fkey"`.execute(
    db,
  );
}

export async function down(db: Kysely<Database>): Promise<void> {
  await sql`DELETE FROM "ItemSeen" WHERE "itemid" NOT IN (SELECT "itemid" FROM "Item")`.execute(
    db,
  );
  await sql`
    ALTER TABLE "ItemSeen"
      ADD CONSTRAINT "ItemSeen_itemid_fkey" FOREIGN KEY ("itemid") REFERENCES "Item"("itemid")
  `.execute(db);
}
