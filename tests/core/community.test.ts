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

describe('a mob the file has under two capitals', () => {
  // As SEQO's file has them: the kills mostly under "A froglok", the drops all under "a froglok".
  const ix = new CommunityIndex({
    ...keepCommunity(RAW),
    mobs: [
      {
        zone: 'The City of Guk',
        mob: 'a froglok',
        players: 5,
        kills: 20,
        tiers: { 0: 20 },
        level: 3,
        respawn: { s: 67, n: 3 },
        drops: { 'Froglok Meat': { n: 50, players: 4 } },
        factions: { 'Frogloks of Guk': { v: -2, n: 25 } }
      },
      { zone: 'The City of Guk', mob: 'A froglok', players: 9, kills: 80, tiers: { 0: 79, 4: 1 }, respawn: { s: 96, n: 216 }, factions: { 'Frogloks of Guk': { v: -2, n: 38 } } },
      { zone: 'The Feerrott', mob: 'a froglok', players: 1, kills: 2 },
      { zone: 'The City of Guk', mob: 'a froglok pet', players: 3, kills: 30 },
      { zone: 'The City of Guk', mob: 'a froglok noble', players: 3, kills: 0 },
      { zone: 'The Skyfire Mountains', mob: 'Chest', players: 3, kills: 0, drops: { 'Dragon Scales': { n: 8, players: 3 } } },
      { zone: 'The City of Guk', mob: 'Reward Chest', players: 3, kills: 0, drops: { 'Froglok Meat': { n: 9, players: 3 } } }
    ]
  })

  it('is one mob, its kills and drops together', () => {
    expect(ix.mob('A froglok')).toMatchObject({ kills: 100, players: 9, tiers: { 0: 99, 4: 1 }, level: 3, respawnSec: 96, few: false })
    expect(ix.drops('Froglok Meat')[0]).toMatchObject({ n: 50, kills: 100, rate: 0.5 })
    expect(ix.factionKills('Frogloks of Guk')).toEqual([{ zone: 'The City of Guk', mob: 'a froglok', change: -2, kills: 63, players: 9 }])
  })

  it('lists every mob killed or looted zone by zone, without chests, pets and mobs only talked to', () => {
    expect(ix.loot()).toEqual({
      built: Date.parse('2026-12-07T23:52:54.247Z'),
      players: 24,
      mobs: [
        { mob: 'A froglok', zone: 'The City of Guk', kills: 100, players: 9, few: false, items: [{ item: 'Froglok Meat', n: 50, perKill: 0.5 }], speed: null },
        { mob: 'A froglok', zone: 'The Feerrott', kills: 2, players: 1, few: true, items: [], speed: null }
      ]
    })
  })
})
