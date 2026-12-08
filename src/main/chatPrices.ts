import { chatMessage, isRepeat, itemPrices, parseOffers, type ItemPrice, type SeenOffer } from '../core/chatPrices'
import { everyStretch, type HistoryConsumer, type HistoryWhere, type LogHistory } from './sources/logHistory'

// What players ask and pay for items in General, /auction, /shout and /ooc, from the log and its
// archives (src/core/chatPrices.ts reads the offers), for the Loot page's chat prices. One player's ad
// said again and again within six hours is kept once, so a stretch of log stays small.

export const chatPriceConsumer: HistoryConsumer<SeenOffer[]> = {
  version: 1,
  empty: () => [],
  reader: () => (line, into) => {
    const said = chatMessage(line.text)
    if (!said) return
    for (const o of parseOffers(said.message)) {
      const seen: SeenOffer = { ...o, at: line.time, from: said.from }
      if (!isRepeat(into, seen)) into.push(seen)
    }
  }
}

export class ChatPriceHistory {
  constructor(
    private readonly history: LogHistory,
    private readonly key: string
  ) {}

  /** Each item's chat prices, over the live log and every archive of it. */
  async prices(o: HistoryWhere): Promise<ItemPrice[]> {
    const slice = await this.history.get<SeenOffer[]>(this.key, o)
    return itemPrices([...everyStretch(slice)].flat())
  }
}
