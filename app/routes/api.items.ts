import { sql } from "kysely";

import type { Route } from "./+types/api.items";
import { selectPublicItems } from "~/utils.server";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);

  const q = url.searchParams.get("q");

  if (!q) return Response.json([]);

  const items = await selectPublicItems()
    .select(["Item.name", "Item.itemid", "Item.ambiguous"])
    .where(sql<boolean>`"Item"."name" ilike ${`%${q}%`}`)
    .orderBy("Item.name", "asc")
    .orderBy("Item.itemid", "asc")
    .limit(50)
    .execute();

  return Response.json(items);
}
