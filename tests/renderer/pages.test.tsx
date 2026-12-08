// @vitest-environment jsdom
import { act, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../src/main/storeCore'
import { DEFAULT_CHARACTER } from '../../src/shared/types'
import type { AppState } from '../../src/shared/ipc'
import type { PageId } from '../../src/renderer/src/main'

// Each page drawn once with nothing from the main process yet and once with every call failing: a
// hook called out of order, or a page reading what has not arrived, throws here rather than on a
// player's screen. Every tab a page has is opened too: what is a tab of Settings or Motes is drawn there.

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

/** What every call other than app:state does: never answers, or fails. */
let mode: 'pending' | 'fail' = 'pending'

const bridge = {
  invoke: vi.fn((channel: string) => {
    if (channel === 'app:state') return Promise.resolve(structuredClone(appState))
    return mode === 'pending' ? new Promise(() => {}) : Promise.reject(new Error(`${channel} is not answered here`))
  }),
  send: vi.fn(),
  on: vi.fn(() => () => {})
}

type Page = ComponentType<{ go: (p: PageId) => void }>

/** The window's pages, as main.tsx imports them. */
const PAGE_NAMES = [
  'Dashboard',
  'DamageMeter',
  'Buffs',
  'Respawns',
  'Motes',
  'Achievements',
  'Stats',
  'Gear',
  'Tradeskills',
  'Loot',
  'Spells',
  'Triggers',
  'Settings',
  // The feature modules' pages, from the list the shell draws them from (src/features/pages.tsx).
  'Factions',
  'Slayer',
  'Hunter',
  'Sky',
  'Epics',
  'SpellQuests',
  'Reincarnation',
  'Collections'
]
let pages: Record<string, Page>
let StateProvider: ComponentType<{ children: React.ReactNode }>

beforeAll(async () => {
  // The bridge is read when api.ts is first imported, so it is in place before any page is.
  Object.assign(window, { eql: bridge, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  ;({ StateProvider } = await import('../../src/renderer/src/state'))
  pages = {
    Dashboard: (await import('../../src/renderer/src/pages/Dashboard')).Dashboard,
    DamageMeter: (await import('../../src/renderer/src/pages/DamageMeter')).DamageMeter,
    Buffs: (await import('../../src/renderer/src/pages/Buffs')).Buffs,
    Respawns: (await import('../../src/renderer/src/pages/Respawns')).Respawns,
    Motes: (await import('../../src/renderer/src/pages/Motes')).Motes,
    Achievements: (await import('../../src/renderer/src/pages/Achievements')).Achievements,
    Stats: (await import('../../src/renderer/src/pages/Stats')).Stats,
    Gear: (await import('../../src/renderer/src/pages/Gear')).Gear,
    Tradeskills: (await import('../../src/renderer/src/pages/Tradeskills')).Tradeskills,
    Loot: (await import('../../src/renderer/src/pages/Loot')).Loot,
    Spells: (await import('../../src/renderer/src/pages/Spells')).Spells,
    Triggers: (await import('../../src/renderer/src/pages/Triggers')).Triggers,
    Settings: (await import('../../src/renderer/src/pages/Settings')).Settings,
    ...Object.fromEntries(Object.values((await import('../../src/features/pages')).FEATURE_ELEMENTS).map((el) => [el.name, el as unknown as Page]))
  }
})

let root: Root | null = null
let host: HTMLElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = host = null
  localStorage.clear()
})

/** Draws the page, opens each of its tabs, and returns what went wrong on the way and the tabs opened. */
async function draw(Page: Page): Promise<{ errors: string[]; tabs: string[] }> {
  const errors: string[] = []
  const opened = new Set<string>()
  const said = (e: unknown) =>
    errors.push(
      e instanceof Error
        ? `${e.message}
${e.stack ?? ''}`
        : String(e)
    )
  const consoleError = vi.spyOn(console, 'error').mockImplementation((...args) => said(args.map(String).join(' ')))
  try {
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host, { onUncaughtError: said, onCaughtError: said, onRecoverableError: said })
    await act(async () =>
      root!.render(
        <StateProvider>
          <main>
            <Page go={() => {}} />
          </main>
        </StateProvider>
      )
    )
    // Past the app's own loading line: the page itself drew something, if only its own loading line.
    expect(host.querySelector('main')?.childElementCount, `the page, in ${host.innerHTML.slice(0, 300)}`).toBeGreaterThan(0)
    // Tabs, opened one after another; a tab may bring tabs of its own, opened while the list grows.
    for (let tab = nextTab(host, opened); tab; tab = nextTab(host, opened)) {
      opened.add(tabName(tab))
      await act(async () => tab.click())
    }
  } finally {
    consoleError.mockRestore()
  }
  return { errors, tabs: [...opened] }
}

const tabName = (t: HTMLElement) => `${t.closest('[role="tablist"]')?.getAttribute('aria-label') ?? ''}/${t.textContent}`
const nextTab = (host: HTMLElement, opened: Set<string>) => [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => !opened.has(tabName(t))) ?? null

describe('every page draws', () => {
  it('covers every page the window has', () => {
    // The shell's own pages as main.tsx imports them, and the feature modules' as features/pages.tsx does.
    const read = (f: string) => readFileSync(join(__dirname, '../../src', f), 'utf8')
    const shellPages = [...read('renderer/src/main.tsx').matchAll(/^import \{ (\w+) \} from '\.\/pages\/\w+'$/gm)].map((m) => m[1])
    const featurePages = [...read('features/pages.tsx').matchAll(/^import \{ (\w+) \} from '\.\/\w+\/\w*[pP]age'$/gm)].map((m) => m[1])
    const drawn = [...shellPages, ...featurePages]
    expect(drawn.sort()).toEqual([...PAGE_NAMES].sort())
    expect(Object.keys(pages).sort()).toEqual([...PAGE_NAMES].sort())
  })

  it('opens a page’s tabs', async () => {
    mode = 'pending'
    expect((await draw(pages.Motes)).tabs).toEqual([
      'Motes view/Runs',
      'Motes view/Crawl route',
      'Motes view/Crawl XP',
      'Motes view/Best merge',
      'Motes view/Merge planner',
      'Motes view/Spell upgrades',
      'Motes view/Best upgrade'
    ])
    expect((await draw(pages.Settings)).tabs).toEqual([
      'Settings view/General',
      'Settings view/Modules',
      'Settings view/Game and logs',
      'Settings view/Overlays',
      'Settings view/Audio',
      'Settings view/Game UI',
      'Settings view/Data and support'
    ])
    // Triggers draws its tabs once its list is read: tests/renderer/modulesPage.test.tsx opens them.
    expect((await draw(pages.Spells)).tabs).toEqual(['Spell Timers view/Your spells', 'Spell Timers view/Defaults and cues', 'Spell Timers view/Durations'])
  })

  for (const which of ['pending', 'fail'] as const)
    describe(which === 'pending' ? 'before the main process answers' : 'when every call fails', () => {
      it.each(PAGE_NAMES)('%s', async (name) => {
        mode = which
        expect((await draw(pages[name])).errors).toEqual([])
      })
    })
})
