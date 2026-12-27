const RELOADED_AT_KEY = "stale-chunk-reloaded-at";
const MIN_RELOAD_INTERVAL_MS = 60_000;

/**
 * A deploy replaces the chunk files, so a tab opened before it cannot load the
 * next page. Reload once to pick up the new version; if that does not help, let
 * the error reach the route's error page.
 */
export const reloadOnStaleChunk = (reload = () => window.location.reload()) => {
  window.addEventListener("vite:preloadError", event => {
    const reloadedAt = Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0);
    if (Date.now() - reloadedAt < MIN_RELOAD_INTERVAL_MS) {
      return;
    }

    event.preventDefault();
    sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
    reload();
  });
};
