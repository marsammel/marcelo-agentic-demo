/** A device whose latest position is older than this is stale. The only place the threshold is defined. */
export const STALE_THRESHOLD_MS = 30_000

/** Tooltip text for the stale badge, derived from the threshold so the copy cannot drift. */
export const STALE_BADGE_TITLE = `No update for over ${STALE_THRESHOLD_MS / 1000} s`

/**
 * True when `now - recordedAt` is strictly greater than `thresholdMs` ("older than").
 * Future or unparseable timestamps are never stale.
 */
export function isStale(recordedAt: string, now: number, thresholdMs: number = STALE_THRESHOLD_MS): boolean {
  const recorded = Date.parse(recordedAt)
  if (Number.isNaN(recorded)) return false
  const age = now - recorded
  if (age < 0) return false
  return age > thresholdMs
}
