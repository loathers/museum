import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sql } from "kysely";
import copyFrom from "pg-copy-streams";

import { db, pool } from "../db.server";
import { fetchDump, fetchDumpText } from "./fetchDump";
import { publish } from "./publish";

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

async function stageCollections() {
  await sql`TRUNCATE "UnrankedCollection"`.execute(db);
  await copyInto(
    `"UnrankedCollection" ("playerid", "itemid", "quantity") FROM STDIN WITH (HEADER MATCH)`,
    await fetchDump("collections"),
  );
}

export async function handler() {
  console.time("etl");

  await stageItems();
  await stagePlayers();
  await stageCollections();
  console.timeLog("etl", "Staged dumps");

  await publish(db, Number(process.env.SCHEDULE) || 86400);
  console.timeLog("etl", "Published new data");

  await sql`TRUNCATE "ItemStaging", "PlayerNew", "UnrankedCollection"`.execute(
    db,
  );

  console.timeEnd("etl");
}

await handler();
await pool.end();
process.exit();
