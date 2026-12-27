import type {
  EmailAddress,
  EmailAttachment,
  EmailDetail,
  EmailListItem,
  ExtensionBootstrapResponse,
  ExtensionInvitation,
} from "@spinupmail/contracts";
import { z } from "zod";

export type ConnectionMode = "hosted" | "custom";

export type AuthState = {
  version: 1;
  mode: ConnectionMode;
  baseUrl: string;
  apiKey: string;
  bootstrap: ExtensionBootstrapResponse;
  signedInAt: number;
  lastSyncedAt: number;
};

export type NotificationSettings = {
  enabled: boolean;
};

export type PollState = {
  lastActivityByAddressId: Record<string, number>;
  notifiedEmailIds: Array<string>;
  badgeEmailIds: Array<string>;
  seenEmailIds: Array<string>;
};

export type PopupFocusIntent = {
  organizationId: string;
  addressId: string;
  emailId: string;
};

export const runtimeMessageSchema = z.object({
  type: z.enum(["auth:sign-in-hosted", "auth:sign-out", "popup:opened"]),
});

export type RuntimeMessage = z.infer<typeof runtimeMessageSchema>;

export type RuntimeResponse = { ok: true } | { ok: false; error: string };

export type ExtensionConnection = Pick<AuthState, "baseUrl" | "apiKey">;
export type ExtensionEmailListItem = EmailListItem;
export type ExtensionEmailDetail = EmailDetail;
export type ExtensionEmailAddress = EmailAddress;
export type ExtensionEmailAttachment = EmailAttachment;
export type ExtensionBootstrap = ExtensionBootstrapResponse;
export type ExtensionPendingInvitation = ExtensionInvitation;
