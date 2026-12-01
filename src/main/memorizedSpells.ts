import { everyStretch, type HistoryConsumer, type HistoryWhere, type LogHistory } from './sources/logHistory'
import { readMemorized } from '../core/trioProof'
import { log } from './log'

// The spells each character has memorized in its logs, archives and other PCs' logs included: what
// lets the trio proof (core/trioProof.ts) take a cast as a sign of a class, where an item's click of
// the same spell would say nothing.

export const memorizedConsumer: HistoryConsumer<string[]> = {
  version: 1,
  empty: () => [],
  reader: () => readMemorized
}

export class MemorizedSpells {
  private readonly known = new Map<string, Set<string>>()
  private readonly loading = new Set<string>()

  constructor(
    private readonly history: LogHistory,
    private readonly where: (character: string) => HistoryWhere
  ) {}

  /** Whether the character has memorized the spell; false until its logs have been read (which starts here). */
  has(character: string, spell: string): boolean {
    const set = this.known.get(character)
    if (!set) {
      this.load(character)
      return false
    }
    return set.has(spell)
  }

  private load(character: string): void {
    if (!character || this.loading.has(character)) return
    this.loading.add(character)
    const started = Date.now()
    this.history.get<string[]>('memorized', this.where(character)).then(
      (slice) => {
        const set = new Set(everyStretch(slice).flat())
        this.known.set(character, set)
        log.info(`Memorized spells for ${character}: ${set.size} from the logs in ${Date.now() - started} ms`)
      },
      (e) => {
        this.loading.delete(character)
        log.warn(`Reading ${character}'s memorized spells from the logs failed:`, e)
      }
    )
  }
}
