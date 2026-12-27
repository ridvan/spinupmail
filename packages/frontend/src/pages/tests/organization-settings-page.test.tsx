import { fromPartial } from "@total-typescript/shoehorn";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { OrganizationSettingsPage } from "@/pages/organization-settings-page";
import { useAuth } from "@/features/auth/hooks/use-auth";
import {
  useActiveOrganizationQuery,
  useCancelInvitationMutation,
  useDeleteOrganizationMutation,
  useInviteMemberMutation,
  useOrganizationInvitationsQuery,
  useOrganizationMembersQuery,
  useRemoveMemberMutation,
  useUpdateMemberRoleMutation,
  useUpdateOrganizationMutation,
} from "@/features/organization/hooks/use-organizations";
import {
  useCreateIntegrationMutation,
  useDeleteIntegrationMutation,
  useIntegrationsQuery,
  useReplayIntegrationDispatchMutation,
  useValidateIntegrationMutation,
} from "@/features/organization/hooks/use-integrations";
import { renderWithRouter } from "@/test/router-utils";

vi.mock("@/features/auth/hooks/use-auth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/features/organization/hooks/use-organizations", () => ({
  useActiveOrganizationQuery: vi.fn(),
  useOrganizationMembersQuery: vi.fn(),
  useOrganizationInvitationsQuery: vi.fn(),
  useUpdateOrganizationMutation: vi.fn(),
  useInviteMemberMutation: vi.fn(),
  useCancelInvitationMutation: vi.fn(),
  useDeleteOrganizationMutation: vi.fn(),
  useUpdateMemberRoleMutation: vi.fn(),
  useRemoveMemberMutation: vi.fn(),
}));

vi.mock("@/features/organization/hooks/use-integrations", () => ({
  useIntegrationsQuery: vi.fn(),
  useValidateIntegrationMutation: vi.fn(),
  useCreateIntegrationMutation: vi.fn(),
  useDeleteIntegrationMutation: vi.fn(),
  useReplayIntegrationDispatchMutation: vi.fn(),
}));

const mockedUseAuth = vi.mocked(useAuth);
const mockedUseActiveOrganizationQuery = vi.mocked(useActiveOrganizationQuery);
const mockedUseOrganizationMembersQuery = vi.mocked(
  useOrganizationMembersQuery
);
const mockedUseOrganizationInvitationsQuery = vi.mocked(
  useOrganizationInvitationsQuery
);
const mockedUseUpdateOrganizationMutation = vi.mocked(
  useUpdateOrganizationMutation
);
const mockedUseInviteMemberMutation = vi.mocked(useInviteMemberMutation);
const mockedUseCancelInvitationMutation = vi.mocked(
  useCancelInvitationMutation
);
const mockedUseDeleteOrganizationMutation = vi.mocked(
  useDeleteOrganizationMutation
);
const mockedUseUpdateMemberRoleMutation = vi.mocked(
  useUpdateMemberRoleMutation
);
const mockedUseRemoveMemberMutation = vi.mocked(useRemoveMemberMutation);
const mockedUseIntegrationsQuery = vi.mocked(useIntegrationsQuery);
const mockedUseValidateIntegrationMutation = vi.mocked(
  useValidateIntegrationMutation
);
const mockedUseCreateIntegrationMutation = vi.mocked(
  useCreateIntegrationMutation
);
const mockedUseDeleteIntegrationMutation = vi.mocked(
  useDeleteIntegrationMutation
);
const mockedUseReplayIntegrationDispatchMutation = vi.mocked(
  useReplayIntegrationDispatchMutation
);

const updateOrganizationMutateAsync = vi.fn();
const inviteMemberMutateAsync = vi.fn();
const cancelInvitationMutateAsync = vi.fn();
const deleteOrganizationMutateAsync = vi.fn();
const updateMemberRoleMutateAsync = vi.fn();
const removeMemberMutateAsync = vi.fn();
const validateIntegrationMutateAsync = vi.fn();
const createIntegrationMutateAsync = vi.fn();
const deleteIntegrationMutateAsync = vi.fn();
const replayIntegrationDispatchMutateAsync = vi.fn();
const clipboardWriteText = vi.fn();

type ActiveOrganization = NonNullable<
  ReturnType<typeof useActiveOrganizationQuery>["data"]
>;

const baseActiveOrganization = fromPartial<ActiveOrganization>({
  id: "org-1",
  name: "Acme Org",
  slug: "acme-org",
  members: [
    {
      id: "member-owner",
      role: "owner",
      user: {
        id: "user-1",
        name: "Owner",
        email: "owner@example.com",
      },
    },
    {
      id: "member-2",
      role: "member",
      user: {
        id: "user-2",
        name: "Teammate",
        email: "member@example.com",
      },
    },
  ],
  invitations: [
    {
      id: "inv-existing",
      email: "invitee@example.com",
      role: "member",
      status: "pending",
    },
  ],
});

const renderPage = (
  initialEntry = "/organization/settings#organization-profile"
) =>
  renderWithRouter({
    routes: [
      { path: "/organization/settings", element: <OrganizationSettingsPage /> },
    ],
    initialEntries: [initialEntry],
  });

describe("OrganizationSettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(
      {},
      "",
      "http://localhost:3000/organization/settings"
    );

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: clipboardWriteText,
      },
    });

    clipboardWriteText.mockResolvedValue(undefined);

    updateOrganizationMutateAsync.mockResolvedValue({ success: true });
    inviteMemberMutateAsync.mockResolvedValue({ id: "inv-created" });
    cancelInvitationMutateAsync.mockResolvedValue({ success: true });
    deleteOrganizationMutateAsync.mockResolvedValue({
      id: "org-1",
      deleted: true,
      deletedActiveOrganization: true,
      fallbackOrganizationId: undefined,
      fallbackSelectionFailed: false,
    });
    updateMemberRoleMutateAsync.mockResolvedValue({ success: true });
    removeMemberMutateAsync.mockResolvedValue({ success: true });
    validateIntegrationMutateAsync.mockResolvedValue({
      provider: "telegram",
      name: "Ops bot",
      publicConfig: {
        chatId: "-100123",
        chatLabel: "Ops Room",
        telegramBotId: "101",
        botUsername: "spinupmail_bot",
      },
      validationSummary: {
        name: "Ops bot",
        publicConfig: {
          chatId: "-100123",
          chatLabel: "Ops Room",
          telegramBotId: "101",
          botUsername: "spinupmail_bot",
        },
      },
    });
    createIntegrationMutateAsync.mockResolvedValue({
      id: "integration-1",
      provider: "telegram",
      name: "Ops bot",
      status: "active",
      supportedEventTypes: ["email.received"],
      mailboxCount: 0,
      publicConfig: {
        telegramBotId: "101",
        botUsername: "spinupmail_bot",
        chatId: "-100123",
        chatLabel: "Ops Room",
      },
      lastValidatedAt: null,
      lastValidatedAtMs: null,
      createdAt: null,
      createdAtMs: null,
      updatedAt: null,
      updatedAtMs: null,
      createdByUserId: "user-1",
      activeSecretVersion: 1,
    });
    deleteIntegrationMutateAsync.mockResolvedValue({
      id: "integration-1",
      deleted: true,
      clearedMailboxCount: 0,
      deletedDispatchCount: 0,
    });
    replayIntegrationDispatchMutateAsync.mockResolvedValue({
      id: "dispatch-1",
      status: "pending",
      replayed: true,
    });

    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: {
          id: "user-1",
          name: "Owner",
          email: "owner@example.com",
        },
      })
    );

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: baseActiveOrganization,
        isLoading: false,
        error: null,
      })
    );

    mockedUseOrganizationMembersQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useOrganizationMembersQuery>>({
        data: baseActiveOrganization.members,
        isLoading: false,
        error: null,
      })
    );

    mockedUseOrganizationInvitationsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useOrganizationInvitationsQuery>>({
        data: baseActiveOrganization.invitations,
        isLoading: false,
        error: null,
      })
    );

    mockedUseUpdateOrganizationMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useUpdateOrganizationMutation>>({
        mutateAsync: updateOrganizationMutateAsync,
        isPending: false,
      })
    );

    mockedUseInviteMemberMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useInviteMemberMutation>>({
        mutateAsync: inviteMemberMutateAsync,
        isPending: false,
      })
    );

    mockedUseCancelInvitationMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useCancelInvitationMutation>>({
        mutateAsync: cancelInvitationMutateAsync,
        isPending: false,
      })
    );

    mockedUseDeleteOrganizationMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useDeleteOrganizationMutation>>({
        mutateAsync: deleteOrganizationMutateAsync,
        isPending: false,
      })
    );

    mockedUseUpdateMemberRoleMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useUpdateMemberRoleMutation>>({
        mutateAsync: updateMemberRoleMutateAsync,
        isPending: false,
      })
    );

    mockedUseRemoveMemberMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useRemoveMemberMutation>>({
        mutateAsync: removeMemberMutateAsync,
        isPending: false,
      })
    );

    mockedUseIntegrationsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useIntegrationsQuery>>({
        data: [],
        isLoading: false,
        error: null,
      })
    );

    mockedUseValidateIntegrationMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useValidateIntegrationMutation>>({
        mutateAsync: validateIntegrationMutateAsync,
        isPending: false,
        error: null,
      })
    );

    mockedUseCreateIntegrationMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useCreateIntegrationMutation>>({
        mutateAsync: createIntegrationMutateAsync,
        isPending: false,
        error: null,
      })
    );

    mockedUseDeleteIntegrationMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useDeleteIntegrationMutation>>({
        mutateAsync: deleteIntegrationMutateAsync,
        isPending: false,
      })
    );

    mockedUseReplayIntegrationDispatchMutation.mockReturnValue(
      fromPartial<ReturnType<typeof useReplayIntegrationDispatchMutation>>({
        mutateAsync: replayIntegrationDispatchMutateAsync,
        isPending: false,
      })
    );
  });

  it("shows loading state", () => {
    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: undefined,
        isLoading: true,
        error: null,
      })
    );

    renderPage();

    expect(screen.getByText("Loading organization settings")).toBeTruthy();
  });

  it("shows empty state when no active organization exists", () => {
    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: undefined,
        isLoading: false,
        error: null,
      })
    );

    renderPage();

    expect(screen.getByText("No active organization found.")).toBeTruthy();
  });

  it("gates management actions for non-admin members", () => {
    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: {
          id: "user-member",
          name: "Member",
          email: "member@example.com",
        },
      })
    );

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: {
          ...baseActiveOrganization,
          members: [
            {
              id: "member-current",
              role: "member",
              user: {
                id: "user-member",
                name: "Member",
                email: "member@example.com",
              },
            },
          ],
        },
        isLoading: false,
        error: null,
      })
    );

    mockedUseOrganizationMembersQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useOrganizationMembersQuery>>({
        data: [
          {
            id: "member-current",
            role: "member",
            user: {
              id: "user-member",
              name: "Member",
              email: "member@example.com",
            },
          },
        ],
        isLoading: false,
        error: null,
      })
    );

    renderPage("/organization/settings#organization-members");

    expect(mockedUseIntegrationsQuery).toHaveBeenCalledWith(true);
    expect(screen.getAllByText("View only").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("tab", { name: "Members", selected: true })
    ).toBeTruthy();
  });

  it("shows invitation restrictions for non-admin members", () => {
    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: {
          id: "user-member",
          name: "Member",
          email: "member@example.com",
        },
      })
    );

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: {
          ...baseActiveOrganization,
          members: [
            {
              id: "member-current",
              role: "member",
              user: {
                id: "user-member",
                name: "Member",
                email: "member@example.com",
              },
            },
          ],
        },
        isLoading: false,
        error: null,
      })
    );

    mockedUseOrganizationMembersQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useOrganizationMembersQuery>>({
        data: [
          {
            id: "member-current",
            role: "member",
            user: {
              id: "user-member",
              name: "Member",
              email: "member@example.com",
            },
          },
        ],
        isLoading: false,
        error: null,
      })
    );

    renderPage("/organization/settings#organization-invitations");

    expect(
      screen.getByText(
        "Only organization owners and admins can create and manage invitations."
      )
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
  });

  it("shows integrations loading state for read-only users", () => {
    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: {
          id: "user-member",
          name: "Member",
          email: "member@example.com",
        },
      })
    );

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: {
          ...baseActiveOrganization,
          members: [
            {
              id: "member-current",
              role: "member",
              user: {
                id: "user-member",
                name: "Member",
                email: "member@example.com",
              },
            },
          ],
        },
        isLoading: false,
        error: null,
      })
    );

    mockedUseOrganizationMembersQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useOrganizationMembersQuery>>({
        data: [
          {
            id: "member-current",
            role: "member",
            user: {
              id: "user-member",
              name: "Member",
              email: "member@example.com",
            },
          },
        ],
        isLoading: false,
        error: null,
      })
    );

    mockedUseIntegrationsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useIntegrationsQuery>>({
        data: undefined,
        isLoading: true,
        error: null,
      })
    );

    renderPage("/organization/settings#organization-integrations");

    expect(screen.getByText("Loading integrations...")).toBeTruthy();
    expect(screen.queryByText("No integrations yet.")).toBeNull();
  });

  it("creates invite link from origin and resets invite email", async () => {
    renderPage("/organization/settings#organization-invitations");

    const inviteEmailInput = screen.getByPlaceholderText<HTMLInputElement>(
      "new.member@company.com"
    );
    fireEvent.change(inviteEmailInput, {
      target: { value: "new.member@company.com" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Invite" }));

    await waitFor(() =>
      expect(inviteMemberMutateAsync).toHaveBeenCalledWith({
        email: "new.member@company.com",
        role: "member",
      })
    );

    const createdLink = `${window.location.origin}/onboarding/organization?invitationId=inv-created`;
    expect(await screen.findByText(createdLink)).toBeTruthy();
    expect(inviteEmailInput.value).toBe("");
  });

  it("selects the section from the hash and updates the hash when tabs change", async () => {
    const user = userEvent.setup();
    const { router } = renderPage(
      "/organization/settings#organization-members"
    );

    expect(
      screen.getByRole("tab", { name: "Members", selected: true })
    ).toBeTruthy();
    expect(
      document.querySelector("[data-section-id='organization-members']")
    ).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Invitations" }));

    expect(
      screen.getByRole("tab", { name: "Invitations", selected: true })
    ).toBeTruthy();
    expect(router.state.location.hash).toBe("#organization-invitations");
    expect(
      document.querySelector("[data-section-id='organization-invitations']")
    ).toBeTruthy();
  });

  it("shows integration placeholders without required errors on initial render", () => {
    renderPage("/organization/settings#organization-integrations");

    expect(screen.getByPlaceholderText("Ops alerts")).toBeTruthy();
    expect(
      screen.getByPlaceholderText("123456789:AAExampleBotToken")
    ).toBeTruthy();
    expect(
      screen.getByPlaceholderText("-1001234567890 or @ops_room")
    ).toBeTruthy();
    expect(screen.queryByText("Integration name is required")).toBeNull();
  });

  it("shows organization deletion only to owners", () => {
    const organizationWithAdminViewer = fromPartial<ActiveOrganization>({
      ...baseActiveOrganization,
      members: [
        {
          id: "member-owner",
          role: "owner",
          user: {
            id: "user-owner",
            name: "Owner",
            email: "owner@example.com",
          },
        },
        {
          id: "member-admin",
          role: "admin",
          user: {
            id: "user-1",
            name: "Admin",
            email: "admin@example.com",
          },
        },
      ],
    });

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: organizationWithAdminViewer,
        isLoading: false,
        error: null,
      })
    );
    mockedUseOrganizationMembersQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useOrganizationMembersQuery>>({
        data: organizationWithAdminViewer.members,
        isLoading: false,
        error: null,
      })
    );

    renderPage();

    expect(screen.queryByText("Delete organization")).toBeNull();
  });

  it("requires exact organization name confirmation before deleting", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await screen.findByRole("alertdialog");
    const confirmButton = screen.getByRole<HTMLButtonElement>("button", {
      name: "Delete organization",
    });

    expect(confirmButton.disabled).toBe(true);

    await user.type(screen.getByLabelText("Type Acme Org to confirm"), "Acme");
    expect(confirmButton.disabled).toBe(true);

    await user.clear(screen.getByLabelText("Type Acme Org to confirm"));
    await user.type(
      screen.getByLabelText("Type Acme Org to confirm"),
      "Acme Org"
    );
    expect(confirmButton.disabled).toBe(false);

    await user.click(confirmButton);

    await waitFor(() =>
      expect(deleteOrganizationMutateAsync).toHaveBeenCalledWith({
        organizationId: "org-1",
        confirmationName: "Acme Org",
      })
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("routes to onboarding after deleting the only active organization", async () => {
    const user = userEvent.setup();
    const { router } = renderPage();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.type(
      await screen.findByLabelText("Type Acme Org to confirm"),
      "Acme Org"
    );
    await user.click(
      screen.getByRole("button", { name: "Delete organization" })
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/onboarding/organization")
    );
  });

  it("keeps the delete dialog open when deletion fails", async () => {
    const user = userEvent.setup();
    deleteOrganizationMutateAsync.mockRejectedValueOnce(
      new Error("Unable to delete organization")
    );

    renderPage();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.type(
      await screen.findByLabelText("Type Acme Org to confirm"),
      "Acme Org"
    );
    await user.click(
      screen.getByRole("button", { name: "Delete organization" })
    );

    expect(
      await screen.findAllByText("Unable to delete organization")
    ).toHaveLength(2);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("updates member role and removes member", async () => {
    renderPage("/organization/settings#organization-members");

    fireEvent.click(screen.getByRole("button", { name: "Make admin" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(updateMemberRoleMutateAsync).toHaveBeenCalledWith({
        memberId: "member-2",
        role: "admin",
      })
    );
    await waitFor(() =>
      expect(removeMemberMutateAsync).toHaveBeenCalledWith("member-2")
    );
  });

  it("does not show remove action for owners when current user is admin", () => {
    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: {
          id: "user-admin",
          name: "Admin",
          email: "admin@example.com",
        },
      })
    );

    const organizationWithAdminViewer = fromPartial<ActiveOrganization>({
      ...baseActiveOrganization,
      members: [
        {
          id: "member-owner",
          role: "owner",
          user: {
            id: "user-owner",
            name: "Owner",
            email: "owner@example.com",
          },
        },
        {
          id: "member-admin",
          role: "admin",
          user: {
            id: "user-admin",
            name: "Admin",
            email: "admin@example.com",
          },
        },
        {
          id: "member-2",
          role: "member",
          user: {
            id: "user-2",
            name: "Teammate",
            email: "member@example.com",
          },
        },
      ],
    });

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: organizationWithAdminViewer,
        isLoading: false,
        error: null,
      })
    );

    mockedUseOrganizationMembersQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useOrganizationMembersQuery>>({
        data: organizationWithAdminViewer.members,
        isLoading: false,
        error: null,
      })
    );

    renderPage("/organization/settings#organization-members");

    expect(screen.getByText("owner@example.com")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
  });

  it("renders mutation error messages", async () => {
    inviteMemberMutateAsync.mockRejectedValue(
      new Error("Unable to invite member")
    );

    renderPage("/organization/settings#organization-invitations");

    fireEvent.change(screen.getByPlaceholderText("new.member@company.com"), {
      target: { value: "bad@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));

    await waitFor(() =>
      expect(screen.getByText("Unable to invite member")).toBeTruthy()
    );
  });
});
