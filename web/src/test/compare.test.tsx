import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { chooseApi } from '../lib/api'

// Expected values come from runs/M5-demo/change.md (acceptance criteria, "Shared by T1 and T2", T2).
// The one exception is DEFAULT_LEGACY: the fallback in web/src/lib/api.ts, which T2 keeps unchanged.
// All other addresses are made up. The modules of the page are imported inside the tests, so that each
// test fails under its own name while they are missing.
const LEGACY = 'http://legacy.example.test:1111'
const MODERN = 'http://modern.example.test:2222'
const DEFAULT_LEGACY = 'http://localhost:5080'

// main.tsx runs for real; only the browser's root and the single map (Leaflet) are stand-ins.
const page = vi.hoisted(() => ({ rendered: undefined as unknown }))
vi.mock('react-dom/client', () => ({
  createRoot: () => ({
    render: (node: unknown) => {
      page.rendered = node
    },
  }),
}))
vi.mock('../App', async () => {
  const react = await import('react')
  return { default: () => react.createElement('main', null, 'the single map') }
})
const SINGLE_MAP = '<main>the single map</main>'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/** What the web app shows for this page address and these build variables. */
async function openPage(search: string, legacy: string | undefined, modern: string | undefined) {
  vi.stubEnv('VITE_API_URL', legacy)
  vi.stubEnv('VITE_MODERN_API_URL', modern)
  vi.stubGlobal('location', { search })
  vi.stubGlobal('window', { location: { search } })
  vi.stubGlobal('document', { getElementById: () => ({}) })
  vi.resetModules() // the addresses are read once, when the modules load
  page.rendered = undefined
  await import('../main')
  return renderToStaticMarkup(page.rendered as ReactNode)
}

async function sideBySide(legacyUrl: string, modernUrl: string | undefined) {
  const { SideBySide } = await import('../components/SideBySide')
  return renderToStaticMarkup(createElement(SideBySide, { legacyUrl, modernUrl }))
}

interface Element {
  tag: string
  attrs: Record<string, string>
  parent?: Element
  children: (Element | string)[]
}

/** Reads React's static markup, which is always well formed. */
function parse(html: string): Element {
  const root: Element = { tag: '#root', attrs: {}, children: [] }
  let open = root
  for (const [, closing, tag, attrs, text] of html.matchAll(/<(\/?)([\w-]+)((?:[^>"]|"[^"]*")*)>|([^<]+)/g)) {
    if (text !== undefined) open.children.push(text)
    else if (closing) open = open.parent!
    else {
      const element: Element = { tag, attrs: {}, parent: open, children: [] }
      for (const [, name, value] of attrs.matchAll(/([^\s=/]+)(?:="([^"]*)")?/g)) element.attrs[name] = value ?? ''
      open.children.push(element)
      if (!/^(br|hr|img|input|link|meta)$/.test(tag)) open = element
    }
  }
  return root
}

function all(from: Element, match: (e: Element) => boolean): Element[] {
  const below = from.children.flatMap((c) => (typeof c === 'string' ? [] : all(c, match)))
  return match(from) ? [from, ...below] : below
}

const textOf = (e: Element): string => e.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join(' ')
const frames = (e: Element) => all(e, (x) => x.tag === 'iframe')
const headings = (e: Element) => all(e, (x) => x.tag === 'h2').map((h) => textOf(h).trim())
const alerts = (e: Element) => all(e, (x) => x.attrs.role === 'alert')

/** The largest part of the page around a frame that holds nothing of the other app: no other frame, heading or error. */
function panelOf(frame: Element): Element {
  let panel = frame
  while (
    panel.parent &&
    frames(panel.parent).length === 1 &&
    alerts(panel.parent).length === 0 &&
    headings(panel.parent).every((h) => h === frame.attrs.title)
  ) {
    panel = panel.parent
  }
  return panel
}

function expectBothFrames(html: string, legacy: string, modern: string) {
  const root = parse(html)
  expect(frames(root).map((f) => f.attrs.title)).toEqual(['Legacy', 'Modern'])
  expect(headings(root)).toEqual(['Legacy', 'Modern'])
  expect(alerts(root)).toEqual([])

  const [left, right] = frames(root).map(panelOf)
  expect(headings(left)).toEqual(['Legacy'])
  expect(textOf(left)).toContain(legacy)
  expect(textOf(left)).not.toContain(modern)
  expect(headings(right)).toEqual(['Modern'])
  expect(textOf(right)).toContain(modern)
  expect(textOf(right)).not.toContain(legacy)
}

function expectErrorInPlaceOfModern(html: string, legacy: string) {
  const root = parse(html)
  expect(frames(root).map((f) => [f.attrs.title, f.attrs.src])).toEqual([['Legacy', '/?app=legacy']])

  const left = panelOf(frames(root)[0])
  expect(headings(left)).toEqual(['Legacy'])
  expect(textOf(left)).toContain(legacy)

  expect(alerts(root)).toHaveLength(1)
  expect(textOf(alerts(root)[0])).toContain('VITE_MODERN_API_URL')
  // Where the modern frame would be: after the legacy one.
  expect(html.indexOf('role="alert"')).toBeGreaterThan(html.indexOf('<iframe'))
}

it('Web.compare_shows_one_frame_per_app', async () => {
  expectBothFrames(await sideBySide(LEGACY, MODERN), LEGACY, MODERN)
  // Other addresses, so that fixed text cannot pass.
  const other = ['http://old.example.test:3333', 'http://new.example.test:4444'] as const
  expectBothFrames(await sideBySide(...other), ...other)

  // The page itself, opened with ?view=compare, gets the addresses the app was built with.
  const opened = await openPage('?view=compare', LEGACY, MODERN)
  expect(opened).not.toContain(SINGLE_MAP)
  expectBothFrames(opened, LEGACY, MODERN)
  expectBothFrames(await openPage('?view=compare', undefined, MODERN), DEFAULT_LEGACY, MODERN)
})

it('Web.compare_frames_open_the_single_map_of_their_app', async () => {
  const { isCompareView } = await import('../lib/view')
  const found = frames(parse(await sideBySide(LEGACY, MODERN)))
  expect(found.map((f) => f.attrs.src)).toEqual(['/?app=legacy', '/?app=modern'])

  for (const [i, address] of [LEGACY, MODERN].entries()) {
    const { src, srcDoc, srcdoc, sandbox } = found[i].attrs
    const { search } = new URL(src, 'http://page.example.test')
    expect(isCompareView(search)).toBe(false) // or the page would nest itself
    expect(chooseApi(search, LEGACY, MODERN)).toBe(address)
    // Nothing may replace the address or stop the map's scripts and requests.
    expect(srcDoc ?? srcdoc).toBeUndefined()
    if (sandbox !== undefined) {
      expect(sandbox.split(' ')).toEqual(expect.arrayContaining(['allow-scripts', 'allow-same-origin']))
    }
  }
})

it('Web.only_view_compare_opens_the_comparison', async () => {
  const { isCompareView } = await import('../lib/view')
  for (const search of ['?view=compare', '?view=compare&app=modern', '?app=legacy&view=compare']) {
    expect(isCompareView(search), search).toBe(true)
  }
  const others = [
    '', '?', '?view', '?view=', '?view=map', '?view=Compare', '?view=COMPARE', '?view=compare2',
    '?view=compar', '?view=compare%20', '?View=compare', '?preview=compare', '?app=compare',
    '?compare', '?x=view=compare', '?app=legacy', '?app=modern',
  ]
  for (const search of others) expect(isCompareView(search), search).toBe(false)

  for (const search of ['', '?view=map', '?view=Compare', '?app=legacy', '?app=modern']) {
    expect(await openPage(search, LEGACY, MODERN), search).toBe(SINGLE_MAP)
  }
  // The same harness does see the comparison, so the lines above are not passing by default.
  expect(frames(parse(await openPage('?view=compare', LEGACY, MODERN)))).toHaveLength(2)
})

it('Web.compare_without_a_modern_address_shows_an_error', async () => {
  for (const modern of [undefined, '', LEGACY]) {
    expectErrorInPlaceOfModern(await sideBySide(LEGACY, modern), LEGACY)
    expectErrorInPlaceOfModern(await openPage('?view=compare', LEGACY, modern), LEGACY)
  }
  // The modern address equals the legacy one that is used when none was built in.
  expectErrorInPlaceOfModern(await openPage('?view=compare', undefined, DEFAULT_LEGACY), DEFAULT_LEGACY)
})
