import { describe, expect, it } from 'vitest'
import { chatMessage, isRepeat, itemPrices, parseOffers, ppText, priceKey, withoutRepeats, type SeenOffer } from '../../src/core/chatPrices'

const one = (msg: string) => parseOffers(msg).map((o) => [o.side, o.item, o.pp, o.qty])

describe('chatMessage', () => {
  it('reads the channels people trade in', () => {
    expect(chatMessage("Testone tells General:2, 'WTS Blood Fire +4 2k'")).toEqual({ from: 'Testone', message: 'WTS Blood Fire +4 2k' })
    expect(chatMessage("Testtwo auctions, 'WTB Bone Chips'")?.from).toBe('Testtwo')
    expect(chatMessage("Testtwo shouts, 'S> Golden Hilt 2k'")?.message).toBe('S> Golden Hilt 2k')
    expect(chatMessage("Testtwo says out of character, 'B> Lion Skin 500'")?.message).toBe('B> Lion Skin 500')
  })
  it('leaves say, group and tells to you alone', () => {
    expect(chatMessage("Testone says, 'WTS Blood Fire 2k'")).toBeNull()
    expect(chatMessage("Testone tells the group, 'WTS Blood Fire 2k'")).toBeNull()
    expect(chatMessage("Testone tells you, 'WTS Blood Fire 2k'")).toBeNull()
    expect(chatMessage('You have entered Nektulos Forest.')).toBeNull()
  })
})

describe('parseOffers', () => {
  it('reads a price after its item, with its +N', () => {
    expect(one('WTS Blood Fire +4 2k')).toEqual([['sell', 'Blood Fire +4', 2000, 1]])
    expect(parseOffers('WTS Blood Fire +4 2k')[0].key).toBe(priceKey('Blood Fire +4'))
  })
  it('prices however written', () => {
    expect(one('WTS Golden Hilt 2.5k')).toEqual([['sell', 'Golden Hilt', 2500, 1]])
    expect(one('WTS Golden Hilt 1,500pp')).toEqual([['sell', 'Golden Hilt', 1500, 1]])
    expect(one('WTS Golden Hilt 800 pp')).toEqual([['sell', 'Golden Hilt', 800, 1]])
  })
  it('several items before one price "each"', () => {
    expect(one('WTS Gem of Invigoration // Golden Hilt 2k Each')).toEqual([
      ['sell', 'Gem of Invigoration', 2000, 1],
      ['sell', 'Golden Hilt', 2000, 1]
    ])
  })
  it("skips a bundle's price", () => {
    expect(one('WTS Gem of Invigoration // Golden Hilt 2k')).toEqual([])
  })
  it('divides a stack by its count', () => {
    expect(one('WTS Bone Chips x1000 - 15k')).toEqual([['sell', 'Bone Chips', 15, 1000]])
  })
  it('reads buying', () => {
    expect(one('WTB HQ Lion Skins paying 5k each')).toEqual([['buy', 'HQ Lion Skins', 5000, 1]])
    expect(one('B> Lion Skin 500')).toEqual([['buy', 'Lion Skin', 500, 1]])
    expect(one('S> Lion Skin 500')).toEqual([['sell', 'Lion Skin', 500, 1]])
  })
  it('skips a price before its item, questions and a bare small number', () => {
    expect(one('WTS 2k Golden Hilt')).toEqual([])
    expect(one('WTB anyone selling Golden Hilt 2k?')).toEqual([])
    expect(one('WTS Golden Hilt 50')).toEqual([])
  })
  it('an everyday "sell" counts only as the first word', () => {
    expect(one('Sell Golden Hilt 2k')).toEqual([['sell', 'Golden Hilt', 2000, 1]])
    expect(one('i would sell my Golden Hilt 2k')).toEqual([])
    expect(one('sell me a Golden Hilt 2k')).toEqual([])
  })
  it('leaves asides out', () => {
    expect(one('WTS Blood Fire 3k (can provide +7)')).toEqual([['sell', 'Blood Fire', 3000, 1]])
  })
  it('skips trades', () => {
    expect(one('WTT Golden Hilt 2k')).toEqual([])
  })
})

const seen = (o: Partial<SeenOffer>): SeenOffer => ({ side: 'sell', item: 'Golden Hilt', key: priceKey('Golden Hilt'), pp: 2000, qty: 1, at: 0, from: 'Testone', ...o })
const H = 3600_000

describe('repeats and prices', () => {
  it("counts one seller's ad once in six hours", () => {
    const list = [seen({ at: 0 }), seen({ at: H }), seen({ at: 7 * H }), seen({ at: H, from: 'Testtwo' })]
    expect(withoutRepeats(list)).toHaveLength(3)
    expect(isRepeat([seen({ at: 0 })], seen({ at: 2 * H }))).toBe(true)
    expect(isRepeat([seen({ at: 0 })], seen({ at: 7 * H }))).toBe(false)
    expect(isRepeat([seen({ at: 0 })], seen({ at: H, pp: 1900 }))).toBe(false)
  })
  it('sums each side, plurals with the item', () => {
    const p = itemPrices([
      seen({ at: 0, pp: 1000 }),
      seen({ at: 1, pp: 3000, from: 'Testtwo' }),
      seen({ at: 2, item: 'Golden Hilts', key: priceKey('Golden Hilts'), pp: 2000, from: 'Testthree' }),
      seen({ at: 3, side: 'buy', pp: 1500 })
    ])
    expect(p).toHaveLength(1)
    expect(p[0].sell).toMatchObject({ n: 3, median: 2000, low: 1000, high: 3000, players: 3, lastPp: 2000 })
    expect(p[0].buy).toMatchObject({ n: 1, median: 1500 })
  })
  it('keeps a +N apart', () => {
    const p = itemPrices([seen({}), seen({ item: 'Golden Hilt +2', key: priceKey('Golden Hilt +2'), pp: 9000 })])
    expect(p.map((x) => x.key).sort()).toEqual([priceKey('Golden Hilt'), priceKey('Golden Hilt +2')].sort())
  })
  it('says prices as chat does', () => {
    expect(ppText(800)).toBe('800')
    expect(ppText(2500)).toBe('2.5k')
    expect(ppText(2000)).toBe('2k')
    expect(ppText(150000)).toBe('150k')
  })
})

describe('parseOffers, from real chat', () => {
  it('splits items on a spaced dash', () => {
    expect(one('WTS Blood Fire +1 - Bastard Sword +5 2k ea OBO')).toEqual([
      ['sell', 'Blood Fire +1', 2000, 1],
      ['sell', 'Bastard Sword +5', 2000, 1]
    ])
    expect(one('WTS Bone-Clasped Girdle 2k - Blood Fire +1 2 k')).toEqual([
      ['sell', 'Bone-Clasped Girdle', 2000, 1],
      ['sell', 'Blood Fire +1', 2000, 1]
    ])
  })
  it('leaves set and blanket prices alone', () => {
    expect(one('WTS Full Set Darkforge Breastplate (7 Pieces) 50k')).toEqual([])
    expect(one('WTB all your fruit! 100pp/each')).toEqual([])
  })
})
