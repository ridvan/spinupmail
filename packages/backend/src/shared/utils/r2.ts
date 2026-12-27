export const chunkArray = <T>(
  items: Array<T>,
  chunkSize: number
): Array<Array<T>> => {
  if (chunkSize <= 0) {
    return [items];
  }

  const chunks: Array<Array<T>> = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
};

/** R2 deletes at most 1000 keys per call. */
export const deleteR2Objects = async (
  bucket: R2Bucket,
  keys: Array<string>
) => {
  for (const batch of chunkArray(keys, 1000)) {
    await bucket.delete(batch);
  }
};

export const deleteR2ObjectsByPrefix = async ({
  bucket,
  prefix,
}: {
  bucket: R2Bucket;
  prefix: string;
}) => {
  let cursor: string | undefined;
  const keysToDelete: Array<string> = [];

  do {
    const listed = await bucket.list({
      prefix,
      cursor,
      limit: 1000,
    });
    keysToDelete.push(...listed.objects.map(object => object.key));

    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);

  await deleteR2Objects(bucket, keysToDelete);
};

export const getRawEmailR2Key = ({
  organizationId,
  addressId,
  emailId,
}: {
  organizationId: string;
  addressId: string;
  emailId: string;
}) => `email-raw/${organizationId}/${addressId}/${emailId}.eml`;
