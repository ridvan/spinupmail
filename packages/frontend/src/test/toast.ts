import type { toast } from "sonner";

type ToastPromise = Parameters<typeof toast.promise>[0];

/** Runs what a component handed to `toast.promise`, as Sonner would. */
export const resolveToastPromise = async (promise: ToastPromise) =>
  typeof promise === "function" ? promise() : promise;

/** Stands in for `toast.promise` in tests that mock Sonner. */
export const mockToastPromise = (promise: ToastPromise) => ({
  unwrap: () => resolveToastPromise(promise),
});
