/* oxlint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { authClient } from "@/lib/auth";
import {
  normalizeTimeZone,
  resolveEffectiveTimeZone,
} from "@/features/timezone/lib/resolve-timezone";
import type { TimeZoneSource } from "@/features/timezone/lib/resolve-timezone";

type TimezoneContextValue = {
  effectiveTimeZone: string;
  savedTimeZone: string | null;
  sessionTimeZone: string | null;
  source: TimeZoneSource;
  isSaving: boolean;
  error: string | null;
  setTimeZone: (timeZone: string) => Promise<void>;
  clearTimeZone: () => Promise<void>;
};

const TimezoneContext = createContext<TimezoneContextValue | null>(null);

const readTimeZone = (source: { timezone?: string | null } | null) =>
  source?.timezone ? normalizeTimeZone(source.timezone) : null;

export const TimezoneProvider = ({ children }: { children: ReactNode }) => {
  const { user, session, refreshSession } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const savedTimeZone = readTimeZone(user);
  const sessionTimeZone = readTimeZone(session?.session ?? null);

  const resolved = useMemo(
    () =>
      resolveEffectiveTimeZone({
        userTimeZone: savedTimeZone,
        sessionTimeZone,
      }),
    [savedTimeZone, sessionTimeZone]
  );

  const persistTimezone = useCallback(
    async (timezone: string | null) => {
      setIsSaving(true);
      setError(null);

      try {
        const result = await authClient.updateUser({ timezone });
        if (result.error) {
          throw new Error(result.error.message || "Unable to update timezone");
        }
        await refreshSession();
      } catch (persistError) {
        setError(
          persistError instanceof Error
            ? persistError.message
            : "Unable to update timezone"
        );
        throw persistError;
      } finally {
        setIsSaving(false);
      }
    },
    [refreshSession]
  );

  const setTimeZone = useCallback(
    async (timeZone: string) => {
      const normalizedTimeZone = normalizeTimeZone(timeZone);
      if (!normalizedTimeZone) {
        const invalidTimeZoneError = new Error("Invalid timezone selected");
        setError(invalidTimeZoneError.message);
        throw invalidTimeZoneError;
      }

      await persistTimezone(normalizedTimeZone);
    },
    [persistTimezone]
  );

  const clearTimeZone = useCallback(async () => {
    await persistTimezone(null);
  }, [persistTimezone]);

  const value = useMemo<TimezoneContextValue>(
    () => ({
      effectiveTimeZone: resolved.timeZone,
      savedTimeZone,
      sessionTimeZone,
      source: resolved.source,
      isSaving,
      error,
      setTimeZone,
      clearTimeZone,
    }),
    [
      clearTimeZone,
      error,
      isSaving,
      resolved.source,
      resolved.timeZone,
      savedTimeZone,
      sessionTimeZone,
      setTimeZone,
    ]
  );

  return (
    <TimezoneContext.Provider value={value}>
      {children}
    </TimezoneContext.Provider>
  );
};

export const useTimezone = () => {
  const context = useContext(TimezoneContext);
  if (!context) {
    throw new Error("useTimezone must be used within TimezoneProvider");
  }
  return context;
};
