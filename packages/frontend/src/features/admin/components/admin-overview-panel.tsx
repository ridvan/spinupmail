import * as React from "react";
import NumberFlow from "@number-flow/react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, XAxis } from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Mail,
  Mailbox,
  PlugZap,
  RefreshCcw,
  Users,
} from "lucide-react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ChartAnalysisIcon } from "@/lib/hugeicons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { ChartConfig } from "@/components/ui/chart";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useTimezone } from "@/features/timezone/hooks/use-timezone";
import { formatDashboardDayLabel } from "@/features/timezone/lib/date-format";
import { getAdminActivity, getAdminOverview } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import {
  formatNumber,
  formatSignedNumber,
  getTrendDetail,
} from "@/features/admin/lib/format";

const chartConfig = {
  generatedAddresses: {
    label: "Addresses",
    color: "var(--chart-1)",
  },
  receivedEmails: {
    label: "Emails",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig;

const CompactMetric = ({
  icon: Icon,
  label,
  value,
  detail,
  loading,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  loading?: boolean;
}) => (
  <div className="flex min-w-0 items-start gap-3">
    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
    <div className="min-w-0">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      {loading ? (
        <div className="mt-1 flex flex-col gap-1.5">
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-3 w-28" />
        </div>
      ) : (
        <div className="mt-1">
          <div className="text-xl font-semibold tabular-nums">{value}</div>
          {detail ? (
            <div className="mt-0.5 truncate text-xs text-muted-foreground">
              {detail}
            </div>
          ) : null}
        </div>
      )}
    </div>
  </div>
);

const InsightRow = ({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
}) => (
  <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
    <div className="flex min-w-0 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <div className="truncate font-medium">{label}</div>
        {detail ? (
          <div className="truncate text-xs text-muted-foreground">{detail}</div>
        ) : null}
      </div>
    </div>
    <div className="shrink-0 font-semibold tabular-nums">{value}</div>
  </div>
);

export const AdminOverviewPanel = () => {
  const { effectiveTimeZone } = useTimezone();
  const overviewQuery = useQuery({
    queryKey: queryKeys.adminOverview,
    queryFn: ({ signal }) => getAdminOverview({ signal }),
    staleTime: 30_000,
  });
  const activityQuery = useQuery({
    queryKey: queryKeys.adminActivity(effectiveTimeZone),
    queryFn: ({ signal }) =>
      getAdminActivity({ days: 14, timezone: effectiveTimeZone, signal }),
    staleTime: 30_000,
  });
  const overview = overviewQuery.data;
  const daily = activityQuery.data?.daily ?? [];
  const isLoading = overviewQuery.isLoading;
  const overviewUnavailable =
    overviewQuery.isError || (!isLoading && !overview);
  const generatedDelta = overview
    ? overview.generatedAddresses.current - overview.generatedAddresses.previous
    : null;
  const integrationQueueCount = overview
    ? overview.integrations.retryScheduled + overview.integrations.failed
    : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="w-full rounded-lg border border-border/70 p-4">
        <div className="grid gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            {isLoading ? (
              <>
                <Skeleton className="h-10 w-36" />
                <div className="grid grid-cols-2 gap-3">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              </>
            ) : overviewUnavailable || !overview ? (
              <>
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="size-4 text-muted-foreground" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-muted-foreground">
                      Platform status
                    </div>
                    <div className="text-lg font-semibold">Unknown</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <InsightRow
                    icon={AlertTriangle}
                    label="Anomalies"
                    value="Unknown"
                  />
                  <InsightRow icon={RefreshCcw} label="Queue" value="Unknown" />
                </div>
              </>
            ) : (
              <>
                <div className="flex min-w-0 items-center gap-2">
                  {overview.system.status === "healthy" ? (
                    <CheckCircle2 className="size-4 text-muted-foreground" />
                  ) : (
                    <AlertTriangle className="size-4 text-muted-foreground" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-muted-foreground">
                      Platform status
                    </div>
                    <div className="text-lg font-semibold capitalize">
                      {overview.system.status}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <InsightRow
                    icon={AlertTriangle}
                    label="Anomalies"
                    value={formatNumber(overview.anomalies.last24h)}
                  />
                  <InsightRow
                    icon={RefreshCcw}
                    label="Queue"
                    value={formatNumber(integrationQueueCount ?? 0)}
                  />
                </div>
              </>
            )}
          </div>

          <div
            className="grid gap-x-5 gap-y-4 border-t border-border/70 pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0 sm:grid-cols-2 xl:grid-cols-5"
            aria-label="Admin overview metrics"
          >
            <CompactMetric
              icon={Mailbox}
              label="Addresses"
              loading={isLoading}
              value={
                overview ? (
                  <NumberFlow value={overview.generatedAddresses.current} />
                ) : (
                  "Unknown"
                )
              }
              detail={
                generatedDelta === null
                  ? "Unavailable"
                  : `${formatSignedNumber(generatedDelta)} in 30d`
              }
            />
            <CompactMetric
              icon={Mail}
              label="Emails"
              loading={isLoading}
              value={
                overview ? (
                  <NumberFlow value={overview.receivedEmails.current} />
                ) : (
                  "Unknown"
                )
              }
              detail={
                overview
                  ? getTrendDetail(
                      overview.receivedEmails.current,
                      overview.receivedEmails.previous
                    )
                  : "Unavailable"
              }
            />
            <CompactMetric
              icon={Users}
              label="Users"
              loading={isLoading}
              value={
                overview ? <NumberFlow value={overview.users} /> : "Unknown"
              }
              detail={
                overview
                  ? `${formatNumber(overview.activeUsers24h)} active in 24h`
                  : "Unavailable"
              }
            />
            <CompactMetric
              icon={PlugZap}
              label="Active integrations"
              loading={isLoading}
              value={
                overview ? (
                  <NumberFlow value={overview.integrations.active} />
                ) : (
                  "Unknown"
                )
              }
            />
            <CompactMetric
              icon={Database}
              label="Organizations"
              loading={isLoading}
              value={
                overview ? (
                  <NumberFlow value={overview.organizations} />
                ) : (
                  "Unknown"
                )
              }
            />
          </div>
        </div>

        <Separator className="my-4" />

        <Card className="min-w-0 rounded-none bg-transparent py-0 ring-0">
          <CardHeader className="flex-row items-start justify-between px-0 pb-2 pt-0">
            <div>
              <CardTitle className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <HugeiconsIcon
                  icon={ChartAnalysisIcon}
                  strokeWidth={2}
                  className="size-4"
                />
                Activity
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {activityQuery.isLoading ? (
              <div className="flex h-[120px] items-end gap-2 px-2">
                {Array.from({ length: 14 }).map((_, index) => (
                  <Skeleton
                    key={index}
                    className="w-full rounded-sm"
                    style={{ height: `${40 + ((index * 17) % 110)}px` }}
                  />
                ))}
              </div>
            ) : (
              <ChartContainer config={chartConfig} className="h-[135px] w-full">
                <BarChart data={daily} margin={{ top: 8, right: 12, left: 12 }}>
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={value => String(value).slice(-2)}
                    tick={{ fontSize: 10 }}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={formatDashboardDayLabel}
                      />
                    }
                  />
                  <Bar
                    dataKey="generatedAddresses"
                    fill="var(--color-generatedAddresses)"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="receivedEmails"
                    fill="var(--color-receivedEmails)"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
};
