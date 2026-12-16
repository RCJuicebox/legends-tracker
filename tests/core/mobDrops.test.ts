import { describe, expect, it } from 'vitest'
import { emptyMobDrops, joinMobDrops, readMobDropLine } from '../../src/core/mobDrops'

const stretch = (at: number, ...lines: string[]) => {
  const into = emptyMobDrops()
  lines.forEach((text, i) => readMobDropLine({ time: at + i, text }, into))
  return into
}

describe('what each mob dropped over all of the log', () => {
  it('adds the kills and drops of every stretch, the most killed first', () => {
    const archive = stretch(
      1000,
      'You have slain a gnoll!',
      "--You have looted 2 Gnoll Fangs from a gnoll's corpse.--",
      'A gnoll has been slain by Vonartik!',
      "--Aldric has looted a Gnoll Fang from a gnoll's corpse.--"
    )
    const live = stretch(
      9000,
      'You have slain a gnoll!',
      'You have slain a gnoll!',
      "You looted a Rusty Axe +2 from a gnoll's corpse and sold it for 2 silver.",
      "You looted a Rusty Axe from a gnoll's corpse and sold it for 2 silver.",
      'You have slain a rat!'
    )
    expect(joinMobDrops([live, archive])).toEqual({
      since: 1000,
      mobs: [
        {
          mob: 'A gnoll',
          kills: 4,
          items: [
            { item: 'Gnoll Fangs', n: 2, perKill: 0.5 },
            { item: 'Rusty Axe', n: 2, perKill: 0.5 },
            { item: 'Gnoll Fang', n: 1, perKill: 0.25 }
          ],
          speed: null
        },
        { mob: 'A rat', kills: 1, items: [], speed: null }
      ]
    })
  })

  it('leaves out reward chests, coin, mobs killed by mobs and what chat says', () => {
    const s = stretch(
      1,
      'You looted a Mote of Major Potential from Reward Chest and stored it in your currency',
      'You receive 4 platinum, 2 gold, 9 silver and 8 copper from the corpse.',
      'A gnoll has been slain by a skeleton!',
      "Kelwyn tells the group, 'it dropped from a gnoll's corpse'"
    )
    expect(joinMobDrops([s])).toEqual({ since: 0, mobs: [] })
  })

  it('keeps the drops of a mob whose death the log did not see, with no rate', () => {
    const s = stretch(5, "--You have looted a Short Sword from Trunt's corpse.--")
    expect(joinMobDrops([s, emptyMobDrops()])).toEqual({
      since: 5,
      mobs: [{ mob: 'Trunt', kills: 0, items: [{ item: 'Short Sword', n: 1, perKill: 0 }], speed: null }]
    })
  })
})
