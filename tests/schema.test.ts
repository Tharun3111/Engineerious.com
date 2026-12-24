import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import * as schema from "@/db/schema";

const tables = Object.values(schema).filter((value) => value instanceof PgTable);
const links = tables.flatMap((table) =>
  getTableConfig(table).foreignKeys.map((key) => {
    const { columns, foreignTable } = key.reference();
    return [`${getTableConfig(table).name}.${columns[0].name}`, getTableConfig(foreignTable).name, key.onDelete ?? "no action"];
  }),
);

describe("database schema", () => {
  it("keeps reports when a story is removed", () => {
    expect(links).toContainEqual(["items.story_id", "stories", "set null"]);
  });

  it("links every reference to a table that exists", () => {
    const names = tables.map((table) => getTableConfig(table).name);
    expect(links.length).toBeGreaterThan(1);
    for (const [column, target] of links) expect(names, column).toContain(target);
  });
});
