import { describe, expect, it } from 'vitest'
import { chatPriceConsumer } from '../../src/main/chatPrices'
import type { SeenOffer } from '../../src/core/chatPrices'

describe('chatPriceConsumer', () => {
  it("keeps chat offers, one player's repeats once", () => {
    const into: SeenOffer[] = chatPriceConsumer.empty()
    const read = chatPriceConsumer.reader()
    const H = 3600_000
    read({ time: 0, text: "Testone tells General:2, 'WTS Golden Hilt 2k'" }, into)
    read({ time: H, text: "Testone auctions, 'WTS Golden Hilt 2k'" }, into)
    read({ time: H, text: "Testtwo shouts, 'WTB Golden Hilt 1.5k'" }, into)
    read({ time: H, text: "Testtwo says, 'WTS Golden Hilt 1k'" }, into)
    read({ time: 8 * H, text: "Testone tells General:2, 'WTS Golden Hilt 2k'" }, into)
    expect(into.map((o) => [o.from, o.side, o.pp, o.at])).toEqual([
      ['Testone', 'sell', 2000, 0],
      ['Testtwo', 'buy', 1500, H],
      ['Testone', 'sell', 2000, 8 * H]
    ])
  })
})
