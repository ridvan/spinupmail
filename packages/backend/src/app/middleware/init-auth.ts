import type { Hono } from "hono";
import type { AppHonoEnv } from "@/app/types";
import { createAuth } from "@/platform/auth/create-auth";
import { requestGeolocationSchema } from "@/platform/auth/geolocation";

type CreateAuthFactory = typeof createAuth;

export const registerAuthInitializationMiddleware = (
  app: Hono<AppHonoEnv>,
  createAuthFactory: CreateAuthFactory = createAuth
) => {
  app.use("*", async (c, next) => {
    const geolocation = requestGeolocationSchema.safeParse(c.req.raw.cf).data;
    const auth = createAuthFactory(c.env, geolocation, c.executionCtx);
    c.set("auth", auth);
    await next();
  });
};
