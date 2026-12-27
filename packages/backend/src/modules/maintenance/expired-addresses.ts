import { and, asc, eq, isNotNull, lte } from "drizzle-orm";
import { emailAddresses } from "@/db";
import { deleteStoredEmailFiles } from "@/modules/email-addresses/files";
import { getDb } from "@/platform/db/client";
import { getExpiredAddressRetentionDays } from "@/shared/env";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Keeps one run well within the subrequest limit; the rest follow hourly. */
const MAX_ADDRESSES_PER_RUN = 100;

/**
 * Deletes addresses that expired longer ago than the configured retention, with
 * their emails and files. Off unless EXPIRED_ADDRESS_RETENTION_DAYS is set.
 */
export const purgeExpiredAddresses = async (env: CloudflareBindings) => {
  const retentionDays = getExpiredAddressRetentionDays(env);
  if (retentionDays === undefined) {
    return;
  }

  const db = getDb(env);
  const isPurgeable = and(
    isNotNull(emailAddresses.organizationId),
    lte(emailAddresses.expiresAt, new Date(Date.now() - retentionDays * DAY_MS))
  );
  const addresses = await db
    .select({
      id: emailAddresses.id,
      organizationId: emailAddresses.organizationId,
    })
    .from(emailAddresses)
    .where(isPurgeable)
    .orderBy(asc(emailAddresses.expiresAt))
    .limit(MAX_ADDRESSES_PER_RUN);

  for (const address of addresses) {
    // The query already requires one; its result type does not say so.
    if (!address.organizationId) {
      continue;
    }
    // Files go first: if that fails the address stays and the next run retries.
    await deleteStoredEmailFiles(env, {
      organizationId: address.organizationId,
      addressId: address.id,
    });
    await db
      .delete(emailAddresses)
      .where(and(eq(emailAddresses.id, address.id), isPurgeable))
      .run();
  }

  if (addresses.length > 0) {
    console.info("[maintenance] Purged expired addresses", {
      count: addresses.length,
    });
  }
};
