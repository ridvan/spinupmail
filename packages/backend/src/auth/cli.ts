import { createAuth } from "../platform/auth/create-auth";

const env =
  typeof process !== "undefined" && process.env
    ? // oxlint-disable-next-line quality/no-chained-type-assertions -- the CLI only generates a schema, so the bindings are never used
      (process.env as unknown as CloudflareBindings)
    : undefined;

export const auth = createAuth(env);
