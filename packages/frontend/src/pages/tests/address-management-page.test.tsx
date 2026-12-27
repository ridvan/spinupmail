import { fromPartial } from "@total-typescript/shoehorn";
import { useEffect } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vite-plus/test";
import { AddressManagementPage } from "@/pages/address-management-page";
import { useDomainsQuery } from "@/features/addresses/hooks/use-addresses";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { useActiveOrganizationQuery } from "@/features/organization/hooks/use-organizations";
import { useIntegrationsQuery } from "@/features/organization/hooks/use-integrations";

const createAddressFormMock = vi.fn((_: unknown) => (
  <div data-testid="create-address-form" />
));
const addressListMock = vi.fn((_: unknown) => (
  <div data-testid="address-list" />
));

vi.mock("@/features/addresses/hooks/use-addresses", () => ({
  useDomainsQuery: vi.fn(),
}));

vi.mock("@/features/auth/hooks/use-auth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/features/organization/hooks/use-organizations", () => ({
  useActiveOrganizationQuery: vi.fn(),
}));

vi.mock("@/features/organization/hooks/use-integrations", () => ({
  useIntegrationsQuery: vi.fn(),
}));

vi.mock("@/features/addresses/components/create-address-form", () => ({
  CreateAddressForm: (props: unknown) => createAddressFormMock(props),
}));

vi.mock("@/features/addresses/components/address-list", () => ({
  AddressList: (props: unknown) => addressListMock(props),
}));

const mockedUseDomainsQuery = vi.mocked(useDomainsQuery);
const mockedUseAuth = vi.mocked(useAuth);
const mockedUseActiveOrganizationQuery = vi.mocked(useActiveOrganizationQuery);
const mockedUseIntegrationsQuery = vi.mocked(useIntegrationsQuery);

describe("AddressManagementPage", () => {
  it("renders stable section anchors for deep links", () => {
    createAddressFormMock.mockClear();
    addressListMock.mockClear();
    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: {
          id: "user-1",
        },
      })
    );

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: {
          members: [
            {
              role: "owner",
              user: {
                id: "user-1",
              },
            },
          ],
        },
      })
    );

    mockedUseIntegrationsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useIntegrationsQuery>>({
        data: [],
        isLoading: false,
        error: null,
      })
    );

    mockedUseDomainsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useDomainsQuery>>({
        data: {
          items: [],
        },
        isLoading: false,
        error: null,
      })
    );

    render(
      <MemoryRouter>
        <AddressManagementPage />
      </MemoryRouter>
    );

    expect(
      screen.getByTestId("create-address-form").closest("section")?.id
    ).toBe("create-address");

    fireEvent.click(screen.getByRole("tab", { name: /Address List/ }));

    expect(screen.getByTestId("address-list").closest("section")?.id).toBe(
      "addresses-list"
    );
  });

  it("does not pass cached integrations to non-managers", () => {
    createAddressFormMock.mockClear();
    addressListMock.mockClear();
    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: {
          id: "user-2",
        },
      })
    );

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: {
          members: [
            {
              role: "member",
              user: {
                id: "user-2",
              },
            },
          ],
        },
      })
    );

    mockedUseIntegrationsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useIntegrationsQuery>>({
        data: [
          {
            id: "integration-1",
          },
        ],
        isLoading: false,
        error: null,
      })
    );

    mockedUseDomainsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useDomainsQuery>>({
        data: {
          items: [],
        },
        isLoading: false,
        error: null,
      })
    );

    render(
      <MemoryRouter>
        <AddressManagementPage />
      </MemoryRouter>
    );

    expect(createAddressFormMock).toHaveBeenCalledWith(
      expect.objectContaining({
        canManageIntegrations: false,
        integrations: [],
      })
    );

    fireEvent.click(screen.getByRole("tab", { name: /Address List/ }));

    expect(addressListMock).toHaveBeenCalledWith(
      expect.objectContaining({
        canManageIntegrations: false,
        integrations: [],
      })
    );
  });

  it("forces the addresses tab on edit routes", () => {
    createAddressFormMock.mockClear();
    addressListMock.mockClear();
    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: {
          id: "user-1",
        },
        activeOrganizationId: "org-1",
      })
    );

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: {
          id: "org-1",
          members: [
            {
              role: "owner",
              user: {
                id: "user-1",
              },
            },
          ],
        },
      })
    );

    mockedUseIntegrationsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useIntegrationsQuery>>({
        data: [],
        isLoading: false,
        error: null,
      })
    );

    mockedUseDomainsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useDomainsQuery>>({
        data: {
          items: [],
        },
        isLoading: false,
        error: null,
      })
    );

    render(
      <MemoryRouter
        initialEntries={["/addresses/edit/address-1#create-address"]}
      >
        <AddressManagementPage />
      </MemoryRouter>
    );

    expect(
      screen
        .getByRole("tab", { name: /Address List/ })
        .getAttribute("aria-selected")
    ).toBe("true");
    expect(screen.getByTestId("address-list").closest("section")?.id).toBe(
      "addresses-list"
    );
  });

  it("mounts the create form only once the session has loaded", () => {
    let mountCount = 0;
    const CountMounts = () => {
      useEffect(() => {
        mountCount += 1;
      }, []);
      return null;
    };
    createAddressFormMock.mockImplementation(() => <CountMounts />);
    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: undefined,
      })
    );

    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: null,
        activeOrganizationId: null,
      })
    );
    const { rerender } = render(
      <MemoryRouter>
        <AddressManagementPage />
      </MemoryRouter>
    );
    expect(mountCount).toBe(0);

    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        user: { id: "user-1" },
        activeOrganizationId: "org-1",
      })
    );
    rerender(
      <MemoryRouter>
        <AddressManagementPage />
      </MemoryRouter>
    );
    expect(mountCount).toBe(1);

    mockedUseActiveOrganizationQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useActiveOrganizationQuery>>({
        data: { id: "org-1", members: [] },
      })
    );
    rerender(
      <MemoryRouter>
        <AddressManagementPage />
      </MemoryRouter>
    );
    expect(mountCount).toBe(1);
  });
});
