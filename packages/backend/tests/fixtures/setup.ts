import { afterEach, vi } from "vite-plus/test";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
