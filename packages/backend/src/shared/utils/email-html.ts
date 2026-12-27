import {
  classifyUrl,
  EMAIL_ALLOWED_TAGS,
  sanitizeCssDeclarationBlock,
  sanitizeCssStylesheet,
  sanitizeSrcset,
  URL_ATTRIBUTES,
} from "@spinupmail/email-html";
import type { UrlPolicy } from "@spinupmail/email-html";
import render from "dom-serializer";
import { parseDocument } from "htmlparser2";

const EMAIL_GLOBAL_ALLOWED_ATTRIBUTES = [
  "align",
  "background",
  "bgcolor",
  "border",
  "class",
  "color",
  "dir",
  "height",
  "id",
  "lang",
  "role",
  "style",
  "title",
  "valign",
  "width",
];

const SAFE_INLINE_IMAGE_CONTENT_TYPES = new Set([
  "image/apng",
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

type InlineAttachment = {
  contentId: string | null;
  contentType: string;
  inlinePath: string;
};

type HtmlNode = {
  attribs?: Record<string, string>;
  children?: Array<HtmlNode>;
  data?: string;
  name?: string;
  type: string;
};

type HtmlElement = HtmlNode & {
  attribs: Record<string, string>;
  children: Array<HtmlNode>;
  name: string;
};

type HtmlDocument = {
  children: Array<HtmlNode>;
};

type SanitizeHtmlFn = (
  dirty: string,
  options?: Record<string, unknown>
) => string;

let sanitizeHtmlPromise: Promise<SanitizeHtmlFn> | undefined;

const loadSanitizeHtml = async (): Promise<SanitizeHtmlFn> => {
  if (!sanitizeHtmlPromise) {
    sanitizeHtmlPromise = import("sanitize-html").then(module => {
      const sanitizeHtml =
        typeof module === "function"
          ? module
          : ((module.default ?? null) as SanitizeHtmlFn | null);

      if (!sanitizeHtml) {
        throw new TypeError("sanitize-html export not found");
      }

      return sanitizeHtml;
    });
  }

  return sanitizeHtmlPromise;
};

const isElementNode = (node: HtmlNode): node is HtmlElement =>
  node.type === "style" || node.type === "script" || node.type === "tag";

const normalizeContentId = (value: string) => {
  const trimmed = value.trim();
  const withoutBrackets =
    trimmed.startsWith("<") && trimmed.endsWith(">")
      ? trimmed.slice(1, -1)
      : trimmed;
  return withoutBrackets.trim().toLowerCase();
};

/** Stored emails keep remote URLs; clients decide whether to load them. */
const keepLoadableUrl: UrlPolicy = url =>
  ["data", "cid", "internal", "remote"].includes(classifyUrl(url)) ? url : null;

const sanitizeStyleAttribute = (
  element: HtmlElement,
  applyUrlPolicy: UrlPolicy
) => {
  const styleValue = element.attribs.style;
  if (!styleValue) {
    return;
  }

  const sanitizedStyle = sanitizeCssDeclarationBlock(
    styleValue,
    applyUrlPolicy
  );
  if (sanitizedStyle) {
    element.attribs.style = sanitizedStyle;
    return;
  }

  delete element.attribs.style;
};

const buildStyleTextNodes = (css: string) => {
  const document = parseDocument(`<style>${css}</style>`) as HtmlDocument;
  const styleNode = document.children.find(
    node => isElementNode(node) && node.name === "style"
  );

  return styleNode && isElementNode(styleNode) ? styleNode.children : [];
};

const sanitizeStyleElement = (
  element: HtmlElement,
  applyUrlPolicy: UrlPolicy
): boolean => {
  const css = element.children
    .map(child =>
      typeof child.data === "string"
        ? child.data
        : render(child as Parameters<typeof render>[0])
    )
    .join("");
  const sanitizedCss = sanitizeCssStylesheet(css, applyUrlPolicy);
  if (!sanitizedCss) {
    return false;
  }
  element.children = buildStyleTextNodes(sanitizedCss);
  return true;
};

const applyUrlPolicyToAttribute = (
  element: HtmlElement,
  attributeName: string,
  applyUrlPolicy: UrlPolicy
) => {
  const value = element.attribs[attributeName];
  if (!value) {
    return;
  }

  const url = applyUrlPolicy(value);
  if (url) {
    element.attribs[attributeName] = url;
  } else {
    delete element.attribs[attributeName];
  }
};

const rewriteHtmlSrcsetAttribute = (
  element: HtmlElement,
  applyUrlPolicy: UrlPolicy
) => {
  const attributeValue = element.attribs.srcset;
  if (!attributeValue) {
    return;
  }

  const sanitized = sanitizeSrcset(attributeValue, applyUrlPolicy);
  if (sanitized) {
    element.attribs.srcset = sanitized;
    return;
  }

  delete element.attribs.srcset;
};

const transformHtmlChildren = (
  nodes: Array<HtmlNode>,
  applyUrlPolicy: UrlPolicy
): Array<HtmlNode> => {
  const nextChildren: Array<HtmlNode> = [];

  for (const node of nodes) {
    if (!isElementNode(node)) {
      nextChildren.push(node);
      continue;
    }

    node.children = transformHtmlChildren(node.children ?? [], applyUrlPolicy);
    sanitizeStyleAttribute(node, applyUrlPolicy);

    rewriteHtmlSrcsetAttribute(node, applyUrlPolicy);

    for (const name of URL_ATTRIBUTES) {
      applyUrlPolicyToAttribute(node, name, applyUrlPolicy);
    }

    if (node.name === "style" && !sanitizeStyleElement(node, applyUrlPolicy)) {
      continue;
    }

    nextChildren.push(node);
  }

  return nextChildren;
};

const serializeHtmlDocument = (document: HtmlDocument) =>
  // oxlint-disable-next-line quality/no-chained-type-assertions -- HtmlNode is a looser view of the same parsed nodes
  render(document.children as unknown as Parameters<typeof render>[0], {
    decodeEntities: false,
    encodeEntities: "utf8",
  });

const transformHtmlDocument = (html: string, applyUrlPolicy: UrlPolicy) => {
  const document = parseDocument(html, {
    decodeEntities: false,
    lowerCaseAttributeNames: false,
    lowerCaseTags: true,
    recognizeSelfClosing: true,
  }) as HtmlDocument;

  document.children = transformHtmlChildren(document.children, applyUrlPolicy);
  return serializeHtmlDocument(document);
};

export const isSafeInlineImageContentType = (
  contentType: string | null | undefined
) => {
  if (!contentType) {
    return false;
  }
  return SAFE_INLINE_IMAGE_CONTENT_TYPES.has(contentType.trim().toLowerCase());
};

export const sanitizeEmailHtml = async (html: string) => {
  const sanitizeHtml = await loadSanitizeHtml();
  const sanitizedHtml = sanitizeHtml(html, {
    allowedTags: EMAIL_ALLOWED_TAGS,
    allowedAttributes: {
      "*": EMAIL_GLOBAL_ALLOWED_ATTRIBUTES,
      a: ["href", "name", "rel", "target", "title"],
      col: ["span"],
      img: ["alt", "border", "height", "src", "srcset", "title", "width"],
      ol: ["start", "type"],
      table: ["cellpadding", "cellspacing"],
      td: ["cellpadding", "cellspacing", "colspan", "nowrap", "rowspan"],
      th: ["cellpadding", "cellspacing", "colspan", "nowrap", "rowspan"],
      ul: ["type"],
    },
    allowedSchemes: ["cid", "data", "http", "https", "mailto"],
    allowedSchemesAppliedToAttributes: ["background", "href", "poster", "src"],
    allowedSchemesByTag: {
      img: ["cid", "data", "http", "https"],
    },
    allowProtocolRelative: false,
    allowVulnerableTags: true,
    disallowedTagsMode: "discard",
    enforceHtmlBoundary: false,
    parseStyleAttributes: false,
    transformTags: {
      a: (_tagName: string, attribs: Record<string, string>) => ({
        tagName: "a",
        attribs: {
          ...attribs,
          rel: "noopener noreferrer nofollow",
          target: "_blank",
        },
      }),
    },
  });

  return transformHtmlDocument(sanitizedHtml, keepLoadableUrl);
};

export const rewriteEmailHtmlForRendering = (
  html: string,
  attachments: Array<InlineAttachment>
) => {
  const inlinePathByContentId = new Map<string, string>();

  for (const attachment of attachments) {
    if (!attachment.contentId) {
      continue;
    }
    if (!isSafeInlineImageContentType(attachment.contentType)) {
      continue;
    }
    inlinePathByContentId.set(
      normalizeContentId(attachment.contentId),
      attachment.inlinePath
    );
  }

  return transformHtmlDocument(html, value => {
    const url = value.trim();
    if (classifyUrl(url) !== "cid") {
      return keepLoadableUrl(url);
    }

    return inlinePathByContentId.get(normalizeContentId(url.slice(4))) ?? null;
  });
};
