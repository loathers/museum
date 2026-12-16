import { sql } from "kysely";
import { beforeEach, expect, test } from "vitest";

import { db } from "~/db.server";
import { loader } from "~/routes/api.player.$id";

const loadPlayer = async (id: string) => {
  const response: Response = await loader({
    params: { id },
  } as Parameters<typeof loader>[0]);
  return { status: response.status, body: await response.json() };
};

beforeEach(async () => {
  await sql`TRUNCATE "Player" CASCADE`.execute(db);
  await db.insertInto("Player").values({ playerid: 3, name: "Bob" }).execute();
});

test("returns a player", async () => {
  expect(await loadPlayer("3")).toEqual({
    status: 200,
    body: { playerid: 3, name: "Bob", collections: [], nameChanges: [] },
  });
});

test.each(["4", "99999999999"])("explains that %s is unknown", async (id) => {
  expect(await loadPlayer(id)).toEqual({
    status: 404,
    body: { status: 404, message: "Player not found with that id" },
  });
});

test("rejects an id that is not a number", async () => {
  expect(await loadPlayer("foo")).toEqual({
    status: 400,
    body: { status: 400, message: "Invalid player ID" },
  });
});
