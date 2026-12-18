import { join } from 'node:path'
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'

// The app's own map set in the game folder: maps\LegendsTracker, a copy of the game's maps that the
// app's marks are written into (Plan › Hunter's named, a Dungeon Crawl's route), so the game's own
// files stay as they are. The player picks the set in the game's map window.

/** The map set's folder name under the game's maps. */
const MAP_SET = 'LegendsTracker'

/**
 * The map set made ready: its folder, with every map of the game's it lacks copied in (so the set
 * draws each zone whole). The game's own files are only read.
 */
export async function mapSet(installDir: string): Promise<{ maps: string; set: string }> {
  if (!installDir) throw new Error('Choose the game folder on Settings › Game and logs first.')
  const maps = join(installDir, 'maps')
  const set = join(maps, MAP_SET)
  await mkdir(set, { recursive: true })
  const have = new Set(await readdir(set))
  for (const f of await readdir(maps, { withFileTypes: true })) if (f.isFile() && /\.txt$/i.test(f.name) && !have.has(f.name)) await copyFile(join(maps, f.name), join(set, f.name))
  return { maps, set }
}

/**
 * Writes one label layer of a zone's map in the app's map set: the game's own layer (where it has one),
 * then a black label far below the zone that says the layer is the app's (`mark`), then the lines. No
 * lines puts the game's own layer back, or takes the file away where the game has none.
 */
export async function markLayer(installDir: string, short: string, layer: number, mark: string, lines: string[]): Promise<{ folder: string; lines: number }> {
  const { maps, set } = await mapSet(installDir)
  const file = `${short}_${layer}.txt`
  const base = await readFile(join(maps, file), 'latin1').catch(() => null)
  if (!lines.length) {
    if (base === null) await rm(join(set, file), { force: true })
    else await writeFile(join(set, file), base, 'latin1')
    return { folder: set, lines: 0 }
  }
  const label = `P 0.0000, 0.0000, -9000.0000, 0, 0, 0, 1, ${mark}`
  await writeFile(join(set, file), (base && !base.endsWith('\n') ? base + '\r\n' : (base ?? '')) + [label, ...lines].join('\r\n') + '\r\n', 'latin1')
  return { folder: set, lines: lines.length }
}
