import { readVoidLine, voidWeek, type VoidGift, type VoidLog, type VoidWeek } from '../core/voidWeekly'
import { everyStretch, type HistoryConsumer, type HistoryWhere, type LogHistory } from './sources/logHistory'

// The Void's weekly rewards a character's log has seen handed over (src/core/voidWeekly.ts), over its
// log and archives, read with everything else LogHistory counts: Motes › Runs' This week card.

export const voidConsumer: HistoryConsumer<VoidLog> = {
  version: 1,
  empty: () => ({ gifts: [] }),
  reader: () => (line, into) => readVoidLine(into, line.text, line.time)
}

export class VoidHistory {
  constructor(
    private readonly history: LogHistory,
    private readonly key: string
  ) {}

  /** This week's Void rewards, from every stretch of the character's logs. */
  async week(where: HistoryWhere, now: number = Date.now()): Promise<VoidWeek> {
    const slice = await this.history.get<VoidLog>(this.key, where)
    const gifts: VoidGift[] = everyStretch(slice).flatMap((s) => s.gifts)
    return voidWeek(gifts, now)
  }
}
