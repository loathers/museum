import type { ColumnType, Generated, Selectable } from "kysely";

// Setting table
interface SettingTable {
  key: string;
  value: string;
}

// Collection table
interface CollectionTable {
  id: Generated<number>;
  playerid: number;
  itemid: number;
  quantity: number;
  rank: number;
  lastupdated: ColumnType<Date, Date | undefined, Date>;
}

// Item table
interface ItemTable {
  itemid: number;
  name: string;
  picture: ColumnType<string, string | undefined, string>;
  descid: number | null;
  description: string | null;
  type: string | null;
  itemclass: string | null;
  candiscard: ColumnType<boolean, boolean | undefined, boolean>;
  cantransfer: ColumnType<boolean, boolean | undefined, boolean>;
  quest: ColumnType<boolean, boolean | undefined, boolean>;
  gift: ColumnType<boolean, boolean | undefined, boolean>;
  smith: ColumnType<boolean, boolean | undefined, boolean>;
  cook: ColumnType<boolean, boolean | undefined, boolean>;
  cocktail: ColumnType<boolean, boolean | undefined, boolean>;
  jewelry: ColumnType<boolean, boolean | undefined, boolean>;
  hands: ColumnType<number, number | undefined, number>;
  multiuse: ColumnType<boolean, boolean | undefined, boolean>;
  sellvalue: ColumnType<number, number | undefined, number>;
  power: ColumnType<number, number | undefined, number>;
  quest2: ColumnType<boolean, boolean | undefined, boolean>;
  mrstore: ColumnType<boolean, boolean | undefined, boolean>;
  plural: string | null;
  ambiguous: ColumnType<boolean, boolean | undefined, boolean>;
  missing: ColumnType<boolean, boolean | undefined, boolean>;
}

// Player table
interface PlayerTable {
  playerid: number;
  name: string;
  clan: number | null;
  description: string | null;
}

// PlayerNameChange table
interface PlayerNameChangeTable {
  id: Generated<number>;
  playerid: number;
  oldname: string;
  when: ColumnType<Date, Date | undefined, Date>;
}

// DailyCollection table
interface DailyCollectionTable {
  itemid: number;
  name: string;
  plural: string | null;
  players: unknown; // JSON type
}

// UnrankedCollection table
interface UnrankedCollectionTable {
  id: Generated<number>;
  playerid: number;
  itemid: number;
  quantity: number;
  lastupdated: ColumnType<Date, Date | undefined, Date>;
}

// ItemSeen table
interface ItemSeenTable {
  itemid: number;
  when: ColumnType<Date, Date | undefined, Date>;
}

// Database interface combining all tables
export interface Database {
  Setting: SettingTable;
  Collection: CollectionTable;
  Item: ItemTable;
  ItemStaging: ItemTable;
  Player: PlayerTable;
  PlayerNew: Omit<PlayerTable, "name"> & { name: string | null };
  PlayerNameChange: PlayerNameChangeTable;
  DailyCollection: DailyCollectionTable;
  UnrankedCollection: UnrankedCollectionTable;
  ItemSeen: ItemSeenTable;
}

export type Item = Selectable<ItemTable>;
export type SlimPlayer = Pick<Selectable<PlayerTable>, "playerid" | "name">;
export type DailyCollection = Selectable<DailyCollectionTable>;
