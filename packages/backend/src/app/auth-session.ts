import { z } from "zod";

/**
 * The parts of a Better Auth session this API relies on. Validated rather than
 * taken from Better Auth's types, which leave out the fields plugins add.
 */
const authSessionSchema = z.object({
  session: z.object({
    id: z.string().min(1),
    userId: z.string().optional(),
    activeOrganizationId: z.string().nullish(),
  }),
  user: z.object({
    id: z.string().min(1),
    email: z.string().nullish(),
    emailVerified: z.boolean().nullish(),
    image: z.string().nullish(),
    name: z.string().nullish(),
    role: z.string().nullish(),
  }),
});

export type AuthSession = z.infer<typeof authSessionSchema>;

export const parseAuthSession = (value: unknown): AuthSession | null =>
  authSessionSchema.safeParse(value).data ?? null;
