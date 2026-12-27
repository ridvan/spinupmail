import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Eye, KeyRound, RefreshCcw } from "lucide-react";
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
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { performAdminUserAction } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import {
  AdminTableShell,
  PAGE_SIZE,
  PaginationFooter,
  SkeletonRows,
} from "@/features/admin/components/admin-table";
import {
  getActionDescription,
  getActionTitle,
  getPrimaryPlatformRole,
  getRoleLabel,
  hasPlatformRole,
  isAdminUser,
  listAdminUsers,
  listAdminUserSessions,
  PLATFORM_ROLE_OPTIONS,
} from "@/features/admin/lib/admin-users";
import type {
  AdminUser,
  PendingUserAction,
} from "@/features/admin/lib/admin-users";
import { formatDate } from "@/features/admin/lib/format";
import { UserDetailSheet } from "@/features/admin/components/admin-detail-sheets";

export const AdminUsersPanel = () => {
  const queryClient = useQueryClient();
  const { user: currentUser, refreshSession } = useAuth();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [selectedUserId, setSelectedUserId] = React.useState<string | null>(
    null
  );
  const [selectedSessionUser, setSelectedSessionUser] =
    React.useState<AdminUser | null>(null);
  const [pendingAction, setPendingAction] =
    React.useState<PendingUserAction>(null);
  const [actionReason, setActionReason] = React.useState("");
  const usersQuery = useQuery({
    queryKey: queryKeys.adminUsers(page, PAGE_SIZE, search),
    queryFn: () => listAdminUsers({ page, pageSize: PAGE_SIZE, search }),
    staleTime: 30_000,
  });
  const sessionsQuery = useQuery({
    queryKey: queryKeys.adminUserSessions(selectedSessionUser?.id ?? null),
    queryFn: () => listAdminUserSessions(selectedSessionUser?.id ?? ""),
    enabled: Boolean(selectedSessionUser?.id),
    staleTime: 15_000,
  });
  const actionMutation = useMutation({
    mutationFn: async (action: NonNullable<PendingUserAction>) => {
      const reason = actionReason.trim() || undefined;
      if (action.type === "set-role") {
        await performAdminUserAction({
          action: "set-role",
          userId: action.user.id,
          role: action.role,
          ...(reason ? { reason } : null),
        });
        return;
      }
      if (action.type === "ban") {
        await performAdminUserAction({
          action: "ban",
          userId: action.user.id,
          reason: reason || "Administrative action",
        });
        return;
      }
      if (action.type === "unban") {
        await performAdminUserAction({
          action: "unban",
          userId: action.user.id,
          ...(reason ? { reason } : null),
        });
        return;
      }
      if (action.type === "impersonate") {
        await performAdminUserAction({
          action: "impersonate",
          userId: action.user.id,
          ...(reason ? { reason } : null),
        });
        return;
      }
      await performAdminUserAction({
        action: "revoke-sessions",
        userId: action.user.id,
        ...(reason ? { reason } : null),
      });
    },
    onSuccess: async (_data, action) => {
      const actedUserId = action.user.id;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["app", "admin", "users"] }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.adminUserSessions(actedUserId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.adminUserDetail(actedUserId),
        }),
      ]);
      setPendingAction(null);
      setActionReason("");
      if (action.type === "impersonate") {
        await refreshSession();
      }
    },
  });
  const revokeSessionMutation = useMutation({
    mutationFn: async ({
      sessionToken,
      userId,
    }: {
      sessionToken: string;
      userId: string;
    }) => {
      await performAdminUserAction({
        action: "revoke-session",
        userId,
        sessionToken,
      });
    },
    onSuccess: async (_data, action) => {
      const userId = action.userId;
      await queryClient.invalidateQueries({
        queryKey: queryKeys.adminUserSessions(userId),
      });
    },
  });
  const users = usersQuery.data?.users ?? [];
  const total = usersQuery.data?.total ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / PAGE_SIZE);
  const canImpersonate = hasPlatformRole(
    (currentUser as { role?: unknown } | null)?.role,
    "admin"
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input
          aria-label="Search users"
          className="max-w-sm"
          placeholder="Search email"
          value={search}
          onChange={event => {
            setPage(1);
            setSearch(event.target.value);
          }}
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => void usersQuery.refetch()}
          disabled={usersQuery.isFetching}
        >
          {usersQuery.isFetching ? (
            <Spinner aria-hidden="true" />
          ) : (
            <RefreshCcw data-icon="inline-start" />
          )}
          Refresh
        </Button>
      </div>

      <AdminTableShell
        loading={usersQuery.isLoading}
        columns={["User", "Role", "Status", "Created", "Actions"]}
      >
        {users.map(user => (
          <TableRow key={user.id}>
            <TableCell>
              <div className="flex min-w-56 flex-col">
                <span className="font-medium">{user.name || "Unnamed"}</span>
                <span className="text-xs text-muted-foreground">
                  {user.email}
                </span>
              </div>
            </TableCell>
            <TableCell>
              <Badge variant={isAdminUser(user) ? "default" : "outline"}>
                {getRoleLabel(user.role)}
              </Badge>
            </TableCell>
            <TableCell>
              {user.banned ? (
                <Badge variant="destructive">Banned</Badge>
              ) : (
                <Badge variant="secondary">Active</Badge>
              )}
            </TableCell>
            <TableCell>{formatDate(user.createdAt)}</TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                <Select
                  value={getPrimaryPlatformRole(user.role)}
                  onValueChange={role =>
                    setPendingAction({
                      type: "set-role",
                      user,
                      role: role as (typeof PLATFORM_ROLE_OPTIONS)[number],
                    })
                  }
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={`Role for ${user.email}`}
                  >
                    <KeyRound data-icon="inline-start" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {PLATFORM_ROLE_OPTIONS.map(role => (
                        <SelectItem key={role} value={role}>
                          {role}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setPendingAction({
                      type: user.banned ? "unban" : "ban",
                      user,
                    })
                  }
                >
                  <Ban data-icon="inline-start" />
                  {user.banned ? "Unban" : "Ban"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedSessionUser(user)}
                >
                  Sessions
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedUserId(user.id)}
                >
                  <Eye data-icon="inline-start" />
                  Details
                </Button>
                {canImpersonate ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPendingAction({
                        type: "impersonate",
                        user,
                      })
                    }
                  >
                    Impersonate
                  </Button>
                ) : null}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </AdminTableShell>

      <PaginationFooter
        page={page}
        totalPages={totalPages}
        onPrevious={() => setPage(value => Math.max(1, value - 1))}
        onNext={() => setPage(value => value + 1)}
      />

      <AlertDialog
        open={Boolean(pendingAction)}
        onOpenChange={open => {
          if (!open && !actionMutation.isPending) {
            setPendingAction(null);
            setActionReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{getActionTitle(pendingAction)}</AlertDialogTitle>
            <AlertDialogDescription>
              {getActionDescription(pendingAction)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionMutation.error ? (
            <p className="text-sm text-destructive">
              {actionMutation.error.message}
            </p>
          ) : null}
          {pendingAction ? (
            <Input
              aria-label="Admin action reason"
              placeholder={
                pendingAction.type === "ban" ||
                pendingAction.type === "impersonate"
                  ? "Reason"
                  : "Reason (optional)"
              }
              value={actionReason}
              onChange={event => setActionReason(event.target.value)}
            />
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={
                !pendingAction ||
                actionMutation.isPending ||
                ((pendingAction.type === "ban" ||
                  pendingAction.type === "impersonate") &&
                  !actionReason.trim())
              }
              onClick={event => {
                event.preventDefault();
                if (pendingAction) {
                  actionMutation.mutate(pendingAction);
                }
              }}
            >
              {actionMutation.isPending ? <Spinner aria-hidden="true" /> : null}
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(selectedSessionUser)}
        onOpenChange={open => {
          if (!open) {
            setSelectedSessionUser(null);
          }
        }}
      >
        <AlertDialogContent className="max-w-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Sessions</AlertDialogTitle>
            <AlertDialogDescription>
              {selectedSessionUser?.email ?? "Selected user"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-[420px] overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Created</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead>IP</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sessionsQuery.isLoading ? (
                  <SkeletonRows columns={4} />
                ) : (
                  (sessionsQuery.data ?? []).map(session => (
                    <TableRow key={session.id}>
                      <TableCell>{formatDate(session.createdAt)}</TableCell>
                      <TableCell>{formatDate(session.expiresAt)}</TableCell>
                      <TableCell>{session.ipAddress ?? "Unknown"}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={revokeSessionMutation.isPending}
                          onClick={() => {
                            const userId = selectedSessionUser?.id ?? null;
                            const actedOnEmail =
                              selectedSessionUser?.email ?? "user";
                            if (!userId) {
                              return;
                            }
                            toast.promise(
                              revokeSessionMutation.mutateAsync({
                                sessionToken: session.token,
                                userId,
                              }),
                              {
                                loading: "Revoking session...",
                                success: `Revoked one session for ${actedOnEmail}.`,
                                error: error =>
                                  error instanceof Error
                                    ? error.message
                                    : "Unable to revoke session",
                              }
                            );
                          }}
                        >
                          Revoke
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <AlertDialogFooter>
            <Button
              variant="outline"
              disabled={!selectedSessionUser || actionMutation.isPending}
              onClick={() => {
                if (selectedSessionUser) {
                  const user = selectedSessionUser;
                  setSelectedSessionUser(null);
                  setPendingAction({
                    type: "revoke-sessions",
                    user,
                  });
                }
              }}
            >
              Revoke all
            </Button>
            <AlertDialogCancel>Close</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <UserDetailSheet
        userId={selectedUserId}
        onOpenChange={open => {
          if (!open) {
            setSelectedUserId(null);
          }
        }}
      />
    </div>
  );
};
