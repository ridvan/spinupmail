import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { listAdminOrganizations } from "@/lib/api";
import type { AdminOrganizationsResponse } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import {
  AdminTableShell,
  PAGE_SIZE,
  PaginationFooter,
} from "@/features/admin/components/admin-table";
import { formatDate, formatNumber } from "@/features/admin/lib/format";
import { OrganizationDetailSheet } from "@/features/admin/components/admin-detail-sheets";

export const AdminOrganizationsPanel = () => {
  const [page, setPage] = React.useState(1);
  const [selectedOrganizationId, setSelectedOrganizationId] = React.useState<
    string | null
  >(null);
  const organizationsQuery = useQuery<AdminOrganizationsResponse>({
    queryKey: queryKeys.adminOrganizations(page, PAGE_SIZE),
    queryFn: ({ signal }) =>
      listAdminOrganizations({ page, pageSize: PAGE_SIZE, signal }),
    staleTime: 30_000,
  });
  const organizations = organizationsQuery.data?.items ?? [];

  return (
    <div className="flex flex-col gap-4">
      <AdminTableShell
        loading={organizationsQuery.isLoading}
        columns={[
          "Organization",
          "Members",
          "Addresses",
          "Received",
          "Integrations",
          "Last mail",
          "Actions",
        ]}
      >
        {organizations.map(org => (
          <TableRow key={org.id}>
            <TableCell>
              <div className="flex min-w-56 flex-col">
                <span className="font-medium">{org.name}</span>
                <span className="text-xs text-muted-foreground">
                  {org.slug}
                </span>
              </div>
            </TableCell>
            <TableCell>{formatNumber(org.memberCount)}</TableCell>
            <TableCell>{formatNumber(org.addressCount)}</TableCell>
            <TableCell>{formatNumber(org.receivedEmailCount)}</TableCell>
            <TableCell>
              {formatNumber(org.activeIntegrationCount)} /{" "}
              {formatNumber(org.integrationCount)}
            </TableCell>
            <TableCell>{formatDate(org.lastReceivedAt)}</TableCell>
            <TableCell>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedOrganizationId(org.id)}
              >
                <Eye data-icon="inline-start" />
                Details
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </AdminTableShell>
      <PaginationFooter
        page={page}
        totalPages={organizationsQuery.data?.totalPages ?? 0}
        onPrevious={() => setPage(value => Math.max(1, value - 1))}
        onNext={() => setPage(value => value + 1)}
      />
      <OrganizationDetailSheet
        organizationId={selectedOrganizationId}
        onOpenChange={open => {
          if (!open) {
            setSelectedOrganizationId(null);
          }
        }}
      />
    </div>
  );
};
