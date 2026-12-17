import { type Kysely, sql } from "kysely";

import type { Database } from "../app/db.types";

export async function up(db: Kysely<Database>): Promise<void> {
  await sql`
    ALTER TABLE "Collection"
      DROP CONSTRAINT IF EXISTS "Collection_itemid_fkey",
      DROP CONSTRAINT IF EXISTS "Collection_playerid_fkey",
      DROP COLUMN IF EXISTS "id",
      DROP COLUMN IF EXISTS "lastupdated"
  `.execute(db);
  await sql`DROP INDEX IF EXISTS "Collection_rank_idx"`.execute(db);
  await sql`DROP INDEX IF EXISTS "Collection_itemid_idx"`.execute(db);

  await sql`
    ALTER TABLE "PlayerNameChange"
      DROP CONSTRAINT IF EXISTS "PlayerNameChange_playerid_fkey"
  `.execute(db);

  await sql`DROP TABLE IF EXISTS "UnrankedCollection"`.execute(db);
  await sql`
    CREATE UNLOGGED TABLE "UnrankedCollection" (
      "playerid" integer NOT NULL,
      "itemid" integer NOT NULL,
      "quantity" integer NOT NULL
    )
  `.execute(db);
}

export async function down(db: Kysely<Database>): Promise<void> {
  await sql`DROP TABLE IF EXISTS "UnrankedCollection"`.execute(db);
  await sql`
    CREATE TABLE "UnrankedCollection" (
      "id" serial PRIMARY KEY,
      "playerid" integer NOT NULL,
      "itemid" integer NOT NULL,
      "quantity" integer NOT NULL,
      "rank" integer NOT NULL DEFAULT 0,
      "lastupdated" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `.execute(db);

  await sql`
    DELETE FROM "PlayerNameChange"
    WHERE "playerid" NOT IN (SELECT "playerid" FROM "Player")
  `.execute(db);
  await sql`
    ALTER TABLE "PlayerNameChange"
      ADD CONSTRAINT "PlayerNameChange_playerid_fkey" FOREIGN KEY ("playerid") REFERENCES "Player"("playerid")
  `.execute(db);

  // The old import inserts by position, so the column order has to match
  await sql`ALTER TABLE "Collection" RENAME TO "CollectionSlim"`.execute(db);
  await sql`DROP INDEX "Collection_itemid_rank_idx", "Collection_playerid_idx"`.execute(
    db,
  );
  await sql`
    CREATE TABLE "Collection" (
      "id" serial PRIMARY KEY,
      "playerid" integer NOT NULL,
      "itemid" integer NOT NULL,
      "quantity" integer NOT NULL,
      "rank" integer NOT NULL DEFAULT 0,
      "lastupdated" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `.execute(db);
  await sql`
    INSERT INTO "Collection" ("playerid", "itemid", "quantity", "rank")
    SELECT "playerid", "itemid", "quantity", "rank" FROM "CollectionSlim"
  `.execute(db);
  await sql`DROP TABLE "CollectionSlim"`.execute(db);
  await sql`
    ALTER TABLE "Collection"
      ADD CONSTRAINT "Collection_itemid_fkey" FOREIGN KEY ("itemid") REFERENCES "Item"("itemid") DEFERRABLE INITIALLY DEFERRED,
      ADD CONSTRAINT "Collection_playerid_fkey" FOREIGN KEY ("playerid") REFERENCES "Player"("playerid") DEFERRABLE INITIALLY DEFERRED
  `.execute(db);
  await sql`CREATE INDEX "Collection_itemid_idx" ON "Collection" ("itemid")`.execute(
    db,
  );
  await sql`CREATE INDEX "Collection_rank_idx" ON "Collection" ("rank")`.execute(
    db,
  );
  await sql`CREATE INDEX "Collection_playerid_idx" ON "Collection" ("playerid")`.execute(
    db,
  );
  await sql`CREATE INDEX "Collection_itemid_rank_idx" ON "Collection" ("itemid", "rank")`.execute(
    db,
  );
}
