import { describe, expect, it } from 'vitest'
import { levelToCast, rankLevelDrop } from '../../src/shared/game/levels'

describe('the level a spell rank needs', () => {
  it('takes a level off for every two ranks, as the 12-08-2026 patch has it', () => {
    expect([0, 1, 2, 3, 4, 9, 10].map(rankLevelDrop)).toEqual([0, 0, 1, 1, 2, 4, 5])
    // "SHD(55) (50)": a level-55 spell at rank 10 is cast at 50; a level-60 one by a level 55.
    expect(levelToCast(55, 10)).toBe(50)
    expect(levelToCast(60, 10)).toBe(55)
    expect(levelToCast(60, 0)).toBe(60)
  })

  it('counts rank 11 as rank 10 until what it does is known', () => {
    expect(rankLevelDrop(11)).toBe(5)
    expect(rankLevelDrop(15)).toBe(5)
    expect(levelToCast(60, 11)).toBe(55)
  })

  it('never asks for less than level 1', () => {
    expect(levelToCast(1, 10)).toBe(1)
    expect(levelToCast(4, 11)).toBe(1)
  })
})
