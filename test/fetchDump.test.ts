import { afterEach, expect, test, vi } from "vitest";

import { fetchDumpText } from "~/scripts/fetchDump";

const respondWith = (body: string, status = 200) =>
  vi.stubGlobal("fetch", async () => new Response(body, { status }));

afterEach(() => vi.unstubAllGlobals());

test("cleans up line endings", async () => {
  respondWith("itemid\tname\r\n1\tseal tooth\r\n\\n\r\n");

  expect(await fetchDumpText("items")).toBe("itemid\tname\n1\tseal tooth\n\n");
});

test("rejects an error response", async () => {
  respondWith("itemid\tname\n1\tseal tooth\n", 503);

  await expect(fetchDumpText("items")).rejects.toThrow(
    "Fetching items.txt failed with 503",
  );
});

test.each(["", "itemid\tname\n", "Down for maintenance"])(
  "rejects a dump with no rows: %j",
  async (body) => {
    respondWith(body);

    await expect(fetchDumpText("items")).rejects.toThrow(
      "items.txt has no rows",
    );
  },
);
