import { fromPartial } from "@total-typescript/shoehorn";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useIsMobile } from "@/hooks/use-mobile";

describe("useIsMobile", () => {
  let listeners: Set<() => void>;
  let matches = false;
  let matchMediaMock: ReturnType<typeof vi.fn>;

  const addEventListener = vi.fn((_type: string, listener: () => void) => {
    listeners.add(listener);
  });
  const removeEventListener = vi.fn((_type: string, listener: () => void) => {
    listeners.delete(listener);
  });

  const emitChange = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  beforeEach(() => {
    vi.clearAllMocks();
    listeners = new Set();
    matches = false;
    matchMediaMock = vi.fn(() =>
      fromPartial<MediaQueryList>({
        get matches() {
          return matches;
        },
        addEventListener,
        removeEventListener,
      })
    );
    vi.stubGlobal("matchMedia", matchMediaMock);
  });

  it("returns current media query snapshot on mount", () => {
    matches = true;

    const { result } = renderHook(() => useIsMobile());

    expect(result.current).toBe(true);
  });

  it("updates when matchMedia change events fire", () => {
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);

    act(() => {
      matches = true;
      emitChange();
    });

    expect(result.current).toBe(true);
  });

  it("removes the media query listener on unmount", () => {
    const { unmount } = renderHook(() => useIsMobile());
    const listener = addEventListener.mock.calls[0]?.[1];

    unmount();

    expect(removeEventListener).toHaveBeenCalledWith("change", listener);
  });
});
