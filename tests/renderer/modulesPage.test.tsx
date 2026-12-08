// @vitest-environment jsdom
import { act, type ComponentType, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../src/main/storeCore'
import { DEFAULT_CHARACTER } from '../../src/shared/types'
import type { AppSettings } from '../../src/shared/types'
import type { AppState } from '../../src/shared/ipc'
import type { PageId } from '../../src/renderer/src/main'

// Settings › Modules drawn from the module list: each module's switch saves its own switch only, one
// built on another says it waits and offers the other's switch, and the defaults come back in one go.
// And what a module's switch takes out of the pages that are always there: the tabs that are its own.

const appState: AppState = {
  settings: defaultSettings(),
  status: { watching: false, logFile: '', character: '', zone: '', spellsLoaded: 0, spellError: '', lastLineAt: 0, logSize: 0 },
  timers: [],
  feed: [],
  archive: { busy: false, message: '', pendingUntilGameExits: [], gameRunning: false, liveRotation: 'unknown' },
  character: DEFAULT_CHARACTER,
  characterKey: '',
  voices: [],
  speechError: '',
  kokoro: { state: 'absent', fraction: null, error: '' },
  arranging: false,
  devices: [],
  triggerErrors: [],
  hotkeysTaken: []
}

const saved: AppSettings[] = []
const invoke = vi.fn((channel: string, ...args: unknown[]) => {
  if (channel === 'app:state') return Promise.resolve(structuredClone(appState))
  if (channel === 'settings:save') return (saved.push(args[0] as AppSettings), Promise.resolve())
  if (channel === 'triggers:get') return Promise.resolve([])
  return new Promise(() => {})
})

type Page = ComponentType<{ go: (p: PageId) => void }>
let StateProvider: ComponentType<{ children: ReactNode }>
let GoContext: React.Context<((p: PageId, tab?: string) => void) | null>
let Modules: ComponentType
let Triggers: Page
let Motes: Page
let Loot: Page

beforeAll(async () => {
  Object.assign(window, { eql: { invoke, send: vi.fn(), on: vi.fn(() => () => {}) }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  ;({ StateProvider } = await import('../../src/renderer/src/state'))
  ;({ GoContext } = (await import('../../src/renderer/src/nav')) as unknown as { GoContext: typeof GoContext })
  ;({ Modules } = await import('../../src/renderer/src/pages/Modules'))
  ;({ Triggers } = (await import('../../src/renderer/src/pages/Triggers')) as unknown as { Triggers: Page })
  ;({ Motes } = (await import('../../src/renderer/src/pages/Motes')) as unknown as { Motes: Page })
  ;({ Loot } = (await import('../../src/renderer/src/pages/Loot')) as unknown as { Loot: Page })
})

let root: Root | null = null
let host: HTMLElement | null = null
const went: [PageId, string?][] = []

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = host = null
  saved.length = went.length = 0
  localStorage.clear()
})

async function draw(page: ReactNode, modules: Record<string, boolean> = {}, patch: (s: AppSettings) => void = () => {}): Promise<HTMLElement> {
  appState.settings = { ...defaultSettings(), modules }
  patch(appState.settings)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () =>
    root!.render(
      <StateProvider>
        <GoContext.Provider value={(p, tab) => void went.push([p, tab])}>{page}</GoContext.Provider>
      </StateProvider>
    )
  )
  for (let i = 0; i < 50 && !host.querySelector('h1, h2'); i++) await act(async () => new Promise((r) => setTimeout(r, 10)))
  return host
}

const card = (h: HTMLElement, name: string) => [...h.querySelectorAll<HTMLElement>('.module-card')].find((c) => c.querySelector('.module-name')?.textContent === name)!
const moduleSwitch = (h: HTMLElement, name: string) => card(h, name).querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${name}"]`)!
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
const tabs = (h: HTMLElement) => [...h.querySelectorAll('[role="tab"]')].map((t) => t.textContent)
const button = (h: Element, text: string) => [...h.querySelectorAll('button')].find((b) => b.textContent === text)

describe('Settings › Modules', () => {
  it('lists every module under its sidebar group, with where it stands and what is always on', async () => {
    const h = await draw(<Modules />)
    expect([...h.querySelectorAll('.module-group h2')].map((x) => x.textContent)).toEqual(['Play', 'Character', 'Goals', 'Cues'])
    expect(h.querySelectorAll('.module-card')).toHaveLength(13)
    expect(h.textContent).toContain('9 of 13 at work')
    expect(h.textContent).toContain('Always on: Live, Damage Meter, Loot and Respawns')
    expect(card(h, 'Slayer').querySelector('.module-state')?.textContent).toBe('On')
    expect(card(h, 'Plane of Sky').querySelector('.module-state')?.textContent).toBe('Off')
    expect(moduleSwitch(h, 'Plane of Sky').getAttribute('aria-checked')).toBe('false')
    // On with nothing set up inside it is said apart from on.
    expect(card(h, 'Loot phone alert').querySelector('.module-state')?.textContent).toBe('On, idle')
    expect(card(h, 'Loot phone alert').textContent).toContain('Not sending: switch it on below.')
    // Nothing was changed, so there is nothing to put back.
    expect(button(h, 'Back to the defaults')?.disabled).toBe(true)
  })

  it('saves one switch at a time, and opens a module’s page', async () => {
    const h = await draw(<Modules />)
    await click(moduleSwitch(h, 'Plane of Sky'))
    expect(saved.at(-1)?.modules).toEqual({ sky: true })
    expect(card(h, 'Plane of Sky').querySelector('.module-state')?.textContent).toBe('On')
    expect(h.textContent).toContain('10 of 13 at work')
    await click(button(card(h, 'Plane of Sky'), 'Open'))
    expect(went).toEqual([['sky', undefined]])
    await click(moduleSwitch(h, 'Tradeskills'))
    expect(saved.at(-1)?.modules).toEqual({ sky: true, tradeskills: false })
    // Off: nowhere to open, and its inner switches are put away with it.
    expect(button(card(h, 'Tradeskills'), 'Open')).toBeUndefined()
  })

  it('says a module waits on the one it is built on, and switches that one on from there', async () => {
    const h = await draw(<Modules />, { slayer: false })
    expect(card(h, 'Slayer').querySelector('.module-state')?.textContent).toBe('Off')
    expect(card(h, 'Hunter').querySelector('.module-state')?.textContent).toBe('Waiting for Slayer')
    // Its own switch still reads on: it was never switched off.
    expect(moduleSwitch(h, 'Hunter').getAttribute('aria-checked')).toBe('true')
    expect(card(h, 'Hunter').textContent).toContain('It is switched on, and waits for Slayer, which it is built on.')
    // What is inside it waits with it.
    expect(card(h, 'Hunter').querySelector<HTMLButtonElement>('.module-parts [role="switch"]')?.disabled).toBe(true)
    expect(h.textContent).toContain('7 of 13 at work')
    await click(button(card(h, 'Hunter'), 'Turn Slayer on'))
    expect(saved.at(-1)?.modules).toEqual({ slayer: true })
    expect(card(h, 'Hunter').querySelector('.module-state')?.textContent).toBe('On')
    expect(card(h, 'Slayer').textContent).toContain('Hunter is built on this, and waits while it is off.')
  })

  it('sets the switches inside a module where the settings already keep them', async () => {
    const h = await draw(<Modules />)
    const part = card(h, 'Hunter').querySelector<HTMLButtonElement>('.module-parts [role="switch"]')!
    const was = part.getAttribute('aria-checked') === 'true'
    await click(part)
    expect(saved.at(-1)?.hunterToasts).toBe(!was)
    expect(saved.at(-1)?.modules).toEqual({})
  })

  it('puts every module back after asking', async () => {
    const h = await draw(<Modules />, { sky: true, slayer: false, crawl: false })
    await click(button(h, 'Back to the defaults'))
    expect(saved).toEqual([])
    await click(button(h.querySelector('.confirm')!, 'Yes'))
    expect(saved.at(-1)?.modules).toEqual({})
    expect(h.textContent).toContain('9 of 13 at work')
  })
})

describe('a module’s tabs on a page that is always there', () => {
  it('Triggers › Health and mana, only while the screen cues are on', async () => {
    expect(tabs(await draw(<Triggers go={() => {}} />))).toEqual(['Triggers', 'Health and mana', 'Import and export'])
    act(() => root?.unmount())
    expect(tabs(await draw(<Triggers go={() => {}} />, { screencues: false }))).toEqual(['Triggers', 'Import and export'])
  })

  it('falls back to the first tab when the one remembered went with its module', async () => {
    localStorage.setItem('lt:triggers.tab', JSON.stringify('screen'))
    const h = await draw(<Triggers go={() => {}} />, { screencues: false })
    expect(h.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Triggers')
    act(() => root?.unmount())
    // And is where it was left once the module is back.
    expect((await draw(<Triggers go={() => {}} />)).querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Health and mana')
  })

  it('Motes › Crawl route and Crawl XP, only while Dungeon crawls is on', async () => {
    expect(tabs(await draw(<Motes go={() => {}} />))).toContain('Crawl route')
    act(() => root?.unmount())
    expect(tabs(await draw(<Motes go={() => {}} />, { crawl: false }))).toEqual(['Runs', 'Best merge', 'Merge planner', 'Spell upgrades', 'Best upgrade'])
  })

  it('Loot › Phone alert, only while the loot phone alert is on', async () => {
    expect(tabs(await draw(<Loot go={() => {}} />))).toContain('Phone alert')
    act(() => root?.unmount())
    expect(tabs(await draw(<Loot go={() => {}} />, { lootalerts: false }))).toEqual([])
  })
})
