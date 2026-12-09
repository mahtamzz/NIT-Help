const UNIT_MULTIPLIERS_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
};

/**
 * Parses JWT-style duration strings (e.g. "15m", "7d", "900") into milliseconds.
 * Plain numbers follow JWT convention (seconds).
 */
export function parseDurationToMs(raw: string | undefined, fallbackMs: number): number {
  if (!raw) {
    return fallbackMs;
  }

  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    return fallbackMs;
  }

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds * 1000) : fallbackMs;
  }

  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)$/);
  if (!match) {
    return fallbackMs;
  }

  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = UNIT_MULTIPLIERS_MS[unit];
  if (!Number.isFinite(amount) || amount <= 0 || !multiplier) {
    return fallbackMs;
  }

  return Math.floor(amount * multiplier);
}
