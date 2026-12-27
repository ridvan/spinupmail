import {
  formatSrcset,
  parseSrcset,
  URL_ATTRIBUTES,
} from "@spinupmail/email-html";
import type { SrcsetCandidate } from "@spinupmail/email-html";
import { prepareEmailHtmlForRender as prepareEmailHtml } from "@spinupmail/email-html/browser";
import type { PrepareEmailHtmlOptions } from "@spinupmail/email-html/browser";
import type { ExtensionConnection } from "@/lib/types";
import { extensionApi, normalizeBaseUrl } from "@/lib/api";

const HOST_STYLES = `
  :host {
    display: block;
    min-width: 0;
    max-width: 100%;
    color: inherit;
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  [data-email-content-root] {
    min-height: 100%;
    padding: 0.75rem;
    width: 100%;
    max-width: 100%;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  html,
  body {
    margin: 0;
    max-width: 100%;
    min-width: 0;
  }

  img {
    display: block;
    max-width: 100%;
    height: auto;
  }

  pre {
    overflow-x: auto;
    white-space: pre-wrap;
  }

  table {
    max-width: 100%;
  }
`;

const isInternalApiPath = (value: string) => value.startsWith("/api/");
const BLOB_UNAVAILABLE_PLACEHOLDER =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";

/**
 * The popup has its own look, so emails lose their styling. API images were
 * already fetched into blob: URLs by hydrateEmailHtmlAssets.
 */
export const prepareEmailHtmlForRender = (
  options: Pick<
    PrepareEmailHtmlOptions,
    "html" | "allowRemoteContent" | "ownerDocument"
  >
) =>
  prepareEmailHtml({
    ...options,
    allowBlobUrls: true,
    resolveInternalUrl: url => (isInternalApiPath(url) ? url : null),
  });

const collectInternalAssetTargets = (document: Document) => {
  const targets: Array<
    | {
        attribute: (typeof URL_ATTRIBUTES)[number];
        element: Element;
        kind: "attribute";
        path: string;
      }
    | {
        candidates: Array<SrcsetCandidate>;
        element: Element;
        kind: "srcset";
      }
  > = [];

  document.querySelectorAll<HTMLElement>("*").forEach(element => {
    for (const attribute of URL_ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (!value) {
        continue;
      }

      const normalized = value.trim();
      if (isInternalApiPath(normalized)) {
        targets.push({
          attribute,
          element,
          kind: "attribute",
          path: normalized,
        });
      }
    }
  });

  document.querySelectorAll<HTMLElement>("[srcset]").forEach(element => {
    const srcset = element.getAttribute("srcset");
    if (!srcset) {
      return;
    }

    const candidates = parseSrcset(srcset);
    if (!candidates?.some(candidate => isInternalApiPath(candidate.url))) {
      return;
    }

    targets.push({
      candidates,
      element,
      kind: "srcset",
    });
  });

  return targets;
};

const getBlobUnavailableFallback = ({
  baseUrl,
  error,
  path,
}: {
  baseUrl: string;
  error: unknown;
  path: string;
}) => {
  console.warn("Unable to hydrate email HTML asset blob", {
    baseUrl,
    error,
    path,
  });
  return BLOB_UNAVAILABLE_PLACEHOLDER;
};

export const hydrateEmailHtmlAssets = async ({
  connection,
  html,
  organizationId,
}: {
  connection: ExtensionConnection;
  html: string;
  organizationId: string;
}) => {
  const document = new DOMParser().parseFromString(html, "text/html");
  const targets = collectInternalAssetTargets(document);
  const objectUrls: Array<string> = [];
  const assetCache = new Map<string, string>();

  await Promise.all(
    targets.map(async target => {
      if (target.kind === "srcset") {
        const rewrittenCandidates = await Promise.all(
          target.candidates.map(async candidate => {
            const normalized = candidate.url;
            if (!isInternalApiPath(normalized)) {
              return candidate;
            }

            let objectUrl = assetCache.get(normalized);

            if (!objectUrl) {
              try {
                const blob = await extensionApi.fetchBlob(connection, {
                  organizationId,
                  path: normalized,
                });
                objectUrl = URL.createObjectURL(blob);
                assetCache.set(normalized, objectUrl);
                objectUrls.push(objectUrl);
              } catch (error) {
                objectUrl = getBlobUnavailableFallback({
                  baseUrl: connection.baseUrl,
                  error,
                  path: normalized,
                });
              }
            }

            return {
              ...candidate,
              url: objectUrl,
            };
          })
        );

        target.element.setAttribute(
          "srcset",
          formatSrcset(rewrittenCandidates)
        );
        return;
      }

      let objectUrl = assetCache.get(target.path);

      if (!objectUrl) {
        try {
          const blob = await extensionApi.fetchBlob(connection, {
            organizationId,
            path: target.path,
          });
          objectUrl = URL.createObjectURL(blob);
          assetCache.set(target.path, objectUrl);
          objectUrls.push(objectUrl);
        } catch (error) {
          objectUrl = getBlobUnavailableFallback({
            baseUrl: connection.baseUrl,
            error,
            path: target.path,
          });
        }
      }

      target.element.setAttribute(target.attribute, objectUrl);
    })
  );

  return {
    html: document.documentElement.outerHTML,
    revoke: () => {
      objectUrls.forEach(url => URL.revokeObjectURL(url));
    },
  };
};

export const getEmailRendererHostStyles = () => HOST_STYLES;

export const isApiUrlForConnection = (
  value: string,
  connection: ExtensionConnection
) => {
  try {
    const url = new URL(value, connection.baseUrl);
    return (
      normalizeBaseUrl(url.origin) === normalizeBaseUrl(connection.baseUrl)
    );
  } catch {
    return false;
  }
};
