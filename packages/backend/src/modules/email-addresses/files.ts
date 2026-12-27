import { deleteR2ObjectsByPrefix } from "@/shared/utils/r2";

const STORED_FILE_PREFIXES = ["email-attachments", "email-raw"];

/**
 * Deletes the attachments and raw sources of one address, or of a whole
 * organization when no address is given. D1 cascades do not reach R2, so call
 * this wherever addresses are deleted.
 */
export const deleteStoredEmailFiles = async (
  env: Pick<CloudflareBindings, "R2_BUCKET">,
  { organizationId, addressId }: { organizationId: string; addressId?: string }
) => {
  const bucket = env.R2_BUCKET;
  if (!bucket) {
    return;
  }

  const scope = addressId ? `${organizationId}/${addressId}` : organizationId;
  await Promise.all(
    STORED_FILE_PREFIXES.map(prefix =>
      deleteR2ObjectsByPrefix({ bucket, prefix: `${prefix}/${scope}/` })
    )
  );
};
