import type { D1Migration } from "cloudflare:test";

declare global {
  namespace Cloudflare {
    /** What `env` from "cloudflare:test" holds in the Workers test pool. */
    interface Env extends CloudflareBindings {
      TEST_MIGRATIONS: Array<D1Migration>;
    }
  }
}
