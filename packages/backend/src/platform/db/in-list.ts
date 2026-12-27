import { inArray, sql } from "drizzle-orm";
import type { Column } from "drizzle-orm";

/**
 * `column IN (values)` bound as one JSON parameter. D1 allows 100 bound
 * parameters per query, which drizzle's inArray() exceeds for longer lists. Use
 * this whenever the list size depends on data or on the request.
 */
export const inList = (column: Column, values: Array<string>) =>
  inArray(
    column,
    sql`(SELECT value FROM json_each(${JSON.stringify(values)}))`
  );
