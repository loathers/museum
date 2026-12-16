import { selectPublicItems } from "~/utils.server";

export async function loader() {
  const items = await selectPublicItems()
    .select(["Item.itemid", "Item.name", "Item.plural"])
    .orderBy("Item.itemid", "asc")
    .execute();

  return Response.json(
    items.map((i) => (i.plural ? i : { ...i, plural: undefined })),
  );
}
