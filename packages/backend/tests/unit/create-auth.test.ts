import type { BetterAuthOptions } from "better-auth";
import { fromPartial } from "@total-typescript/shoehorn";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const betterAuthMock = vi.fn((options: BetterAuthOptions) => options);

/** The options createAuth last passed to Better Auth. */
const readAuthOptions = () => {
  const options = betterAuthMock.mock.lastCall?.[0];
  if (!options) {
    throw new Error("createAuth did not configure Better Auth.");
  }
  return options;
};
const drizzleAdapterMock = vi.fn(() => ({ adapter: "drizzle" }));
const apiKeyMock = vi.fn((configuration: unknown) => ({
  id: "api-key",
  configuration,
}));

vi.mock("better-auth", () => ({
  betterAuth: betterAuthMock,
}));

vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: drizzleAdapterMock,
}));

vi.mock("@better-auth/api-key", () => ({
  apiKey: apiKeyMock,
}));

type AuthRateLimit = NonNullable<BetterAuthOptions["rateLimit"]>;
type RateLimitRule = NonNullable<AuthRateLimit["customRules"]>[string];

const resolveRateLimitRule = (
  rule: RateLimitRule | undefined,
  fallback: { window: number; max: number }
) =>
  typeof rule === "function"
    ? rule(new Request("http://localhost"), fallback)
    : rule;

const assertApiKeyPluginConfig = (
  auth: BetterAuthOptions,
  expected: {
    timeWindow: number;
    maxRequests: number;
    window: number;
    max: number;
  }
) => {
  const apiKeyPlugin = auth.plugins?.find(plugin => plugin.id === "api-key");

  expect(apiKeyPlugin).toBeDefined();
  expect(apiKeyMock.mock.lastCall?.[0]).toMatchObject({
    storage: "database",
    rateLimit: {
      enabled: true,
      timeWindow: expected.timeWindow,
      maxRequests: expected.maxRequests,
    },
  });
  expect(auth.rateLimit?.storage).toBe("database");
  expect(
    resolveRateLimitRule(auth.rateLimit?.customRules?.["/sign-in/email"], {
      window: 10,
      max: 100,
    })
  ).toEqual({
    window: 60,
    max: 100,
  });
  expect(
    resolveRateLimitRule(auth.rateLimit?.customRules?.["/sign-in/social"], {
      window: 10,
      max: 100,
    })
  ).toEqual({
    window: 60,
    max: 100,
  });
  expect(auth.rateLimit?.customRules?.["/get-session"]).toEqual({
    window: expected.window,
    max: expected.max,
  });
  expect(
    auth.rateLimit?.customRules?.["/organization/get-full-organization"]
  ).toEqual({
    window: expected.window,
    max: expected.max,
  });
};

describe("createAuth", () => {
  beforeEach(() => {
    vi.resetModules();
    betterAuthMock.mockClear();
    drizzleAdapterMock.mockClear();
    apiKeyMock.mockClear();
  });

  it("does not load resend while building auth configuration", async () => {
    let resendModuleLoaded = false;

    vi.doMock("resend", () => {
      resendModuleLoaded = true;
      return {
        Resend: vi.fn(),
      };
    });

    const { createAuth } = await import("@/platform/auth/create-auth");

    expect(resendModuleLoaded).toBe(false);

    createAuth(
      fromPartial<CloudflareBindings>({
        BETTER_AUTH_SECRET: "test-secret",
        BETTER_AUTH_BASE_URL: "https://api.spinupmail.test/api/auth",
      })
    );

    expect(resendModuleLoaded).toBe(false);
  });

  it("configures local email qualification hooks and normalizedEmail writes", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");

    createAuth();
    const auth = readAuthOptions();

    expect(betterAuthMock).toHaveBeenCalledTimes(1);
    expect(drizzleAdapterMock).toHaveBeenCalledTimes(1);

    const qualificationPlugin = auth.plugins?.find(
      plugin => plugin.id === "email-qualification"
    );

    expect(qualificationPlugin).toBeDefined();
    expect(auth.plugins?.map(plugin => plugin.id)).toContain(
      "email-qualification"
    );
    expect(auth.user?.additionalFields?.normalizedEmail).toEqual({
      type: "string",
      required: false,
      unique: true,
      input: false,
      returned: false,
    });
    expect(
      auth.emailAndPassword?.customSyntheticUser?.({
        coreFields: fromPartial({
          email: "jane@example.com",
          name: "Jane",
        }),
        additionalFields: {
          timezone: "UTC",
        },
        id: "user-1",
      })
    ).toEqual({
      email: "jane@example.com",
      name: "Jane",
      role: "user",
      banned: false,
      banReason: null,
      banExpires: null,
      timezone: "UTC",
      id: "user-1",
    });

    const initialized = await qualificationPlugin?.init?.(fromPartial({}));
    await expect(
      initialized?.options?.databaseHooks?.user?.create?.before?.(
        fromPartial({ email: "Foo.Bar+promo@googlemail.com" }),
        null
      )
    ).resolves.toMatchObject({
      data: { normalizedEmail: "foobar@gmail.com" },
    });
    expect(
      qualificationPlugin?.hooks?.before?.[0]?.matcher?.(
        fromPartial({
          path: "/sign-up/email",
        })
      )
    ).toBe(true);
    expect(
      qualificationPlugin?.hooks?.before?.[0]?.matcher?.(
        fromPartial({
          path: "/change-email",
        })
      )
    ).toBe(true);
    expect(
      qualificationPlugin?.hooks?.before?.[0]?.matcher?.(
        fromPartial({
          path: "/sign-in/email",
        })
      )
    ).toBe(true);
  });

  it("configures the Better Auth admin plugin with safe platform permissions", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");
    const { platformAdminRole, platformUserRole } =
      await import("@/platform/auth/admin-access");

    createAuth();
    const auth = readAuthOptions();
    const adminPlugin = auth.plugins?.find(plugin => plugin.id === "admin");

    expect(adminPlugin?.options).toMatchObject({
      defaultRole: "user",
      adminRoles: ["admin"],
    });
    expect(adminPlugin?.options?.roles).toEqual({
      admin: platformAdminRole,
      user: platformUserRole,
    });
    expect(
      platformAdminRole.authorize({
        user: ["list", "get", "impersonate"],
        session: ["list"],
      }).success
    ).toBe(true);
    expect(platformAdminRole.authorize({ user: ["set-role"] }).success).toBe(
      false
    );
    expect(platformAdminRole.authorize({ user: ["delete"] }).success).toBe(
      false
    );
    expect(
      platformAdminRole.authorize({ user: ["create", "set-password"] }).success
    ).toBe(false);
    expect(platformAdminRole.authorize({ user: ["impersonate"] }).success).toBe(
      true
    );
    expect(platformAdminRole.authorize({ session: ["revoke"] }).success).toBe(
      false
    );
    expect(platformAdminRole.authorize({ session: ["delete"] }).success).toBe(
      false
    );
    expect(platformUserRole.authorize({ user: ["list"] }).success).toBe(false);
  });

  it("enables test utils and keeps captcha when E2E helpers are turned on", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");

    createAuth(
      fromPartial<CloudflareBindings>({
        ENABLE_E2E_TEST_UTILS: "1",
        TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
      })
    );
    const auth = readAuthOptions();

    expect(auth.plugins?.map(plugin => plugin.id)).toContain("test-utils");
    expect(auth.plugins?.map(plugin => plugin.id)).toContain("captcha");
    expect(auth.rateLimit?.enabled).toBe(false);
  });

  it("configures Cloudflare request metadata without secondary storage", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");

    createAuth(fromPartial<CloudflareBindings>({}), {
      timezone: "Europe/Istanbul",
      city: "Istanbul",
      country: "TR",
      region: "Istanbul",
      regionCode: "34",
      colo: "IST",
      latitude: "41.0082",
      longitude: "28.9784",
    });
    const auth = readAuthOptions();

    expect(auth.advanced?.ipAddress?.ipAddressHeaders).toEqual([
      "cf-connecting-ip",
      "x-real-ip",
    ]);
    expect(auth.session?.storeSessionInDatabase).toBe(true);
    expect(Object.keys(auth.session?.additionalFields ?? {})).toEqual([
      "timezone",
      "city",
      "country",
      "region",
      "regionCode",
      "colo",
      "latitude",
      "longitude",
    ]);

    await expect(
      auth.databaseHooks?.session?.create?.before?.(
        fromPartial({ id: "session-1" }),
        null
      )
    ).resolves.toMatchObject({
      data: {
        id: "session-1",
        timezone: "Europe/Istanbul",
        city: "Istanbul",
        country: "TR",
        region: "Istanbul",
        regionCode: "34",
        colo: "IST",
        latitude: "41.0082",
        longitude: "28.9784",
      },
    });
  });

  it("applies Better Auth rate limit overrides from env", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");

    createAuth(
      fromPartial<CloudflareBindings>({
        AUTH_RATE_LIMIT_WINDOW: "120",
        AUTH_RATE_LIMIT_MAX: "25",
        AUTH_CHANGE_EMAIL_RATE_LIMIT_WINDOW: "7200",
        AUTH_CHANGE_EMAIL_RATE_LIMIT_MAX: "5",
      })
    );
    const auth = readAuthOptions();

    expect(auth.rateLimit).toMatchObject({
      enabled: true,
      window: 120,
      max: 25,
      customRules: {
        "/sign-in/email": {
          window: 120,
          max: 25,
        },
        "/sign-in/social": {
          window: 120,
          max: 25,
        },
        "/change-email": {
          window: 7200,
          max: 5,
        },
      },
    });
  });

  it("uses higher default API key rate limits", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");

    createAuth(fromPartial<CloudflareBindings>({}));
    const auth = readAuthOptions();

    assertApiKeyPluginConfig(auth, {
      timeWindow: 60_000,
      maxRequests: 120,
      window: 60,
      max: 120,
    });
  });

  it("applies API key rate limits to the api-key plugin and auth endpoint overrides", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");

    createAuth(
      fromPartial<CloudflareBindings>({
        API_KEY_RATE_LIMIT_WINDOW: "120",
        API_KEY_RATE_LIMIT_MAX: "250",
      })
    );
    const auth = readAuthOptions();

    assertApiKeyPluginConfig(auth, {
      timeWindow: 120_000,
      maxRequests: 250,
      window: 120,
      max: 250,
    });
  });

  it("preserves short database-backed auth windows", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");

    createAuth(
      fromPartial<CloudflareBindings>({
        AUTH_RATE_LIMIT_WINDOW: "10",
        AUTH_CHANGE_EMAIL_RATE_LIMIT_WINDOW: "30",
        API_KEY_RATE_LIMIT_WINDOW: "15",
      })
    );
    const auth = readAuthOptions();

    expect(auth.rateLimit?.window).toBe(10);
    expect(
      resolveRateLimitRule(auth.rateLimit?.customRules?.["/sign-in/email"], {
        window: 10,
        max: 100,
      })
    ).toEqual({
      window: 10,
      max: 100,
    });
    expect(
      resolveRateLimitRule(auth.rateLimit?.customRules?.["/sign-in/social"], {
        window: 10,
        max: 100,
      })
    ).toEqual({
      window: 10,
      max: 100,
    });
    expect(auth.rateLimit?.customRules?.["/change-email"]).toEqual({
      window: 30,
      max: 2,
    });
    expect(auth.rateLimit?.customRules?.["/get-session"]).toEqual({
      window: 15,
      max: 120,
    });
    expect(
      auth.rateLimit?.customRules?.["/organization/get-full-organization"]
    ).toEqual({
      window: 15,
      max: 120,
    });
  });

  it("configures Google hosted domain restrictions when enabled", async () => {
    const { createAuth } = await import("@/platform/auth/create-auth");

    createAuth(
      fromPartial<CloudflareBindings>({
        AUTH_ALLOWED_EMAIL_DOMAIN: "@Example.com.",
        GOOGLE_CLIENT_ID: "google-client-id",
        GOOGLE_CLIENT_SECRET: "google-client-secret",
      })
    );
    const auth = readAuthOptions();

    const configured = auth.socialProviders?.google;
    const google =
      typeof configured === "function" ? await configured() : configured;

    expect(google?.hd).toBe("example.com");
    let thrownError: unknown;
    try {
      void google?.mapProfileToUser?.(
        fromPartial({
          email: "user@other.com",
        })
      );
    } catch (error) {
      thrownError = error;
    }
    expect(thrownError).toMatchObject({
      body: {
        code: "AUTH_EMAIL_DOMAIN_NOT_ALLOWED",
      },
    });
    expect(
      google?.mapProfileToUser?.(
        fromPartial({
          email: "user@example.com",
        })
      ) ?? Promise.resolve({})
    ).toEqual({});
    expect(auth.emailVerification?.autoSignInAfterVerification).toBe(true);
  });
});
