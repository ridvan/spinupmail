import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "spinupmail-landing",
    compatibilityDate: "2026-02-22",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
    observability: {
      enabled: true,
    },
  },
});
