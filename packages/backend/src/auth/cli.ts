import { createAuth } from "../platform/auth/create-auth";

// The CLI reads only the schema, which needs no bindings.
export const auth = createAuth();
