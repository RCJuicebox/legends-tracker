import { join } from 'node:path'
import { readFile, stat } from 'node:fs/promises'
import { isCharacterKey } from '../../core/validate'
import type { GameTable } from '../../core/gameTables'
import { decodeCp1252 } from '../../core/logLine'
import { handle } from '../../main/ipc/handle'
import type { AppContext } from '../../main/context'
import type { AppFeature } from '../../main/appFeature'
import { MAP_ZONES, buildWorldMap, withCasts, type WorldMapData } from './core'

// Play › World Map's side of the app (an optional module): the game's zone list, the zone-line labels
// of every zone's map and the teleports in its spell file, read from the game folder and made into the
// map (core.ts). Nothing is kept on disk: the map is built again when one of those files has changed,
// which is how a patch that opens a zone or moves a port shows. The ports a character has cast are
// marked from their logs' cast counts.

/** The game's zone list, as text: read with the other tables of its Resources folder, and reported with them on Data Sources. */
const ZONE_LIST: GameTable<string> = { files: ['ZoneNames.txt'], parse: ([text]) => text }
/** A zone's map: its base file and its label layers. */
const LAYERS = ['', '_1', '_2', '_3'] as const
/** The folder under the game's maps a second map set sits in, read for a zone the game ships no map of (Lake of Ill Omen). */
const SPARE_MAPS = 'Brewalls'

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

/** Every spell a character's logs show them casting, by the spell's own name where the book knows the ranked one. */
async function castBy(ctx: AppContext, character: string): Promise<string[]> {
  const recent = await ctx.castHistory.recent({ ...ctx.historyOf(character), days: 0 }).catch(() => null)
  const book = ctx.engine.book
  return Object.keys(recent?.counts ?? {}).map((name) => book?.resolve(name)?.spell.name ?? name)
}
