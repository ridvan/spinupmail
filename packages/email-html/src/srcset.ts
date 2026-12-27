import type { UrlPolicy } from "./urls";

export type SrcsetCandidate = {
  descriptor: string;
  url: string;
};

const DESCRIPTOR_PATTERN = /^\d+(?:\.\d+)?[wx]$/i;

const parseCandidate = (value: string): SrcsetCandidate | null => {
  const [url, descriptor = "", ...rest] = value.trim().split(/\s+/);
  if (!url || rest.length > 0) {
    return null;
  }
  if (descriptor && !DESCRIPTOR_PATTERN.test(descriptor)) {
    return null;
  }

  return { url, descriptor };
};

/** Returns null when the value is malformed. */
export const parseSrcset = (value: string): Array<SrcsetCandidate> | null => {
  const candidates: Array<SrcsetCandidate> = [];
  let buffer = "";

  for (const segment of value.split(",")) {
    buffer = buffer ? `${buffer},${segment}` : segment;

    const candidate = parseCandidate(buffer);
    if (!candidate) {
      continue;
    }
    // A data URL contains a comma of its own, so this one is still incomplete.
    if (/^data:/i.test(candidate.url) && !candidate.url.includes(",")) {
      continue;
    }

    candidates.push(candidate);
    buffer = "";
  }

  if (buffer.trim()) {
    const candidate = parseCandidate(buffer);
    if (!candidate) {
      return null;
    }
    candidates.push(candidate);
  }

  return candidates;
};

export const formatSrcset = (candidates: Array<SrcsetCandidate>) =>
  candidates
    .map(({ url, descriptor }) => (descriptor ? `${url} ${descriptor}` : url))
    .join(", ");

export const sanitizeSrcset = (value: string, applyUrlPolicy: UrlPolicy) => {
  const candidates = (parseSrcset(value) ?? []).flatMap(candidate => {
    const url = applyUrlPolicy(candidate.url);
    return url ? [{ ...candidate, url }] : [];
  });

  return candidates.length > 0 ? formatSrcset(candidates) : null;
};
