import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { Kysely, PostgresDialect } from "kysely";
import { Migrator } from "kysely/migration";
import { afterAll, beforeAll } from "vitest";

import type { Database } from "~/db.types";

const pglite = new PGlite({ extensions: { pg_trgm } });

const client = {
  async query(query: string, parameters: readonly unknown[]) {
    const { rows, affectedRows } = await pglite.query(query, [...parameters]);
    return { command: "SELECT" as const, rowCount: affectedRows ?? 0, rows };
  },
  release() {},
};

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: {
      connect: async () => client as never,
      end: () => pglite.close(),
      options: {},
    },
  }),
});

global.kyselyInstance = db;

beforeAll(async () => {
  const migrator = new Migrator({
    db,
    provider: {
      getMigrations: async () =>
        import.meta.glob("../migrations/*.ts", { eager: true }),
    },
  });

  const { error } = await migrator.migrateToLatest();
  if (error) throw error;
});

afterAll(() => db.destroy());
