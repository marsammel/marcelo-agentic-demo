import { describe, expect, it } from 'vitest'
import { chooseApi } from '../lib/api'

// Source of every expected value: runs/M3d-commons-io-clients/change.md, "Shared by T1 and T3" and H-1.
// chooseApi returns `modern` only when `app` is exactly `modern` and that address isn't empty; otherwise `legacy`.

// Not the real addresses, so an implementation that hard-codes them fails.
const LEGACY = 'http://legacy.example.test:1111'
const MODERN = 'http://modern.example.test:2222'
const OTHER = 'http://other.example.test:3333'

describe('chooseApi', () => {
  it.each(['?app=modern', '?zoom=3&app=modern', '?app=modern&zoom=3'])('answers modern for %j', (search) => {
    expect(chooseApi(search, LEGACY, MODERN)).toBe(MODERN)
  })

  it.each(['', '?', '?zoom=3'])('answers legacy when there is no app: %j', (search) => {
    expect(chooseApi(search, LEGACY, MODERN)).toBe(LEGACY)
  })

  it.each([
    '?app=',
    '?app=legacy',
    '?app=other',
    '?app=Modern',
    '?app=MODERN',
    '?app=modern2',
    '?app=notmodern',
    '?app=modern%20',
    '?application=modern',
    '?webapp=modern',
    '?modern',
    '?next=app%3Dmodern',
  ])('answers legacy when app is not exactly modern: %j', (search) => {
    expect(chooseApi(search, LEGACY, MODERN)).toBe(LEGACY)
  })

  it.each([
    `?app=${OTHER}`,
    `?app=${encodeURIComponent(OTHER)}`,
    `?app=${encodeURIComponent(MODERN)}`,
  ])('answers legacy for an address given as app: %j', (search) => {
    expect(chooseApi(search, LEGACY, MODERN)).toBe(LEGACY)
  })

  it('never takes an address from the URL', () => {
    const address = encodeURIComponent(OTHER)
    const rest = `api=${address}&url=${address}&legacy=${address}&modern=${address}`
    expect(chooseApi(`?${rest}`, LEGACY, MODERN)).toBe(LEGACY)
    expect(chooseApi(`?app=modern&${rest}`, LEGACY, MODERN)).toBe(MODERN)
  })

  it.each([undefined, ''])('answers legacy for modern when the modern address is %j', (modern) => {
    expect(chooseApi('?app=modern', LEGACY, modern)).toBe(LEGACY)
  })
})
