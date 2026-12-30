import { afterEach, expect, it, vi } from 'vitest'

// chooseApi.test.ts covers the choice. This covers what feeds it: the page's query and the two build variables.
const LEGACY = 'http://legacy.example.test:1111'
const MODERN = 'http://modern.example.test:2222'

async function apiUrlFor(search: string): Promise<string> {
  vi.stubEnv('VITE_API_URL', LEGACY)
  vi.stubEnv('VITE_MODERN_API_URL', MODERN)
  vi.stubGlobal('location', { search })
  vi.resetModules() // API_URL is read once, when the module loads
  return (await import('../lib/api')).API_URL
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('Web.api_url_is_legacy_by_default', async () => {
  expect(await apiUrlFor('')).toBe(LEGACY)
})

it('Web.api_url_follows_app_modern_in_the_page_address', async () => {
  expect(await apiUrlFor('?app=modern')).toBe(MODERN)
})
