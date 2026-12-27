import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpDownIcon, Copy01Icon } from "@/lib/hugeicons";
import { parseAsString, useQueryState } from "nuqs";
import { NuqsAdapter } from "nuqs/adapters/react-router/v7";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { ChevronLeftIcon } from "@/components/ui/chevron-left";
import type { ChevronLeftIconHandle } from "@/components/ui/chevron-left";
import { ChevronRightIcon } from "@/components/ui/chevron-right";
import type { ChevronRightIconHandle } from "@/components/ui/chevron-right";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchIcon } from "@/components/ui/search";
import type { SearchIconHandle } from "@/components/ui/search";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { XIcon } from "@/components/ui/x";
import type { XIconHandle } from "@/components/ui/x";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EditAddressSheet } from "@/features/addresses/components/edit-address-sheet";
import {
  useAddressesQuery,
  useAddressQuery,
  useDeleteAddressMutation,
} from "@/features/addresses/hooks/use-addresses";
import { useTimezone } from "@/features/timezone/hooks/use-timezone";
import type {
  EmailAddress,
  EmailAddressSortBy,
  OrganizationIntegrationSummary,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  AllowedSendersBadgeSkeleton,
  UpdatingIndicator,
} from "@/features/addresses/components/address-list-cells";
import { AddressTableRow } from "@/features/addresses/components/address-list-row";

type AddressListProps = {
  domains: Array<string>;
  forcedLocalPartPrefix?: string | null;
  maxReceivedEmailsPerAddress?: number;
  canManageIntegrations?: boolean;
  integrations?: Array<OrganizationIntegrationSummary>;
};

const PAGE_SIZE = 10;

const ADDRESS_LIMIT_FALLBACK = 100;

const LOADING_SKELETON_ROW_COUNT = 3;

const ADDRESS_SEARCH_DEBOUNCE_MS = 250;

const toErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
};

const getErrorStatusCode = (error: unknown) => {
  if (typeof error !== "object" || !error) {
    return null;
  }

  const directStatus =
    (error as { status?: unknown }).status ??
    (error as { statusCode?: unknown }).statusCode;
  if (typeof directStatus === "number" && Number.isFinite(directStatus)) {
    return directStatus;
  }

  const nestedStatus = (error as { response?: { status?: unknown } }).response
    ?.status;
  if (typeof nestedStatus === "number" && Number.isFinite(nestedStatus)) {
    return nestedStatus;
  }

  return null;
};

const isNotFoundError = (error: unknown) => {
  if (getErrorStatusCode(error) === 404) {
    return true;
  }

  const message =
    error instanceof Error ? error.message.trim().toLowerCase() : "";
  return message.includes("not found");
};

const AddressListContent = ({
  domains,
  forcedLocalPartPrefix = null,
  maxReceivedEmailsPerAddress,
  canManageIntegrations = false,
  integrations = [],
}: AddressListProps) => {
  const { effectiveTimeZone } = useTimezone();
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams<{ addressId?: string }>();
  const [pageParam, setPageParam] = useQueryState(
    "page",
    parseAsString
      .withDefault("1")
      .withOptions({ clearOnDefault: true, history: "replace" })
  );
  const [addressSearchValue, setAddressSearchValue] = useQueryState(
    "addressesFilter",
    parseAsString
      .withDefault("")
      .withOptions({ clearOnDefault: true, history: "replace" })
  );
  const [searchInputDraft, setSearchInputDraft] = React.useState(() => ({
    sourceValue: addressSearchValue,
    value: addressSearchValue,
  }));
  const searchInputValue =
    searchInputDraft.sourceValue === addressSearchValue
      ? searchInputDraft.value
      : addressSearchValue;
  const [sortBy, setSortBy] = React.useState<EmailAddressSortBy>("createdAt");
  const [sortDirection, setSortDirection] = React.useState<"asc" | "desc">(
    "desc"
  );
  const deleteMutation = useDeleteAddressMutation();
  const [pendingDeleteAddress, setPendingDeleteAddress] =
    React.useState<EmailAddress | null>(null);
  const searchIconRef = React.useRef<SearchIconHandle | null>(null);
  const clearFilterIconRef = React.useRef<XIconHandle | null>(null);
  const previousPageIconRef = React.useRef<ChevronLeftIconHandle>(null);
  const nextPageIconRef = React.useRef<ChevronRightIconHandle>(null);
  const page = React.useMemo(() => {
    const parsed = Number(pageParam);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return 1;
    }
    return parsed;
  }, [pageParam]);

  React.useEffect(() => {
    const normalizedDraft = searchInputValue.trim();
    const nextSearchValue = normalizedDraft.length >= 2 ? normalizedDraft : "";

    if (nextSearchValue === addressSearchValue) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      void Promise.all([
        setAddressSearchValue(nextSearchValue),
        setPageParam("1"),
      ]);
    }, ADDRESS_SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [
    addressSearchValue,
    searchInputValue,
    setAddressSearchValue,
    setPageParam,
  ]);

  const addressesQuery = useAddressesQuery({
    page,
    pageSize: PAGE_SIZE,
    search: addressSearchValue,
    sortBy,
    sortDirection,
  });

  const handleSort = (column: EmailAddressSortBy) => {
    void setPageParam("1");
    if (sortBy !== column) {
      setSortBy(column);
      setSortDirection("asc");
      return;
    }

    setSortDirection(previousDirection =>
      previousDirection === "asc" ? "desc" : "asc"
    );
  };

  const sortLabel = (column: EmailAddressSortBy) => {
    if (sortBy !== column) {
      return (
        <HugeiconsIcon
          icon={ArrowUpDownIcon}
          strokeWidth={2}
          className="size-3.5 text-muted-foreground"
          aria-hidden="true"
        />
      );
    }

    return sortDirection === "asc" ? "↑" : "↓";
  };

  const editingAddressId = params.addressId ?? null;
  const preservedSearch = React.useMemo(() => {
    const searchParams = new URLSearchParams(location.search);

    if (pageParam && pageParam !== "1") {
      searchParams.set("page", pageParam);
    } else {
      searchParams.delete("page");
    }

    if (addressSearchValue) {
      searchParams.set("addressesFilter", addressSearchValue);
    } else {
      searchParams.delete("addressesFilter");
    }

    const nextSearch = searchParams.toString();
    return nextSearch ? `?${nextSearch}` : "";
  }, [addressSearchValue, location.search, pageParam]);

  const addresses = React.useMemo(
    () => addressesQuery.data?.items ?? [],
    [addressesQuery.data?.items]
  );
  const editingAddressFromPage = React.useMemo(
    () =>
      editingAddressId
        ? (addresses.find(address => address.id === editingAddressId) ?? null)
        : null,
    [addresses, editingAddressId]
  );
  const editingAddressQuery = useAddressQuery(editingAddressId, {
    initialData: editingAddressFromPage ?? undefined,
  });
  const editingAddress = editingAddressQuery.isError
    ? null
    : (editingAddressQuery.data ?? editingAddressFromPage);
  const editSheetErrorMessage =
    editingAddressId && editingAddressQuery.isError
      ? isNotFoundError(editingAddressQuery.error)
        ? "This address no longer exists."
        : toErrorMessage(
            editingAddressQuery.error,
            "Unable to load address details."
          )
      : null;
  const isEditSheetLoading = Boolean(
    editingAddressId &&
    !editSheetErrorMessage &&
    !editingAddress &&
    editingAddressQuery.isPending
  );
  const isEditSheetOpen = Boolean(
    editingAddressId &&
    (editingAddress || isEditSheetLoading || editSheetErrorMessage)
  );

  const navigateToAddressList = React.useCallback(() => {
    void navigate(
      {
        pathname: "/addresses",
        search: preservedSearch,
        hash: "#addresses-list",
      },
      { replace: true }
    );
  }, [navigate, preservedSearch]);

  const handleConfirmDelete = async () => {
    if (!pendingDeleteAddress) {
      return;
    }

    const deleteAddressToast = toast.promise(
      deleteMutation.mutateAsync(pendingDeleteAddress.id),
      {
        loading: "Deleting address...",
        success: "Address deleted.",
        error: error => toErrorMessage(error, "Unable to delete address"),
      }
    );

    try {
      await deleteAddressToast.unwrap();
      if (editingAddressId === pendingDeleteAddress.id) {
        navigateToAddressList();
      }
      setPendingDeleteAddress(null);
    } catch {
      // Error is already shown in toast.
    }
  };

  const handleEditAddress = React.useCallback(
    (address: EmailAddress) => {
      void navigate({
        pathname: `/addresses/edit/${encodeURIComponent(address.id)}`,
        search: preservedSearch,
        hash: "#addresses-list",
      });
    },
    [navigate, preservedSearch]
  );

  const handleEditSheetOpenChange = React.useCallback(
    (isOpen: boolean) => {
      if (isOpen) {
        return;
      }
      navigateToAddressList();
    },
    [navigateToAddressList]
  );

  const handleDeleteAddress = React.useCallback((address: EmailAddress) => {
    setPendingDeleteAddress(address);
  }, []);
  const isTableLoading = addressesQuery.isLoading;
  const totalItems = addressesQuery.data?.totalItems ?? 0;
  const addressLimit =
    addressesQuery.data?.addressLimit ?? ADDRESS_LIMIT_FALLBACK;
  const totalPages = Math.max(1, addressesQuery.data?.totalPages ?? 1);
  const currentPage = Math.min(addressesQuery.data?.page ?? page, totalPages);
  const isPageOutOfRange = addressesQuery.isSuccess && page > totalPages;
  const paginationPages = Array.from(
    { length: totalPages },
    (_, index) => index + 1
  );
  const isTotalLoading = !addressesQuery.data && addressesQuery.isLoading;
  const isFetching = addressesQuery.isFetching;
  const isPaginationDisabled = isTableLoading || isFetching || isPageOutOfRange;
  const isPageTransitioning = isFetching && !isTableLoading;
  const showFilteredEmptyState =
    addressesQuery.isSuccess &&
    !isPageOutOfRange &&
    totalItems === 0 &&
    Boolean(addressSearchValue);
  const showEmptyState =
    addressesQuery.isSuccess &&
    !isPageOutOfRange &&
    totalItems === 0 &&
    !addressSearchValue;
  const clampedPageSearch = React.useMemo(() => {
    const searchParams = new URLSearchParams(location.search);

    if (totalPages > 1) {
      searchParams.set("page", String(totalPages));
    } else {
      searchParams.delete("page");
    }

    const nextSearch = searchParams.toString();
    return nextSearch ? `?${nextSearch}` : "";
  }, [location.search, totalPages]);

  if (isPageOutOfRange) {
    return (
      <Navigate
        replace
        to={{
          pathname: location.pathname,
          search: clampedPageSearch,
          hash: "#addresses-list",
        }}
      />
    );
  }

  return (
    <>
      <div className="flex flex-col gap-4">
        <div className="relative w-full sm:w-72">
          <SearchIcon
            ref={searchIconRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
            size={14}
          />
          <Input
            aria-label="Search addresses"
            value={searchInputValue}
            onBlur={() => {
              searchIconRef.current?.stopAnimation();
            }}
            onChange={event => {
              setSearchInputDraft({
                sourceValue: addressSearchValue,
                value: event.target.value,
              });
            }}
            onFocus={() => {
              searchIconRef.current?.startAnimation();
            }}
            className={cn(
              "w-full pl-8",
              searchInputValue && "pr-8",
              searchInputValue &&
                "border-primary/50 bg-muted/40 ring-1 ring-primary/25"
            )}
            placeholder="Search by address..."
          />
          {searchInputValue ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
              aria-label="Clear address filter"
              onClick={() => {
                setSearchInputDraft({
                  sourceValue: addressSearchValue,
                  value: "",
                });
                void Promise.all([
                  setAddressSearchValue(""),
                  setPageParam("1"),
                ]);
              }}
              onMouseEnter={() => {
                clearFilterIconRef.current?.startAnimation();
              }}
              onMouseLeave={() => {
                clearFilterIconRef.current?.stopAnimation();
              }}
            >
              <XIcon ref={clearFilterIconRef} aria-hidden="true" size={14} />
            </Button>
          ) : null}
        </div>

        {showEmptyState ? (
          <p className="text-sm text-muted-foreground">
            No addresses created yet.
          </p>
        ) : (
          <TooltipProvider delay={120}>
            <div
              className={cn(
                "overflow-hidden rounded-lg border border-border/70 transition-opacity",
                isPageTransitioning && "opacity-75"
              )}
            >
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isTableLoading}
                        onClick={() => handleSort("address")}
                        className="-ml-2"
                      >
                        Address {sortLabel("address")}
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isTableLoading}
                        onClick={() => handleSort("createdAt")}
                        className="-ml-2"
                      >
                        Created {sortLabel("createdAt")}
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isTableLoading}
                        onClick={() => handleSort("lastReceivedAt")}
                        className="-ml-2"
                      >
                        Last Received {sortLabel("lastReceivedAt")}
                      </Button>
                    </TableHead>
                    <TableHead>
                      <span className="inline-flex h-8 items-center text-xs font-medium">
                        Allowed Senders
                      </span>
                    </TableHead>
                    <TableHead>
                      <span className="inline-flex h-8 items-center text-xs font-medium">
                        Integrations
                      </span>
                    </TableHead>
                    <TableHead className="text-right">
                      <span className="inline-flex h-8 items-center text-xs font-medium pr-1.5">
                        Actions
                      </span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isTableLoading ? (
                    Array.from({ length: LOADING_SKELETON_ROW_COUNT }).map(
                      (_, index) => (
                        <TableRow key={`address-table-skeleton-row-${index}`}>
                          <TableCell className="max-w-38 truncate font-medium">
                            <div className="flex items-center gap-1">
                              <span className="inline-flex size-6 shrink-0 items-center justify-center text-muted-foreground">
                                <HugeiconsIcon
                                  icon={Copy01Icon}
                                  strokeWidth={2}
                                  className="size-3.5"
                                />
                              </span>
                              <Skeleton className="h-4 w-36 rounded-sm" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-28 rounded-sm" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-32 rounded-sm" />
                          </TableCell>
                          <TableCell className="max-w-72">
                            <AllowedSendersBadgeSkeleton />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-5 w-24 rounded-sm" />
                          </TableCell>
                          <TableCell className="space-x-2 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled
                              className="cursor-not-allowed"
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled
                              className="cursor-not-allowed"
                            >
                              Delete
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    )
                  ) : addressesQuery.isError ? (
                    <TableRow>
                      <TableCell
                        className="h-20 text-center text-destructive"
                        colSpan={6}
                      >
                        {addressesQuery.error.message}
                      </TableCell>
                    </TableRow>
                  ) : addresses.length > 0 ? (
                    addresses.map(address => (
                      <AddressTableRow
                        key={address.id}
                        address={address}
                        timeZone={effectiveTimeZone}
                        canManageIntegrations={canManageIntegrations}
                        isDeletePending={deleteMutation.isPending}
                        onEdit={handleEditAddress}
                        onDelete={handleDeleteAddress}
                      />
                    ))
                  ) : showFilteredEmptyState ? (
                    <TableRow>
                      <TableCell
                        className="h-20 text-center text-muted-foreground"
                        colSpan={6}
                      >
                        <div className="flex flex-col items-center gap-2">
                          <p>
                            No addresses match{" "}
                            <span className="font-medium text-foreground">
                              &quot;{addressSearchValue}&quot;
                            </span>
                            .
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="cursor-pointer"
                            onClick={() => {
                              setSearchInputDraft({
                                sourceValue: addressSearchValue,
                                value: "",
                              });
                              void Promise.all([
                                setAddressSearchValue(""),
                                setPageParam("1"),
                              ]);
                            }}
                          >
                            Clear filter
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    <TableRow>
                      <TableCell
                        className="h-20 text-center text-muted-foreground"
                        colSpan={6}
                      >
                        No addresses available on this page.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </TooltipProvider>
        )}

        <div className="grid gap-2 pt-1 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <p
            aria-live="polite"
            className={cn(
              "text-center text-xs sm:text-left",
              addressesQuery.error
                ? "text-destructive"
                : "text-muted-foreground"
            )}
          >
            {addressesQuery.error
              ? addressesQuery.error.message
              : isTableLoading
                ? "Loading addresses..."
                : isPageTransitioning
                  ? `Updating page ${currentPage}...`
                  : `Showing ${addresses.length} of ${totalItems}`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              aria-label="Go to previous page"
              type="button"
              variant="outline"
              className="cursor-pointer"
              size="icon-sm"
              disabled={
                !currentPage || currentPage <= 1 || isPaginationDisabled
              }
              onMouseEnter={() => {
                previousPageIconRef.current?.startAnimation();
              }}
              onMouseLeave={() => {
                previousPageIconRef.current?.stopAnimation();
              }}
              onClick={() => {
                void setPageParam(String(Math.max(1, currentPage - 1)));
              }}
            >
              <ChevronLeftIcon
                ref={previousPageIconRef}
                size={16}
                aria-hidden="true"
              />
              <span className="sr-only">Previous</span>
            </Button>
            {paginationPages.map(paginationPage => (
              <Button
                key={`addresses-page-${paginationPage}`}
                aria-current={
                  paginationPage === currentPage ? "page" : undefined
                }
                className="min-w-7 cursor-pointer px-2"
                disabled={
                  isPaginationDisabled || paginationPage === currentPage
                }
                onClick={() => {
                  void setPageParam(String(paginationPage));
                }}
                size="sm"
                type="button"
                variant={
                  paginationPage === currentPage ? "secondary" : "outline"
                }
              >
                {paginationPage}
              </Button>
            ))}
            <Button
              aria-label="Go to next page"
              type="button"
              variant="outline"
              className="cursor-pointer"
              size="icon-sm"
              disabled={currentPage >= totalPages || isPaginationDisabled}
              onMouseEnter={() => {
                nextPageIconRef.current?.startAnimation();
              }}
              onMouseLeave={() => {
                nextPageIconRef.current?.stopAnimation();
              }}
              onClick={() => {
                void setPageParam(
                  String(Math.min(totalPages, currentPage + 1))
                );
              }}
            >
              <ChevronRightIcon
                ref={nextPageIconRef}
                size={16}
                aria-hidden="true"
              />
              <span className="sr-only">Next</span>
            </Button>
            {isPageTransitioning ? <UpdatingIndicator /> : null}
          </div>
          <div className="flex justify-center sm:justify-end">
            {isTotalLoading ? (
              <Skeleton className="h-5 w-14 rounded-md" />
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Total</span>
                <Badge variant="secondary" className="font-mono text-xs">
                  {totalItems}/{addressLimit}
                </Badge>
              </div>
            )}
          </div>
        </div>
      </div>

      <AlertDialog
        open={Boolean(pendingDeleteAddress)}
        onOpenChange={isOpen => {
          if (deleteMutation.isPending) {
            return;
          }
          if (!isOpen) {
            setPendingDeleteAddress(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete email address?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDeleteAddress ? (
                <>
                  This will permanently delete{" "}
                  <b className="break-all">{pendingDeleteAddress.address}</b>,
                  all received mails, and all attachments.
                </>
              ) : (
                "This action cannot be undone."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="[&_button]:cursor-pointer">
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={event => {
                event.preventDefault();
                void handleConfirmDelete();
              }}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete address"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EditAddressSheet
        address={editingAddress}
        domains={domains}
        forcedLocalPartPrefix={forcedLocalPartPrefix}
        maxReceivedEmailsPerAddress={maxReceivedEmailsPerAddress}
        canManageIntegrations={canManageIntegrations}
        integrations={integrations}
        errorMessage={editSheetErrorMessage}
        isLoading={isEditSheetLoading}
        isNotFound={isNotFoundError(editingAddressQuery.error)}
        open={isEditSheetOpen}
        onOpenChange={handleEditSheetOpenChange}
      />
    </>
  );
};

export const AddressList = ({
  domains,
  forcedLocalPartPrefix = null,
  maxReceivedEmailsPerAddress,
  canManageIntegrations = false,
  integrations = [],
}: AddressListProps) => (
  <NuqsAdapter>
    <AddressListContent
      domains={domains}
      forcedLocalPartPrefix={forcedLocalPartPrefix}
      maxReceivedEmailsPerAddress={maxReceivedEmailsPerAddress}
      canManageIntegrations={canManageIntegrations}
      integrations={integrations}
    />
  </NuqsAdapter>
);
