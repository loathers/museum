import { sql } from "kysely";

import { selectPublicItems } from "~/utils.server";
import type { Route } from "./+types/api.items";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);

  const q = url.searchParams.get("q");

  if (!q) return Response.json([]);

  const items = await selectPublicItems()
    .select(["Item.name", "Item.itemid", "Item.ambiguous"])
    .where(sql<boolean>`"Item"."name" ilike ${`%${q}%`}`)
    .orderBy(sql`lower("Item"."name") = ${q.toLowerCase()}`, "desc")
    .orderBy("Item.name", "asc")
    .orderBy("Item.itemid", "asc")
    .limit(50)
    .execute();

  return Response.json(items);
}
