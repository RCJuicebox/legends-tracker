// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, type ComponentType, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../src/main/storeCore'
import { DEFAULT_CHARACTER } from '../../src/shared/types'
import type { AppState } from '../../src/shared/ipc'
import { buildWorldMap, withCasts, type WorldFiles } from '../../src/features/worldmap/core'

// Play › World Map drawn from the map the game's files give (tests/fixtures/worldmap.json): a block
// for every zone, the block the player is in marked, a zone chosen from the keyboard and from its
// card's links, the filters, and the lists beside the map.

const files = JSON.parse(readFileSync(join(__dirname, '../fixtures/worldmap.json'), 'utf8')) as WorldFiles
const map = withCasts(buildWorldMap(files), ['Ring of North Karana'])

const appState: AppState = {
  settings: { ...defaultSettings(), modules: { worldmap: true } },
  status: { watching: true, logFile: '', character: 'Kelwyn', zone: 'The Lavastorm Mountains', spellsLoaded: 0, spellError: '', lastLineAt: 0, logSize: 0 },
  timers: [],
  feed: [],
  archive: { busy: false, message: '', pendingUntilGameExits: [], gameRunning: false, liveRotation: 'unknown' },
  character: DEFAULT_CHARACTER,
  characterKey: 'Kelwyn_neriak',
  voices: [],
  speechError: '',
  kokoro: { state: 'absent', fraction: null, error: '' },
  arranging: false,
  devices: [],
  triggerErrors: [],
  hotkeysTaken: []
}
const asked: unknown[][] = []
const invoke = vi.fn((channel: string, ...args: unknown[]) => {
  if (channel === 'app:state') return Promise.resolve(structuredClone(appState))
  if (channel === 'worldmap:map') return (asked.push(args), Promise.resolve(structuredClone(map)))
  return new Promise(() => {})
})

let StateProvider: ComponentType<{ children: ReactNode }>
let WorldMap: ComponentType
beforeAll(async () => {
  Object.assign(window, { eql: { invoke, send: vi.fn(), on: vi.fn(() => () => {}) }, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) })
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  ;({ StateProvider } = await import('../../src/renderer/src/state'))
  ;({ WorldMap } = (await import('../../src/features/worldmap/page')) as unknown as { WorldMap: ComponentType })
})

let root: Root | null = null
let host: HTMLElement | null = null
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = host = null
  localStorage.clear()
})

async function draw(): Promise<HTMLElement> {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () =>
    root!.render(
      <StateProvider>
        <WorldMap />
      </StateProvider>
    )
  )
  for (let i = 0; i < 50 && !host.querySelector('.wm-blk'); i++) await act(async () => new Promise((r) => setTimeout(r, 10)))
  return host
}
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
const blockOf = (h: HTMLElement, id: string) => h.querySelector<HTMLButtonElement>(`.wm-blk[data-z="${id}"]`)!
const button = (h: Element, text: string) => [...h.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)

describe('Play › World Map', () => {
  it('draws every zone in play as a block, with the one the player is in marked', async () => {
    const h = await draw()
    // The character being played is the one whose casts are marked.
    expect(asked.at(-1)).toEqual(['Kelwyn_neriak'])
    expect(h.querySelector('.lead')?.textContent).toContain('105 zones in play')
    expect(h.querySelectorAll('.wm-blk')).toHaveLength(105)
    expect(h.querySelectorAll('.wm-walk')).toHaveLength(113)
    // Eight hops, and the stub to each of the two tags.
    expect(h.querySelectorAll('.wm-tl')).toHaveLength(10)
    expect([...h.querySelectorAll('.wm-tag')].map((t) => t.textContent)).toEqual(['to East Freeport', 'to South Qeynos'])
    expect([...h.querySelectorAll('.wm-blk.here')].map((b) => b.textContent)).toEqual(['Lavastorm Mountains'])
    // A port's badge, in its class: North Karana has a druid's and a wizard's.
    expect([...blockOf(h, 'northkarana').querySelectorAll('.wm-bg')].map((b) => b.className)).toEqual(['wm-bg druid', 'wm-bg wizard'])
    expect(h.querySelector('.wm-float')).toBeNull()
  })

  it('chooses a zone from the keyboard, and goes on from its card', async () => {
    const h = await draw()
    await click(blockOf(h, 'oasis'))
    const card = h.querySelector<HTMLElement>('.wm-float')!
    expect(card.querySelector('h3')?.textContent).toBe('Oasis of Marr')
    expect([...card.querySelectorAll('.wm-links')][0].textContent).toBe('Northern Desert of RoSouthern Desert of RoPlane of HateTimorous Deep')
    expect(card.textContent).toContain('stands at /loc 882, -813')
    expect(blockOf(h, 'oasis').classList.contains('sel')).toBe(true)
    // Its lines stand out: three zone lines and the hop to Timorous Deep.
    expect(h.querySelectorAll('.wm-walk.on')).toHaveLength(3)
    expect(h.querySelectorAll('.wm-tl.on')).toHaveLength(1)
    await click(button(card, 'Timorous Deep'))
    expect(h.querySelector('.wm-float h3')?.textContent).toBe('Timorous Deep')
    expect(h.querySelectorAll('.wm-float .wm-npc')).toHaveLength(2)
    // The Hole's one-way portals are on its card, and their far ends are outlined.
    await click(blockOf(h, 'hole'))
    expect(h.querySelector('.wm-float')?.textContent).toContain('One-way portals out')
    expect([...h.querySelectorAll('.wm-blk.target')].map((b) => b.getAttribute('data-z'))).toEqual(['neriakc', 'erudnint'])
    await click(h.querySelector('.wm-x'))
    expect(h.querySelector('.wm-float')).toBeNull()
  })

  it('lists the ports a zone has, with the cast one marked', async () => {
    const h = await draw()
    await click(blockOf(h, 'northkarana'))
    const card = h.querySelector<HTMLElement>('.wm-float')!
    expect([...card.querySelectorAll('.wm-sp.cast')].map((s) => s.textContent)).toEqual(['Ring of North Karana 15'])
    expect(card.textContent).toContain('lands at /loc -2706, -1494')
  })

  it('filters what is shown, and remembers it', async () => {
    const h = await draw()
    const world = h.querySelector('.wm-world')!
    expect(world.className).toBe('wm-world')
    await click(button(h, 'Translocators'))
    await click(button(h, 'Druid'))
    expect(world.className).toBe('wm-world no-druid no-tl')
    await click(button(h, 'Lists'))
    const side = h.querySelector<HTMLElement>('.wm-side')!
    // With the translocators off their list goes too, and no druid port is listed.
    expect(side.textContent).not.toContain('Hail one to travel')
    expect(side.querySelectorAll('.wm-row.druid')).toHaveLength(0)
    expect(side.querySelectorAll('.wm-row.wizard').length).toBeGreaterThan(5)
    await click(button(h, 'Translocators'))
    expect(side.textContent).toContain('Hail one to travel')
    expect(side.querySelectorAll('.wm-trow')).toHaveLength(12)
    // A row of the list goes to its zone.
    await click(side.querySelector('.wm-trow'))
    expect(h.querySelector('.wm-float h3')?.textContent).toBe('Butcherblock Mountains')
    expect(JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.includes('worldmap.show'))!)!)).toMatchObject({ druid: false, tl: true })
  })
})
