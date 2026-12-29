/** Delay before the next poll: base interval when healthy, exponential backoff (capped) after failures. */
export function nextPollDelay(failures: number, baseMs = 2000, maxMs = 30000): number {
  if (failures <= 0) return baseMs
  return Math.min(maxMs, baseMs * 2 ** failures)
}

/** "just now", "12s ago", "3m ago", "2h ago". */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const secs = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (secs < 3) return 'just now'
  if (secs < 60) return `${secs}s ago`
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`
  return `${Math.floor(secs / 3600)}h ago`
}
