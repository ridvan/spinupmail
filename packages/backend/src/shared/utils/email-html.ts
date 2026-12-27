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
import { isTag, isText } from "domhandler";
import type { ChildNode, Document, Element } from "domhandler";
import { parseDocument } from "htmlparser2";
import type SanitizeHtml from "sanitize-html";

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

let sanitizeHtmlPromise: Promise<typeof SanitizeHtml> | undefined;

/** Loaded on first use; most requests never sanitize an email. */
const loadSanitizeHtml = () => {
  sanitizeHtmlPromise ??= import("sanitize-html").then(
    module => module.default
  );
  return sanitizeHtmlPromise;
};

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
  element: Element,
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
  const document = parseDocument(`<style>${css}</style>`);
  const styleNode = document.children.find(
    node => isTag(node) && node.name === "style"
  );

  return styleNode && isTag(styleNode) ? styleNode.children : [];
};

const sanitizeStyleElement = (
  element: Element,
  applyUrlPolicy: UrlPolicy
): boolean => {
  const css = element.children
    .map(child => (isText(child) ? child.data : render(child)))
    .join("");
  const sanitizedCss = sanitizeCssStylesheet(css, applyUrlPolicy);
  if (!sanitizedCss) {
    return false;
  }
  element.children = buildStyleTextNodes(sanitizedCss);
  return true;
};

const applyUrlPolicyToAttribute = (
  element: Element,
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
  element: Element,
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
  nodes: Array<ChildNode>,
  applyUrlPolicy: UrlPolicy
): Array<ChildNode> => {
  const nextChildren: Array<ChildNode> = [];

  for (const node of nodes) {
    if (!isTag(node)) {
      nextChildren.push(node);
      continue;
    }

    node.children = transformHtmlChildren(node.children, applyUrlPolicy);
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

const serializeHtmlDocument = (document: Document) =>
  render(document.children, {
    decodeEntities: false,
    encodeEntities: "utf8",
  });

const transformHtmlDocument = (html: string, applyUrlPolicy: UrlPolicy) => {
  const document = parseDocument(html, {
    decodeEntities: false,
    lowerCaseAttributeNames: false,
    lowerCaseTags: true,
    recognizeSelfClosing: true,
  });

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
