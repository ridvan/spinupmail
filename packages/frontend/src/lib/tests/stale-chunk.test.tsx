import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { reloadOnStaleChunk } from "@/lib/stale-chunk";

const failToLoad = () => {
  const event = new Event("vite:preloadError", { cancelable: true });
  window.dispatchEvent(event);
  return event;
};

describe("reloadOnStaleChunk", () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  it("reloads once, then lets the error through", () => {
    const reload = vi.fn();
    reloadOnStaleChunk(reload);

    expect(failToLoad().defaultPrevented).toBe(true);
    expect(failToLoad().defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
