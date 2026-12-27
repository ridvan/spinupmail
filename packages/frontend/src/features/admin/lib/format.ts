export const formatNumber = (value: number) => value.toLocaleString();

export const formatDate = (value: string | Date | null | undefined) => {
  if (!value) {
    return "Never";
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Unknown";
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

const formatPercent = (value: number) =>
  new Intl.NumberFormat(undefined, {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(value);

export const formatSignedNumber = (value: number) =>
  `${value > 0 ? "+" : ""}${formatNumber(value)}`;

export const getTrendDetail = (current: number, previous: number) => {
  const delta = current - previous;
  if (previous === 0) {
    return delta > 0
      ? `${formatSignedNumber(delta)} vs previous 30d`
      : "No change";
  }
  return `${formatPercent(delta / previous)} vs previous 30d`;
};
