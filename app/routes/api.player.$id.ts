import { db } from "~/db.server";
import { isId } from "~/utils";
import { HttpError } from "~/utils.server";
import type { Route } from "./+types/api.player.$id";

const PLAYER_NOT_FOUND_ERROR = new HttpError(
  404,
  "Player not found with that id",
);

export async function loader({ params }: Route.LoaderArgs) {
  if (!isId(params.id))
    return new HttpError(400, "Invalid player ID").toRouteError();

  const id = Number(params.id);

  if (id >= 2 ** 31) return PLAYER_NOT_FOUND_ERROR.toRouteError();

  const [rows, nameChanges] = await Promise.all([
    db
      .selectFrom("Player")
      .leftJoin("Collection", "Collection.playerid", "Player.playerid")
      .select([
        "Player.playerid",
        "Player.name",
        "Collection.quantity",
        "Collection.rank",
        "Collection.itemid",
      ])
      .where("Player.playerid", "=", id)
      .orderBy("Collection.itemid", "asc")
      .execute(),
    db
      .selectFrom("PlayerNameChange")
      .select(["oldname", "when"])
      .where("playerid", "=", id)
      .orderBy("when", "desc")
      .execute(),
  ]);

  const [first] = rows;

  if (!first) return PLAYER_NOT_FOUND_ERROR.toRouteError();

  const { playerid, name } = first;
  const collections =
    first.itemid === null
      ? []
      : rows.map(({ quantity, rank, itemid }) => ({ quantity, rank, itemid }));

  return Response.json({ playerid, name, collections, nameChanges });
}
