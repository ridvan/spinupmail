import { isPlatformAdminRole } from "@spinupmail/contracts";
import { authClient } from "@/lib/auth";

export const PLATFORM_ROLE_OPTIONS = ["user", "admin"] as const;

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role?: string | Array<string> | null;
  banned?: boolean | null;
  banReason?: string | null;
  banExpires?: Date | string | null;
  emailVerified?: boolean | null;
  createdAt?: Date | string | null;
};

type AdminSession = {
  id: string;
  token: string;
  userId: string;
  expiresAt: Date | string;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
};

type AdminUsersResponse = {
  users: Array<AdminUser>;
  total: number;
};

export type PendingUserAction =
  | {
      type: "set-role";
      user: AdminUser;
      role: (typeof PLATFORM_ROLE_OPTIONS)[number];
    }
  | { type: "ban"; user: AdminUser }
  | { type: "unban"; user: AdminUser }
  | { type: "impersonate"; user: AdminUser }
  | { type: "revoke-sessions"; user: AdminUser }
  | null;

const readAuthError = (error: unknown, fallback: string) => {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }
  return fallback;
};

export const listAdminUsers = async ({
  page,
  pageSize,
  search,
}: {
  page: number;
  pageSize: number;
  search: string;
}): Promise<AdminUsersResponse> => {
  const result = await authClient.admin.listUsers({
    query: {
      limit: pageSize,
      offset: (page - 1) * pageSize,
      sortBy: "createdAt",
      sortDirection: "desc",
      ...(search.trim()
        ? {
            searchValue: search.trim(),
            searchField: "email" as const,
            searchOperator: "contains" as const,
          }
        : null),
    },
  });

  if (result.error) {
    throw new Error(readAuthError(result.error, "Unable to load users"));
  }

  return {
    users: result.data?.users ?? [],
    total: result.data?.total ?? 0,
  };
};

export const listAdminUserSessions = async (
  userId: string
): Promise<Array<AdminSession>> => {
  const result = await authClient.admin.listUserSessions({ userId });

  if (result.error) {
    throw new Error(readAuthError(result.error, "Unable to load sessions"));
  }

  return result.data?.sessions ?? [];
};

export const getRoleLabel = (role: AdminUser["role"]) =>
  Array.isArray(role) ? role.join(", ") : (role ?? "user");

export const isAdminUser = (user: AdminUser) => isPlatformAdminRole(user.role);

const parseRoleParts = (role: unknown) =>
  Array.isArray(role)
    ? role.map(value => String(value).trim())
    : typeof role === "string"
      ? role.split(",").map(value => value.trim())
      : [];

export const hasPlatformRole = (role: unknown, expectedRole: string) =>
  parseRoleParts(role).includes(expectedRole);

export const getPrimaryPlatformRole = (
  role: AdminUser["role"]
): (typeof PLATFORM_ROLE_OPTIONS)[number] => {
  const parts = parseRoleParts(role);
  return PLATFORM_ROLE_OPTIONS.find(option => parts.includes(option)) ?? "user";
};

export const getActionTitle = (action: PendingUserAction) => {
  if (!action) {
    return "Confirm action";
  }
  if (action.type === "set-role") {
    return `Set role to ${action.role}`;
  }
  if (action.type === "ban") {
    return "Ban user";
  }
  if (action.type === "unban") {
    return "Unban user";
  }
  if (action.type === "impersonate") {
    return "Impersonate user";
  }
  return "Revoke sessions";
};

export const getActionDescription = (action: PendingUserAction) => {
  if (!action) {
    return "";
  }
  if (action.type === "set-role") {
    return `${action.user.email} will receive the ${action.role} role.`;
  }
  if (action.type === "ban") {
    return `${action.user.email} will be blocked from signing in.`;
  }
  if (action.type === "unban") {
    return `${action.user.email} will be allowed to sign in again.`;
  }
  if (action.type === "impersonate") {
    return `You will start a temporary session as ${action.user.email}. This is audited.`;
  }
  return `All active sessions for ${action.user.email} will be revoked.`;
};
