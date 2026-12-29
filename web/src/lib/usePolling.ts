import { useCallback, useEffect, useRef, useState } from 'react'
import { nextPollDelay } from './time'

/**
 * Polls `fetcher` without overlapping requests (the next call is scheduled only after the
 * previous one settles) and backs off exponentially while the API is failing.
 * `refresh()` triggers an immediate poll (e.g. after a mutation).
 */
export function usePolling<T>(fetcher: () => Promise<T>, baseMs = 2000) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  const fetcherRef = useRef(fetcher)

  useEffect(() => {
    fetcherRef.current = fetcher
  }, [fetcher])

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0

    const tick = async () => {
      try {
        const result = await fetcherRef.current()
        if (cancelled) return
        failures = 0
        setData(result)
        setError(null)
      } catch (e) {
        if (cancelled) return
        failures++
        setError(e instanceof Error ? e.message : 'Unknown error')
      }
      if (!cancelled) timer = setTimeout(tick, nextPollDelay(failures, baseMs))
    }

    void tick()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [baseMs, nonce])

  const refresh = useCallback(() => setNonce((n) => n + 1), [])
  return { data, error, refresh }
}
