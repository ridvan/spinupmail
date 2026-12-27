import {
  formatDateTimeInTimeZone,
  getCalendarDayDiff,
  getDayKey,
} from "@/features/timezone/lib/date-format";

export const formatExactDateTime = (value: string | null, timeZone: string) => {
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
    fallback: "Never",
  });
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
  const calendarDayDiff = getCalendarDayDiff({
    value,
    timeZone,
    now,
  });

  if (diffMs < 60_000) {
    return "Just now";
  }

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
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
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
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }
      : {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        },
    fallback: "Recent",
  });
};
