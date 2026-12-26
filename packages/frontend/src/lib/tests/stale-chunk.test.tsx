import { afterEach, describe, expect, it, vi } from "vitest";
import { reloadOnStaleChunk } from "@/lib/stale-chunk";

describe("reloadOnStaleChunk", () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  it("reloads once, then lets the error through", () => {
    const reload = vi.fn();
    reloadOnStaleChunk(reload);
    const failToLoad = () => {
      const event = new Event("vite:preloadError", { cancelable: true });
      window.dispatchEvent(event);
      return event;
    };

    expect(failToLoad().defaultPrevented).toBe(true);
    expect(failToLoad().defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
