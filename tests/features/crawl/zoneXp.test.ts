import { describe, expect, it } from 'vitest'
import { emptyXpTally, readXpLine, type XpTally } from '../../../src/features/crawl/xp'
import { estimateZoneXp, label, placeKills, zoneXpKind } from '../../../src/features/crawl/zoneXp'

// Crawls › Zone XP: each zone's experience modifier from kills of the same mob level at the same
// player level (and trio) in two zones, on the scale of the zones taken as 1.00.

/** After the 10 December 2026 patch. */
const T0 = Date.UTC(2026, 11, 11, 15, 0, 0)

let clock = 0
/** Lines read into one tally, each a few seconds after the last. */
function read(lines: string[], into: XpTally = emptyXpTally(), from = T0): XpTally {
  clock = Math.max(clock, from)
  for (const text of lines) {
    clock += 5000
    readXpLine({ time: clock, text }, into)
  }
  return into
}

const who = (level: number, trio = 'SHD/MNK/SHM') => `[${level} ${trio}] Kelwyn (Iksar) <Guild> ZONE: Somewhere (some)`
const enter = (zone: string) => `You have entered ${zone}.`
/** A /con'd kill of a mob of `mob` level that gave `pct`. */
const kill = (mob: number, pct: number, name = 'a lizard') => [
  `${name[0].toUpperCase()}${name.slice(1)} scowls at you, ready to attack -- it appears to be quite formidable. (Lvl: ${mob})`,
  `You gain experience! (${pct.toFixed(3)}%)`,
  `You have slain ${name}!`
]

const rowOf = (t: XpTally[], name: string, anchor: 'classic' | 'open' = 'classic') => estimateZoneXp(placeKills(t, 'Kelwyn'), anchor).rows.find((r) => label(r) === name)

describe('Zone XP', () => {
  it('measures a zone against a Classic zone that was 1.00, from kills of the same mob level', () => {
    clock = 0
    const t = read([who(54), enter('The Feerrott'), ...kill(50, 0.2), ...kill(52, 0.3), enter('Najena'), ...kill(50, 0.24), ...kill(52, 0.36), ...kill(53, 0.5), who(54)])
    const data = estimateZoneXp(placeKills([t], 'Kelwyn'), 'classic')
    const najena = data.rows.find((r) => r.zone === 'Najena')!
    expect(najena.zem).toBeCloseTo(1.2, 3)
    // The level 53 kill has nothing to be set against.
    expect(najena).toMatchObject({ kills: 3, used: 2, anchor: false, ref: { zem: 1.2, era: 'Classic' } })
    expect(data.rows.find((r) => r.zone === 'The Feerrott')).toMatchObject({ anchor: true, zem: expect.closeTo(1, 6) })
    expect(data).toMatchObject({ level: 54, trio: 'SHD/MNK/SHM', bridges: [50, 52, 53], open: 0, left: 0 })
  })

  it('takes difficulty out, and keeps a solo instance a row of its own', () => {
    clock = 0
    const t = read([
      who(54),
      enter('The Feerrott'),
      ...kill(50, 0.2),
      enter("Karnor's Castle - Solo 2 (Adaptive)"),
      ...kill(50, 0.3),
      enter("Karnor's Castle"),
      ...kill(50, 0.25),
      who(54)
    ])
    // 0.3 at D2 is 0.25 at D0.
    expect(rowOf([t], "Karnor's Castle – Solo")?.zem).toBeCloseTo(1.25, 3)
    expect(rowOf([t], "Karnor's Castle")?.zem).toBeCloseTo(1.25, 3)
  })

  it('leaves out the kills between two /who lines that show a trio switch', () => {
    clock = 0
    const t = read([who(54), enter('The Feerrott'), ...kill(50, 0.2), who(54), enter('Najena'), ...kill(50, 0.4), who(51, 'RNG/MNK/SHM'), ...kill(50, 0.33)])
    const placed = placeKills([t], 'Kelwyn')
    // The Najena kill is of an unknown trio; the one after the last /who counts for now, as RNG/MNK/SHM.
    expect(placed).toMatchObject({ left: 1, open: 1, now: { trio: 'RNG/MNK/SHM', level: 51 } })
    expect(placed.kills.map((k) => [k.zone, k.trio])).toEqual([
      ['The Feerrott', 'SHD/MNK/SHM'],
      ['Najena', 'RNG/MNK/SHM']
    ])
  })

  it('counts nothing before a /who, and a level gained out of step means a switch', () => {
    clock = 0
    const t = read([enter('The Feerrott'), ...kill(50, 0.2), who(52), ...kill(50, 0.3), 'You have gained a level! Welcome to level 55!', ...kill(50, 0.1)])
    expect(placeKills([t], 'Kelwyn')).toMatchObject({ kills: [], left: 3, now: { trio: null, level: 55 } })
  })

  it('leaves out a kill far off the others of its cell', () => {
    clock = 0
    const t = read([
      who(54),
      enter('The Feerrott'),
      ...kill(50, 0.2),
      ...kill(48, 0.15),
      enter('Najena'),
      ...kill(50, 0.24),
      ...kill(48, 0.18),
      // A /con of one mob paired with the kill of another of its name: 30% off.
      ...kill(48, 0.234),
      who(54)
    ])
    expect(rowOf([t], 'Najena')).toMatchObject({ zem: expect.closeTo(1.2, 3), used: 2, kills: 3 })
  })

  it('splits Kunark zones at the patch, and counts only the player’s own kills', () => {
    clock = 0
    const before = read([who(54), enter('The Feerrott'), ...kill(50, 0.2), enter('The Temple of Droga'), ...kill(50, 0.3), who(54)], emptyXpTally(), T0 - 3 * 86_400_000)
    const after = read([
      who(54),
      enter('The Feerrott'),
      ...kill(50, 0.2),
      enter('The Temple of Droga'),
      ...kill(50, 0.26),
      'A lizard scowls at you, ready to attack -- it appears to be quite formidable. (Lvl: 50)',
      'You gain party experience! (0.100%)',
      'You have slain a lizard!',
      who(54)
    ])
    expect(rowOf([before, after], 'The Temple of Droga (before 10 December 2026)')?.zem).toBeCloseTo(1.5, 3)
    expect(rowOf([before, after], 'The Temple of Droga')).toMatchObject({ zem: expect.closeTo(1.3, 3), kills: 1 })
  })

  it('shows zones with no 1.00 zone among them against each other only, until the open-world choice takes Kunark’s', () => {
    clock = 0
    const t = read([who(54), enter("Trakanon's Teeth"), ...kill(50, 0.2), ...kill(50, 0.2), enter('Chardok'), ...kill(50, 0.3), who(54)])
    expect(rowOf([t], 'Chardok')).toMatchObject({ zem: null, rel: { to: "Trakanon's Teeth", x: expect.closeTo(1.5, 3) } })
    expect(rowOf([t], 'Chardok', 'open')?.zem).toBeCloseTo(1.5, 3)
  })

  it('names how a zone was played', () => {
    expect(zoneXpKind('The Feerrott', false)).toBe('open')
    expect(zoneXpKind("Nagafen's Lair", true)).toBe('instance')
    expect(zoneXpKind('The Skyfire Mountains 1 (Awakened)', false)).toBe('instance')
    expect(zoneXpKind("Veeshan's Peak - Group 1 (Awakened)", false)).toBe('group')
  })
})
