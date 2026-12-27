import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

const generatedFiles = [
  "packages/backend/drizzle/**",
  "packages/backend/worker-configuration.d.ts",
  "packages/landing/src/routeTree.gen.ts",
];

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      "**/dist/**",
      "**/coverage/**",
      "**/.output/**",
      "**/.wxt/**",
      "**/.wrangler/**",
      "**/.cloudflare/**",
      ".agents/**",
      ".cursor/**",
      ...generatedFiles,
    ],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      "eslint-plugin-react-you-might-not-need-an-effect",
    ],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "vite-plus/vitest-matcher-types": "error",

      // React and these libraries are written to be used as a namespace.
      "import/no-namespace": [
        "error",
        {
          ignore: ["react", "recharts", "css-tree", "fast-check", "./*.schema"],
        },
      ],

      // Off on purpose:
      // Date, Response, Headers and DOM nodes have no better runtime check.
      "@nkzw/no-instanceof": "off",
      // Unvalidated JSON and log metadata are typed as unknown until checked.
      "quality/no-unknown-returns": "off",
      "quality/no-unsafe-dictionary-type": "off",
      // Would need runtime validation at every JSON, database and DOM boundary.
      "typescript/no-unsafe-type-assertion": "off",
    },
    overrides: [
      {
        files: ["**/*.tsx"],
        rules: {
          // React ignores what an event handler returns.
          "typescript/no-misused-promises": [
            "error",
            { checksVoidReturn: { attributes: false } },
          ],
        },
      },
      {
        // React Router redirects by throwing a Response.
        files: ["packages/frontend/src/features/auth/hooks/route-loaders.ts"],
        rules: {
          "typescript/only-throw-error": [
            "error",
            { allow: [{ from: "lib", name: "Response" }] },
          ],
        },
      },
      {
        // Playwright fixtures receive a callback named `use`; it is not a hook.
        files: ["packages/e2e/**/*.ts"],
        rules: { "react/rules-of-hooks": "off" },
      },
      {
        files: ["packages/*/tests/**", "**/*.test.{ts,tsx}"],
        rules: {
          // Mocks implement only the part of a type that a test needs.
          "quality/no-chained-type-assertions": "off",
          "quality/no-reflect-get": "off",
          // importOriginal<typeof import("...")>() is how Vitest types mocks.
          "typescript/consistent-type-imports": [
            "error",
            { disallowTypeAnnotations: false },
          ],
        },
      },
      {
        files: ["packages/{frontend,extension}/**/*.{ts,tsx}"],
        rules: {
          "react/only-export-components": [
            "error",
            { allowConstantExport: true, allowCompoundComponents: true },
          ],
          "react-you-might-not-need-an-effect/no-derived-state": "warn",
          "react-you-might-not-need-an-effect/no-chain-state-updates": "warn",
          "react-you-might-not-need-an-effect/no-event-handler": "warn",
          "react-you-might-not-need-an-effect/no-adjust-state-on-prop-change":
            "warn",
          "react-you-might-not-need-an-effect/no-reset-all-state-on-prop-change":
            "warn",
          "react-you-might-not-need-an-effect/no-pass-live-state-to-parent":
            "warn",
          "react-you-might-not-need-an-effect/no-pass-data-to-parent": "warn",
          "react-you-might-not-need-an-effect/no-external-store-subscription":
            "warn",
          "react-you-might-not-need-an-effect/no-initialize-state": "warn",
        },
      },
    ],
  },
  fmt: {
    semi: true,
    singleQuote: false,
    trailingComma: "es5",
    bracketSpacing: true,
    arrowParens: "avoid",
    endOfLine: "lf",
    printWidth: 80,
    sortPackageJson: false,
    ignorePatterns: [
      "pnpm-lock.yaml",
      "**/dist/**",
      "**/build/**",
      "**/coverage/**",
      "**/.output/**",
      "**/.wxt/**",
      "**/.wrangler/**",
      "**/.cloudflare/**",
      ".agents/**",
      ".cursor/**",
      ...generatedFiles,
    ],
  },
});
