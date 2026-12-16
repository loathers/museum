import { Link, Table } from "@chakra-ui/react";
import { Link as RRLink } from "react-router";

import CollectionInsights from "~/components/CollectionInsights";
import Rank from "~/components/Rank";
import type { SlimPlayer } from "~/db.types";
import { englishJoin } from "~/utils";

export type Collection = {
  quantity: number;
  rank: number;
  player: SlimPlayer;
};

type Props = {
  collections: Collection[];
};

function groupToMap<K, V>(
  array: V[],
  callbackFn: (element: V, index?: number, array?: V[]) => K,
) {
  const map = new Map<K, V[]>();
  for (const [i, element] of array.entries()) {
    const key = callbackFn(element, i, array);
    const group = map.get(key) || [];
    group.push(element);
    if (!map.has(key)) map.set(key, group);
  }
  return map;
}

export default function ItemPageRanking({ collections }: Props) {
  const grouped = groupToMap(collections, (c) => c.rank);
  const groups = [...grouped.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([rank, members]) =>
      members[0] ? [{ rank, quantity: members[0].quantity, members }] : [],
    );

  return (
    <>
      <CollectionInsights groups={grouped} />

      {collections.length > 0 && (
        <Table.ScrollArea whiteSpace="normal">
          <Table.Root>
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>Rank</Table.ColumnHeader>
                <Table.ColumnHeader>Item</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">
                  Quantity
                </Table.ColumnHeader>
                <Table.ColumnHeader p={0}></Table.ColumnHeader>
              </Table.Row>
            </Table.Header>

            <Table.Body>
              {groups.map(({ rank, quantity, members }, i, a) => (
                <Rank
                  key={rank}
                  rank={rank}
                  difference={(a[i - 1]?.quantity ?? quantity) - quantity}
                  quantity={quantity}
                  joint={members.length > 1}
                >
                  {englishJoin(
                    members.map(({ player }) => (
                      <Link
                        key={player.playerid}
                        asChild
                        css={{ wordWrap: "normal" }}
                      >
                        <RRLink
                          title={`${player.name} #${player.playerid}`}
                          to={`/player/${player.playerid}`}
                        >
                          {player.name}
                        </RRLink>
                      </Link>
                    )),
                  )}
                </Rank>
              ))}
            </Table.Body>
          </Table.Root>
        </Table.ScrollArea>
      )}
    </>
  );
}
