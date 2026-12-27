import {
  ADDRESS_LOCAL_PART_MAX_LENGTH,
  addressPartRegex,
  hasReservedLocalPartKeyword,
} from "@/features/addresses/schemas/address-form";

const RANDOM_LOCAL_PART_PRIMARY_WORDS = [
  "reply",
  "relay",
  "route",
  "inbox",
  "sender",
  "signal",
  "thread",
  "parcel",
  "letter",
  "dispatch",
  "courier",
  "post",
  "mail",
  "note",
  "drop",
  "queue",
];

const RANDOM_LOCAL_PART_SECONDARY_WORDS = [
  "desk",
  "dock",
  "hub",
  "lane",
  "port",
  "box",
  "bridge",
  "flow",
  "grid",
  "line",
  "pulse",
  "stack",
  "beam",
  "gate",
  "point",
  "room",
];

const getRandomItem = <Item>(items: Array<Item>) =>
  items[Math.floor(Math.random() * items.length)];

const generateRandomSuffix = () =>
  Math.floor(Math.random() * (36 * 36))
    .toString(36)
    .padStart(2, "0");

const buildRandomLocalPart = () =>
  `${getRandomItem(RANDOM_LOCAL_PART_PRIMARY_WORDS)}-${getRandomItem(RANDOM_LOCAL_PART_SECONDARY_WORDS)}-${generateRandomSuffix()}`;

export const generateRandomLocalPart = (
  currentValue = "",
  maxLength = ADDRESS_LOCAL_PART_MAX_LENGTH
) => {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = buildRandomLocalPart();
    if (
      candidate !== currentValue &&
      candidate.length <= maxLength &&
      addressPartRegex.test(candidate) &&
      !hasReservedLocalPartKeyword(candidate)
    ) {
      return candidate;
    }
  }

  const fallbackCandidate =
    ["relay-x1", "note-x1", "queue-x1", "box-x1", "x1"].find(
      candidate => candidate !== currentValue && candidate.length <= maxLength
    ) ?? "";

  return fallbackCandidate || (maxLength > 0 ? "x" : "");
};
