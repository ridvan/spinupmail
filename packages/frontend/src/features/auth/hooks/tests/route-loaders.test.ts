import type { LoaderFunctionArgs } from "react-router";
import { fromPartial } from "@total-typescript/shoehorn";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  redirectIfAuthenticatedLoader,
  requireActiveOrganizationLoader,
  requirePlatformAdminLoader,
  requireNoActiveOrganizationLoader,
} from "../route-loaders";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  listOrganizations: vi.fn(),
  setActive: vi.fn(),
  getLastActiveOrganizationId: vi.fn(),
  setLastActiveOrganizationId: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  authClient: {
    getSession: mocks.getSession,
    organization: {
      list: mocks.listOrganizations,
      setActive: mocks.setActive,
    },
  },
}));

vi.mock("@/features/organization/utils/active-organization-storage", () => ({
  getLastActiveOrganizationId: mocks.getLastActiveOrganizationId,
  setLastActiveOrganizationId: mocks.setLastActiveOrganizationId,
}));

const loaderArgs = (url: string) =>
  fromPartial<LoaderFunctionArgs>({
    request: new Request(url),
  });

describe("route loaders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects authenticated users away from sign in", async () => {
    mocks.getSession.mockResolvedValue({
      error: null,
      data: {
        user: { id: "user-1" },
        session: {},
      },
    });

    await expect(
      redirectIfAuthenticatedLoader(
        loaderArgs("https://app/sign-in?next=/inbox")
      )
    ).resolves.toMatchObject({
      status: 302,
      headers: expect.objectContaining({
        get: expect.any(Function),
      }),
    });
  });

  it("redirects to onboarding when no active organization can be restored", async () => {
    mocks.getSession.mockResolvedValue({
      error: null,
      data: {
        user: { id: "user-1" },
        session: { activeOrganizationId: null },
      },
    });
    mocks.listOrganizations.mockResolvedValue({
      error: null,
      data: [],
    });

    await expect(
      requireActiveOrganizationLoader(loaderArgs("https://app/addresses"))
    ).resolves.toMatchObject({
      status: 302,
    });
  });

  it("redirects onboarding users to next path once organization is active", async () => {
    mocks.getSession.mockResolvedValue({
      error: null,
      data: {
        user: { id: "user-1" },
        session: { activeOrganizationId: "org-1" },
      },
    });

    await expect(
      requireNoActiveOrganizationLoader(
        loaderArgs("https://app/onboarding/organization?next=/settings")
      )
    ).resolves.toMatchObject({
      status: 302,
    });
  });

  it("allows onboarding invitation links even when active organization exists", async () => {
    mocks.getSession.mockResolvedValue({
      error: null,
      data: {
        user: { id: "user-1" },
        session: { activeOrganizationId: "org-1" },
      },
    });

    await expect(
      requireNoActiveOrganizationLoader(
        loaderArgs(
          "https://app/onboarding/organization?invitationId=inv-1&next=/settings"
        )
      )
    ).resolves.toBeNull();
  });

  it("allows opening onboarding page without next when active organization exists", async () => {
    mocks.getSession.mockResolvedValue({
      error: null,
      data: {
        user: { id: "user-1" },
        session: { activeOrganizationId: "org-1" },
      },
    });

    await expect(
      requireNoActiveOrganizationLoader(
        loaderArgs("https://app/onboarding/organization")
      )
    ).resolves.toBeNull();
  });

  it("redirects non-admin users away from the admin route", async () => {
    mocks.getSession
      .mockResolvedValueOnce({
        error: null,
        data: {
          user: { id: "user-1", role: "user" },
          session: {},
        },
      })
      .mockResolvedValueOnce({
        error: null,
        data: {
          user: { id: "user-1", role: "user" },
          session: {},
        },
      });

    await expect(
      requirePlatformAdminLoader(loaderArgs("https://app/admin"))
    ).resolves.toMatchObject({
      status: 302,
    });
  });

  it("allows admin users through the admin route loader", async () => {
    mocks.getSession
      .mockResolvedValueOnce({
        error: null,
        data: {
          user: { id: "user-1", role: "user" },
          session: {},
        },
      })
      .mockResolvedValueOnce({
        error: null,
        data: {
          user: { id: "user-1", role: "admin" },
          session: {},
        },
      });

    await expect(
      requirePlatformAdminLoader(loaderArgs("https://app/admin"))
    ).resolves.toBeNull();
    expect(mocks.getSession).toHaveBeenLastCalledWith({
      query: {
        disableCookieCache: true,
      },
    });
  });
});
