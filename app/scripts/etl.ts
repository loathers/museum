import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { type Kysely, sql } from "kysely";
import copyFrom from "pg-copy-streams";

import { db, pool } from "../db.server";
import type { Database } from "../db.types";
import { fetchDump, fetchDumpText } from "./fetchDump";
import { normaliseData } from "./normaliseData";

async function copyInto(target: string, source: Readable) {
  const client = await pool.connect();
  try {
    await pipeline(source, client.query(copyFrom.from(`COPY ${target}`)));
  } finally {
    client.release();
  }
}

async function stagePlayers() {
  const [header, ...rows] = (await fetchDumpText("player")).split("\n");
  // Filter out rows with a NULL name (second tab-separated field)
  const text = [
    header,
    ...rows.filter((row) => row.split("\t")[1] !== "NULL"),
  ].join("\n");

  await sql`TRUNCATE "PlayerNew"`.execute(db);
  await copyInto(
    `"PlayerNew" ("playerid", "name", "clan", "description") FROM STDIN WITH (HEADER MATCH, NULL 'NULL')`,
    Readable.from(text),
  );
}

async function replacePlayers(db: Kysely<Database>) {
  const nameChanges = await db
    .insertInto("PlayerNameChange")
    .columns(["playerid", "oldname"])
    .expression(
      db
        .selectFrom("PlayerNew")
        .leftJoin("Player", "Player.playerid", "PlayerNew.playerid")
        .select(["PlayerNew.playerid", "Player.name as oldname"])
        .where(
          sql`lower("PlayerNew"."name")`,
          "!=",
          sql`lower("Player"."name")`,
        ),
    )
    .onConflict((oc) => oc.doNothing())
    .executeTakeFirst();

  await sql`ALTER TABLE "Player" DISABLE TRIGGER ALL`.execute(db);
  await db.deleteFrom("Player").execute();
  await db
    .insertInto("Player")
    .expression(
      db
        .selectFrom("PlayerNew")
        .select(["playerid", "name", "clan", "description"]),
    )
    .execute();
  await sql`ALTER TABLE "Player" ENABLE TRIGGER ALL`.execute(db);

  const players = await db
    .selectFrom("Player")
    .select((eb) => eb.fn.countAll().as("count"))
    .executeTakeFirstOrThrow();
  console.timeLog(
    "etl",
    `Imported ${players.count} players and noticed ${nameChanges?.numInsertedOrUpdatedRows ?? 0} name changes`,
  );
}

async function stageItems() {
  const text = await fetchDumpText("items");

  await sql`TRUNCATE "ItemStaging"`.execute(db);
  await copyInto(
    `"ItemStaging" ("itemid", "name", "picture", "descid", "description", "type", "itemclass", "candiscard", "cantransfer", "quest", "gift", "smith", "cook", "cocktail", "jewelry", "hands", "multiuse", "sellvalue", "power", "quest2", "mrstore", "plural") FROM STDIN WITH (HEADER)`,
    Readable.from(text),
  );

  await db
    .updateTable("ItemStaging")
    .set({ plural: null })
    .where("plural", "=", "")
    .execute();
}

async function replaceItems(db: Kysely<Database>) {
  await sql`ALTER TABLE "Item" DISABLE TRIGGER ALL`.execute(db);
  await db.deleteFrom("Item").execute();
  await db
    .insertInto("Item")
    .expression(
      db
        .selectFrom("ItemStaging")
        .select([
          "itemid",
          "name",
          "picture",
          "descid",
          "description",
          "type",
          "itemclass",
          "candiscard",
          "cantransfer",
          "quest",
          "gift",
          "smith",
          "cook",
          "cocktail",
          "jewelry",
          "hands",
          "multiuse",
          "sellvalue",
          "power",
          "quest2",
          "mrstore",
          "plural",
          "ambiguous",
          "missing",
        ]),
    )
    .execute();

  await sql`ALTER TABLE "Item" ENABLE TRIGGER ALL`.execute(db);

  const items = await db
    .selectFrom("Item")
    .select((eb) => eb.fn.countAll().as("count"))
    .executeTakeFirstOrThrow();
  console.timeLog("etl", `Imported ${items.count} items`);
}

async function stageCollections() {
  await sql`TRUNCATE "UnrankedCollection" RESTART IDENTITY`.execute(db);
  await copyInto(
    `"UnrankedCollection" ("playerid", "itemid", "quantity") FROM STDIN WITH (HEADER MATCH)`,
    await fetchDump("collections"),
  );

  await db.deleteFrom("UnrankedCollection").where("playerid", "=", 6).execute();

  const collections = await db
    .selectFrom("UnrankedCollection")
    .select((eb) => eb.fn.countAll().as("count"))
    .executeTakeFirstOrThrow();
  if (Number(collections.count) === 0)
    throw new Error("collections.txt has no rows");
  console.timeLog("etl", `Imported ${collections.count} collections`);
}

async function replaceCollections(db: Kysely<Database>) {
  const unknownPlayers = await db
    .deleteFrom("UnrankedCollection")
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("Player")
            .select(sql.lit(null).as("x"))
            .whereRef("Player.playerid", "=", "UnrankedCollection.playerid"),
        ),
      ),
    )
    .executeTakeFirst();
  console.timeLog(
    "etl",
    `Deleted ${unknownPlayers?.numDeletedRows ?? 0} collections from unknown players`,
  );

  const unknownItems = await db
    .insertInto("Item")
    .columns(["itemid", "name", "description", "missing"])
    .expression(
      db
        .selectFrom("UnrankedCollection")
        .select([
          "UnrankedCollection.itemid",
          sql.lit("Unknown").as("name"),
          sql
            .lit(
              "Museum heard that this item exists but doesn't know anything about it!",
            )
            .as("description"),
          sql.lit(true).as("missing"),
        ])
        .distinctOn("UnrankedCollection.itemid")
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom("Item")
                .select(sql.lit(null).as("x"))
                .whereRef("Item.itemid", "=", "UnrankedCollection.itemid"),
            ),
          ),
        ),
    )
    .executeTakeFirst();
  console.timeLog(
    "etl",
    `Created ${unknownItems?.numInsertedOrUpdatedRows ?? 0} filler items because they appear in collections`,
  );

  await sql`ALTER TABLE "Collection" DISABLE TRIGGER ALL`.execute(db);
  await db.deleteFrom("Collection").execute();
  await db
    .insertInto("Collection")
    .expression(
      db
        .selectFrom("UnrankedCollection")
        .select([
          "id",
          "playerid",
          "itemid",
          "quantity",
          sql<number>`RANK() OVER (PARTITION BY "itemid" ORDER BY "quantity" DESC)`.as(
            "rank",
          ),
          "lastupdated",
        ]),
    )
    .execute();
  await sql`ALTER TABLE "Collection" ENABLE TRIGGER ALL`.execute(db);

  console.timeLog("etl", "Ranked collections");
}

async function pickDailyRandomCollections(db: Kysely<Database>) {
  await db.deleteFrom("DailyCollection").execute();

  await db
    .insertInto("DailyCollection")
    .columns(["itemid", "name", "plural", "players"])
    .expression(
      db
        .selectFrom(
          db
            .selectFrom("Collection")
            .select("itemid")
            .where("rank", "=", 1)
            .where("quantity", ">", 1)
            .groupBy("itemid")
            .orderBy(sql`RANDOM()`)
            .limit(10)
            .as("Collection"),
        )
        .leftJoin("Item", "Collection.itemid", "Item.itemid")
        .select([
          "Collection.itemid",
          "Item.name",
          "Item.plural",
          sql`'[]'::json`.as("players"),
        ]),
    )
    .execute();

  await db
    .updateTable("DailyCollection")
    .set((eb) => ({
      players: eb
        .selectFrom("Collection")
        .leftJoin("Player", "Player.playerid", "Collection.playerid")
        .select(
          sql`json_agg(json_build_object('playerid', "Player"."playerid", 'name', "Player"."name"))`.as(
            "players",
          ),
        )
        .where("Collection.rank", "=", 1)
        .where("Collection.itemid", "=", eb.ref("DailyCollection.itemid")),
    }))
    .execute();

  console.timeLog("etl", "Picked daily collections");
}

async function nextUpdateIn(db: Kysely<Database>, seconds: number) {
  const timestamp = Date.now() + seconds * 1000;
  await db
    .insertInto("Setting")
    .values({ key: "nextUpdate", value: String(timestamp) })
    .onConflict((oc) =>
      oc.column("key").doUpdateSet({ value: String(timestamp) }),
    )
    .execute();
}

export async function handler() {
  console.time("etl");

  await stageItems();
  await stagePlayers();
  await stageCollections();

  // Readers keep seeing the old data until this commits. Avoid TRUNCATE and
  // index changes in here as they would lock readers out until then.
  await db.transaction().execute(async (trx) => {
    await replaceItems(trx);
    await replacePlayers(trx);
    await replaceCollections(trx);
    await normaliseData(trx);
    await pickDailyRandomCollections(trx);
    await nextUpdateIn(trx, Number(process.env.SCHEDULE) || 86400);
  });
  console.timeLog("etl", "Published new data");

  await sql`TRUNCATE "ItemStaging", "PlayerNew", "UnrankedCollection"`.execute(
    db,
  );
  // Parallel vacuum needs more shared memory than docker allows by default
  await sql`VACUUM (ANALYZE, PARALLEL 0) "Item", "Player", "Collection"`.execute(
    db,
  );

  console.timeEnd("etl");
}

await handler();
await pool.end();
process.exit();
