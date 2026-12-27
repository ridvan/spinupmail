const FALLBACK_TIMEZONES = [
  "UTC",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Phoenix",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Asia/Singapore",
  "Australia/Sydney",
];

export const getSupportedTimeZones = () => {
  // Browsers older than ES2022 lack it, whatever the types say.
  if (typeof Intl.supportedValuesOf === "function") {
    try {
      const values = Intl.supportedValuesOf("timeZone");
      if (values.length > 0) {
        return values;
      }
    } catch {
      // Fall through to fallback list.
    }
  }

  return FALLBACK_TIMEZONES;
};
