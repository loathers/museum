import { sql } from "kysely";
import { beforeEach, describe, expect, test } from "vitest";

import { db } from "~/db.server";
import { loader as itemDataLoader } from "~/routes/api.itemdata";
import { loader as itemsLoader } from "~/routes/api.items";
import { loader as pluralsLoader } from "~/routes/api.plurals";
import { loader as itemLoader } from "~/routes/item.$id";
import { loadCollections } from "~/utils.server";

const loadItem = (id: string) =>
  itemLoader({ params: { id } } as Parameters<typeof itemLoader>[0]);

const searchItems = async (q: string) => {
  const request = new Request(`http://localhost/api/items?q=${q}`);
  const response = await itemsLoader({ request } as Parameters<
    typeof itemsLoader
  >[0]);
  return response.json();
};

beforeEach(async () => {
  await sql`TRUNCATE "Item", "ItemSeen", "Collection"`.execute(db);
  await db
    .insertInto("Item")
    .values([
      { itemid: 1, name: "first seen grimoire" },
      { itemid: 2, name: "unseen grimoire" },
      { itemid: 3, name: "Second Seen Grimoire" },
      { itemid: 4, name: "missing grimoire", missing: true },
      { itemid: 5, name: "third seen grimoire" },
    ])
    .execute();
  await db
    .insertInto("ItemSeen")
    .values([{ itemid: 1 }, { itemid: 3 }, { itemid: 4 }, { itemid: 5 }])
    .execute();
});

describe("item page", () => {
  test("redirects from the name of a seen item to its id", async () => {
    const response = await loadItem("second seen grimoire").catch((e) => e);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/item/3");
  });

  test.each(["unseen grimoire", "missing grimoire"])(
    "responds to %s as if it did not exist",
    async (name) => {
      const nonexistent = await loadItem("nonexistent").catch((e) => e);
      const hidden = await loadItem(name).catch((e) => e);

      expect(nonexistent.init.status).toBe(400);
      expect(hidden).toEqual(nonexistent);
    },
  );

  test("skips hidden items in previous and next links", async () => {
    const { prev, next } = await loadItem("3");

    expect(prev?.itemid).toBe(1);
    expect(next?.itemid).toBe(5);
  });
});

test.each([2, 4])("does not name hidden item %i", async (id) => {
  expect((await loadCollections(id)).name).toBe("Unknown item");
});

test("search only finds public items", async () => {
  const items: { itemid: number }[] = await searchItems("grimoire");

  expect(items.map((i) => i.itemid).sort()).toEqual([1, 3, 5]);
});

test("item data only lists public items", async () => {
  const items: { id: number }[] = await (await itemDataLoader()).json();

  expect(items.map((i) => i.id)).toEqual([1, 3, 5]);
});

test("plurals only lists public items", async () => {
  const items: { itemid: number }[] = await (await pluralsLoader()).json();

  expect(items.map((i) => i.itemid)).toEqual([1, 3, 5]);
});

test("seen items survive the ETL truncating Item", async () => {
  await sql`TRUNCATE "Item" CASCADE`.execute(db);

  const seen = await db.selectFrom("ItemSeen").select("itemid").execute();
  expect(seen).toHaveLength(4);
});
