import { ChakraProvider } from "@chakra-ui/react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import ItemPageRanking, { type Collection } from "~/components/ItemPageRanking";
import { theme } from "~/theme";
import { HOLDER_ID } from "~/utils";

const collection = (
  rank: number,
  quantity: number,
  name: string,
  playerid = name.charCodeAt(0),
): Collection => ({ rank, quantity, player: { playerid, name } });

const render = (collections: Collection[]) =>
  renderToStaticMarkup(
    <ChakraProvider value={theme}>
      <MemoryRouter>
        <ItemPageRanking collections={collections} />
      </MemoryRouter>
    </ChakraProvider>,
  );

const getRows = (html: string) =>
  [...html.matchAll(/<tr.*?<\/tr>/gs)].slice(1).map(([row]) => ({
    players: [...row.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map(([, name]) => name),
    toAdvance: row.match(/title="([\d,]+) more needed/)?.[1],
  }));

test("groups tied players and shows the gap to the next rank", () => {
  const html = render([
    collection(1, 5000, "Alice"),
    collection(2, 20, "Bob"),
    collection(2, 20, "Carol"),
    collection(4, 3, "Dave"),
  ]);

  expect(getRows(html)).toEqual([
    { players: ["Alice"], toAdvance: undefined },
    { players: ["Bob", "Carol"], toAdvance: "4,980" },
    { players: ["Dave"], toAdvance: "17" },
  ]);
});

test("orders by rank whatever order collections arrive in", () => {
  const html = render([collection(2, 1, "Bob"), collection(1, 9, "Alice")]);

  expect(getRows(html).map((r) => r.players)).toEqual([["Alice"], ["Bob"]]);
});

test("says when no-one has the item", () => {
  const html = render([]);

  expect(html).toContain("No-one has this item");
  expect(html).not.toContain("<table");
});

test("explains when only HOldeRofSecrEts has the item", () => {
  expect(render([collection(1, 1, "Holder", HOLDER_ID)])).toContain(
    "is the only player with one of these",
  );
  expect(render([collection(1, 1, "Alice")])).not.toContain(
    "is the only player with one of these",
  );
});

test("celebrates when everyone has exactly one", () => {
  const winners = "a winner";

  expect(
    render([collection(1, 1, "Alice"), collection(1, 1, "Bob")]),
  ).toContain(winners);
  expect(
    render([collection(1, 2, "Alice"), collection(1, 2, "Bob")]),
  ).not.toContain(winners);
  expect(
    render([collection(1, 2, "Alice"), collection(2, 1, "Bob")]),
  ).not.toContain(winners);
});
