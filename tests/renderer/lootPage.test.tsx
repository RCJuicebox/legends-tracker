// @vitest-environment jsdom
import { act, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeAll, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../src/main/storeCore'
import { DEFAULT_CHARACTER } from '../../src/shared/types'
import type { AppState } from '../../src/shared/ipc'
import type { MobDrops } from '../../src/core/loot'
import type { CommunityLoot } from '../../src/core/community'
import type { AllMobDrops } from '../../src/core/mobDrops'
import type { ItemPrice } from '../../src/core/chatPrices'

// Loot › By mob's time to kill, and Loot › Chat prices.

const seen = (el: Element) => {
  const c = el.cloneNode(true) as Element
  c.querySelectorAll('.sr-only').forEach((n) => n.remove())
  return c.textContent ?? ''
}

const appState: AppState = {
  settings: defaultSettings(),
  status: { watching: false, logFile: '', character: '', zone: '', spellsLoaded: 0, spellError: '', lastLineAt: 0, logSize: 0 },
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

const mobs: MobDrops[] = [
  {
    mob: 'a ghoul',
    kills: 3,
    items: [],
    speed: {
      n: 3,
      avgMs: 42_000,
      bestMs: 31_000,
      tiers: [
        { tier: null, n: 1, avgMs: 50_000, bestMs: 50_000 },
        { tier: 4, n: 2, avgMs: 38_000, bestMs: 31_000 }
      ]
    }
  },
  { mob: 'a rat', kills: 1, items: [{ item: 'Rat Whiskers', n: 1, perKill: 1 }], speed: null }
]
const items = ['Bone Chips', 'Ghoul Skin', 'Rusty Dagger', 'Ruined Cloak', 'Cracked Skull', 'Dull Ring', 'Golden Hilt', 'Iron Key']
const allTime: AllMobDrops = {
  since: new Date(2026, 7, 7).getTime(),
  mobs: [
    { mob: 'A ghoul', kills: 200, items: items.map((item, i) => (i < 7 ? { item, n: 50 - i, perKill: (50 - i) / 200 } : { item, n: 1, perKill: 1 / 200 })), speed: null },
    { mob: 'Trunt', kills: 0, items: [{ item: 'Short Sword', n: 1, perKill: 0 }], speed: null }
  ]
}
const side = (median: number, n: number) => ({ n, median, low: median / 2, high: median, players: n, lastAt: Date.now(), lastPp: median })
const prices: ItemPrice[] = [
  { key: 'golden hilt', item: 'Golden Hilt', sell: side(2000, 4), buy: null },
  { key: 'lion skin', item: 'Lion Skin', sell: null, buy: side(500, 1) }
]

const community: CommunityLoot = {
  built: Date.now(),
  players: 28,
  mobs: [
    { mob: 'A ghoul', zone: 'Befallen', kills: 900, players: 12, few: false, items: [{ item: 'Bone Chips', n: 450, perKill: 0.5 }], speed: null },
    { mob: 'Gynok Moltor', zone: 'Befallen', kills: 4, players: 1, few: true, items: [], speed: null }
  ]
}

const invoke = vi.fn((channel: string) => {
  switch (channel) {
    case 'app:state':
      return Promise.resolve(structuredClone(appState))
    case 'loot:get':
      return Promise.resolve({ entries: [], coin: {}, sessions: [] })
    case 'loot:byMob':
      return Promise.resolve(mobs)
    case 'loot:byMobAll':
      return Promise.resolve(allTime)
    case 'community:loot':
      return Promise.resolve(community)
    case 'loot:chatPrices':
      return Promise.resolve(prices)
    default:
      return new Promise(() => {})
  }
})

let Loot: ComponentType
let StateProvider: ComponentType<{ children: React.ReactNode }>

beforeAll(async () => {
  Object.assign(window, { eql: { invoke, send: vi.fn(), on: vi.fn(() => () => {}) }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  ;({ StateProvider } = await import('../../src/renderer/src/state'))
  ;({ Loot } = await import('../../src/renderer/src/pages/Loot'))
})

const settle = async (host: Element, until: (t: string) => boolean) => {
  for (let i = 0; i < 20 && !until(seen(host)); i++) await act(async () => new Promise((r) => setTimeout(r, 20)))
}

it('shows each mob’s time to kill, and the chat prices', async () => {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <StateProvider>
        <Loot />
      </StateProvider>
    )
  )
  const button = (t: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === t)!
  await settle(host, (t) => t.includes('By mob'))
  await act(async () => button('By mob').click())
  await settle(host, (t) => t.includes('a ghoul'))
  const text = seen(host)
  expect(text).toContain('a ghoul3 kills0:42 best 0:31 · 2 tiersNothing dropped')
  expect(text).toContain('a rat1 kill–Rat Whiskers ×1')
  expect(host.innerHTML).toContain('D4: 0:38 on average, fastest 0:31, over 2 kills')

  // Recent fights, or the whole log.
  expect(invoke.mock.calls.some(([c]) => c === 'loot:byMobAll')).toBe(false)
  await act(async () => button('All time').click())
  await settle(host, (t) => t.includes('200 kills'))
  expect(seen(host)).toContain('A ghoul200 killsBone Chips ×50 (25%)')
  expect(seen(host)).toContain('Trunt–Short Sword ×1')
  expect(seen(host)).toContain('Aug 7')
  expect(seen(host)).not.toContain('a rat')
  // A row's later drops open, and one the filter names shows without.
  expect(seen(host)).not.toContain('Iron Key')
  await act(async () => button('+2 more').click())
  expect(seen(host)).toContain('Iron Key ×1 (1 in 200)')
  await act(async () => button('Show fewer').click())
  const box = host.querySelector<HTMLInputElement>('input[aria-label="Filter loot"]')!
  const type = (v: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, v)
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
  await type('iron key')
  expect(seen(host)).toContain('Iron Key ×1 (1 in 200)')
  expect(seen(host)).not.toContain('Trunt')
  await type('')

  // SEQO's players' counts, by themselves.
  expect(invoke.mock.calls.some(([c]) => c === 'community:loot')).toBe(false)
  await act(async () => button('Community').click())
  await settle(host, (t) => t.includes('900 kills'))
  expect(seen(host)).toContain('A ghoulBefallen900 kills12 playersBone Chips ×450 (50%)')
  expect(seen(host)).toContain('28 players')
  expect(seen(host)).not.toContain('200 kills')
  await type('moltor')
  expect(seen(host)).toContain('Gynok MoltorBefallen4 kills1 playerNothing dropped')
  expect(seen(host)).not.toContain('900 kills')
  await type('')

  await act(async () => button('Chat prices').click())
  await settle(host, (t) => t.includes('Golden Hilt'))
  expect(seen(host)).toContain('Golden Hilt2k (1k–2k) ×4–')
  expect(seen(host)).toContain('Lion Skin–500 (250–500) ×1')
  act(() => root.unmount())
  host.remove()
})
