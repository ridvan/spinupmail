import { prepareEmailHtmlForRender as prepareEmailHtml } from "@spinupmail/email-html/browser";
import type { PrepareEmailHtmlOptions } from "@spinupmail/email-html/browser";
import { resolveApiUrl } from "@/lib/api";

const HOST_STYLES = `
  :host {
    contain: inline-size;
    display: block;
    color: inherit;
    height: 100%;
    max-width: 100%;
    min-width: 0;
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  [data-email-content-root] {
    min-height: 100%;
    max-width: 100%;
    min-width: 0;
    padding: 0.75rem;
    width: 100%;
  }

  html,
  body {
    margin: 0;
    max-width: 100%;
    min-width: 0;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  img {
    display: block;
    height: auto;
    max-width: 100%;
  }

  pre {
    overflow-x: auto;
    white-space: pre-wrap;
  }

  table {
    max-width: 100%;
  }

  blockquote {
    margin-inline: 0;
  }
`;

/** Attachment paths are relative to the API, which may be on another origin. */
const resolveInternalUrl = (url: string) =>
  url.startsWith("/api/") ? resolveApiUrl(url) : url;

export const prepareEmailHtmlForRender = (
  options: Pick<
    PrepareEmailHtmlOptions,
    "html" | "allowRemoteContent" | "ownerDocument"
  >
) => prepareEmailHtml({ ...options, allowStyles: true, resolveInternalUrl });

export const getEmailRendererHostStyles = () => HOST_STYLES;
