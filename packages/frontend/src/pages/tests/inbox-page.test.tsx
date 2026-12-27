import type { EmailListItem } from "@spinupmail/contracts";
import { fromPartial } from "@total-typescript/shoehorn";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { InboxPage } from "@/pages/inbox-page";
import { useAllAddressesQuery } from "@/features/addresses/hooks/use-addresses";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { useLocalStorage } from "@/hooks/use-local-storage";
import {
  useInboxEmailDetailQuery,
  useInboxEmailsQuery,
} from "@/features/inbox/hooks/use-inbox";
import { INBOX_EMAIL_SEARCH_MAX_LENGTH } from "@/features/inbox/constants";
import { renderWithRouter } from "@/test/router-utils";

vi.mock("@/features/addresses/hooks/use-addresses", () => ({
  useAllAddressesQuery: vi.fn(),
}));

vi.mock("@/features/auth/hooks/use-auth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/hooks/use-local-storage", () => ({
  useLocalStorage: vi.fn(),
}));

vi.mock("@/features/inbox/hooks/use-inbox", () => ({
  useInboxEmailsQuery: vi.fn(),
  useInboxEmailDetailQuery: vi.fn(),
}));

vi.mock("@/features/inbox/components/inbox-view", () => ({
  InboxView: ({
    selectedAddressId,
    selectedEmailId,
    emailSearch,
    emailPage,
    onEmailSearchChange,
    onClearEmailSearch,
    onEmailSearchFocusChange,
    onEmailPageChange,
    onSelectAddress,
    onSelectEmail,
  }: {
    selectedAddressId: string | null;
    selectedEmailId: string | null;
    emailSearch: string;
    emailPage: number;
    onEmailSearchChange: (value: string) => void;
    onClearEmailSearch?: () => void;
    onEmailSearchFocusChange?: (focused: boolean) => void;
    onEmailPageChange: (page: number) => void;
    onSelectAddress: (addressId: string) => void;
    onSelectEmail: (emailId: string) => void;
  }) => (
    <div>
      <p>selected-address:{selectedAddressId ?? "none"}</p>
      <p>selected-email:{selectedEmailId ?? "none"}</p>
      <p>email-page:{emailPage}</p>
      <input
        aria-label="search-emails"
        onBlur={() => onEmailSearchFocusChange?.(false)}
        onChange={event => onEmailSearchChange(event.target.value)}
        onFocus={() => onEmailSearchFocusChange?.(true)}
        value={emailSearch}
      />
      <button onClick={() => onSelectAddress("a2")} type="button">
        select-address-a2
      </button>
      <button onClick={() => onClearEmailSearch?.()} type="button">
        clear-search
      </button>
      <button onClick={() => onEmailPageChange(2)} type="button">
        go-email-page-2
      </button>
      <button onClick={() => onSelectEmail("e2")} type="button">
        select-email-e2
      </button>
    </div>
  ),
}));

const mockedUseAllAddressesQuery = vi.mocked(useAllAddressesQuery);
const mockedUseAuth = vi.mocked(useAuth);
const mockedUseLocalStorage = vi.mocked(useLocalStorage);
const mockedUseInboxEmailsQuery = vi.mocked(useInboxEmailsQuery);
const mockedUseInboxEmailDetailQuery = vi.mocked(useInboxEmailDetailQuery);

const setPreferredAddressId = vi.fn();

const addresses = [
  { id: "a1", address: "a1@example.com" },
  { id: "a2", address: "a2@example.com" },
];

const emailsByAddress: Partial<
  Record<string, Array<Pick<EmailListItem, "id" | "subject" | "from">>>
> = {
  a1: [
    { id: "e1", subject: "first", from: "from1@example.com" },
    { id: "e2", subject: "second", from: "from2@example.com" },
  ],
  a2: [{ id: "e2", subject: "second", from: "from2@example.com" }],
};

const renderInboxRoute = (initialEntries: Array<string>) =>
  renderWithRouter({
    routes: [
      { path: "/inbox", element: <InboxPage /> },
      { path: "/inbox/:addressId", element: <InboxPage /> },
      { path: "/inbox/:addressId/:mailId", element: <InboxPage /> },
    ],
    initialEntries,
  });

describe("InboxPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    document.title = "SpinupMail";

    mockedUseAuth.mockReturnValue(
      fromPartial<ReturnType<typeof useAuth>>({
        activeOrganizationId: "org-1",
      })
    );

    mockedUseAllAddressesQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useAllAddressesQuery>>({
        data: addresses,
        isLoading: false,
        isFetching: false,
        error: null,
      })
    );

    mockedUseLocalStorage.mockReturnValue(
      fromPartial<ReturnType<typeof useLocalStorage>>([
        null,
        setPreferredAddressId,
      ])
    );

    mockedUseInboxEmailsQuery.mockImplementation(
      (addressId, search, page = 1) =>
        fromPartial<ReturnType<typeof useInboxEmailsQuery>>({
          data: {
            items:
              addressId && search === "nomatch"
                ? []
                : addressId
                  ? (emailsByAddress[addressId] ?? [])
                  : [],
            page,
            pageSize: 10,
            totalItems: addressId
              ? (emailsByAddress[addressId]?.length ?? 0)
              : 0,
            totalPages: 2,
          },
          isLoading: false,
          isFetching: false,
          error: null,
        })
    );

    mockedUseInboxEmailDetailQuery.mockImplementation(emailId =>
      fromPartial<ReturnType<typeof useInboxEmailDetailQuery>>({
        data: emailId
          ? {
              id: emailId,
              subject: `detail-${emailId}`,
            }
          : null,
        isLoading: false,
        isFetching: false,
        error: null,
      })
    );
  });

  it("normalizes invalid route params to first valid address and email", async () => {
    const { router } = renderInboxRoute([
      "/inbox/unknown-address/unknown-email",
    ]);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a1/e1")
    );
    expect(setPreferredAddressId).toHaveBeenCalledWith("a1");
  });

  it("normalizes to base inbox route when no addresses exist", async () => {
    mockedUseAllAddressesQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useAllAddressesQuery>>({
        data: [],
        isLoading: false,
        isFetching: false,
        error: null,
      })
    );

    mockedUseInboxEmailsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useInboxEmailsQuery>>({
        data: { items: [] },
        isLoading: false,
        isFetching: false,
        error: null,
      })
    );

    const { router } = renderInboxRoute(["/inbox/a1"]);

    await waitFor(() => expect(router.state.location.pathname).toBe("/inbox"));
  });

  it("falls back to preferred address when route address is missing", async () => {
    mockedUseLocalStorage.mockReturnValue(
      fromPartial<ReturnType<typeof useLocalStorage>>([
        "a2",
        setPreferredAddressId,
      ])
    );

    const { router } = renderInboxRoute(["/inbox"]);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a2/e2")
    );
    expect(setPreferredAddressId).not.toHaveBeenCalled();
  });

  it("sets inbox title when viewing an address without a selected mail", async () => {
    mockedUseInboxEmailsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useInboxEmailsQuery>>({
        data: { items: [] },
        isLoading: false,
        isFetching: false,
        error: null,
      })
    );

    renderInboxRoute(["/inbox/a1"]);

    await waitFor(() =>
      expect(document.title).toBe("Inbox - a1@example.com | SpinupMail")
    );
  });

  it("sets single mail title with a truncated subject and address", async () => {
    const longSubject =
      "This is a very long inbox subject that should be truncated fairly before the page title suffix is appended for the browser tab";

    mockedUseInboxEmailsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useInboxEmailsQuery>>({
        data: {
          items: [
            { id: "e1", subject: longSubject, from: "from1@example.com" },
          ],
        },
        isLoading: false,
        isFetching: false,
        error: null,
      })
    );

    mockedUseInboxEmailDetailQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useInboxEmailDetailQuery>>({
        data: {
          id: "e1",
          addressId: "a1",
          to: "a1@example.com",
          from: "from1@example.com",
          senderLabel: "from1@example.com",
          subject: longSubject,
          headers: {},
          attachments: [],
          rawTruncated: false,
          isSample: false,
          receivedAt: null,
          receivedAtMs: null,
        },
        isLoading: false,
        isFetching: false,
        error: null,
      })
    );

    renderInboxRoute(["/inbox/a1/e1"]);

    await waitFor(() =>
      expect(document.title).toBe(
        "This is a very long inbox subject that should be truncated fairly... - a1@example.com | SpinupMail"
      )
    );
  });

  it("uses the email list subject while mail detail is still unavailable", async () => {
    mockedUseInboxEmailDetailQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useInboxEmailDetailQuery>>({
        data: undefined,
        isLoading: true,
        isFetching: true,
        error: null,
      })
    );

    renderInboxRoute(["/inbox/a1/e1"]);

    await waitFor(() =>
      expect(document.title).toBe("first - a1@example.com | SpinupMail")
    );
  });

  it("updates preferred address and navigates when selecting address", async () => {
    const { router } = renderInboxRoute(["/inbox/a1/e1"]);

    fireEvent.click(screen.getByRole("button", { name: "select-address-a2" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a2/e2")
    );
    expect(setPreferredAddressId).toHaveBeenCalledWith("a2");
  });

  it("navigates to email detail when selecting an email", async () => {
    const { router } = renderInboxRoute(["/inbox/a1"]);

    fireEvent.click(screen.getByRole("button", { name: "select-email-e2" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a1/e2")
    );
  });

  it("requests the selected backend email page", async () => {
    renderInboxRoute(["/inbox/a1"]);

    expect(screen.getByText("email-page:1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "go-email-page-2" }));

    expect(await screen.findByText("email-page:2")).toBeTruthy();
    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith("a1", "", 2, 10);
  });

  it("waits for placeholder email data before replacing an address route", async () => {
    let emailsQueryState = fromPartial<ReturnType<typeof useInboxEmailsQuery>>({
      data: {
        items: emailsByAddress.a1,
        page: 1,
        pageSize: 10,
        totalItems: 2,
        totalPages: 1,
      },
      isLoading: false,
      isFetching: true,
      isPlaceholderData: true,
      error: null,
    });

    mockedUseInboxEmailsQuery.mockImplementation(() => emailsQueryState);

    const { router } = renderInboxRoute(["/inbox/a1"]);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a1")
    );

    emailsQueryState = fromPartial<ReturnType<typeof useInboxEmailsQuery>>({
      data: {
        items: [{ id: "e2", subject: "second", from: "from2@example.com" }],
        page: 1,
        pageSize: 10,
        totalItems: 1,
        totalPages: 1,
      },
      isLoading: false,
      isFetching: false,
      isPlaceholderData: false,
      error: null,
    });

    await act(async () => {
      await router.navigate("/inbox/a1?fresh=1");
    });

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a1/e2")
    );
  });

  it("renders errors from addresses, emails, and email detail queries", () => {
    mockedUseAllAddressesQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useAllAddressesQuery>>({
        data: addresses,
        isLoading: false,
        isFetching: false,
        error: new Error("Unable to load addresses"),
      })
    );

    mockedUseInboxEmailsQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useInboxEmailsQuery>>({
        data: { items: emailsByAddress.a1 },
        isLoading: false,
        isFetching: false,
        error: new Error("Unable to load emails"),
      })
    );

    mockedUseInboxEmailDetailQuery.mockReturnValue(
      fromPartial<ReturnType<typeof useInboxEmailDetailQuery>>({
        data: undefined,
        isLoading: false,
        isFetching: false,
        error: new Error("Unable to load preview"),
      })
    );

    renderInboxRoute(["/inbox/a1/e1"]);

    expect(screen.getByText("Unable to load addresses")).toBeTruthy();
    expect(screen.getByText("Unable to load emails")).toBeTruthy();
    expect(screen.getByText("Unable to load preview")).toBeTruthy();
  });

  it("debounces search text before updating the email query", async () => {
    vi.useFakeTimers();

    renderInboxRoute(["/inbox/a1"]);

    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith("a1", "", 1, 10);

    fireEvent.change(screen.getByLabelText("search-emails"), {
      target: { value: "  reset   password  " },
    });

    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith("a1", "", 1, 10);

    await act(async () => {
      vi.advanceTimersByTime(250);
    });

    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith(
      "a1",
      "reset password",
      1,
      10
    );
  });

  it("caps search text to 30 characters before updating the email query", async () => {
    vi.useFakeTimers();

    renderInboxRoute(["/inbox/a1"]);

    const overlongSearch =
      "123456789012345678901234567890-overflow text that should not survive";

    fireEvent.change(screen.getByLabelText("search-emails"), {
      target: { value: overlongSearch },
    });

    await act(async () => {
      vi.advanceTimersByTime(250);
    });

    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith(
      "a1",
      overlongSearch.slice(0, INBOX_EMAIL_SEARCH_MAX_LENGTH),
      1,
      10
    );
  });

  it("clears the active search when selecting a different address", async () => {
    vi.useFakeTimers();

    const { router } = renderInboxRoute(["/inbox/a1"]);

    fireEvent.change(screen.getByLabelText("search-emails"), {
      target: { value: "invoice" },
    });

    await act(async () => {
      vi.advanceTimersByTime(250);
    });

    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith(
      "a1",
      "invoice",
      1,
      10
    );
    vi.useRealTimers();

    fireEvent.click(screen.getByRole("button", { name: "select-address-a2" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a2/e2")
    );
    expect(screen.getByLabelText<HTMLInputElement>("search-emails").value).toBe(
      ""
    );
    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith("a2", "", 1, 10);
  });

  it("cancels a pending debounced search when selecting a different address", async () => {
    vi.useFakeTimers();

    const { router } = renderInboxRoute(["/inbox/a1"]);

    fireEvent.change(screen.getByLabelText("search-emails"), {
      target: { value: "invoice" },
    });

    await act(async () => {
      vi.advanceTimersByTime(200);
    });

    fireEvent.click(screen.getByRole("button", { name: "select-address-a2" }));

    await act(async () => {
      vi.advanceTimersByTime(100);
    });

    vi.useRealTimers();

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a2/e2")
    );

    expect(
      mockedUseInboxEmailsQuery.mock.calls.some(
        ([addressId, search]) => addressId === "a2" && search === "invoice"
      )
    ).toBe(false);
    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith("a2", "", 1, 10);
  });

  it("cancels a pending debounced search when clearing the search", async () => {
    vi.useFakeTimers();

    renderInboxRoute(["/inbox/a1"]);

    fireEvent.change(screen.getByLabelText("search-emails"), {
      target: { value: "invoice" },
    });

    await act(async () => {
      vi.advanceTimersByTime(200);
    });

    fireEvent.click(screen.getByRole("button", { name: "clear-search" }));

    await act(async () => {
      vi.advanceTimersByTime(100);
    });

    expect(
      mockedUseInboxEmailsQuery.mock.calls.some(
        ([addressId, search]) => addressId === "a1" && search === "invoice"
      )
    ).toBe(false);
    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith("a1", "", 1, 10);
    expect(screen.getByLabelText<HTMLInputElement>("search-emails").value).toBe(
      ""
    );
  });

  it("does not replace the route while the email search input is focused", async () => {
    vi.useFakeTimers();
    const { router } = renderInboxRoute(["/inbox/a1/e1"]);
    const searchInput = screen.getByLabelText("search-emails");

    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, {
      target: { value: "nomatch" },
    });

    await act(async () => {
      vi.advanceTimersByTime(250);
    });

    expect(mockedUseInboxEmailsQuery).toHaveBeenLastCalledWith(
      "a1",
      "nomatch",
      1,
      10
    );
    expect(router.state.location.pathname).toBe("/inbox/a1/e1");

    fireEvent.blur(searchInput);
    vi.useRealTimers();

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a1")
    );
  });

  it("waits for a refetching address list before replacing a new route address", async () => {
    const staleAddresses = addresses;
    const freshAddresses = [
      { id: "a3", address: "a3@example.com" },
      ...addresses,
    ];

    let addressesQueryState = fromPartial<
      ReturnType<typeof useAllAddressesQuery>
    >({
      data: staleAddresses,
      isLoading: false,
      isFetching: true,
      error: null,
    });

    mockedUseAllAddressesQuery.mockImplementation(() => addressesQueryState);

    mockedUseLocalStorage.mockReturnValue(
      fromPartial<ReturnType<typeof useLocalStorage>>([
        "a1",
        setPreferredAddressId,
      ])
    );

    mockedUseInboxEmailsQuery.mockImplementation(addressId =>
      fromPartial<ReturnType<typeof useInboxEmailsQuery>>({
        data: {
          items:
            addressId === "a3"
              ? [{ id: "e3", subject: "third", from: "from3@example.com" }]
              : addressId
                ? (emailsByAddress[addressId] ?? [])
                : [],
        },
        isLoading: false,
        isFetching: false,
        error: null,
      })
    );

    const { router } = renderInboxRoute(["/inbox/a3"]);

    await waitFor(() =>
      expect(screen.getByText("selected-address:none")).toBeTruthy()
    );
    expect(router.state.location.pathname).toBe("/inbox/a3");

    addressesQueryState = fromPartial<ReturnType<typeof useAllAddressesQuery>>({
      data: freshAddresses,
      isLoading: false,
      isFetching: false,
      error: null,
    });

    await act(async () => {
      await router.navigate("/inbox/a3?refetch=1");
    });

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/inbox/a3/e3")
    );
    expect(setPreferredAddressId).toHaveBeenCalledWith("a3");
  });
});
