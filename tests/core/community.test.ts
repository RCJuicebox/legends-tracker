import { describe, expect, it } from 'vitest'
import { CommunityIndex, dropDetail, dropRateText, keepCommunity, surestZone } from '../../src/core/community'
import { RAW } from '../fixtures/community'

// Other players' figures, from SEQO's community file: what is kept of it, where an item drops (the
// surest place first), a mob's facts whatever its case, and the words a figure goes out with.

describe('the community file', () => {
  it('keeps the figures and drops the NPCs’ words', () => {
    const kept = keepCommunity(RAW)
    expect(kept.mobs).toHaveLength(5)
    expect(kept.installs).toBe(24)
    expect(kept.built).toBe(Date.parse('2026-12-07T23:52:54.247Z'))
    expect(kept.npcs[0]).not.toHaveProperty('dialog')
  })

  it('refuses a file in another shape', () => {
    expect(() => keepCommunity({ ...RAW, schema: 2 })).toThrow(/schema 2/)
    expect(() => keepCommunity(null)).toThrow()
  })
})

describe('where an item drops', () => {
  const ix = new CommunityIndex(keepCommunity(RAW))

  it('puts the place seen over many kills first, then few, then the reward chests', () => {
    const at = ix.drops('White Dragon Scales')
    expect(at.map((s) => s.mob)).toEqual(['Lady Vox', 'corrupted wooly mammoth', 'Reward Chest'])
    expect(at[0]).toMatchObject({ n: 130, kills: 432, players: 12, few: false })
    expect(at[1].few).toBe(true)
    expect(at[2]).toMatchObject({ rate: null, kills: 0 })
    expect(ix.drops('white dragon scales +3', 1)).toHaveLength(1)
  })

  it('matches names whatever their quote marks', () => {
    expect(ix.drops("Kavruul's Mystic Pouch")[0].mob).toBe('Lady Vox')
    expect(ix.drops("Torn Page of Magi'kot pg. 3")[0].zone).toBe('The Ruins of Old Guk')
    expect(ix.drops('Nothing like it')).toEqual([])
  })

  it('says a rate in words, more than one a kill included', () => {
    const [vox, mammoth, chest] = ix.drops('White Dragon Scales')
    expect(dropRateText(vox)).toBe('30% of 432 kills')
    expect(dropRateText(mammoth)).toBe('9 a kill over 1 kill')
    expect(dropRateText(chest)).toBe('3 from reward chests')
    expect(dropRateText(ix.drops('Torn Page of Magi`kot pg. 3')[0])).toBe('1.1 a kill over 316 kills')
    expect(dropDetail(mammoth)).toMatch(/2 players: few kills or players/)
  })

  it('hunts where the surest place is, not on a few kills', () => {
    expect(surestZone(ix.drops('White Dragon Scales'))).toBe('The Permafrost Caverns')
    expect(surestZone([ix.drops('White Dragon Scales')[1]])).toBeUndefined()
    expect(surestZone(undefined)).toBeUndefined()
  })
})

describe('a mob, a faction, a hand-in', () => {
  const ix = new CommunityIndex(keepCommunity(RAW))

  it('finds a mob in a zone under either of its names, or with no zone at all', () => {
    expect(ix.mob('a fungus drone', 'The City of Guk')).toMatchObject({ level: 31, kills: 5, few: true })
    expect(ix.mob('Lady Vox', 'Permafrost Caverns')).toMatchObject({ respawnSec: 469, respawnGaps: 277 })
    expect(ix.mob('lady vox')?.drops.map((d) => d.item)).toEqual(['Kavruul`s Mystic Pouch', 'White Dragon Scales'])
    expect(ix.mob('Lady Vox', 'Nagafen’s Lair')).toBeNull()
  })

  it('lists the kills that move a faction, the biggest change first', () => {
    expect(ix.mob('Lady Vox')?.factions.map((f) => f.faction)).toEqual(['Coldain', 'Ry`Gorr Clan Snow Orcs'])
    expect(ix.factionKills('Coldain')).toEqual([{ zone: 'The Permafrost Caverns', mob: 'Lady Vox', change: -10, kills: 40, players: 16 }])
  })

  it('knows who takes an item in', () => {
    expect(ix.handIns('Peerless Sapphire')[0]).toMatchObject({ npc: 'Retainer Ozval', n: 12 })
  })
})
