import {
  formatDateTimeInTimeZone,
  getCalendarDayDiff,
  getDayKey,
} from "@/features/timezone/lib/date-format";

export const formatDateTime = (value: string | null, timeZone: string) => {
  if (!value) {
    return "Never";
  }
  return formatDateTimeInTimeZone({
    value,
    timeZone,
    options: {
      dateStyle: "medium",
      timeStyle: "short",
    },
  });
};

export type ActivityRow = {
  id: string;
  address: string;
  createdAt: string | null;
  createdAtMs: number | null;
  lastReceivedAt: string | null;
  lastReceivedAtMs: number | null;
  recentActivityMs: number;
  expiresAt: string | null;
};

export const formatRelativeTimestamp = (
  value: string | null,
  timeZone: string
) => {
  if (!value) {
    return "Never";
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return "Never";
  }

  const now = new Date();
  const diffMs = now.getTime() - parsedDate.getTime();

  if (diffMs < 60_000) {
    return "Just now";
  }

  const calendarDayDiff = getCalendarDayDiff({
    value,
    timeZone,
    now,
  });

  if (diffMs < 60 * 60 * 1000 && calendarDayDiff === 0) {
    return `${Math.max(1, Math.floor(diffMs / (60 * 1000)))}m ago`;
  }

  if (diffMs < 24 * 60 * 60 * 1000 && calendarDayDiff === 0) {
    return `${Math.max(1, Math.floor(diffMs / (60 * 60 * 1000)))}h ago`;
  }

  if (calendarDayDiff === 1) {
    return "Yesterday";
  }

  if ((calendarDayDiff ?? Number.POSITIVE_INFINITY) < 7) {
    return formatDateTimeInTimeZone({
      value,
      timeZone,
      options: {
        weekday: "short",
      },
      fallback: "Recent",
    });
  }

  const nowDayKey = getDayKey(now, timeZone);
  const dateDayKey = getDayKey(value, timeZone);
  const isCurrentYear = Boolean(
    nowDayKey && dateDayKey && nowDayKey.slice(0, 4) === dateDayKey.slice(0, 4)
  );

  return formatDateTimeInTimeZone({
    value,
    timeZone,
    options: isCurrentYear
      ? {
          month: "short",
          day: "numeric",
        }
      : {
          month: "short",
          day: "numeric",
          year: "numeric",
        },
    fallback: "Recent",
  });
};

export const formatRelativeExpiry = (value: string) => {
  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  const diffMs = parsedDate.getTime() - Date.now();
  const absMs = Math.abs(diffMs);
  const isFuture = diffMs > 0;

  const makeLabel = (amount: number, unit: string) =>
    isFuture ? `Expires in ${amount}${unit}` : `Expired ${amount}${unit} ago`;

  if (absMs < 60 * 1000) {
    return isFuture ? "Expires soon" : "Expired just now";
  }

  if (absMs < 60 * 60 * 1000) {
    return makeLabel(Math.max(1, Math.floor(absMs / (60 * 1000))), "m");
  }

  if (absMs < 24 * 60 * 60 * 1000) {
    return makeLabel(Math.max(1, Math.floor(absMs / (60 * 60 * 1000))), "h");
  }

  if (absMs < 30 * 24 * 60 * 60 * 1000) {
    return makeLabel(
      Math.max(1, Math.floor(absMs / (24 * 60 * 60 * 1000))),
      "d"
    );
  }

  return isFuture ? "Expiring later" : "Expired";
};
