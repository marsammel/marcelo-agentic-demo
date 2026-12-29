import { describe, expect, it } from 'vitest'
import { STALE_THRESHOLD_MS, isStale } from './stale'

const NOW = Date.parse('2026-11-30T12:00:00Z')
const at = (ageMs: number) => new Date(NOW - ageMs).toISOString()
const CUSTOM = 5 * 1000

describe('isStale', () => {
  it('STALE_THRESHOLD_MS_Should_Be30000_When_Imported', () => {
    expect(STALE_THRESHOLD_MS).toBe(30 * 1000)
  })

  it('isStale_Should_BeFalse_When_AgeBelowThreshold', () => {
    expect(isStale(at(STALE_THRESHOLD_MS - 1), NOW)).toBe(false)
    expect(isStale(at(0), NOW)).toBe(false)
  })

  it('isStale_Should_BeFalse_When_AgeEqualsThreshold', () => {
    expect(isStale(at(STALE_THRESHOLD_MS), NOW)).toBe(false)
  })

  it('isStale_Should_BeTrue_When_AgeAboveThreshold', () => {
    expect(isStale(at(STALE_THRESHOLD_MS + 1), NOW)).toBe(true)
  })

  it('isStale_Should_BeFalse_When_RecordedAtInFuture', () => {
    expect(isStale(at(-60 * 1000), NOW)).toBe(false)
  })

  it('isStale_Should_BeFalse_When_RecordedAtUnparseable', () => {
    expect(isStale('not-a-date', NOW)).toBe(false)
  })

  it('isStale_Should_UseCustomThreshold_When_Passed', () => {
    expect(isStale(at(CUSTOM + 1), NOW, CUSTOM)).toBe(true)
    expect(isStale(at(CUSTOM), NOW, CUSTOM)).toBe(false)
    // Default threshold applies when the argument is omitted.
    expect(isStale(at(CUSTOM + 1), NOW)).toBe(false)
    expect(isStale(at(STALE_THRESHOLD_MS + 1), NOW)).toBe(true)
  })
})
