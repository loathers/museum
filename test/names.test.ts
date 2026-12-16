import { sql } from "kysely";
import { beforeEach, expect, test } from "vitest";

import { db } from "~/db.server";
import { loader as itemLoader } from "~/routes/item.$id";
import { loader as playerLoader } from "~/routes/player.$id._index";

const loadItem = (id: string) =>
  itemLoader({ params: { id } } as Parameters<typeof itemLoader>[0]);

const loadPlayer = (id: string) =>
  playerLoader({
    params: { id },
    request: new Request("http://localhost/player"),
  } as unknown as Parameters<typeof playerLoader>[0]);

beforeEach(async () => {
  await sql`TRUNCATE "Item", "ItemSeen", "Player", "Collection" CASCADE`.execute(
    db,
  );
  await db
    .insertInto("Item")
    .values([
      { itemid: 7, name: "seal tooth" },
      { itemid: 50, name: "7-Foot Dwarven mattock" },
    ])
    .execute();
  await db
    .insertInto("ItemSeen")
    .values([{ itemid: 7 }, { itemid: 50 }])
    .execute();
  await db
    .insertInto("Player")
    .values([
      { playerid: 3, name: "Bob" },
      { playerid: 60, name: "3 Blind Mice" },
    ])
    .execute();
});

test("redirects from item names that start with a number", async () => {
  const response = await loadItem("7-foot dwarven mattock").catch((e) => e);

  expect(response.headers.get("Location")).toBe("/item/50");
});

test("redirects from player names that start with a number", async () => {
  const response = await loadPlayer("3 blind mice").catch((e) => e);

  expect(response.headers.get("Location")).toBe("/player/60");
});

test("loads items and players by id", async () => {
  expect((await loadItem("7")).item.name).toBe("seal tooth");
  expect((await loadPlayer("3")).player.name).toBe("Bob");
});
