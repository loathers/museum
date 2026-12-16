import { sql } from "kysely";
import { beforeEach, expect, test } from "vitest";

import { db } from "~/db.server";
import { loader } from "~/routes/api.items";

const TOAST = [
  { itemid: 637, name: "cheap toaster" },
  { itemid: 641, name: "toast" },
  { itemid: 3650, name: "toast with jam" },
  { itemid: 4884, name: "toe jam toast" },
  { itemid: 4886, name: "traffic jam toast" },
  { itemid: 4888, name: "space jam toast" },
  { itemid: 5256, name: "toasted brie" },
  { itemid: 6192, name: "consummate toast" },
  { itemid: 8607, name: "cuppa Toast tea" },
  { itemid: 9297, name: "toast with hot jelly" },
  { itemid: 9298, name: "toast with cold jelly" },
  { itemid: 9299, name: "toast with spooky jelly" },
  { itemid: 9300, name: "toast with sleaze jelly" },
  { itemid: 9301, name: "toast with stench jelly" },
  { itemid: 9681, name: "extra-toasted half sandwich" },
  { itemid: 11953, name: "toast with mixed berry jelly" },
  { itemid: 12514, name: "Proclamation of Hell's Toasty Fire" },
];

const search = async (q: string) => {
  const request = new Request(
    `http://localhost/api/items?q=${encodeURIComponent(q)}`,
  );
  const response = await loader({ request } as Parameters<typeof loader>[0]);
  const items: { itemid: number; name: string }[] = await response.json();
  return items.map((i) => i.name);
};

const addItems = async (items: { itemid: number; name: string }[]) => {
  await db.insertInto("Item").values(items).execute();
  await db
    .insertInto("ItemSeen")
    .values(items.map(({ itemid }) => ({ itemid })))
    .execute();
};

beforeEach(async () => {
  await sql`TRUNCATE "Item", "ItemSeen" CASCADE`.execute(db);
  await addItems(TOAST);
});

test("puts an exact match first, then sorts by name", async () => {
  const others = TOAST.map((i) => i.name).filter((name) => name !== "toast");

  expect(await search("Toast")).toEqual(["toast", ...others.sort()]);
});

test("finds an exact match however many other items match", async () => {
  await addItems(
    Array.from({ length: 60 }, (_, i) => ({
      itemid: 20000 + i,
      name: "cheap toaster",
    })),
  );

  const names = await search("toast");

  expect(names).toHaveLength(50);
  expect(names[0]).toBe("toast");
});

test("sorts by name when nothing matches exactly", async () => {
  expect(await search("jam")).toEqual([
    "space jam toast",
    "toast with jam",
    "toe jam toast",
    "traffic jam toast",
  ]);
});
