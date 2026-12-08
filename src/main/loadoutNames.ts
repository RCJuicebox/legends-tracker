import { promises as fs } from 'node:fs'
import { join, relative } from 'node:path'
import { JsonFile, readJsonFile } from './storeCore'
import { newerBuildWrote } from './schema'
import { log } from './log'
import { characterSkin } from './icons'
import { listSkinBuilds, readLoadoutNames, saveLoadoutNames } from './skinBuilds'
import { parseJson } from '../core/json'
import {
  INVENTORY_FILE,
  LOADOUT_ROWS,
  NAMES_COPY_FILE,
  NAME_MAX,
  NAMES_SKIN_SUFFIX,
  cleanLoadoutNames,
  isNamesSource,
  namesSkinOf,
  patchInventoryWindow,
  type LoadoutNamesSaved,
  type LoadoutNamesView
} from '../core/loadoutNames'
import { BAG_LAYOUT_FILE, LOADOUT_NAMES_FILE, SKIN_BUILD_FILE, isSkinName } from '../core/skinBuild'

// Loadout names (src/core/loadoutNames.ts): kept in Legends Tracker's own folder, one set for every
// character, and written into a skin: into a copy of it, `<skin>_LT`, or, for a skin that draws them
// itself (its legends-tracker.json says loadoutNames), into its folder for its rebuild to read.

interface Kept {
  skin: string
  names: Record<string, string>
}

/** The names and the skin they were last written to, in `path`. */
export function loadoutNamesStore(path: string): JsonFile<Kept> {
  const read = readJsonFile(path)
  const v = read.state === 'ok' && read.value && typeof read.value === 'object' ? (read.value as Partial<Kept>) : {}
  const file = new JsonFile<Kept>(path, { skin: typeof v.skin === 'string' && isSkinName(v.skin) ? v.skin : '', names: cleanLoadoutNames(v.names) })
  if (newerBuildWrote(path)) file.freeze('written by a newer version')
  return file
}

/** What a copy's folder says it was made from. */
interface CopyMark {
  version: 1
  source: string
  names: Record<string, string>
  /** The source's files as they were (sizes and times), to tell when a game patch changed them. */
  fingerprint: string
}

/** A skin's own files that a copy leaves behind: Legends Tracker's, for the skin itself. */
const NOT_COPIED = new Set([SKIN_BUILD_FILE, LOADOUT_NAMES_FILE, BAG_LAYOUT_FILE, NAMES_COPY_FILE, INVENTORY_FILE].map((f) => f.toLowerCase()))

const isDefault = (skin: string): boolean => skin.toLowerCase() === 'default'

/** Every file under `dir`, as paths relative to it. */
async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = []
  const walk = async (d: string): Promise<void> => {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) await walk(p)
      else if (e.isFile()) out.push(relative(dir, p))
    }
  }
  await walk(dir)
  return out
}

/** The Inventory window a skin uses: its own, or the stock one it falls back on. */
async function inventoryOf(root: string, source: string): Promise<string> {
  const own = join(root, source, INVENTORY_FILE)
  try {
    await fs.access(own)
    return own
  } catch {
    return join(root, 'default', INVENTORY_FILE)
  }
}

/** The source's files as they are now: the Inventory window it uses, and every file of a skin other than the stock one. */
async function fingerprintOf(root: string, source: string): Promise<string> {
  const files = [await inventoryOf(root, source)]
  if (!isDefault(source)) files.push(...(await filesUnder(join(root, source))).map((f) => join(root, source, f)))
  const stats = await Promise.all(files.map(async (f) => fs.stat(f).then((s) => `${s.size}:${Math.round(s.mtimeMs)}`)))
  return `${files.length}:${hash(stats.join(','))}`
}

/** A short hash of a string (FNV-1a), enough to tell two fingerprints apart. */
function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16)
}

async function readMark(dir: string): Promise<CopyMark | null> {
  try {
    const v = parseJson(await fs.readFile(join(dir, NAMES_COPY_FILE), 'utf8')) as Partial<CopyMark> | null
    return v && v.version === 1 && typeof v.source === 'string' && typeof v.fingerprint === 'string'
      ? { version: 1, source: v.source, names: cleanLoadoutNames(v.names), fingerprint: v.fingerprint }
      : null
  } catch {
    return null
  }
}

/**
 * Makes (or makes again) `<source>_LT` in the game's uifiles: the source's files (hard-linked where the
 * disk allows, else copied; none for the stock skin, which the game falls back on anyway) and its
 * Inventory window with the names. A folder of that name that is not one of these is left alone.
 */
export async function makeNamesSkin(gameDir: string, source: string, names: Record<string, string>): Promise<{ skin: string; widened: number }> {
  if (!gameDir) throw new Error('No game folder chosen.')
  if (!isNamesSource(source)) throw new Error(`${source} cannot be copied for loadout names.`)
  const root = join(gameDir, 'uifiles')
  const target = namesSkinOf(source)
  const dir = join(root, target)
  const base = await inventoryOf(root, source)
  const patched = patchInventoryWindow(await fs.readFile(base, 'latin1'), cleanLoadoutNames(names))
  if (patched.problem !== undefined) throw new Error(`${source}: ${patched.problem}`)
  const fingerprint = await fingerprintOf(root, source)
  try {
    await fs.access(dir)
    if (!(await readMark(dir))) throw new Error(`A folder named ${target} is already in uifiles and is not Legends Tracker's: rename or remove it first.`)
    await fs.rm(dir, { recursive: true, force: true })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
  await fs.mkdir(dir, { recursive: true })
  if (!isDefault(source)) {
    for (const f of await filesUnder(join(root, source))) {
      if (NOT_COPIED.has(f.toLowerCase())) continue
      const from = join(root, source, f)
      const to = join(dir, f)
      await fs.mkdir(join(to, '..'), { recursive: true })
      await fs.link(from, to).catch(() => fs.copyFile(from, to))
    }
  }
  await fs.writeFile(join(dir, INVENTORY_FILE), patched.text, 'latin1')
  const mark: CopyMark = { version: 1, source, names: cleanLoadoutNames(names), fingerprint }
  await fs.writeFile(join(dir, NAMES_COPY_FILE), JSON.stringify(mark, null, 2))
  log.info(`Loadout names: ${target} made from ${source}${patched.widened ? `, its Inventory window ${patched.widened} pixels wider` : ''}`)
  return { skin: target, widened: patched.widened }
}

/** The copies in the game's uifiles, by folder name, with what each was made from. */
async function namesSkins(gameDir: string): Promise<Map<string, CopyMark>> {
  const out = new Map<string, CopyMark>()
  if (!gameDir) return out
  const root = join(gameDir, 'uifiles')
  let names: string[]
  try {
    names = (await fs.readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)
  } catch {
    return out
  }
  for (const n of names.filter((n) => n.endsWith(NAMES_SKIN_SUFFIX))) {
    const mark = await readMark(join(root, n))
    if (mark) out.set(n, mark)
  }
  return out
}

/**
 * Makes each copy again whose source changed since (a game patch replaces the stock skins' files; a stale
 * Inventory window can stop the game loading the skin). Run as the game starts.
 */
export async function refreshNamesSkins(gameDir: string): Promise<void> {
  for (const [skin, mark] of await namesSkins(gameDir)) {
    try {
      await fs.access(join(gameDir, 'uifiles', mark.source))
      if ((await fingerprintOf(join(gameDir, 'uifiles'), mark.source)) === mark.fingerprint) continue
      await makeNamesSkin(gameDir, mark.source, mark.names)
    } catch (e) {
      log.warn(`Loadout names: could not bring ${skin} up to date with ${mark.source}`, e)
    }
  }
}

/** Settings › Game UI's Loadout names: the names, the skin to write them to, and the skins there are. */
export async function loadoutNamesView(gameDir: string, character: string, store: JsonFile<Kept>): Promise<LoadoutNamesView> {
  const builds = await listSkinBuilds(gameDir)
  const copies = await namesSkins(gameDir)
  let folders: string[] = []
  try {
    folders = (await fs.readdir(join(gameDir, 'uifiles'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)
  } catch {
    // No game folder: no skins.
  }
  const draws = new Set(builds.filter((b) => b.loadoutNames).map((b) => b.skin))
  const skins = folders
    .filter((s) => !copies.has(s) && (draws.has(s) || isNamesSource(s)))
    .sort((a, b) => (isDefault(a) ? -1 : isDefault(b) ? 1 : a.localeCompare(b)))
    .map((skin) => ({ skin, draws: draws.has(skin), copy: copies.has(namesSkinOf(skin)) ? namesSkinOf(skin) : '' }))
  const kept = store.get()
  // The character's skin, or the one a copy was made from.
  const playing = (await characterSkin(gameDir, character)) ?? 'default'
  const current = copies.get(playing)?.source ?? playing
  const skin = skins.some((s) => s.skin === kept.skin) ? kept.skin : skins.some((s) => s.skin === current) ? current : (skins[0]?.skin ?? '')
  // Names first written by a skin that draws them, before Legends Tracker kept its own.
  const names = Object.keys(kept.names).length || !draws.has(skin) ? kept.names : await readLoadoutNames(gameDir, skin)
  return { names, skin, playing, skins, rows: LOADOUT_ROWS, max: NAME_MAX }
}

/** Keeps the names and writes them to `skin`: its own folder when it draws them (its rebuild still to run), else a copy. */
export async function saveLoadoutNamesTo(gameDir: string, skin: string, names: unknown, store: JsonFile<Kept>): Promise<LoadoutNamesSaved> {
  const clean = cleanLoadoutNames(names)
  const build = (await listSkinBuilds(gameDir)).find((b) => b.skin === skin && b.loadoutNames)
  if (build) {
    await saveLoadoutNames(gameDir, skin, clean)
    store.set({ skin, names: clean })
    return { skin, draws: true, target: skin, widened: 0 }
  }
  const made = await makeNamesSkin(gameDir, skin, clean)
  store.set({ skin, names: clean })
  return { skin, draws: false, target: made.skin, widened: made.widened }
}
