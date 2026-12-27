import type { SQL } from "drizzle-orm";
import { SQLiteAsyncDialect } from "drizzle-orm/sqlite-core";

const dialect = new SQLiteAsyncDialect();

/** The SQL text and parameters of a condition a query was built with. */
export const renderSql = (fragment: SQL | undefined) => {
  if (!fragment) {
    throw new Error("The query was built without this condition.");
  }
  return dialect.sqlToQuery(fragment);
};
