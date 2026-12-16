import { sql } from "kysely";
import { beforeEach, expect, test, vi } from "vitest";

import { db } from "~/db.server";
import { normaliseData } from "~/scripts/normaliseData";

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
  await sql`TRUNCATE "Item", "ItemSeen", "Player", "Collection" CASCADE`.execute(
    db,
  );
  await db
    .insertInto("Item")
    .values([
      { itemid: 1, name: "zmobie" },
      { itemid: 2, name: "zmobie" },
      { itemid: 3, name: "grimoire" },
      { itemid: 4, name: "grimoire" },
    ])
    .execute();
  await db
    .insertInto("ItemSeen")
    .values([{ itemid: 1 }, { itemid: 3 }])
    .execute();
});

test("does not hint at unseen items that share a seen item's name", async () => {
  await normaliseData(db);

  expect(await getAmbiguousIds()).toEqual([]);
});

test("marks items as ambiguous as soon as both have been seen", async () => {
  await db.insertInto("Player").values({ playerid: 1, name: "Bob" }).execute();
  await db
    .insertInto("Collection")
    .values({ playerid: 1, itemid: 2, quantity: 1, rank: 1 })
    .execute();

  await normaliseData(db);

  expect(await getAmbiguousIds()).toEqual([1, 2]);
});
