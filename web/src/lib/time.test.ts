import { describe, expect, it } from 'vitest'
import { nextPollDelay, timeAgo } from './time'

describe('nextPollDelay', () => {
  it('uses the base interval when healthy', () => {
    expect(nextPollDelay(0)).toBe(2000)
  })
  it('backs off exponentially after failures', () => {
    expect(nextPollDelay(1)).toBe(4000)
    expect(nextPollDelay(3)).toBe(16000)
  })
  it('never exceeds the cap', () => {
    expect(nextPollDelay(20)).toBe(30000)
  })
})

describe('timeAgo', () => {
  const now = Date.parse('2026-11-30T12:00:00Z')
  it('formats seconds, minutes and hours', () => {
    expect(timeAgo('2026-11-30T11:59:59Z', now)).toBe('just now')
    expect(timeAgo('2026-11-30T11:59:48Z', now)).toBe('12s ago')
    expect(timeAgo('2026-11-30T11:57:00Z', now)).toBe('3m ago')
    expect(timeAgo('2026-11-30T10:00:00Z', now)).toBe('2h ago')
  })
  it('treats future timestamps as just now', () => {
    expect(timeAgo('2026-11-30T12:00:30Z', now)).toBe('just now')
  })
})
