import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableCell, TableRow } from "@/components/ui/table";
import { listAdminAnomalies } from "@/lib/api";
import type { AdminOperationalEventsResponse } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import {
  AdminTableShell,
  PAGE_SIZE,
  PaginationFooter,
} from "@/features/admin/components/admin-table";
import { formatDate } from "@/features/admin/lib/format";
import { OperationalEventSheet } from "@/features/admin/components/admin-detail-sheets";

export const AdminAuditPanel = () => {
  const [page, setPage] = useState(1);
  const [type, setType] = useState<
    "admin_user_action" | "admin_session_action" | "admin_impersonation_started"
  >("admin_user_action");
  const severity = "info" as const;
  const [selectedEvent, setSelectedEvent] = useState<
    AdminOperationalEventsResponse["items"][number] | null
  >(null);
  const auditQuery = useQuery<AdminOperationalEventsResponse>({
    queryKey: queryKeys.adminAnomalies({
      page,
      pageSize: PAGE_SIZE,
      severity,
      type,
      organizationId: "",
      from: "",
      to: "",
    }),
    queryFn: ({ signal }) =>
      listAdminAnomalies({
        page,
        pageSize: PAGE_SIZE,
        severity,
        type,
        signal,
      }),
    staleTime: 15_000,
  });
  const events = auditQuery.data?.items ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Select
        value={type}
        onValueChange={value => {
          if (value) {
            setPage(1);
            setType(value);
          }
        }}
      >
        <SelectTrigger size="sm" className="w-64" aria-label="Audit type">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="admin_user_action">User actions</SelectItem>
            <SelectItem value="admin_session_action">
              Session actions
            </SelectItem>
            <SelectItem value="admin_impersonation_started">
              Impersonation
            </SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      <AdminTableShell
        loading={auditQuery.isLoading}
        columns={["Event", "Actor", "Target", "Created", "Actions"]}
      >
        {events.map(event => (
          <TableRow key={event.id}>
            <TableCell>{event.message}</TableCell>
            <TableCell>
              {typeof event.metadata?.actorEmail === "string"
                ? event.metadata.actorEmail
                : "Unknown"}
            </TableCell>
            <TableCell>
              {typeof event.metadata?.targetId === "string"
                ? event.metadata.targetId
                : "None"}
            </TableCell>
            <TableCell>{formatDate(event.createdAt)}</TableCell>
            <TableCell>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedEvent(event)}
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
        totalPages={auditQuery.data?.totalPages ?? 0}
        onPrevious={() => setPage(value => Math.max(1, value - 1))}
        onNext={() => setPage(value => value + 1)}
      />
      <OperationalEventSheet
        event={selectedEvent}
        onOpenChange={open => {
          if (!open) {
            setSelectedEvent(null);
          }
        }}
      />
    </div>
  );
};
