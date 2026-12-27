/**
 * What loading a URL would do. "internal" is anything that stays on the page's
 * own origin; "unsafe" is a scheme emails have no use for.
 */
export type UrlKind =
  | "data"
  | "cid"
  | "blob"
  | "internal"
  | "remote"
  | "unsafe";

/** Returns the URL to use in place of the given one, or null to remove it. */
export type UrlPolicy = (url: string) => string | null;

const PLACEHOLDER_ORIGIN = "https://internal.invalid";

/**
 * Classifies a URL with the same parser browsers use. Comparing prefixes misses
 * spellings that still leave the page, such as `//host`, `/\host`, `HTTPS://`
 * or a line break inside the scheme.
 */
export const classifyUrl = (url: string): UrlKind => {
  let parsed: URL;
  try {
    parsed = new URL(url, PLACEHOLDER_ORIGIN);
  } catch {
    return "unsafe";
  }

  switch (parsed.protocol) {
    case "data:":
      return "data";
    case "cid:":
      return "cid";
    case "blob:":
      return "blob";
    case "http:":
    case "https:":
      return parsed.origin === PLACEHOLDER_ORIGIN ? "internal" : "remote";
    default:
      return "unsafe";
  }
};
