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

      // Drizzle's documented way to hand every table to the client.
      "import/no-namespace": ["error", { ignore: ["./*.schema"] }],
    },
    overrides: [
      {
        // From @tanstack/eslint-config, which the landing site used before.
        files: ["packages/landing/**/*.{ts,tsx,js,mjs}"],
        rules: {
          "import/first": "error",
          "import/newline-after-import": "error",
          "import/no-commonjs": "error",
          "no-shadow": ["error", { hoist: "functions" }],
          "sort-imports": ["error", { ignoreDeclarationSort: true }],
          "typescript/method-signature-style": ["error", "property"],
          "typescript/no-inferrable-types": [
            "error",
            { ignoreParameters: true },
          ],
          "typescript/no-unnecessary-condition": "error",
          "typescript/prefer-for-of": "error",
          "typescript/require-await": "error",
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
    overrides: [
      {
        // The import order the landing site's ESLint config enforced.
        files: ["packages/landing/**"],
        options: {
          sortImports: {
            groups: [
              "builtin",
              "external",
              ["internal", "subpath"],
              "parent",
              "sibling",
              "index",
              "type",
            ],
            internalPattern: ["@/"],
            newlinesBetween: false,
          },
        },
      },
    ],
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
