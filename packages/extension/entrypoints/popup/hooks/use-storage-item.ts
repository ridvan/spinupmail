import { useCallback, useEffect, useRef, useState } from "react";

type StorageItem<TValue> = {
  getValue: () => Promise<TValue>;
  setValue: (value: TValue) => Promise<void>;
  watch: (callback: (value: TValue) => void) => () => void;
};

type Updater<TValue> = (value: TValue | null) => TValue;

type StorageValueUpdater<TValue> = TValue | Updater<TValue>;

const isUpdater = <TValue>(
  value: StorageValueUpdater<TValue>
): value is Updater<TValue> => typeof value === "function";

export function useStorageItem<TValue>(item: StorageItem<TValue>) {
  const [value, setValue] = useState<TValue | null>(null);
  const valueRef = useRef<TValue | null>(null);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    let mounted = true;
    let receivedWatchValue = false;

    const applyValue = (nextValue: TValue) => {
      valueRef.current = nextValue;
      setValue(currentValue =>
        Object.is(currentValue, nextValue) ? currentValue : nextValue
      );
    };

    const unwatch = item.watch(nextValue => {
      receivedWatchValue = true;

      if (!mounted) {
        return;
      }

      applyValue(nextValue);
    });

    void item.getValue().then(nextValue => {
      if (!mounted) {
        return;
      }

      if (receivedWatchValue && !Object.is(valueRef.current, nextValue)) {
        return;
      }

      if (Object.is(valueRef.current, nextValue)) {
        return;
      }

      applyValue(nextValue);
    });

    return () => {
      mounted = false;
      unwatch();
    };
  }, [item]);

  const setStoredValue = useCallback(
    async (nextValueOrUpdater: StorageValueUpdater<TValue>) => {
      const nextValue = isUpdater(nextValueOrUpdater)
        ? nextValueOrUpdater(valueRef.current)
        : nextValueOrUpdater;

      valueRef.current = nextValue;
      setValue(nextValue);
      await item.setValue(nextValue);
    },
    [item]
  );

  return [value, setStoredValue] as const;
}
