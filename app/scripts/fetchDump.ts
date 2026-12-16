import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import type { ReadableStream } from "node:stream/web";

const auth = Buffer.from(
  `${process.env.KOL_HTTP_USERNAME}:${process.env.KOL_HTTP_PASSWORD}`,
).toString("base64");

type Dump = "items" | "player" | "collections";

export async function fetchDump(name: Dump) {
  const response = await fetch(
    `https://dev.kingdomofloathing.com/collections/${name}.txt`,
    { headers: { Authorization: `Basic ${auth}` } },
  );

  if (!response.ok || !response.body)
    throw new Error(`Fetching ${name}.txt failed with ${response.status}`);

  return Readable.fromWeb(response.body as ReadableStream);
}

export async function fetchDumpText(name: Dump) {
  const dump = (await text(await fetchDump(name)))
    .replace(/\n\\n/g, "\n")
    .replace(/\r/g, "");

  if (!dump.trim().includes("\n")) throw new Error(`${name}.txt has no rows`);

  return dump;
}
