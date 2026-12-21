import { describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppContext } from '../../../src/main/context'
import type { WorldFiles, WorldMapData } from '../../../src/features/worldmap/core'
import { tempDir } from '../../tempDir'

// Play › World Map's main side against a game folder on disk: the zone list, the maps and the spell
// file read as the app reads them, the map built once for each state of those files, and a character's
// casts marked on it.

type Handler = (e: unknown, ...args: unknown[]) => unknown
const h = vi.hoisted(() => ({ dir: '', handlers: new Map<string, Handler>() }))
vi.mock('electron', () => ({ app: { getPath: () => h.dir }, ipcMain: { handle: (channel: string, fn: Handler) => void h.handlers.set(channel, fn), on: () => {} } }))

h.dir = tempDir('lt-worldmap-main-')
process.env['EQL_USER_DATA'] = h.dir
const { WorldMap } = await import('../../../src/features/worldmap/main')
const { rendererUrl } = await import('../../../src/main/push')
const OWN = { senderFrame: { url: rendererUrl() + 'index.html' } }

const files = JSON.parse(readFileSync(join(__dirname, '../../fixtures/worldmap.json'), 'utf8')) as WorldFiles
const game = join(h.dir, 'game')
const maps = join(game, 'maps')
mkdirSync(join(game, 'Resources'), { recursive: true })
mkdirSync(join(maps, 'Brewalls'), { recursive: true })
writeFileSync(join(game, 'Resources', 'ZoneNames.txt'), files.zoneNames)
writeFileSync(join(game, 'spells_us.txt'), files.spells, 'latin1')
for (const [short, text] of Object.entries(files.maps)) {
  // The Lair of the Splitpaw's own map is left out, and the Southern Plains' label for it: only the spare map set names the way.
  if (short === 'paw') writeFileSync(join(maps, 'Brewalls', 'paw_1.txt'), text)
  else if (short === 'southkarana')
    writeFileSync(
      join(maps, 'southkarana_1.txt'),
      text
        .split('\n')
        .filter((l) => !/Splitpaw/i.test(l))
        .join('\n')
    )
  else writeFileSync(join(maps, `${short}_1.txt`), text)
}

let installDir = game
let reads = 0
const ctx = {
  store: { dir: h.dir, settings: { get: () => ({ modules: { worldmap: true } }) } },
  installDir: () => installDir,
  gameTables: {
    get: async (t: { files: string[]; parse: (texts: string[]) => unknown }) => {
      reads++
      return t.parse(t.files.map((f) => readFileSync(join(installDir, 'Resources', f), 'utf8')))
    }
  },
  historyOf: (c: string) => ({ logPath: join(game, 'Logs', `eqlog_${c}.txt`), archiveDir: join(game, 'Logs', 'Archive'), stem: `eqlog_${c}` }),
  castHistory: {
    recent: async (o: { logPath: string; days: number }) => {
      if (o.logPath.includes('Brenna')) throw new Error('no log')
      return { counts: { 'Ring of North Karana II': 3, 'Frost Port': 1 }, total: 4, from: '2026-12-01', to: '2026-12-08' }
    }
  },
  engine: { book: { resolve: (name: string) => (name === 'Ring of North Karana II' ? { spell: { name: 'Ring of North Karana' } } : null) } }
} as unknown as AppContext

const feature = WorldMap.create()
feature.register(ctx)
const call = (...args: unknown[]) => Promise.resolve(h.handlers.get('worldmap:map')!(OWN, ...args)) as Promise<WorldMapData>
const cast = (m: WorldMapData) => m.ports.flatMap((p) => p.spells.filter((s) => s.cast).map((s) => s.spell))

describe('the World Map’s main side', () => {
  it('is the worldmap module’s', () => {
    expect(feature.id).toBe('worldmap')
    expect(feature.modules).toEqual(['worldmap'])
  })

  it('builds the map from the game folder', async () => {
    const map = await call()
    expect(map.blocks).toHaveLength(105)
    expect(map.problems).toEqual([])
    expect(map.ports).toHaveLength(32)
    expect(cast(map)).toEqual([])
    // A zone the game ships no map of is read from the spare map set under its maps.
    expect(map.exits['southkarana'].map((e) => e.id)).toContain('paw')
  })

  it('marks the ports a character’s log shows them casting, by the spell’s own name', async () => {
    expect(cast(await call('Kelwyn_neriak'))).toEqual(['Frost Port', 'Ring of North Karana'])
    // A character whose log cannot be read, or a key that is not one, gets the map unmarked.
    expect(cast(await call('Brenna_neriak'))).toEqual([])
    expect(cast(await call('..\\..\\secrets'))).toEqual([])
  })

  it('reads the files once for each state of them', async () => {
    const before = reads
    await call()
    await call('Kelwyn_neriak')
    expect(reads).toBe(before)
    // A patch writes the zone list again: Befallen is out of play.
    const zoneList = join(game, 'Resources', 'ZoneNames.txt')
    writeFileSync(zoneList, files.zoneNames.replace('36^Befallen^12', '36^Befallen^0'))
    utimesSync(zoneList, new Date(), new Date(Date.now() + 60_000))
    const map = await call()
    expect(reads).toBe(before + 1)
    expect(map.blocks).toHaveLength(104)
  })

  it('says what is missing: the zone list, the spell file, the game folder', async () => {
    const zoneList = join(game, 'Resources', 'ZoneNames.txt')
    writeFileSync(zoneList, '')
    utimesSync(zoneList, new Date(), new Date(Date.now() + 120_000))
    await expect(call()).rejects.toThrow(/zone list/)
    // A reading that failed is not kept: the next one reads the folder again.
    writeFileSync(zoneList, files.zoneNames)
    expect((await call()).blocks).toHaveLength(105)
    installDir = join(h.dir, 'nowhere')
    mkdirSync(join(installDir, 'Resources'), { recursive: true })
    writeFileSync(join(installDir, 'Resources', 'ZoneNames.txt'), files.zoneNames)
    await expect(call()).rejects.toThrow(/spells_us\.txt/)
    installDir = ''
    await expect(call()).rejects.toThrow(/Choose the game folder/)
  })
})

describe('the player’s camps', () => {
  const save = (c: unknown) => Promise.resolve(h.handlers.get('worldmap:camp-save')!(OWN, c)) as Promise<{ id: string; name: string; route?: unknown }[]>
  it('are kept, changed and taken off', async () => {
    expect(await h.handlers.get('worldmap:camps')!(OWN)).toEqual([])
    const [a] = await save({ zone: 'chardok', name: 'Miners', loc: [1, 2, 3], mobs: [], note: '', route: { from: 'zone-in', pts: [0, 0, 0, 1, 1, 1] } })
    expect(a.route).toBeTruthy()
    // Saved again from the page (no route), at the same spot: the route stays with it.
    const [b] = await save({ id: a.id, zone: 'chardok', name: 'Renamed', loc: [1, 2, 3], mobs: [], note: '' })
    expect(b).toMatchObject({ id: a.id, name: 'Renamed' })
    expect(b.route).toBeTruthy()
    // Moved: the old route no longer leads there.
    const [c] = await save({ id: a.id, zone: 'chardok', name: 'Renamed', loc: [9, 2, 3], mobs: [], note: '' })
    expect(c.route).toBeUndefined()
    await expect(save({ zone: 'chardok', name: '', loc: [1, 2, 3] })).rejects.toThrow(/needs a zone/)
    expect(await h.handlers.get('worldmap:camp-remove')!(OWN, a.id)).toEqual([])
    await feature.flush()
    expect(JSON.parse(readFileSync(join(h.dir, 'camps.json'), 'utf8'))).toEqual({ camps: [] })
  })
})

describe('a camp drawn on the game’s map', () => {
  const layer = join(maps, 'LegendsTracker', 'chardok_3.txt')
  it('writes its zone’s layer 3 in the app’s map set, and takes it off again', async () => {
    installDir = game
    const [a] = (await h.handlers.get('worldmap:camp-save')!(OWN, { zone: 'chardok', name: 'Miners', loc: [514, -367, -285], mobs: [], note: '' })) as { id: string }[]
    const on = (await h.handlers.get('worldmap:camp-mark')!(OWN, a.id, true)) as { camps: { onMap?: true }[]; lines: number }
    expect(on.camps[0].onMap).toBe(true)
    expect(on.lines).toBe(1)
    expect(readFileSync(layer, 'latin1')).toContain('LegendsTracker_camps')
    expect(readFileSync(layer, 'latin1')).toContain('Camp_Miners')
    // Saved again from the page: it stays on the map.
    const [b] = (await h.handlers.get('worldmap:camp-save')!(OWN, { id: a.id, zone: 'chardok', name: 'Miners 2', loc: [514, -367, -285], mobs: [], note: '' })) as {
      onMap?: true
    }[]
    expect(b.onMap).toBe(true)
    expect(readFileSync(layer, 'latin1')).toContain('Camp_Miners_2')
    await h.handlers.get('worldmap:camp-remove')!(OWN, a.id)
    expect(existsSync(layer)).toBe(false)
    await expect(Promise.resolve(h.handlers.get('worldmap:camp-mark')!(OWN, 'nope', true))).rejects.toThrow(/No such camp/)
  })
})

describe('camps a newer version kept', () => {
  it('are shown and never written over', async () => {
    const dir = tempDir('lt-worldmap-newer-')
    const kept = JSON.stringify({ camps: [{ id: 'c1', zone: 'chardok', name: 'Miners', loc: [1, 2, 3], mobs: [], note: '', at: 1 }], added: 'by a newer version' })
    writeFileSync(join(dir, 'camps.json'), kept)
    writeFileSync(join(dir, 'schema.json'), JSON.stringify({ 'camps.json': 99 }))
    const newer = WorldMap.create()
    newer.register({ ...ctx, store: { ...ctx.store, dir } } as unknown as AppContext)
    expect(await h.handlers.get('worldmap:camps')!(OWN)).toMatchObject([{ id: 'c1', name: 'Miners' }])
    await h.handlers.get('worldmap:camp-remove')!(OWN, 'c1')
    await newer.flush()
    expect(readFileSync(join(dir, 'camps.json'), 'utf8')).toBe(kept)
  })
})
