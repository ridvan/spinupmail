import * as csstree from "css-tree";
import type { UrlPolicy } from "./urls";

const ALLOWED_ATRULES = new Set(["media", "supports"]);
const BLOCKED_PROPERTIES = new Set(["behavior", "-moz-binding"]);
/** Functions in which a plain string is a URL to load. */
const STRING_URL_FUNCTIONS = new Set([
  "image-set",
  "-webkit-image-set",
  "image",
  "src",
]);

const toList = <TData>(items: Array<TData>) =>
  new csstree.List<TData>().fromArray(items);

/** `u\72l` is another spelling of `url`, and browsers treat it as such. */
const decodeName = (name: string) => csstree.ident.decode(name).toLowerCase();

const isSafeValue = (
  value: csstree.Value | csstree.Raw,
  applyUrlPolicy: UrlPolicy
) => {
  // css-tree could not parse it, so its URLs cannot be checked.
  if (value.type === "Raw") {
    return false;
  }

  let isSafe = true;
  const reject = () => {
    isSafe = false;
    return csstree.walk.break;
  };

  csstree.walk(value, {
    enter(this: csstree.WalkContext, node: csstree.CssNode) {
      if (node.type === "Url") {
        const url = applyUrlPolicy(node.value);
        if (!url) {
          return reject();
        }
        node.value = url;
        return undefined;
      }

      if (node.type === "Raw") {
        return reject();
      }

      if (node.type === "Function") {
        const name = decodeName(node.name);
        // url() with a quoted URL is a Url node. As a function it is an escaped
        // spelling, which no real email needs.
        if (name === "expression" || name === "url") {
          return reject();
        }
        return undefined;
      }

      if (
        node.type === "String" &&
        this.function &&
        STRING_URL_FUNCTIONS.has(decodeName(this.function.name))
      ) {
        const url = applyUrlPolicy(node.value);
        if (!url) {
          return reject();
        }
        node.value = url;
      }

      return undefined;
    },
  });

  return isSafe;
};

const isSafeDeclaration = (
  node: csstree.CssNode,
  applyUrlPolicy: UrlPolicy
): node is csstree.Declaration =>
  node.type === "Declaration" &&
  !BLOCKED_PROPERTIES.has(decodeName(node.property)) &&
  isSafeValue(node.value, applyUrlPolicy);

/** Keeps the safe declarations and rules, and drops blocks left empty. */
const sanitizeChildren = (
  children: Array<csstree.CssNode>,
  applyUrlPolicy: UrlPolicy
): Array<csstree.CssNode> =>
  children.filter(node => {
    if (node.type === "Declaration") {
      return isSafeDeclaration(node, applyUrlPolicy);
    }
    if (node.type === "Rule") {
      return sanitizeBlock(node.block, applyUrlPolicy);
    }
    if (node.type === "Atrule") {
      return (
        ALLOWED_ATRULES.has(decodeName(node.name)) &&
        node.block !== null &&
        sanitizeBlock(node.block, applyUrlPolicy)
      );
    }
    return false;
  });

const sanitizeBlock = (block: csstree.Block, applyUrlPolicy: UrlPolicy) => {
  const children = sanitizeChildren(block.children.toArray(), applyUrlPolicy);
  block.children = toList(children);
  return children.length > 0;
};

const sanitizeCss = (
  css: string,
  context: "declarationList" | "stylesheet",
  applyUrlPolicy: UrlPolicy
) => {
  try {
    const parsed = csstree.parse(css, { context, parseValue: true });
    if (parsed.type !== "DeclarationList" && parsed.type !== "StyleSheet") {
      return "";
    }

    const children = sanitizeChildren(
      parsed.children.toArray(),
      applyUrlPolicy
    ).filter(
      node => (node.type === "Declaration") === (context === "declarationList")
    );
    if (children.length === 0) {
      return "";
    }

    parsed.children = toList(children);
    return csstree.generate(parsed);
  } catch {
    return "";
  }
};

/** Sanitizes the contents of a `style` attribute. */
export const sanitizeCssDeclarationBlock = (
  css: string,
  applyUrlPolicy: UrlPolicy
) => sanitizeCss(css, "declarationList", applyUrlPolicy);

/** Sanitizes the contents of a `<style>` element. */
export const sanitizeCssStylesheet = (css: string, applyUrlPolicy: UrlPolicy) =>
  sanitizeCss(css, "stylesheet", applyUrlPolicy);
