import { emptyMobDrops, joinMobDrops, readMobDropLine, type AllMobDrops, type MobDropTallies } from '../core/mobDrops'
import { everyStretch, type HistoryConsumer, type HistoryWhere, type LogHistory } from './sources/logHistory'

// What each mob dropped over the log and its archives (src/core/mobDrops.ts counts it), for Loot › By
// mob's All time.

export const mobDropConsumer: HistoryConsumer<MobDropTallies> = {
  version: 1,
  empty: emptyMobDrops,
  reader: () => readMobDropLine
}

export class MobDropHistory {
  constructor(
    private readonly history: LogHistory,
    private readonly key: string
  ) {}

  /** Each mob's kills and drops, over the live log and every archive of it. */
  async drops(o: HistoryWhere): Promise<AllMobDrops> {
    return joinMobDrops(everyStretch(await this.history.get<MobDropTallies>(this.key, o)))
  }
}
