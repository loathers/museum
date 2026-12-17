import { sql } from "kysely";
import { beforeEach, expect, test, vi } from "vitest";

import { db } from "~/db.server";
import { publish } from "~/scripts/publish";

type Dumps = {
  items: [itemid: number, name: string][];
  players: [playerid: number, name: string][];
  collections: [playerid: number, itemid: number, quantity: number][];
};

const DUMPS: Dumps = {
  items: [
    [1, "toast"],
    [2, "toast with jam"],
  ],
  players: [
    [1, "Alice"],
    [2, "Bob"],
    [3, "Carol"],
  ],
  collections: [
    [1, 1, 5],
    [2, 1, 9],
    [3, 1, 5],
    [3, 2, 1],
  ],
};

const importDumps = async (dumps: Partial<Dumps> = {}) => {
  const { items, players, collections } = { ...DUMPS, ...dumps };
  await sql`TRUNCATE "ItemStaging", "PlayerNew", "UnrankedCollection"`.execute(
    db,
  );
  if (items.length)
    await db
      .insertInto("ItemStaging")
      .values(items.map(([itemid, name]) => ({ itemid, name })))
      .execute();
  if (players.length)
    await db
      .insertInto("PlayerNew")
      .values(players.map(([playerid, name]) => ({ playerid, name })))
      .execute();
  if (collections.length)
    await db
      .insertInto("UnrankedCollection")
      .values(
        collections.map(([playerid, itemid, quantity]) => ({
          playerid,
          itemid,
          quantity,
        })),
      )
      .execute();
  await publish(db, 60);
};

const getCollections = () =>
  db
    .selectFrom("Collection")
    .select(["playerid", "itemid", "quantity", "rank"])
    .orderBy("itemid")
    .orderBy("rank")
    .orderBy("playerid")
    .execute();

const getAmbiguousIds = async () => {
  const items = await db
    .selectFrom("Item")
    .select("itemid")
    .where("ambiguous", "=", true)
    .orderBy("itemid")
    .execute();
  return items.map((i) => i.itemid);
};

beforeEach(async () => {
  vi.spyOn(console, "timeLog").mockImplementation(() => {});
  await sql`TRUNCATE "Item", "ItemSeen", "Player", "PlayerNameChange", "Collection"`.execute(
    db,
  );
});

test("ranks collections, giving ties the same rank", async () => {
  await importDumps();

  expect(await getCollections()).toEqual([
    { playerid: 2, itemid: 1, quantity: 9, rank: 1 },
    { playerid: 1, itemid: 1, quantity: 5, rank: 2 },
    { playerid: 3, itemid: 1, quantity: 5, rank: 2 },
    { playerid: 3, itemid: 2, quantity: 1, rank: 1 },
  ]);
});

test("ignores player 6 and unknown players", async () => {
  await importDumps({
    players: [...DUMPS.players, [6, "Multi Czar"]],
    collections: [
      [1, 1, 5],
      [6, 1, 99],
      [404, 1, 50],
    ],
  });

  expect(await getCollections()).toEqual([
    { playerid: 1, itemid: 1, quantity: 5, rank: 1 },
  ]);
});

test("keeps the same indexes after every import", async () => {
  const getIndexes = async () => {
    const { rows } = await sql<{ indexdef: string }>`
      SELECT indexdef FROM pg_indexes
      WHERE tablename = 'Collection' ORDER BY indexname
    `.execute(db);
    return rows.map((r) => r.indexdef);
  };
  const before = await getIndexes();

  await importDumps();
  await importDumps();

  expect(before).toHaveLength(2);
  expect(await getIndexes()).toEqual(before);
});

test("adds a filler for collected items we have no data for", async () => {
  await importDumps({
    collections: [
      [1, 404, 1],
      [1, 1, 1],
    ],
  });

  const filler = await db
    .selectFrom("Item")
    .select(["name", "missing"])
    .where("itemid", "=", 404)
    .executeTakeFirst();
  expect(filler).toEqual({ name: "Unknown", missing: true });
});

test("remembers seen items after they leave every display case", async () => {
  await importDumps();
  await importDumps({
    collections: [
      [1, 1, 5],
      [2, 1, 9],
    ],
  });

  const seen = await db.selectFrom("ItemSeen").select("itemid").execute();
  expect(seen.map((s) => s.itemid).sort()).toEqual([1, 2]);
});

test("remembers old names, even of players who disappear", async () => {
  await importDumps();
  await importDumps({
    players: [
      [1, "Alice"],
      [2, "Robert"],
      [3, "Carol"],
    ],
  });
  await importDumps({
    players: [
      [1, "Alice"],
      [3, "Carol"],
    ],
  });

  const changes = await db
    .selectFrom("PlayerNameChange")
    .select(["playerid", "oldname"])
    .execute();
  expect(changes).toEqual([{ playerid: 2, oldname: "Bob" }]);
});

test("only marks items as ambiguous once both have been seen", async () => {
  const items: Dumps["items"] = [
    [1, "toast"],
    [2, "toast"],
  ];

  await importDumps({ items, collections: [[1, 1, 5]] });
  expect(await getAmbiguousIds()).toEqual([]);

  await importDumps({
    items,
    collections: [
      [1, 1, 5],
      [1, 2, 5],
    ],
  });
  expect(await getAmbiguousIds()).toEqual([1, 2]);
});

test.each<[string, Partial<Dumps>]>([
  ["empty", { items: [] }],
  ["much smaller", { collections: [[1, 1, 100]] }],
])("keeps the old data when a dump is %s", async (_, dumps) => {
  await importDumps();
  const before = await getCollections();

  await expect(importDumps(dumps)).rejects.toThrow("Refusing to replace");

  expect(await getCollections()).toEqual(before);
});

test("can be rerun after failing part way through", async () => {
  await importDumps();
  const before = await getCollections();
  await sql`ALTER TABLE "DailyCollection" ADD CONSTRAINT "fail" CHECK (false) NOT VALID`.execute(
    db,
  );

  await expect(
    importDumps({
      players: [
        [1, "Alicia"],
        [2, "Bob"],
      ],
    }),
  ).rejects.toThrow("fail");
  expect(await getCollections()).toEqual(before);

  await sql`ALTER TABLE "DailyCollection" DROP CONSTRAINT "fail"`.execute(db);
  await importDumps();
  expect(await getCollections()).toEqual(before);
});
