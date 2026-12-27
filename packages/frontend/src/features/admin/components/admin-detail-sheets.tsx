import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { getAdminOrganizationDetail, getAdminUserDetail } from "@/lib/api";
import type {
  AdminOperationalEventsResponse,
  AdminOrganizationDetailResponse,
  AdminUserDetailResponse,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import { formatDate, formatNumber } from "@/features/admin/lib/format";

export const SeverityBadge = ({ severity }: { severity: string }) => {
  if (severity === "error") {
    return <Badge variant="destructive">Error</Badge>;
  }
  if (severity === "warning") {
    return <Badge variant="secondary">Warning</Badge>;
  }
  return <Badge variant="outline">Info</Badge>;
};

const DetailRow = ({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) => (
  <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
    <span className="text-muted-foreground">{label}</span>
    <span className="max-w-2xs text-right font-medium wrap-break-word">
      {value}
    </span>
  </div>
);

const JsonBlock = ({ value }: { value: unknown }) => (
  <pre className="max-h-64 overflow-auto rounded-md bg-muted/60 p-3 text-xs">
    {JSON.stringify(value ?? {}, null, 2)}
  </pre>
);

export const UserDetailSheet = ({
  userId,
  onOpenChange,
}: {
  userId: string | null;
  onOpenChange: (open: boolean) => void;
}) => {
  const detailQuery = useQuery<AdminUserDetailResponse>({
    queryKey: queryKeys.adminUserDetail(userId),
    queryFn: ({ signal }) => getAdminUserDetail(userId ?? "", { signal }),
    enabled: Boolean(userId),
    staleTime: 15_000,
  });
  const detail = detailQuery.data;

  return (
    <Sheet open={Boolean(userId)} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{detail?.user.email ?? "User detail"}</SheetTitle>
          <SheetDescription>
            Account, sessions, organizations, API keys, and recent audit events.
          </SheetDescription>
        </SheetHeader>
        {detailQuery.isLoading ? (
          <div className="flex flex-col gap-3 px-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : detail ? (
          <div className="flex flex-col gap-5 px-4 pb-6">
            <section>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Account
              </p>
              <DetailRow label="Name" value={detail.user.name ?? "Unnamed"} />
              <DetailRow label="Role" value={detail.user.role ?? "user"} />
              <DetailRow
                label="Email verified"
                value={detail.user.emailVerified ? "Yes" : "No"}
              />
              <DetailRow
                label="Two-factor"
                value={detail.user.twoFactorEnabled ? "Enabled" : "Disabled"}
              />
              <DetailRow
                label="Status"
                value={detail.user.banned ? "Banned" : "Active"}
              />
              <DetailRow
                label="Created"
                value={formatDate(detail.user.createdAt)}
              />
            </section>

            <section>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Organizations
              </p>
              {detail.memberships.length > 0 ? (
                detail.memberships.map(membership => (
                  <DetailRow
                    key={membership.organizationId}
                    label={membership.organizationName ?? "Organization"}
                    value={membership.role}
                  />
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No memberships.</p>
              )}
            </section>

            <section>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                API Keys
              </p>
              {detail.apiKeys.length > 0 ? (
                detail.apiKeys.map(key => (
                  <DetailRow
                    key={key.id}
                    label={key.name ?? key.start ?? key.id}
                    value={key.enabled === false ? "Disabled" : "Enabled"}
                  />
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No API keys.</p>
              )}
            </section>

            <section>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Recent Audit
              </p>
              {detail.recentEvents.length > 0 ? (
                detail.recentEvents.map(event => (
                  <DetailRow
                    key={event.id}
                    label={formatDate(event.createdAt)}
                    value={event.message}
                  />
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  No recent audit events.
                </p>
              )}
            </section>
          </div>
        ) : (
          <p className="px-4 text-sm text-muted-foreground">User not found.</p>
        )}
      </SheetContent>
    </Sheet>
  );
};

export const OrganizationDetailSheet = ({
  organizationId,
  onOpenChange,
}: {
  organizationId: string | null;
  onOpenChange: (open: boolean) => void;
}) => {
  const detailQuery = useQuery<AdminOrganizationDetailResponse>({
    queryKey: queryKeys.adminOrganizationDetail(organizationId),
    queryFn: ({ signal }) =>
      getAdminOrganizationDetail(organizationId ?? "", { signal }),
    enabled: Boolean(organizationId),
    staleTime: 15_000,
  });
  const detail = detailQuery.data;

  return (
    <Sheet open={Boolean(organizationId)} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>
            {detail?.organization.name ?? "Organization detail"}
          </SheetTitle>
          <SheetDescription>
            Members, invitations, integrations, API keys, and recent events.
          </SheetDescription>
        </SheetHeader>
        {detailQuery.isLoading ? (
          <div className="flex flex-col gap-3 px-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : detail ? (
          <div className="flex flex-col gap-5 px-4 pb-6">
            <section>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Usage
              </p>
              <DetailRow label="Slug" value={detail.organization.slug} />
              <DetailRow
                label="Members"
                value={formatNumber(detail.organization.memberCount)}
              />
              <DetailRow
                label="Addresses"
                value={formatNumber(detail.organization.addressCount)}
              />
              <DetailRow
                label="Received"
                value={formatNumber(detail.organization.receivedEmailCount)}
              />
              <DetailRow
                label="Last mail"
                value={formatDate(detail.organization.lastReceivedAt)}
              />
            </section>

            <section>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Members
              </p>
              {detail.members.map(member => (
                <DetailRow
                  key={member.id}
                  label={member.email ?? member.userId}
                  value={member.role}
                />
              ))}
            </section>

            <section>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Invitations
              </p>
              {detail.invitations.length > 0 ? (
                detail.invitations.map(invitation => (
                  <DetailRow
                    key={invitation.id}
                    label={invitation.email}
                    value={invitation.status}
                  />
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No invitations.</p>
              )}
            </section>

            <section>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Integrations
              </p>
              {detail.integrations.length > 0 ? (
                detail.integrations.map(integration => (
                  <DetailRow
                    key={integration.id}
                    label={integration.name}
                    value={`${integration.provider} / ${integration.status}`}
                  />
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  No integrations.
                </p>
              )}
            </section>
          </div>
        ) : (
          <p className="px-4 text-sm text-muted-foreground">
            Organization not found.
          </p>
        )}
      </SheetContent>
    </Sheet>
  );
};

export const OperationalEventSheet = ({
  event,
  onOpenChange,
}: {
  event: AdminOperationalEventsResponse["items"][number] | null;
  onOpenChange: (open: boolean) => void;
}) => (
  <Sheet open={Boolean(event)} onOpenChange={onOpenChange}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
      <SheetHeader>
        <SheetTitle>{event?.message ?? "Event detail"}</SheetTitle>
        <SheetDescription>{event?.type.replaceAll("_", " ")}</SheetDescription>
      </SheetHeader>
      {event ? (
        <div className="flex flex-col gap-4 px-4 pb-6">
          <DetailRow
            label="Severity"
            value={<SeverityBadge severity={event.severity} />}
          />
          <DetailRow label="Created" value={formatDate(event.createdAt)} />
          <DetailRow
            label="Organization"
            value={event.organizationName ?? event.organizationId ?? "System"}
          />
          <DetailRow label="Address ID" value={event.addressId ?? "None"} />
          <DetailRow label="Email ID" value={event.emailId ?? "None"} />
          <DetailRow
            label="Integration ID"
            value={event.integrationId ?? "None"}
          />
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              Metadata
            </p>
            <JsonBlock value={event.metadata} />
          </div>
        </div>
      ) : null}
    </SheetContent>
  </Sheet>
);
