import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig } from "vite-plus";
import mdx from "@mdx-js/rollup";
import rehypePrettyCode from "rehype-pretty-code";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import rehypeSlug from "rehype-slug";
import { getDocsHighlighter } from "./shiki-docs.mjs";

const DOCS_DIR = join(import.meta.filename, "../src/content/docs");

function docsMarkdownPlugin() {
  const virtualId = "virtual:docs-markdown";
  const resolvedId = "\0" + virtualId;

  return {
    name: "vitest-plugin-docs-markdown",
    resolveId(id) {
      if (id === virtualId) {
        return resolvedId;
      }
    },
    async load(id) {
      if (id !== resolvedId) {
        return;
      }
      const files = await readdir(DOCS_DIR);
      const entries = {};
      for (const file of files) {
        if (!file.endsWith(".mdx")) {
          continue;
        }
        const slug = file.replace(".mdx", "");
        const filePath = join(DOCS_DIR, file);
        this.addWatchFile(filePath);
        const raw = await readFile(filePath, "utf8");
        entries[slug] = raw.replace(/^---[\s\S]*?---\s*/, "").trim();
      }
      return `export default ${JSON.stringify(entries)}`;
    },
  };
}

const mdxPlugin = mdx({
  remarkPlugins: [
    remarkFrontmatter,
    [remarkMdxFrontmatter, { name: "meta" }],
    remarkGfm,
  ],
  rehypePlugins: [
    rehypeSlug,
    [
      rehypePrettyCode,
      {
        keepBackground: false,
        defaultLang: {
          block: "text",
          inline: "text",
        },
        theme: {
          dark: "tokyo-night",
          light: "github-light-default",
        },
        tokensMap: {
          env: "dotenv",
          sh: "bash",
          shell: "bash",
        },
        getHighlighter: () => getDocsHighlighter(),
        onVisitLine(/** @type {{ children: Array<unknown> }} */ node) {
          if (node.children.length === 0) {
            node.children = [{ type: "text", value: " " }];
          }
        },
        onVisitHighlightedLine(
          /** @type {{ properties: { className?: Array<string> } }} */ node
        ) {
          node.properties.className ??= [];
          node.properties.className.push("docs-highlighted-line");
        },
        onVisitHighlightedWord(
          /** @type {{ properties: { className?: Array<string> } }} */ node
        ) {
          node.properties.className = ["docs-highlighted-word"];
        },
      },
    ],
  ],
});
mdxPlugin.enforce = "pre";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [docsMarkdownPlugin(), mdxPlugin],
  test: {
    environment: "jsdom",
    globals: true,
  },
});
