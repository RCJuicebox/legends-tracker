import { createReadStream, promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { JsonFile, readJsonFile } from './storeCore'
import { newerBuildWrote } from './schema'
import { log } from './log'
import { bestFightOf, sanitizeBestDps, trioKey, withFight, type BestDpsFile, type BestFight, type Played } from '../core/bestDps'
import { characterArchivePaths, feedZip, readLines } from '../core/logReading'
import { PastFights, type PastTally } from '../core/pastFights'
import { isCharacterKey } from '../core/validate'
import type { MeterConfig } from '../core/combatMeter'
import type { SpellBook } from '../core/spells'
import type { Segment } from '../shared/combat'
import type { HistoryWhere } from './sources/logHistory'
import type { Job } from './sources/jobs'

/** best-dps-past.json: per character, when its logs were last read for past fights, and the fights left out by hand. */
interface PastState {
  readAt: number
  /** The starts of the fights removed with ✕: a read of the logs never brings them back. */
  removed: number[]
}
type PastFile = Record<string, PastState>

function sanitizePast(v: unknown): PastFile {
  const out: PastFile = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [k, s] of Object.entries(v as Record<string, unknown>)) {
    const x = s as Partial<PastState> | null
    if (!isCharacterKey(k) || !x || typeof x !== 'object') continue
    out[k] = {
      readAt: typeof x.readAt === 'number' && Number.isFinite(x.readAt) ? x.readAt : 0,
      removed: Array.isArray(x.removed) ? x.removed.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)) : []
    }
  }
  return out
}

/** What a read of past fights needs from the running app. */
export interface PastRead {
  character: string
  /** The character's name as the log spells it. */
  self: string
  /** Its logs, oldest first: archives (.zip or .txt), live logs, other PCs' too. */
  files: string[]
  book: () => SpellBook | null
  /** Whether the character has memorized a spell in any of its logs. */
  knows: (spell: string) => boolean
  meter: MeterConfig
  job: Pick<Job, 'signal' | 'progress'>
}

/**
 * A character's logs to read for past fights, oldest first: this PC's archives, the live log, then
 * each other PC's archives and log (Settings › Game and logs), the ones whose PC answers now.
 */
export async function pastFiles(where: HistoryWhere, reachable: (folder: string) => Promise<boolean>): Promise<string[]> {
  const warn = (m: string, e: unknown) => log.warn(m, e)
  const exists = (p: string) =>
    fs.access(p).then(
      () => true,
      () => false
    )
  const out = [...(await characterArchivePaths(where.archiveDir, where.stem, warn))]
  if (await exists(where.logPath)) out.push(where.logPath)
  for (const o of where.elsewhere ?? []) {
    if (o.logPath.toLowerCase() === where.logPath.toLowerCase() || !(await reachable(o.folder))) continue
    out.push(...(await characterArchivePaths(o.archiveDir, where.stem, warn)))
    if (await exists(o.logPath)) out.push(o.logPath)
  }
  return out
}

/** best-dps.json: each character's best fights by trio. Written a few seconds after a fight is kept, and on the way out. */
export class BestDpsStore {
  private readonly file: JsonFile<BestDpsFile>
  private readonly past: JsonFile<PastFile>

  constructor(dir: string) {
    const path = join(dir, 'best-dps.json')
    const read = readJsonFile(path)
    this.file = new JsonFile(path, read.state === 'ok' ? sanitizeBestDps(read.value) : {}, { delayMs: 5000, pretty: false })
    if (read.state === 'unreadable') this.file.freeze('could not be read at start')
    if (newerBuildWrote(path)) this.file.freeze('written by a newer version')
    const pastPath = join(dir, 'best-dps-past.json')
    const pastRead = readJsonFile(pastPath)
    this.past = new JsonFile(pastPath, pastRead.state === 'ok' ? sanitizePast(pastRead.value) : {}, { delayMs: 1000 })
    if (pastRead.state === 'unreadable') this.past.freeze('could not be read at start')
    if (newerBuildWrote(pastPath)) this.past.freeze('written by a newer version')
  }

  /**
   * A fight whose trio the log proved, kept under it when long enough and yours. The race and level
   * come from the character record, and only when the record names that same trio. Whether it was kept.
   */
  fight(character: string, trio: string, seg: Segment, record: Played | null): boolean {
    const same = !!record && trioKey(record.classLevels) === trio
    const f = character && trio ? bestFightOf(seg, same ? record : { classLevels: {} }) : null
    if (!f || this.past.get()[character]?.removed.includes(f.at)) return false
    this.keep(character, { [trio]: [f] })
    return true
  }

  /** Fights by trio added to the character's, but none removed by hand. */
  private keep(character: string, found: Record<string, BestFight[]>): number {
    const removed = new Set(this.past.get()[character]?.removed ?? [])
    const all = this.file.get()
    const mine = { ...all[character] }
    let added = 0
    for (const [trio, fights] of Object.entries(found))
      for (const f of fights) {
        if (removed.has(f.at)) continue
        const had = mine[trio]?.some((x) => x.at === f.at)
        mine[trio] = withFight(mine[trio] ?? [], f)
        if (!had && mine[trio].some((x) => x.at === f.at)) added++
      }
    this.file.set({ ...all, [character]: mine })
    return added
  }

  /** Leaves one fight out for good: one kept under the wrong trio (a loadout switched with no /who), or a fluke. */
  remove(character: string, trio: string, at: number): void {
    const all = this.file.get()
    const list = all[character]?.[trio]
    if (!list?.some((f) => f.at === at)) return
    const rest = list.filter((f) => f.at !== at)
    const mine = { ...all[character] }
    if (rest.length) mine[trio] = rest
    else delete mine[trio]
    log.info(`Best DPS: left out the ${trio} fight of ${new Date(at).toLocaleString()} for ${character}.`)
    this.file.set({ ...all, [character]: mine })
    const state = this.pastState(character)
    this.past.set({ ...this.past.get(), [character]: { ...state, removed: [...state.removed, at] } })
  }

  private pastState(character: string): PastState {
    return this.past.get()[character] ?? { readAt: 0, removed: [] }
  }

  /** When the character's logs were last read for past fights; 0 for never. */
  pastReadAt(character: string): number {
    return this.pastState(character).readAt
  }

  /**
   * Reads a character's logs for past fights, each file on its own, a chunk at a time between yields
   * so the timers and overlays keep going, and keeps the confirmed ones. A file that cannot be read is
   * passed over. Cancelling keeps what was found so far but leaves the logs marked unread.
   */
  async readPast(r: PastRead): Promise<{ added: number; tally: PastTally; files: number }> {
    const started = Date.now()
    const tally: PastTally = { confirmed: 0, unproven: 0, contradicted: 0 }
    const sizes = await Promise.all(
      r.files.map((f) =>
        fs.stat(f).then(
          (s) => s.size,
          () => 0
        )
      )
    )
    const total = sizes.reduce((a, b) => a + b, 0) || 1
    let before = 0
    let added = 0
    let read = 0
    for (const [i, path] of r.files.entries()) {
      if (r.job.signal.aborted) break
      const past = new PastFights(r.self, r.book, r.knows, r.meter)
      let bytes = 0
      const name = path.split(/[\\/]/).pop() ?? path
      const feed = (s: Readable) =>
        readLines(s, (l) => past.line(l), {
          yieldEvery: 1,
          stop: () => r.job.signal.aborted,
          // A zip's entries are larger than its size: the bar goes by the file's own size, held short of the next file.
          onBytes: (n) => {
            bytes += n
            r.job.progress(Math.min(before + bytes, before + sizes[i] * 0.99) / total, name)
          }
        })
      try {
        if (path.toLowerCase().endsWith('.zip')) await feedZip(path, feed)
        else await feed(createReadStream(path))
      } catch (e) {
        log.warn(`Best DPS: could not read ${path} for past fights; passed over:`, e)
        before += sizes[i]
        continue
      }
      if (r.job.signal.aborted) break
      past.finish()
      for (const k of Object.keys(tally) as (keyof PastTally)[]) tally[k] += past.tally[k]
      added += this.keep(r.character, past.found)
      before += sizes[i]
      read++
    }
    if (!r.job.signal.aborted) this.past.set({ ...this.past.get(), [r.character]: { ...this.pastState(r.character), readAt: Date.now() } })
    log.info(
      `Best DPS: read ${read} of ${r.files.length} log files for ${r.character}'s past fights in ${Math.round((Date.now() - started) / 1000)} s: ${tally.confirmed} confirmed, ${tally.unproven} unproven, ${tally.contradicted} near a switch; ${added} new kept${r.job.signal.aborted ? ' (cancelled)' : ''}`
    )
    return { added, tally, files: read }
  }

  /** The character's fights by trio. */
  trios(character: string): Record<string, BestFight[]> {
    return this.file.get()[character] ?? {}
  }

  flush(): Promise<void> {
    return Promise.all([this.file.flush(), this.past.flush()]).then(() => undefined)
  }
}
