import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { listAdminApiKeys } from "@/lib/api";
import type { AdminApiKeysResponse } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import {
  AdminTableShell,
  PAGE_SIZE,
  PaginationFooter,
} from "@/features/admin/components/admin-table";
import { formatDate, formatNumber } from "@/features/admin/lib/format";

export const AdminApiKeysPanel = () => {
  const [page, setPage] = React.useState(1);
  const apiKeysQuery = useQuery<AdminApiKeysResponse>({
    queryKey: queryKeys.adminApiKeys(page, PAGE_SIZE),
    queryFn: ({ signal }) =>
      listAdminApiKeys({ page, pageSize: PAGE_SIZE, signal }),
    staleTime: 30_000,
  });
  const apiKeys = apiKeysQuery.data?.items ?? [];

  return (
    <div className="flex flex-col gap-4">
      <AdminTableShell
        loading={apiKeysQuery.isLoading}
        columns={["Key", "Owner", "Status", "Requests", "Last used", "Expires"]}
      >
        {apiKeys.map(key => (
          <TableRow key={key.id}>
            <TableCell>
              <div className="flex min-w-48 flex-col">
                <span className="font-medium">{key.name ?? "Unnamed key"}</span>
                <span className="text-xs text-muted-foreground">
                  {key.prefix ?? ""}
                  {key.start ?? key.id}
                </span>
              </div>
            </TableCell>
            <TableCell>
              <div className="flex flex-col">
                <span>{key.ownerLabel ?? key.referenceId}</span>
                <span className="text-xs text-muted-foreground">
                  {key.ownerType}
                </span>
              </div>
            </TableCell>
            <TableCell>
              <Badge variant={key.enabled === false ? "secondary" : "default"}>
                {key.enabled === false ? "Disabled" : "Enabled"}
              </Badge>
            </TableCell>
            <TableCell>{formatNumber(key.requestCount)}</TableCell>
            <TableCell>{formatDate(key.lastRequest)}</TableCell>
            <TableCell>{formatDate(key.expiresAt)}</TableCell>
          </TableRow>
        ))}
      </AdminTableShell>
      <PaginationFooter
        page={page}
        totalPages={apiKeysQuery.data?.totalPages ?? 0}
        onPrevious={() => setPage(value => Math.max(1, value - 1))}
        onNext={() => setPage(value => value + 1)}
      />
    </div>
  );
};
