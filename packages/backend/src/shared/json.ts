import type { JsonValue } from "@spinupmail/contracts";
import { z } from "zod";

const jsonValueSchema = z.json();

/** Parses JSON text, or throws when it is malformed. */
export const parseJson = (text: string): JsonValue =>
  jsonValueSchema.parse(JSON.parse(text));

/** Parses JSON text that must match a schema; null when it does not. */
export const parseJsonAs = <TSchema extends z.ZodType>(
  text: string | null | undefined,
  schema: TSchema
): z.output<TSchema> | null => {
  if (!text) {
    return null;
  }
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    return null;
  }
};
