import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import {
  MODULES,
  NAV_GROUPS,
  anyModuleOn,
  channelOff,
  dependants,
  moduleOn,
  moduleState,
  pageShown,
  pagesOff,
  switchedOn,
  withModule,
  overlaysAtWork,
  type ModuleDef
} from '../../src/shared/modules'
import { defaultSettings } from '../../src/main/storeCore'
import { CHECKS } from '../../src/main/ipc/checks'
import { FEATURE_PAGES } from '../../src/features'

// The list of optional modules both processes read: what is on by default, what waits on what, which
// pages and channels go with a module, and that the list itself hangs together.

const defs = MODULES as readonly ModuleDef[]
const ids = defs.map((m) => m.id)

describe('the module list', () => {
  it('names each module once, in a sidebar group, built only on modules there are, with no circle', () => {
    expect(new Set(ids).size).toBe(ids.length)
    for (const m of defs) {
      expect(NAV_GROUPS, m.id).toContain(m.group)
      for (const r of m.requires ?? []) expect(ids, `${m.id} is built on ${r}`).toContain(r)
      expect(m.page || m.where, `${m.id} says where it shows`).toBeTruthy()
      expect(m.stops.endsWith('.'), `${m.id} says what stops in a sentence`).toBe(true)
    }
    const reaches = (id: string, seen: string[] = []): boolean => seen.includes(id) || (defs.find((m) => m.id === id)?.requires ?? []).some((r) => reaches(r, [...seen, id]))
    for (const id of ids) expect(reaches(id), `${id} is built on itself`).toBe(false)
  })

  it('gives a page of its own only to a page the sidebar has, and a channel family only where channels are', () => {
    // The app's own pages a module has: Tradeskills, and the three that share one fight reading (FEAT-044).
    const pages = FEATURE_PAGES.map((p) => p.id as string).concat('tradeskills', 'meter', 'loot', 'respawns')
    for (const m of defs) {
      if (m.page) expect(pages, `${m.id}'s page`).toContain(m.page)
      for (const family of m.channels ?? []) {
        expect(family.endsWith(':'), family).toBe(true)
        expect(
          Object.keys(CHECKS).some((c) => c.startsWith(family)),
          `${family} has channels`
        ).toBe(true)
      }
    }
  })

  it('reads every part from the settings and writes it back to the same place', () => {
    const s = defaultSettings()
    for (const m of defs)
      for (const p of m.parts ?? []) {
        const on = p.set(s, true)
        const off = p.set(on, false)
        expect(p.on(on), `${m.id}.${p.id} on`).toBe(true)
        expect(p.on(off), `${m.id}.${p.id} off`).toBe(false)
        // Nothing else moved.
        expect(p.set(off, p.on(s))).toEqual(s)
      }
  })
})

describe('a module on and yet doing nothing', () => {
  const idle = (id: string, patch: (s: ReturnType<typeof defaultSettings>) => void = () => {}) => {
    const s = defaultSettings()
    patch(s)
    return defs.find((m) => m.id === id)?.idle?.(s) ?? null
  }

  it('says what it still needs, from the settings alone', () => {
    expect(idle('lootalerts')).toBe('Not sending: switch it on below.')
    expect(idle('lootalerts', (s) => (s.lootAlerts.enabled = true))).toBe('Needs a webhook and an item, on Loot › Phone alert.')
    expect(idle('lootalerts', (s) => (s.lootAlerts = { ...s.lootAlerts, enabled: true, discordWebhook: 'https://discord.test/hook' }))).toBe(
      'Needs a webhook and an item, on Loot › Phone alert.'
    )
    expect(idle('lootalerts', (s) => (s.lootAlerts = { ...s.lootAlerts, enabled: true, discordWebhook: 'https://discord.test/hook', items: ['Batfang Headband'] }))).toBeNull()
    expect(idle('screencues')).toBe('Nothing is switched on inside it yet.')
    expect(idle('screencues', (s) => (s.groupHealth.enabled = true))).toBeNull()
    expect(idle('screencues', (s) => (s.groupHealth.myManaPct = 20))).toBeNull()
    expect(idle('screencues', (s) => (s.groupHealth.myEndPct = 20))).toBeNull()
    // A module that says nothing about it is never idle.
    expect(idle('slayer')).toBeNull()
  })
})

describe('whether a module is at work', () => {
  it('is its default until the player says otherwise, and with no switches at all', () => {
    for (const m of defs) {
      expect(moduleOn(m.id, {}), m.id).toBe(m.defaultOn && (m.requires ?? []).every((r) => moduleOn(r, {})))
      expect(switchedOn(m.id, undefined)).toBe(m.defaultOn)
    }
    // What the app did before modules could be switched stays on, and Collections (Dan, 2026-12-07), the World Map and Server status (2026-12-08); the other planners added as optional stay off.
    expect(ids.filter((id) => moduleOn(id, {}))).toEqual([
      'meter',
      'loot',
      'respawns',
      'lootalerts',
      'serverstatus',
      'community',
      'tradeskills',
      'crawl',
      'worldmap',
      'factions',
      'slayer',
      'hunter',
      'collections',
      'screencues'
    ])
    expect(moduleOn('sky', { sky: true })).toBe(true)
    expect(moduleOn('slayer', { slayer: false })).toBe(false)
  })

  it('is always so for what is no module', () => {
    expect(moduleOn('gear', { gear: false })).toBe(true)
    expect(switchedOn('dashboard', {})).toBe(true)
    expect(moduleState('gear', {})).toEqual({ kind: 'on' })
    expect(pageShown('gear', { gear: false })).toBe(true)
  })

  it('waits, switched on, while a module it is built on is off, and comes back with it', () => {
    const off = withModule({}, 'slayer', false)
    expect(moduleOn('hunter', off)).toBe(false)
    expect(switchedOn('hunter', off)).toBe(true)
    const state = moduleState('hunter', off)
    expect(state.kind).toBe('waiting')
    expect(state.kind === 'waiting' && state.needs.map((n) => n.id)).toEqual(['slayer'])
    expect(moduleState('slayer', off)).toEqual({ kind: 'off' })
    // Its own switch was never touched: Slayer back on, Hunter is at work again.
    expect(moduleState('hunter', withModule(off, 'slayer', true))).toEqual({ kind: 'on' })
    expect(moduleState('hunter', { slayer: false, hunter: false })).toEqual({ kind: 'off' })
    expect(moduleState('hunter', undefined)).toEqual({ kind: 'on' })
    expect(dependants('slayer').map((m) => m.id)).toEqual(['hunter'])
    expect(dependants('sky')).toEqual([])
  })

  it('is so for a pair when either is', () => {
    expect(anyModuleOn(['epics', 'spellquests'], {})).toBe(false)
    expect(anyModuleOn(['epics', 'spellquests'], { spellquests: true })).toBe(true)
  })

  it('keeps the other switches when one is set', () => {
    expect(withModule({ sky: true }, 'epics', true)).toEqual({ sky: true, epics: true })
    expect(withModule(undefined, 'sky', false)).toEqual({ sky: false })
  })
})

describe('what goes with a module', () => {
  it('its page, in the sidebar only while it is at work', () => {
    expect(pageShown('sky', {})).toBe(false)
    expect(pageShown('sky', { sky: true })).toBe(true)
    expect(pageShown('hunter', { slayer: false })).toBe(false)
    expect(pagesOff({}).map((m) => m.id)).toEqual(['sky', 'epics', 'spellquests', 'reincarnation'])
    expect(pagesOff({ slayer: false, sky: true }).map((m) => m.id)).toEqual(['slayer', 'hunter', 'epics', 'spellquests', 'reincarnation'])
    // A module with no page of its own is never one of them.
    expect(pagesOff({ lootalerts: false, screencues: false }).map((m) => m.id)).toEqual(['sky', 'epics', 'spellquests', 'reincarnation'])
    // Dungeon crawls has its own page since LT-760.
    expect(pagesOff({ crawl: false }).map((m) => m.id)).toContain('crawl')
  })

  it('its channels, refused while it is off and answered otherwise', () => {
    expect(channelOff('sky:state', {})?.id).toBe('sky')
    expect(channelOff('sky:state', { sky: true })).toBeNull()
    expect(channelOff('hunter:plan', { slayer: false })?.id).toBe('hunter')
    expect(channelOff('crawl:route', { crawl: false })?.id).toBe('crawl')
    expect(channelOff('groupHealth:calibrate', { screencues: false })?.id).toBe('screencues')
    expect(channelOff('lootAlerts:test', { lootalerts: false })?.id).toBe('lootalerts')
    // The app's own channels never are.
    for (const c of ['app:state', 'settings:save', 'gear:items', 'trade:recipes', 'combat:view']) expect(channelOff(c, Object.fromEntries(ids.map((id) => [id, false])))).toBeNull()
  })

  it('a family two modules share, refused only once both are off', () => {
    expect(channelOff('epics:state', {})?.id).toBe('epics')
    expect(channelOff('epics:state', { spellquests: true })).toBeNull()
    expect(channelOff('epics:state', { epics: true })).toBeNull()
  })

  it('but not the channels other pages call too', () => {
    const allOff = Object.fromEntries(ids.map((id) => [id, false]))
    for (const c of ['slayer:kills', 'slayer:map', 'slayer:said', 'slayer:sayRace']) expect(channelOff(c, allOff)).toBeNull()
    expect(channelOff('slayer:plan', allOff)?.id).toBe('slayer')
  })
})

describe('the Damage Meter, Loot and Respawns (FEAT-044)', () => {
  it('refuse their own channels while off, but never the fight reading other pages share', () => {
    const allThree = { meter: false, loot: false, respawns: false }
    expect(channelOff('bestDps:get', allThree)?.id).toBe('meter')
    expect(channelOff('loot:byMob', allThree)?.id).toBe('loot')
    expect(channelOff('respawns:get', allThree)?.id).toBe('respawns')
    for (const c of ['combat:get', 'combat:segment', 'combat:newSession']) expect(channelOff(c, allThree)).toBeNull()
  })

  it('take their pages out of the sidebar, and the phone alert waits for Loot', () => {
    expect(pagesOff({ meter: false, loot: false }).map((m) => m.id)).toEqual(expect.arrayContaining(['meter', 'loot']))
    expect(moduleState('lootalerts', { loot: false })).toMatchObject({ kind: 'waiting' })
  })

  it('hide their overlays, the Respawns one only once Hunter is off too, and leave the switch as the player set it', () => {
    const configs = [
      { id: 'meter', kind: 'meter' as const, visible: true },
      { id: 'meter-2', kind: 'meter' as const, visible: true },
      { id: 'respawns', kind: 'timers' as const, visible: true },
      { id: 'targets', kind: 'timers' as const, visible: true }
    ]
    const shown = (switches: Record<string, boolean>) =>
      overlaysAtWork(configs, switches)
        .filter((c) => c.visible)
        .map((c) => c.id)
    expect(shown({})).toEqual(['meter', 'meter-2', 'respawns', 'targets'])
    expect(shown({ meter: false })).toEqual(['respawns', 'targets'])
    expect(shown({ respawns: false })).toEqual(['meter', 'meter-2', 'respawns', 'targets'])
    expect(shown({ respawns: false, hunter: false })).toEqual(['meter', 'meter-2', 'targets'])
    // Hunter waits while Slayer is off, and so leaves the overlay to Respawns alone.
    expect(shown({ respawns: false, slayer: false })).toEqual(['meter', 'meter-2', 'targets'])
    expect(configs.every((c) => c.visible)).toBe(true)
  })
})

// A page that is always there must not call a channel that can be refused, or it would show an error
// with a module off: every call to a module's channel is in that module's own files, or in one of the
// few places that ask the module first (listed here with why).
describe('who calls a module’s channels', () => {
  const SRC = join(__dirname, '../../src')
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const path = join(dir, f)
      return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(f) ? [path] : []
    })
  /** Callers outside a module's folder, each drawn or asked only while the module is at work. */
  const ASKS_FIRST: Record<string, string[]> = {
    // Loot › Phone alert: a tab only while the module is on.
    'renderer/src/components/LootAlertCard.tsx': ['lootalerts'],
    // Triggers › Health and mana: a tab only while the module is on.
    'renderer/src/components/GroupHealthCard.tsx': ['screencues'],
    // The three pages that share the fight reading are the app's own, not a feature folder (FEAT-044).
    'renderer/src/pages/Loot.tsx': ['loot'],
    'renderer/src/pages/Respawns.tsx': ['respawns'],
    // Respawns › Custom timer: a tab of the Respawns page.
    'renderer/src/pages/RespawnCustom.tsx': ['respawns'],
    // Damage Meter › Best DPS: a tab of the meter's own page.
    'renderer/src/components/MeterBest.tsx': ['meter'],
    // useLootView asks for the loot list only when told Loot is on (Live's session card asks useModule first).
    'renderer/src/hooks.ts': ['loot'],
    // Achievements asks for the Slayer plan only while Slayer is on.
    'renderer/src/pages/Achievements.tsx': ['slayer'],
    // Gear › Upgrade finder asks for drops' waypoints (Slayer's spawn tables) only while Slayer is on.
    'renderer/src/pages/GearFinder.tsx': ['slayer'],
    // Quests › Artes asks for the mobs' waypoints the same way.
    'features/epics/artePage.tsx': ['slayer'],
    // Other players' figures: asked for only while Community data is on (useModule), by the pages that show them.
    'renderer/src/components/Community.tsx': ['community'],
    // Live's Servers card: drawn, and its channels called, only while Server status is on (useModule).
    'renderer/src/components/ServerStatus.tsx': ['serverstatus']
  }
  /** The feature folders each module's page lives in. */
  const FOLDER: Record<string, string[]> = { spellquests: ['epics'], hunter: ['hunter'], slayer: ['slayer', 'hunter'] }

  it('only the module’s own files, or a place that asks first', () => {
    const allOff = Object.fromEntries(ids.map((id) => [id, false]))
    const strangers: string[] = []
    for (const file of [...files(join(SRC, 'renderer')), ...files(join(SRC, 'features'))]) {
      const rel = relative(SRC, file).split(sep).join('/')
      if (/\/main\.ts$|\/core\.ts$/.test(rel)) continue
      for (const [, channel] of readFileSync(file, 'utf8').matchAll(/['"]([a-zA-Z]+:[a-zA-Z]+)['"]/g)) {
        if (!(channel in CHECKS)) continue
        const owner = channelOff(channel, allOff)
        if (!owner) continue
        const owners = defs.filter((m) => m.channels?.some((f) => channel.startsWith(f))).map((m) => m.id)
        const inOwnFolder = owners.some((id) => (FOLDER[id] ?? [id]).some((folder) => rel.startsWith(`features/${folder}/`)))
        const asksFirst = (ASKS_FIRST[rel] ?? []).some((id) => owners.includes(id))
        if (!inOwnFolder && !asksFirst) strangers.push(`${rel} calls ${channel}`)
      }
    }
    expect(strangers).toEqual([])
  })
})
