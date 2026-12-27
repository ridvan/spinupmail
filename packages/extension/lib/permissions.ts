const ORIGIN_PATTERN_REGEX = /^[a-z*]+:\/\//i;

const isOriginPattern = (value: string) => ORIGIN_PATTERN_REGEX.test(value);

const escapeRegex = (value: string) =>
  value.replaceAll(/[|\\{}()[\]^$+?.]/g, String.raw`\$&`);

const manifestPatternToRegex = (pattern: string) => {
  const escaped = escapeRegex(pattern).replaceAll("*", ".*");

  return new RegExp(`^${escaped}$`, "i");
};

// Typed as any because the field differs between manifest versions.
const toOriginPatterns = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];

const getManifestOriginEntries = (manifest: Browser.runtime.Manifest) => {
  const required = [
    ...toOriginPatterns(manifest.host_permissions),
    ...(manifest.permissions ?? []).filter(isOriginPattern),
  ];
  const optional = [
    ...toOriginPatterns(manifest.optional_host_permissions),
    ...(manifest.optional_permissions?.filter(isOriginPattern) ?? []),
  ];

  return { optional, required };
};

export const manifestIncludesOrigin = (
  patterns: Array<string>,
  originPattern: string
) =>
  patterns.some(pattern => manifestPatternToRegex(pattern).test(originPattern));

export const ensureOriginPermission = async (origin: string) => {
  const originPattern = `${origin}/*`;
  const manifest = browser.runtime.getManifest();
  const { optional, required } = getManifestOriginEntries(manifest);

  if (manifestIncludesOrigin(required, originPattern)) {
    return true;
  }

  const alreadyGranted = await browser.permissions.contains({
    origins: [originPattern],
  });

  if (alreadyGranted) {
    return true;
  }

  if (!manifestIncludesOrigin(optional, originPattern)) {
    throw new Error(
      `The extension manifest does not allow requesting ${originPattern}`
    );
  }

  return browser.permissions.request({
    origins: [originPattern],
  });
};
