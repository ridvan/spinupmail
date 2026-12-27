import { useCallback, useRef, useSyncExternalStore } from "react";
import type { z } from "zod";

const LOCAL_STORAGE_CHANGE_EVENT = "local-storage-change";

type LocalStorageChangeEvent = CustomEvent<{ key: string }>;

declare global {
  interface WindowEventMap {
    [LOCAL_STORAGE_CHANGE_EVENT]: LocalStorageChangeEvent;
  }
}

type Updater<T> = (previous: T) => T;

const isUpdater = <T>(value: T | Updater<T>): value is Updater<T> =>
  typeof value === "function";

function readLocalStorageValue<T>(
  key: string,
  schema: z.ZodType<T>,
  initialValue: T
): T {
  if (typeof window === "undefined") {
    return initialValue;
  }

  try {
    const item = window.localStorage.getItem(key);
    return item === null ? initialValue : schema.parse(JSON.parse(item));
  } catch {
    return initialValue;
  }
}

/** Stored values that no longer match the schema fall back to the initial one. */
export function useLocalStorage<T>(
  key: string,
  schema: z.ZodType<T>,
  initialValue: T
): [T, (value: T | Updater<T>) => void] {
  const initialValueRef = useRef(initialValue);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === "undefined") {
        return () => {};
      }

      const onStorage = (event: StorageEvent) => {
        if (event.storageArea === window.localStorage && event.key === key) {
          onStoreChange();
        }
      };

      const onLocalChange = (event: LocalStorageChangeEvent) => {
        if (event.detail.key === key) {
          onStoreChange();
        }
      };

      window.addEventListener("storage", onStorage);
      window.addEventListener(LOCAL_STORAGE_CHANGE_EVENT, onLocalChange);
      return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(LOCAL_STORAGE_CHANGE_EVENT, onLocalChange);
      };
    },
    [key]
  );

  const getSnapshot = useCallback(
    () => readLocalStorageValue(key, schema, initialValueRef.current),
    [key, schema]
  );

  const storedValue = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => initialValueRef.current
  );

  const setValue = useCallback(
    (value: T | Updater<T>) => {
      if (typeof window === "undefined") {
        return;
      }

      const prevValue = getSnapshot();
      const nextValue = isUpdater(value) ? value(prevValue) : value;

      try {
        window.localStorage.setItem(key, JSON.stringify(nextValue));
        window.dispatchEvent(
          new CustomEvent<{ key: string }>(LOCAL_STORAGE_CHANGE_EVENT, {
            detail: { key },
          })
        );
      } catch {
        // Ignore write errors (quota exceeded, incognito, etc.)
      }
    },
    [getSnapshot, key]
  );

  return [storedValue, setValue];
}
