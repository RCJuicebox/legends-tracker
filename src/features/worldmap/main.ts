import { join } from 'node:path'
import { readFile, stat } from 'node:fs/promises'
import { isCharacterKey } from '../../core/validate'
import type { GameTable } from '../../core/gameTables'
import { decodeCp1252 } from '../../core/logLine'
import { handle } from '../../main/ipc/handle'
import type { AppContext } from '../../main/context'
import type { AppFeature } from '../../main/appFeature'
import { JsonFile, readJsonFile } from '../../main/storeCore'
import { newerBuildWrote } from '../../main/schema'
import { MAP_ZONES, buildWorldMap, withCasts, type WorldMapData } from './core'
import { campMarks, sanitizeCamp, sanitizeCamps, saveCamp, type Camp } from './camps'
import { markLayer } from '../../main/mapSet'

// Play › World Map's side of the app (an optional module): the game's zone list, the zone-line labels
// of every zone's map and the teleports in its spell file, read from the game folder and made into the
// map (core.ts). Nothing is kept on disk: the map is built again when one of those files has changed,
// which is how a patch that opens a zone or moves a port shows. The ports a character has cast are
// marked from their logs' cast counts. The player's own camps (camps.ts) are kept in camps.json.

/** The game's zone list, as text: read with the other tables of its Resources folder, and reported with them on Data Sources. */
const ZONE_LIST: GameTable<string> = { files: ['ZoneNames.txt'], parse: ([text]) => text }
/** A zone's map: its base file and its label layers. */
const LAYERS = ['', '_1', '_2', '_3'] as const
/** The folder under the game's maps a second map set sits in, read for a zone the game ships no map of (Lake of Ill Omen). */
const SPARE_MAPS = 'Brewalls'
/**
 * The camps go on the game's map on a layer of their own in the LegendsTracker map set: the first holds
 * labels (and Hunter's marks), the second a Dungeon Crawl's route. MARK tells the layer as the app's.
 */
const CAMP_LAYER = 3
const CAMP_MARK = 'LegendsTracker_camps'

const text = (path: string) => readFile(path, 'latin1').catch(() => '')
const changed = (path: string) =>
  stat(path).then(
    (s) => s.mtimeMs,
    () => 0
  )

export class WorldMap implements AppFeature {
  readonly id = 'worldmap'
  readonly modules = ['worldmap'] as const
  /** The map last built, with what it was built from: the folder and its files' times. */
  private built: { key: string; map: Promise<WorldMapData> } | null = null
  /** The player's camps, opened when the feature is registered. */
  private camps: JsonFile<{ camps: Camp[] }> | null = null
  /** The zones whose camp layer this run drew. */
  private readonly drawnZones = new Set<string>()

  /** Built as every feature module is (src/features/main.ts). */
  static create(): WorldMap {
    return new WorldMap()
  }

  register(ctx: AppContext): void {
    // The world as the page draws it; with a character, the ports their logs show them casting are marked.
    handle('worldmap:map', async (character) => {
      const map = await this.map(ctx)
      return character !== undefined && isCharacterKey(character) ? withCasts(map, await castBy(ctx, character)) : map
    })
    const path = join(ctx.store.dir, 'camps.json')
    const read = readJsonFile(path)
    const camps = (this.camps = new JsonFile(path, { camps: read.state === 'ok' ? sanitizeCamps(read.value) : [] }, { delayMs: 500, backup: true }))
    if (read.state === 'unreadable') camps.freeze('could not be read at start')
    if (newerBuildWrote(path)) camps.freeze('written by a newer version')
    // A camp kept on the game's map whose layer is not there (a new map set, a patch that wrote the maps again) is drawn again at start.
    void (async () => {
      for (const zone of new Set(
        camps
          .get()
          .camps.filter((c) => c.onMap)
          .map((c) => c.zone)
      ))
        if (!(await holdsCamps(ctx.installDir(), zone))) await this.redraw(ctx, [zone]).catch(() => 0)
    })()
    handle('worldmap:camps', () => camps.get().camps)
    // A camp marked or changed: kept where its id is, else added. The list after.
    handle('worldmap:camp-save', async (raw) => {
      const camp = sanitizeCamp(raw)
      if (!camp) throw new Error('A camp needs a zone, a name and a /loc.')
      const kept = camps.get().camps.find((c) => c.id === camp.id)
      // The page sends no route: one worked out before stays with the camp while it keeps its spot.
      const route = camp.route ?? (kept?.route && kept.zone === camp.zone && kept.loc.every((v, i) => v === camp.loc[i]) ? kept.route : undefined)
      const onMap = camp.onMap ?? kept?.onMap
      camps.set({ camps: saveCamp(camps.get().camps, { ...camp, ...(route ? { route } : {}), ...(onMap ? { onMap } : {}), at: kept?.at || camp.at || Date.now() }) })
      // The camp is kept whether or not the game's map can be written (no game folder chosen yet).
      await this.redraw(ctx, [camp.zone, kept?.zone ?? camp.zone]).catch(() => 0)
      return camps.get().camps
    })
    handle('worldmap:camp-remove', async (id) => {
      const gone = camps.get().camps.find((c) => c.id === id)
      camps.set({ camps: camps.get().camps.filter((c) => c.id !== id) })
      if (gone?.onMap) await this.redraw(ctx, [gone.zone]).catch(() => 0)
      return camps.get().camps
    })
    // A camp drawn on the game's map or taken off it: its zone's camp layer written again. The camps after, and the lines drawn.
    handle('worldmap:camp-mark', async (id, on) => {
      const camp = camps.get().camps.find((c) => c.id === id)
      if (!camp) throw new Error('No such camp.')
      const { onMap: _, ...rest } = camp
      camps.set({ camps: saveCamp(camps.get().camps, on ? { ...rest, onMap: true } : rest) })
      const lines = await this.redraw(ctx, [camp.zone])
      return { camps: camps.get().camps, lines }
    })
  }

  flush(): Promise<void> {
    return this.camps?.flush() ?? Promise.resolve()
  }

  /** The camp layer of these zones' maps written again from the camps marked for it; the lines drawn. A zone with none is put back as the game has it. */
  private async redraw(ctx: AppContext, zones: string[]): Promise<number> {
    const all = this.camps?.get().camps ?? []
    let drawn = 0
    for (const zone of new Set(zones)) {
      const here = all.filter((c) => c.zone === zone && c.onMap)
      // A zone that never had a camp on the map is left alone: nothing of the app's to take off.
      if (!here.length && !this.drawnZones.has(zone) && !(await holdsCamps(ctx.installDir(), zone))) continue
      drawn += (await markLayer(ctx.installDir(), zone, CAMP_LAYER, CAMP_MARK, campMarks(here))).lines
      if (here.length) this.drawnZones.add(zone)
      else this.drawnZones.delete(zone)
    }
    return drawn
  }

  /** The map from the game folder as it stands, built once for each state of its files. */
  private async map(ctx: AppContext): Promise<WorldMapData> {
    const dir = ctx.installDir()
    if (!dir) throw new Error('Choose the game folder on Settings › Game and logs first.')
    const maps = join(dir, 'maps')
    const spells = join(dir, 'spells_us.txt')
    const times = await Promise.all([changed(spells), changed(join(dir, 'Resources', 'ZoneNames.txt')), changed(maps)])
    const key = `${dir}|${times.join('|')}`
    if (this.built?.key !== key) {
      const map = read(ctx, maps, spells)
      this.built = { key, map }
      // A reading that failed is not kept: the next question reads again.
      map.catch(() => {
        if (this.built?.map === map) this.built = null
      })
    }
    return this.built.map
  }
}

async function read(ctx: AppContext, maps: string, spells: string): Promise<WorldMapData> {
  const [zoneNames, spellText, zoneMaps] = await Promise.all([
    ctx.gameTables.get(ZONE_LIST),
    readFile(spells).then(decodeCp1252),
    Promise.all(
      MAP_ZONES.map(async (short): Promise<[string, string]> => {
        const own = (await Promise.all(LAYERS.map((l) => text(join(maps, `${short}${l}.txt`))))).join('\n')
        if (own.trim()) return [short, own]
        return [short, (await Promise.all(LAYERS.map((l) => text(join(maps, SPARE_MAPS, `${short}${l}.txt`))))).join('\n')]
      })
    )
  ])
  if (!zoneNames.trim()) throw new Error('The game’s zone list (Resources\\ZoneNames.txt) could not be read.')
  return buildWorldMap({ zoneNames, maps: Object.fromEntries(zoneMaps), spells: spellText })
}

/** Whether a zone's camp layer in the app's map set holds the app's camps. */
async function holdsCamps(installDir: string, zone: string): Promise<boolean> {
  if (!installDir) return false
  return (await text(join(installDir, 'maps', 'LegendsTracker', `${zone}_${CAMP_LAYER}.txt`))).includes(CAMP_MARK)
}

/** Every spell a character's logs show them casting, by the spell's own name where the book knows the ranked one. */
async function castBy(ctx: AppContext, character: string): Promise<string[]> {
  const recent = await ctx.castHistory.recent({ ...ctx.historyOf(character), days: 0 }).catch(() => null)
  const book = ctx.engine.book
  return Object.keys(recent?.counts ?? {}).map((name) => book?.resolve(name)?.spell.name ?? name)
}
