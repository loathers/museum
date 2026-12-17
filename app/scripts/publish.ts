import { type Kysely, sql } from "kysely";

import type { Database } from "../db.types";

const STAGED = [
  ["ItemStaging", "Item"],
  ["PlayerNew", "Player"],
  ["UnrankedCollection", "Collection"],
] as const;

async function checkStaged(db: Kysely<Database>) {
  for (const [staging, live] of STAGED) {
    const { staged, current } = await db
      .selectNoFrom((eb) => [
        eb
          .selectFrom(staging)
          .select((eb) => eb.fn.countAll<string>().as("count"))
          .as("staged"),
        eb
          .selectFrom(live)
          .select((eb) => eb.fn.countAll<string>().as("count"))
          .as("current"),
      ])
      .executeTakeFirstOrThrow();

    if (Number(staged) === 0 || Number(staged) < Number(current) / 2)
      throw new Error(
        `Refusing to replace ${current} rows of ${live} with ${staged}`,
      );
  }
}

async function buildCollections(db: Kysely<Database>) {
  // Parallel index builds are faster but use more memory
  await sql`SET LOCAL max_parallel_maintenance_workers = 0`.execute(db);
  await sql`SET LOCAL maintenance_work_mem = '16MB'`.execute(db);

  await sql`CREATE TABLE "CollectionNew" (LIKE "Collection" INCLUDING DEFAULTS)`.execute(
    db,
  );
  const collections = await db
    .insertInto("CollectionNew")
    .columns(["playerid", "itemid", "quantity", "rank"])
    .expression(
      db
        .selectFrom("UnrankedCollection")
        .select([
          "playerid",
          "itemid",
          "quantity",
          sql<number>`RANK() OVER (PARTITION BY "itemid" ORDER BY "quantity" DESC)`.as(
            "rank",
          ),
        ])
        .where("playerid", "!=", 6)
        .where("playerid", "in", db.selectFrom("PlayerNew").select("playerid")),
    )
    .executeTakeFirst();
  await sql`CREATE INDEX "CollectionNew_itemid_rank_idx" ON "CollectionNew" ("itemid", "rank")`.execute(
    db,
  );
  await sql`CREATE INDEX "CollectionNew_playerid_idx" ON "CollectionNew" ("playerid")`.execute(
    db,
  );
  await sql`ANALYZE "CollectionNew"`.execute(db);

  console.timeLog(
    "etl",
    `Ranked ${collections?.numInsertedOrUpdatedRows ?? 0} collections`,
  );
}

async function swapCollections(db: Kysely<Database>) {
  await sql`SET LOCAL lock_timeout = '10s'`.execute(db);
  await sql`DROP TABLE "Collection"`.execute(db);
  await sql`ALTER TABLE "CollectionNew" RENAME TO "Collection"`.execute(db);
  await sql`ALTER INDEX "CollectionNew_itemid_rank_idx" RENAME TO "Collection_itemid_rank_idx"`.execute(
    db,
  );
  await sql`ALTER INDEX "CollectionNew_playerid_idx" RENAME TO "Collection_playerid_idx"`.execute(
    db,
  );
}

async function replaceItems(db: Kysely<Database>) {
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

  const items = await db
    .selectFrom("Item")
    .select((eb) => eb.fn.countAll().as("count"))
    .executeTakeFirstOrThrow();
  console.timeLog("etl", `Imported ${items.count} items`);
}

async function addFillerItems(db: Kysely<Database>) {
  const unknownItems = await db
    .insertInto("Item")
    .columns(["itemid", "name", "description", "missing"])
    .expression(
      db
        .selectFrom("CollectionNew")
        .select([
          "CollectionNew.itemid",
          sql.lit("Unknown").as("name"),
          sql
            .lit(
              "Museum heard that this item exists but doesn't know anything about it!",
            )
            .as("description"),
          sql.lit(true).as("missing"),
        ])
        .distinctOn("CollectionNew.itemid")
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom("Item")
                .select(sql.lit(null).as("x"))
                .whereRef("Item.itemid", "=", "CollectionNew.itemid"),
            ),
          ),
        ),
    )
    .executeTakeFirst();
  console.timeLog(
    "etl",
    `Created ${unknownItems?.numInsertedOrUpdatedRows ?? 0} filler items because they appear in collections`,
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

  await db.deleteFrom("Player").execute();
  await db
    .insertInto("Player")
    .expression(
      db
        .selectFrom("PlayerNew")
        .select(["playerid", "name", "clan", "description"]),
    )
    .execute();

  const players = await db
    .selectFrom("Player")
    .select((eb) => eb.fn.countAll().as("count"))
    .executeTakeFirstOrThrow();
  console.timeLog(
    "etl",
    `Imported ${players.count} players and noticed ${nameChanges?.numInsertedOrUpdatedRows ?? 0} name changes`,
  );
}

async function markSeenAndAmbiguous(db: Kysely<Database>) {
  const seen = await db
    .insertInto("ItemSeen")
    .columns(["itemid", "when"])
    .expression(
      db
        .selectFrom("CollectionNew as c")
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

async function pickDailyRandomCollections(db: Kysely<Database>) {
  await db.deleteFrom("DailyCollection").execute();

  await db
    .insertInto("DailyCollection")
    .columns(["itemid", "name", "plural", "players"])
    .expression(
      db
        .selectFrom(
          db
            .selectFrom("CollectionNew")
            .select("itemid")
            .where("rank", "=", 1)
            .where("quantity", ">", 1)
            .groupBy("itemid")
            .orderBy(sql`RANDOM()`)
            .limit(10)
            .as("CollectionNew"),
        )
        .leftJoin("Item", "CollectionNew.itemid", "Item.itemid")
        .select([
          "CollectionNew.itemid",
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
        .selectFrom("CollectionNew")
        .leftJoin("Player", "Player.playerid", "CollectionNew.playerid")
        .select(
          sql`json_agg(json_build_object('playerid', "Player"."playerid", 'name', "Player"."name"))`.as(
            "players",
          ),
        )
        .where("CollectionNew.rank", "=", 1)
        .where("CollectionNew.itemid", "=", eb.ref("DailyCollection.itemid")),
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

export async function publish(db: Kysely<Database>, nextUpdateSeconds: number) {
  await db.transaction().execute(async (trx) => {
    await checkStaged(trx);
    await buildCollections(trx);
    await replaceItems(trx);
    await addFillerItems(trx);
    await replacePlayers(trx);
    await markSeenAndAmbiguous(trx);
    await pickDailyRandomCollections(trx);
    await nextUpdateIn(trx, nextUpdateSeconds);
    // Locks readers out until commit, so it has to come last
    await swapCollections(trx);
  });
}
