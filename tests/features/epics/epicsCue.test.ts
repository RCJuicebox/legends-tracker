import { describe, expect, it, vi } from 'vitest'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseLogLine } from '../../../src/core/logLine'
import type { AppContext } from '../../../src/main/context'
import type { EngineFeature } from '../../../src/main/engine'
import type { FeedItem, Notification } from '../../../src/shared/types'
import { tempDir } from '../../tempDir'

// Goals › Epics' live cue against a log on disk: a line the tailer hands the engine, written to the
// log as the game writes it, cues on the Live page's feed and the alert overlay while the module is on
// and the piece is still wanted, and not once enough is held; a spell quest's piece while Spell Quests is.
// Zoning in says the pieces still wanted there, and the achievements overlay's "Wanted here" shows them.

const h = vi.hoisted(() => ({ dir: '' }))
vi.mock('electron', () => ({ app: { getPath: () => h.dir }, ipcMain: { handle: () => {}, on: () => {} } }))

h.dir = tempDir('lt-epics-cue-')
process.env['EQL_USER_DATA'] = h.dir
mkdirSync(join(h.dir, 'local'), { recursive: true })
const { EpicTracker } = await import('../../../src/features/epics/main')
const { LogHistory } = await import('../../../src/main/sources/logHistory')

const logs = join(h.dir, 'game', 'Logs')
mkdirSync(logs, { recursive: true })
const logPath = join(logs, 'eqlog_Kelwyn_neriak.txt')
writeFileSync(logPath, `[Tue Sep 29 21:00:00 2026] You have entered Upper Guk.\r\n`)

const settings = { modules: { epics: false } as Record<string, boolean>, characters: { Kelwyn_neriak: { level: 50, classLevels: { 'Shadow Knight': 50 }, focusSources: [] } } }
const features: EngineFeature[] = []
const feed: Pick<FeedItem, 'kind' | 'text'>[] = []
const alerts: Notification[] = []
const ctx = {
  store: { dir: h.dir, settings: { get: () => settings } },
  engine: {
    use: (f: EngineFeature) => features.push(f),
    pushFeed: (kind: FeedItem['kind'], text: string) => feed.push({ kind, text }),
    notify: (ns: Notification[]) => alerts.push(...ns)
  },
  characterKey: () => 'Kelwyn_neriak',
  historyOf: (c: string) => ({ logPath: join(logs, `eqlog_${c}.txt`), archiveDir: join(logs, 'Archive'), stem: `eqlog_${c}` }),
  inventoryFiles: { exported: async () => null },
  community: { index: async () => null }
} as unknown as AppContext

const epics = EpicTracker.create({ logHistory: new LogHistory(join(h.dir, 'log-history.json'), EpicTracker.consumers), dir: h.dir })
epics.register(ctx)
const part = features.find((f) => f.id === 'epics')!

/** A line as the game writes it and the tailer then hands it on: true when the part took it. */
async function replay(stamp: string, text: string): Promise<boolean | void> {
  const raw = `[Tue Sep 29 ${stamp} 2026] ${text}`
  appendFileSync(logPath, `${raw}\r\n`)
  const took = part.line!(parseLogLine(raw)!)
  await epics.cuesSaid()
  return took
}

describe('the Epics drop cue', () => {
  it('says nothing while the module is off', async () => {
    expect(await replay('21:01:00', 'The froglok shin lord has been slain by Kelwyn!')).toBe(false)
    expect(feed).toEqual([])
  })

  it('says a named that drops a piece still wanted is slain', async () => {
    settings.modules.epics = true
    expect(await replay('21:02:00', 'The froglok shin lord has been slain by Kelwyn!')).toBe(true)
    expect(feed).toEqual([{ kind: 'loot', text: 'The froglok shin lord slain, drops Ghoulbane: Shadow Knight epic, for the Corrupted Ghoulbane' }])
    expect(await replay('21:02:01', 'a giant rat has been slain by Kelwyn!')).toBe(false)
  })

  it('says a piece looted that is still wanted, on the feed and the alert overlay', async () => {
    feed.length = 0
    alerts.length = 0
    expect(await replay('21:02:30', "--You have looted a Ghoulbane from the froglok shin lord's corpse.--")).toBe(true)
    const text = 'Ghoulbane dropped: Shadow Knight epic, for the Corrupted Ghoulbane'
    expect(feed).toEqual([{ kind: 'loot', text }])
    expect(alerts).toEqual([expect.objectContaining({ kind: 'text', text })])
  })

  it('says nothing of a piece already held enough of, or one no class wants', async () => {
    feed.length = 0
    expect(await replay('21:30:00', "--You have looted a Ghoulbane from the froglok shin lord's corpse.--")).toBe(true)
    expect(await replay('21:30:05', 'The froglok shin lord has been slain by Kelwyn!')).toBe(true)
    expect(await replay('21:30:10', "--You have looted a Rusty Dagger from a gnoll's corpse.--")).toBe(false)
    expect(await replay('21:30:20', "--Brenna has looted a Ghoulbane from the froglok shin lord's corpse.--")).toBe(false)
    expect(feed).toEqual([])
  })

  it('says a spell quest’s piece only while Spell Quests, its own module, is on', async () => {
    feed.length = 0
    expect(await replay('21:40:00', "--You have looted a Prickly Pear from an icy terror's corpse.--")).toBe(true)
    expect(feed).toEqual([])
    settings.modules.spellquests = true
    settings.modules.epics = false
    expect(await replay('21:40:10', "--You have looted a Crystalline Orb from a stone spider's corpse.--")).toBe(true)
    expect(feed).toEqual([{ kind: 'loot', text: 'Crystalline Orb dropped: Shadow Knight’s Life Leech quest, for the Faceted Hyacinth Telesm' }])
  })
})

describe('what is wanted in a zone', () => {
  it('says the pieces still wanted on zoning in, and shows them on the achievements overlay', async () => {
    settings.modules.epics = true
    settings.modules.spellquests = false
    feed.length = 0
    alerts.length = 0
    const changed = vi.fn()
    epics.onChange = changed
    expect(await replay('22:00:00', 'You have entered The Temple of Cazic-Thule.')).toBe(true)
    const text =
      'Epic pieces here: Decayed Breastplate (Shadow Knight), Decayed Chainmail (Shadow Knight), Decayed Helm (Shadow Knight), Decayed Left Legplate (Shadow Knight), +2 more'
    expect(feed).toEqual([{ kind: 'loot', text }])
    expect(alerts).toEqual([expect.objectContaining({ kind: 'text', text })])
    expect(changed).toHaveBeenCalled()
    const view = epics.track({ character: 'Kelwyn_neriak', zone: 'The Temple of Cazic-Thule', exported: null }).epics
    expect(view?.rows.map((r) => r.name)).toContain('Decayed Visor')
  })

  it('says a zone again only after a while, and nothing where nothing is wanted', async () => {
    feed.length = 0
    expect(await replay('22:05:00', 'You have entered The Temple of Cazic-Thule.')).toBe(true)
    expect(await replay('22:06:00', 'You have entered The City of Guk.')).toBe(true)
    expect(feed).toEqual([])
    expect(epics.track({ character: 'Kelwyn_neriak', zone: 'The City of Guk', exported: null }).epics).toBeNull()
  })

  it('shows nothing while the modules are off', () => {
    settings.modules.epics = false
    expect(epics.track({ character: 'Kelwyn_neriak', zone: 'The Temple of Cazic-Thule', exported: null }).epics).toBeNull()
  })

  it('says nothing on zoning in once the player turned it off', async () => {
    const dir = tempDir('lt-epics-quiet-')
    writeFileSync(join(dir, 'epics.json'), JSON.stringify({ characters: {}, zoneAlert: false }))
    const quiet = EpicTracker.create({ logHistory: new LogHistory(join(dir, 'log-history.json'), EpicTracker.consumers), dir })
    expect(quiet.zoneAlert).toBe(false)
    const at = features.length
    quiet.register(ctx)
    settings.modules.epics = true
    feed.length = 0
    const raw = '[Tue Sep 29 22:10:00 2026] You have entered The Temple of Cazic-Thule.'
    appendFileSync(logPath, `${raw}\r\n`)
    features[at].line!(parseLogLine(raw)!)
    await quiet.cuesSaid()
    expect(feed).toEqual([])
    expect(quiet.track({ character: 'Kelwyn_neriak', zone: 'The Temple of Cazic-Thule', exported: null }).epics?.rows.length).toBe(6)
  })
})
