import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import { useLocalStorage } from "@/hooks/use-local-storage";

const textSchema = z.string();
const countSchema = z.number();

describe("useLocalStorage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("reads an existing value from localStorage on mount", () => {
    window.localStorage.setItem("theme", JSON.stringify("dark"));

    const { result } = renderHook(() =>
      useLocalStorage("theme", textSchema, "light")
    );

    expect(result.current[0]).toBe("dark");
  });

  it("falls back to initial value when storage is missing or invalid", () => {
    const { result: missingResult } = renderHook(() =>
      useLocalStorage("missing-key", textSchema, "fallback")
    );
    expect(missingResult.current[0]).toBe("fallback");

    window.localStorage.setItem("invalid-json", "{");
    const { result: invalidResult } = renderHook(() =>
      useLocalStorage("invalid-json", textSchema, "fallback")
    );
    expect(invalidResult.current[0]).toBe("fallback");
  });

  it("falls back to initial value when the stored value has another type", () => {
    window.localStorage.setItem("count", JSON.stringify("five"));
    const { result } = renderHook(() =>
      useLocalStorage("count", countSchema, 0)
    );
    expect(result.current[0]).toBe(0);
  });

  it("writes updated values to localStorage", () => {
    const { result } = renderHook(() =>
      useLocalStorage("count", countSchema, 0)
    );

    act(() => {
      result.current[1](5);
    });

    expect(window.localStorage.getItem("count")).toBe("5");
    expect(result.current[0]).toBe(5);
  });

  it("uses latest persisted value for functional updates", () => {
    window.localStorage.setItem("count", "2");
    const { result } = renderHook(() =>
      useLocalStorage("count", countSchema, 0)
    );

    act(() => {
      result.current[1](prev => prev + 1);
    });

    expect(window.localStorage.getItem("count")).toBe("3");
    expect(result.current[0]).toBe(3);
  });

  it("applies multiple synchronous functional updates sequentially", () => {
    const { result } = renderHook(() =>
      useLocalStorage("count", countSchema, 0)
    );

    act(() => {
      result.current[1](prev => prev + 1);
      result.current[1](prev => prev + 1);
    });

    expect(window.localStorage.getItem("count")).toBe("2");
    expect(result.current[0]).toBe(2);
  });

  it("re-reads data when the key changes", () => {
    window.localStorage.setItem("key-a", JSON.stringify("value-a"));
    window.localStorage.setItem("key-b", JSON.stringify("value-b"));

    const { result, rerender } = renderHook(
      ({ storageKey }: { storageKey: string }) =>
        useLocalStorage(storageKey, textSchema, "fallback"),
      {
        initialProps: { storageKey: "key-a" },
      }
    );

    expect(result.current[0]).toBe("value-a");

    rerender({ storageKey: "key-b" });

    expect(result.current[0]).toBe("value-b");
  });

  it("updates when the custom local-storage event is dispatched", async () => {
    const key = "profile-name";
    window.localStorage.setItem(key, JSON.stringify("before"));

    const { result } = renderHook(() =>
      useLocalStorage(key, textSchema, "fallback")
    );

    act(() => {
      window.localStorage.setItem(key, JSON.stringify("after"));
      window.dispatchEvent(
        new CustomEvent<{ key: string }>("local-storage-change", {
          detail: { key },
        })
      );
    });

    await waitFor(() => expect(result.current[0]).toBe("after"));
  });
});
