import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import type { AdminOperationalEventType } from "@spinupmail/contracts";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  OperationalEventSheet,
  SeverityBadge,
} from "@/features/admin/components/admin-detail-sheets";

const ANOMALY_SEVERITIES = ["all", "info", "warning", "error"] as const;

const ANOMALY_TYPES = [
  "all",
  "admin_user_action",
  "admin_session_action",
  "admin_impersonation_started",
  "inbound_rejected",
  "inbound_duplicate",
  "inbound_limit_reached",
  "inbound_abuse_block",
  "inbound_parse_failed",
  "inbound_storage_failed",
  "integration_dispatch_failed",
  "system_error",
] as const satisfies ReadonlyArray<AdminOperationalEventType | "all">;

export const AdminAnomaliesPanel = () => {
  const [page, setPage] = React.useState(1);
  const [selectedEvent, setSelectedEvent] = React.useState<
    AdminOperationalEventsResponse["items"][number] | null
  >(null);
  const [severity, setSeverity] =
    React.useState<(typeof ANOMALY_SEVERITIES)[number]>("all");
  const [type, setType] = React.useState<(typeof ANOMALY_TYPES)[number]>("all");
  const [organizationId, setOrganizationId] = React.useState("");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const anomaliesQuery = useQuery<AdminOperationalEventsResponse>({
    queryKey: queryKeys.adminAnomalies({
      page,
      pageSize: PAGE_SIZE,
      severity,
      type,
      organizationId,
      from: fromDate,
      to: toDate,
    }),
    queryFn: ({ signal }) =>
      listAdminAnomalies({
        page,
        pageSize: PAGE_SIZE,
        severity: severity === "all" ? undefined : severity,
        type: type === "all" ? undefined : type,
        organizationId: organizationId.trim() || undefined,
        from: fromDate ? `${fromDate}T00:00:00` : undefined,
        to: toDate ? `${toDate}T23:59:59.999` : undefined,
        signal,
      }),
    staleTime: 30_000,
  });
  const anomalies = anomaliesQuery.data?.items ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Organization ID"
          className="h-8 w-52"
          placeholder="Organization ID"
          value={organizationId}
          onChange={event => {
            setPage(1);
            setOrganizationId(event.target.value);
          }}
        />
        <Select
          value={severity}
          onValueChange={value => {
            setPage(1);
            setSeverity(value as typeof severity);
          }}
        >
          <SelectTrigger size="sm" aria-label="Severity">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {ANOMALY_SEVERITIES.map(item => (
                <SelectItem key={item} value={item}>
                  {item === "all" ? "All severities" : item}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select
          value={type}
          onValueChange={value => {
            setPage(1);
            setType(value as typeof type);
          }}
        >
          <SelectTrigger size="sm" aria-label="Type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {ANOMALY_TYPES.map(item => (
                <SelectItem key={item} value={item}>
                  {item === "all" ? "All types" : item.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Input
          aria-label="From date"
          className="h-8 w-36"
          type="date"
          value={fromDate}
          onChange={event => {
            setPage(1);
            setFromDate(event.target.value);
          }}
        />
        <Input
          aria-label="To date"
          className="h-8 w-36"
          type="date"
          value={toDate}
          onChange={event => {
            setPage(1);
            setToDate(event.target.value);
          }}
        />
      </div>

      <AdminTableShell
        loading={anomaliesQuery.isLoading}
        columns={["Event", "Severity", "Organization", "Created", "Actions"]}
      >
        {anomalies.map(event => (
          <TableRow key={event.id}>
            <TableCell>
              <div className="flex min-w-72 flex-col">
                <span className="font-medium">{event.message}</span>
                <span className="text-xs text-muted-foreground">
                  {event.type.replaceAll("_", " ")}
                </span>
              </div>
            </TableCell>
            <TableCell>
              <SeverityBadge severity={event.severity} />
            </TableCell>
            <TableCell>
              {event.organizationName ?? event.organizationId ?? "System"}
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
        totalPages={anomaliesQuery.data?.totalPages ?? 0}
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
