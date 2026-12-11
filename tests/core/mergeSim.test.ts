import { describe, expect, it } from 'vitest'
import { parseStatsBlock } from '../../src/core/inventory'
import { addBills, addDeltas, ladderRows, mergeBillBetween, mergeLadder, statDelta, voidWeeks } from '../../src/core/mergeSim'

describe('the +11 simulator', () => {
  // A hand-slot weapon whose +11 the game showed: STR 42, HP 210, AC 32, damage 46.
  const fists = parseStatsBlock('Slot: HANDS<br>\nAC: 15<br>\nSTR: +20<br>\nHP: +100<br>\nSkill: Hand to Hand  Atk Delay: 26<br>\nDMG: 22<br>\nWT: 2.0')

  it('gives the stats at every level, +0 to +11', () => {
    const ladder = mergeLadder(fists)
    expect(ladder).toHaveLength(12)
    expect(ladder[0]).toMatchObject({ ac: 15, damage: 22, stats: { STR: 20 }, pools: { HP: 100 } })
    expect(ladder[11]).toMatchObject({ ac: 32, damage: 46, stats: { STR: 42 }, pools: { HP: 210 } })
  })

  it('adds an Amplification Exaltation’s tenth on top', () => {
    const amp = mergeLadder(fists, true)[11]
    expect(amp).toMatchObject({ damage: 50, stats: { STR: 46 } })
  })

  it('lists only the stats the item carries, with the weapon ratio', () => {
    const rows = ladderRows(mergeLadder(fists))
    expect(rows.map((r) => r.key)).toEqual(['damage', 'ratio', 'ac', 'HP', 'STR', 'weight'])
    expect(rows.find((r) => r.key === 'ratio')!.values[11]).toBe(1.77)
    expect(rows.find((r) => r.key === 'weight')).toMatchObject({ lowerBetter: true, decimals: 1 })
  })

  it('costs +0 to +11 in the cheapest motes, then the Void items', () => {
    const bill = mergeBillBetween(0, 11)
    expect(bill.steps).toHaveLength(11)
    expect(bill.steps.slice(0, 10).map((s) => s.motes)).toEqual([1, 2, 2, 2, 4, 6, 10, 16, 29, 52])
    expect(bill.xp).toBe(1023)
    expect(bill.steps[10]).toMatchObject({ from: 10, to: 11, xp: 1024, mote: -1, voidTouched: 2, voidFragment: true })
    expect(bill).toMatchObject({ voidTouched: 2, voidFragments: 1, worth: 37021 })
    // Highest rank first.
    expect(bill.motes[0]).toEqual({ mote: 9, count: 52 })
  })

  it('counts xp already in the first bar', () => {
    // A +6 item with 5 xp in: 59 more, 9 Superior.
    expect(mergeBillBetween(6, 7, 5).steps[0]).toMatchObject({ xp: 59, mote: 6, motes: 9 })
    // A +10 item half full takes one Void-Touched more.
    expect(mergeBillBetween(10, 11, 512)).toMatchObject({ voidTouched: 1, voidFragments: 1, xp: 0 })
    expect(mergeBillBetween(5, 5).steps).toEqual([])
  })

  it('adds bills and deltas for a whole set', () => {
    const set = addBills([mergeBillBetween(9, 11), mergeBillBetween(10, 11)])
    expect(set).toMatchObject({ voidTouched: 4, voidFragments: 2, motes: [{ mote: 9, count: 52 }] })
    const d = statDelta(mergeLadder(fists)[10], mergeLadder(fists)[11])
    expect(d).toMatchObject({ ac: 2, STR: 2, HP: 10, damage: 2 })
    expect(addDeltas([d, d])).toMatchObject({ ac: 4, STR: 4 })
  })

  it('takes the slower of the two weeklies', () => {
    expect(voidWeeks(2, 1)).toBe(1)
    expect(voidWeeks(4, 2)).toBe(2)
    expect(voidWeeks(12, 6)).toBe(4)
    expect(voidWeeks(0, 0)).toBe(0)
  })
})
