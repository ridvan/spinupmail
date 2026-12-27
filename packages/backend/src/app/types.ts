import type { AuthSession } from "@/app/auth-session";
import type { createAuth } from "@/platform/auth/create-auth";

export type AuthInstance = ReturnType<typeof createAuth>;

export type { AuthSession };

export type AppVariables = {
  auth: AuthInstance;
  session: AuthSession;
  organizationId: string;
};

export type AppHonoEnv = {
  Bindings: CloudflareBindings;
  Variables: AppVariables;
};
