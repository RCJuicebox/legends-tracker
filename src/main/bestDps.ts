import { join } from 'node:path'
import { JsonFile, readJsonFile } from './storeCore'
import { newerBuildWrote } from './schema'
import { log } from './log'
import { bestFightOf, sanitizeBestDps, trioKey, withFight, type BestDpsFile, type BestFight, type Played } from '../core/bestDps'
import type { Segment } from '../shared/combat'

/** best-dps.json: each character's best fights by trio. Written a few seconds after a fight is kept, and on the way out. */
export class BestDpsStore {
  private readonly file: JsonFile<BestDpsFile>

  constructor(dir: string) {
    const path = join(dir, 'best-dps.json')
    const read = readJsonFile(path)
    this.file = new JsonFile(path, read.state === 'ok' ? sanitizeBestDps(read.value) : {}, { delayMs: 5000, pretty: false })
    if (read.state === 'unreadable') this.file.freeze('could not be read at start')
    if (newerBuildWrote(path)) this.file.freeze('written by a newer version')
  }

  /**
   * A fight whose trio the log proved, kept under it when long enough and yours. The race and level
   * come from the character record, and only when the record names that same trio. Whether it was kept.
   */
  fight(character: string, trio: string, seg: Segment, record: Played | null): boolean {
    const same = !!record && trioKey(record.classLevels) === trio
    const f = character && trio ? bestFightOf(seg, same ? record : { classLevels: {} }) : null
    if (!f) return false
    const all = this.file.get()
    const mine = all[character] ?? {}
    this.file.set({ ...all, [character]: { ...mine, [trio]: withFight(mine[trio] ?? [], f) } })
    return true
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
  }

  /** The character's fights by trio. */
  trios(character: string): Record<string, BestFight[]> {
    return this.file.get()[character] ?? {}
  }

  flush(): Promise<void> {
    return this.file.flush()
  }
}
