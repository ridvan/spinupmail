import createDOMPurify from "dompurify";
import { sanitizeCssDeclarationBlock, sanitizeCssStylesheet } from "./css";
import { sanitizeSrcset } from "./srcset";
import { EMAIL_ALLOWED_TAGS, URL_ATTRIBUTES } from "./tags";
import { classifyUrl } from "./urls";
import type { UrlPolicy } from "./urls";

const ALLOWED_ATTRIBUTES = [
  "align",
  "alt",
  "background",
  "bgcolor",
  "border",
  "cellpadding",
  "cellspacing",
  "colspan",
  "content",
  "dir",
  "height",
  "href",
  "lang",
  "poster",
  "rel",
  "role",
  "rowspan",
  "src",
  "srcset",
  "target",
  "title",
  "type",
  "valign",
  "width",
];
/** Only useful, and only allowed, when the email's own styles are kept. */
const STYLING_ATTRIBUTES = [
  "class",
  "color",
  "id",
  "name",
  "nowrap",
  "span",
  "start",
  "style",
];

/** DOMPurify's default pattern with blob: added; it has no option for that. */
const ALLOWED_URI_REGEXP_WITH_BLOB =
  /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix|blob):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;

export type PrepareEmailHtmlOptions = {
  html: string;
  ownerDocument: Document;
  allowRemoteContent: boolean;
  /** Keeps `style` attributes and elements, sanitized. */
  allowStyles?: boolean;
  /** Allows blob: URLs, for callers that fetch attachments themselves. */
  allowBlobUrls?: boolean;
  /** Maps a URL on the page's own origin; null removes it. */
  resolveInternalUrl?: UrlPolicy;
};

export type PreparedEmailHtml = {
  fragment: DocumentFragment;
  /** Whether anything was removed that allowRemoteContent would load. */
  remoteContentBlocked: boolean;
};

const setOrRemoveAttribute = (
  element: Element,
  name: string,
  value: string | null
) => {
  if (value) {
    element.setAttribute(name, value);
  } else {
    element.removeAttribute(name);
  }
};

/** Turns untrusted email HTML into nodes that are safe to insert. */
export const prepareEmailHtmlForRender = ({
  html,
  ownerDocument,
  allowRemoteContent,
  allowStyles = false,
  allowBlobUrls = false,
  resolveInternalUrl = url => url,
}: PrepareEmailHtmlOptions): PreparedEmailHtml => {
  const fragment = ownerDocument.createDocumentFragment();
  const view = ownerDocument.defaultView;
  if (!view) {
    return { fragment, remoteContentBlocked: false };
  }

  let remoteContentBlocked = false;
  const applyUrlPolicy: UrlPolicy = value => {
    const url = value.trim();
    if (!url) {
      return null;
    }

    switch (classifyUrl(url)) {
      case "data":
        return url;
      case "blob":
        return allowBlobUrls ? url : null;
      case "internal":
        return resolveInternalUrl(url);
      case "remote":
        if (allowRemoteContent) {
          return url;
        }
        remoteContentBlocked = true;
        return null;
      default:
        return null;
    }
  };

  // DOMPurify would judge CSS by its own rules, so set it aside and sanitize it
  // afterwards.
  const source = new view.DOMParser().parseFromString(html, "text/html");
  const styleByElement = new WeakMap<Element, string>();
  source.querySelectorAll<HTMLElement>("*").forEach(element => {
    const isStyleElement = element.localName === "style";
    const css = isStyleElement
      ? element.textContent
      : element.getAttribute("style");
    if (css) {
      styleByElement.set(element, css);
    }
    element.removeAttribute("style");
    if (isStyleElement) {
      element.textContent = "";
    }
  });

  const sanitizedRoot = createDOMPurify(view).sanitize(source.documentElement, {
    ALLOWED_ATTR: allowStyles
      ? [...ALLOWED_ATTRIBUTES, ...STYLING_ATTRIBUTES]
      : ALLOWED_ATTRIBUTES,
    ALLOWED_TAGS: allowStyles
      ? EMAIL_ALLOWED_TAGS
      : EMAIL_ALLOWED_TAGS.filter(tag => tag !== "style"),
    ...(allowBlobUrls
      ? { ALLOWED_URI_REGEXP: ALLOWED_URI_REGEXP_WITH_BLOB }
      : null),
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    FORCE_BODY: true,
    IN_PLACE: true,
    RETURN_DOM: true,
    WHOLE_DOCUMENT: true,
  });
  const root =
    sanitizedRoot instanceof view.HTMLHtmlElement
      ? sanitizedRoot
      : source.documentElement;

  root.querySelectorAll<HTMLElement>("*").forEach(element => {
    const css = allowStyles ? styleByElement.get(element) : undefined;
    if (element.localName === "style") {
      const sanitized = css && sanitizeCssStylesheet(css, applyUrlPolicy);
      if (sanitized) {
        element.textContent = sanitized;
      } else {
        element.remove();
      }
      return;
    }
    if (css) {
      setOrRemoveAttribute(
        element,
        "style",
        sanitizeCssDeclarationBlock(css, applyUrlPolicy)
      );
    }

    const srcset = element.getAttribute("srcset");
    if (srcset !== null) {
      setOrRemoveAttribute(
        element,
        "srcset",
        sanitizeSrcset(srcset, applyUrlPolicy)
      );
    }
    for (const name of URL_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value !== null) {
        setOrRemoveAttribute(element, name, applyUrlPolicy(value));
      }
    }

    if (element.localName === "a") {
      const href = element.getAttribute("href");
      if (href && classifyUrl(href) === "remote") {
        element.setAttribute("rel", "noopener noreferrer nofollow");
        element.setAttribute("target", "_blank");
      }
    }
  });

  fragment.append(ownerDocument.importNode(root, true));
  return { fragment, remoteContentBlocked };
};
