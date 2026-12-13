import { describe, expect, it } from 'vitest'
import { restrictions } from '../../src/core/gearFinder'
import { parseStatsBlock, skillModsOf } from '../../src/core/inventory'
import { PRESETS } from '../helpers'
import type { Exaltation, Piece, PieceSource } from '../../src/core/gearOptimizer'
import type { GearInput } from '../../src/core/gearWork'
import {
  allTrios,
  instrumentModsOf,
  modifierKeeps,
  rangedKeeps,
  goByPlace,
  epicKeeps,
  CHOSEN_WHY,
  withChosen,
  withCollections,
  atSweepMerge,
  bestFocusCarriers,
  onPetKeeps,
  petSweepKeeps,
  petWeaponRanking,
  petSweepSpells,
  PET_SWEEP_SLOTS,
  readSweep,
  runSweepJobs,
  sweepFingerprint,
  sweepResult,
  sweepRolesOf,
  stayRows,
  swingCapsOf,
  trioHands,
  trioName,
  type SweepJob
} from '../../src/core/trioSweep'
import { PET_ROLE_PRESETS, petWeights, type PetPiece, type PetProfile } from '../../src/core/pets'
import type { ItemStats } from '../../src/core/inventory'

const block = (slot: string, classes: string) => `Slot: ${slot}<br>\nClass: ${classes}<br>\nRace: ALL<br>`
const piece = (name: string, slot: string, classes: string, hp: number, from: PieceSource = 'bags'): Piece => ({
  item: { location: from === 'worn' ? 'Waist' : 'General1', name, id: 0, count: 1, augs: [] },
  from,
  key: name.toLowerCase(),
  r: restrictions(block(slot, classes)),
  stats: parseStatsBlock(`${block(slot, classes)}HP: ${hp}<br>`),
  foci: [],
  lore: false
})
const weights: SweepJob['weights'] = { ...Object.fromEntries(Object.keys(PRESETS.Tank).map((k) => [k, 0])), hp: 1 } as SweepJob['weights']

describe('allTrios', () => {
  it('is every three of the sixteen classes, once', () => {
    const trios = allTrios()
    expect(trios).toHaveLength(560)
    expect(new Set(trios.map((t) => t.join())).size).toBe(560)
    expect(trios[0]).toEqual(['war', 'clr', 'pal'])
  })
  it('names a trio by its class codes', () => expect(trioName(['war', 'clr', 'shm'])).toBe('War/Clr/Shm'))
})

describe('runSweepJobs and sweepResult', () => {
  const warBelt = piece('Warrior Belt', 'WAIST', 'WAR', 50)
  const wizBelt = piece('Wizard Belt', 'WAIST', 'WIZ', 40)
  const weakBelt = piece('Weak Belt', 'WAIST', 'ALL', 10)
  // Legends' two Any slots take anything: two strong charms fill them, so a belt only goes round the waist.
  const charms = [piece('Charm A', 'CHARM', 'ALL', 100), piece('Charm B', 'CHARM', 'ALL', 100)]
  const input: GearInput = {
    pieces: [warBelt, wizBelt, weakBelt, ...charms],
    exaltations: [] as Exaltation[],
    wearer: { classes: ['war'], race: '', level: 50 },
    weights,
    twoHanders: true,
    hands: null,
    worth: null,
    effects: null
  }
  const jobs: SweepJob[] = [
    { trio: ['war', 'clr', 'pal'], role: 'Tank', weights },
    { trio: ['wiz', 'mag', 'enc'], role: 'Caster', weights },
    { trio: ['clr', 'dru', 'shm'], role: 'Balanced', weights }
  ]
  it('keeps what some trio wears, and leaves what none does to go', () => {
    const uses = runSweepJobs(input, jobs)
    const r = sweepResult(input, jobs, uses, [new Map()], 5)
    expect(r.keep).toEqual({
      'Charm A': "War/Clr/Pal's best set wears it (Tank)",
      'Charm B': "War/Clr/Pal's best set wears it (Tank)",
      'Warrior Belt': "War/Clr/Pal's best set wears it (Tank)",
      'Wizard Belt': "Wiz/Mag/Enc's best set wears it (Caster)",
      'Weak Belt': "Clr/Dru/Shm's best set wears it (Balanced)"
    })
    const r2 = sweepResult(input, jobs.slice(0, 2), uses.slice(0, 2), [new Map()], 5)
    expect(r2.keep['Weak Belt']).toBeUndefined()
    expect(r2.judged).toEqual(['Charm A', 'Charm B', 'Warrior Belt', 'Weak Belt', 'Wizard Belt'])
    expect(r2.fingerprint).toBe(sweepFingerprint(input))
    expect(readSweep(JSON.parse(JSON.stringify(r2)))).toEqual(r2)
    expect(readSweep({ version: 2 })).toBeNull()
  })

  it('counts the combinations and trios whose sets wear each item, a combination once over both passes', () => {
    const uses = runSweepJobs(input, jobs)
    // The same three searched again as a second pass: no combination counts twice.
    const twice = [...jobs, ...jobs.map((j) => ({ ...j, merge: 'as merged now' }))]
    const r = sweepResult(input, twice, [...uses, ...uses], [new Map([['Old Ring', { why: 'a pet wears it' }]])], 5)
    expect(r.combosTotal).toBe(3)
    expect(r.combos).toEqual({ 'Charm A': 3, 'Charm B': 3, 'Warrior Belt': 1, 'Wizard Belt': 1, 'Weak Belt': 1 })
    expect(r.trios?.['Charm A']).toBe(3)
    // What stays: owned names only, most-worn first, a name once; one kept for another reason counts none.
    expect(stayRows(r, ['Weak Belt', 'Charm B', 'Old Ring', 'Charm B', 'Warrior Belt', 'Unjudged']).map((x) => [x.name, x.combos, x.trios])).toEqual([
      ['Charm B', 3, 3],
      ['Warrior Belt', 1, 1],
      ['Weak Belt', 1, 1],
      ['Old Ring', 0, 0]
    ])
    expect(stayRows(r, ['Old Ring'])[0].why).toBe('a pet wears it')
  })

  it('says which roles it judged, and reads a pick of roles in their order', () => {
    const r = sweepResult(input, jobs, runSweepJobs(input, jobs), [], 5)
    expect(r.roles).toEqual(['Balanced', 'Tank', 'Caster'])
    expect(sweepRolesOf(['Custom', 'Melee', 'Nonsense'])).toEqual(['Melee', 'Custom'])
    // None picked, or not a list: every preset, Custom off.
    expect(sweepRolesOf([])).toEqual(['Balanced', 'Tank', 'Melee', 'Caster'])
    expect(sweepRolesOf('Melee')).toEqual(['Balanced', 'Tank', 'Melee', 'Caster'])
  })
})

describe('trioHands', () => {
  const caps = { ber: { dualWield: 200, doubleAttack: 200, tripleAttack: 100 }, clr: { dualWield: 0, doubleAttack: 0, tripleAttack: 0 } }
  it('counts the offhand only as often as it swings, and not at all for a trio that cannot dual wield', () => {
    const ber = trioHands(['ber', 'clr', 'shm'], caps)
    expect(ber.main).toBeGreaterThan(1)
    expect(ber.off).toBeLessThan(1)
    expect(ber.main + ber.off).toBeCloseTo(2)
    expect(trioHands(['clr', 'dru', 'shm'], caps)).toEqual({ main: 2, off: 0 })
    expect(trioHands(['clr', 'dru', 'shm'], caps, 0, 100)).toEqual({ main: 200, off: 0 })
  })
  it("reads the swing skills from a class's caps", () =>
    expect(
      swingCapsOf([
        { id: 22, cap: 210 },
        { id: 20, cap: 200 },
        { id: 76, cap: 50 },
        { id: 1, cap: 9 }
      ])
    ).toEqual({ dualWield: 210, doubleAttack: 200, tripleAttack: 50 }))

  it("keeps a Berserker's two-hander though the character wears a Monk's fists", () => {
    const weapon = (name: string, slot: string, skill: string, delay: number, dmg: number, classes: string, location = 'General1'): Piece => {
      const sb = `Slot: ${slot}<br>Skill: ${skill} Atk Delay: ${delay}<br>DMG: ${dmg}<br>Class: ${classes}<br>Race: ALL<br>`
      const from = location === 'General1' ? 'storage' : 'worn'
      return {
        item: { location, name, id: 0, count: 1, augs: [] },
        from,
        key: `${name}@${location}`.toLowerCase(),
        r: restrictions(sb),
        stats: parseStatsBlock(sb),
        foci: [],
        lore: false
      }
    }
    const cudgel = weapon('Cudgel', 'PRIMARY', '2H Blunt', 52, 63, 'BER')
    const fists = [weapon('Fist', 'PRIMARY SECONDARY', 'Hand to Hand', 22, 32, 'MNK', 'Primary'), weapon('Fist', 'PRIMARY SECONDARY', 'Hand to Hand', 22, 32, 'MNK', 'Secondary')]
    const ratio = { ...weights, hp: 0, ratio: 1 } as SweepJob['weights']
    const input: GearInput = {
      pieces: [...fists, cudgel],
      exaltations: [],
      wearer: { classes: ['mnk'], race: '', level: 50 },
      weights: ratio,
      twoHanders: true,
      hands: null,
      worth: null,
      effects: null
    }
    const wears = (trio: string[]) => runSweepJobs(input, [{ trio, role: 'Melee', weights: ratio, hands: trioHands(trio, caps) }])[0].pieces.map((i) => input.pieces[i].item.name)
    expect(wears(['ber', 'clr', 'shm'])).toEqual(['Cudgel'])
    expect(wears(['mnk', 'clr', 'shm'])).toEqual(['Fist', 'Fist'])
  })
})

describe('atSweepMerge', () => {
  it('judges every piece at +10 from its base stats: an unmerged faster weapon beats a merged slower one', () => {
    const sb = (dmg: number, delay: number) => `Slot: PRIMARY<br>Skill: 2H Slashing Atk Delay: ${delay}<br>DMG: ${dmg}<br>STR: 10<br>Class: WAR<br>`
    const base: Record<string, string> = { Fangol: sb(29, 35), Monsoon: sb(30, 45) }
    const owned = [
      { item: { name: 'Fangol' }, stats: parseStatsBlock(sb(29, 35)) },
      { item: { name: 'Monsoon +5' }, stats: parseStatsBlock(sb(45, 45)) },
      { item: { name: 'Mystery +3' }, stats: parseStatsBlock(sb(10, 20)) },
      { item: { name: 'Charm' }, stats: null }
    ]
    const at = atSweepMerge(owned, (name) => (base[name.replace(/ \+\d+$/, '')] ? parseStatsBlock(base[name.replace(/ \+\d+$/, '')]) : null))
    expect(at.map((p) => p.stats && `${p.stats.damage}/${p.stats.delay} STR ${p.stats.stats.STR}`)).toEqual(['58/35 STR 20', '60/45 STR 20', '10/20 STR 10', null])
  })
})

describe('bestFocusCarriers', () => {
  it("keeps each class's best of a line, ties all, and nothing for no strength", () => {
    const r = (classes: string) => restrictions(block('WAIST', classes))
    const kept = bestFocusCarriers([
      { name: 'War Best', focus: 'Haste III', line: 'haste', label: 'Casting speed', eff: 30, r: r('WAR') },
      { name: 'Any Good', focus: 'Haste II', line: 'haste', label: 'Casting speed', eff: 20, r: r('ALL') },
      { name: 'Any Good Too', focus: 'Haste II', line: 'haste', label: 'Casting speed', eff: 20, r: r('ALL') },
      { name: 'Any Weak', focus: 'Haste I', line: 'haste', label: 'Casting speed', eff: 10, r: r('ALL') },
      { name: 'Nothing', focus: 'Null', line: 'other', label: 'Other', eff: 0, r: r('ALL') }
    ])
    expect([...kept.keys()].sort()).toEqual(['Any Good', 'Any Good Too', 'War Best'])
    expect(kept.get('War Best')?.why).toBe('the best Casting speed focus you own for a Warrior (Haste III)')
  })
})

describe('petSweepSpells', () => {
  it('tries the newest pet of each element, then the one before; a spell with no colon is its own kind', () => {
    const spells = [
      { spell: 'Elementalkin: Water', level: 2 },
      { spell: 'Conjuration: Water', level: 41 },
      { spell: 'Greater Conjuration: Water', level: 49 },
      { spell: 'Greater Conjuration: Earth', level: 46 },
      { spell: 'Conjuration: Earth', level: 44 },
      { spell: 'Manifest Elements', level: 50 }
    ]
    expect(petSweepSpells(spells)).toEqual([['Greater Conjuration: Water', 'Conjuration: Water'], ['Greater Conjuration: Earth', 'Conjuration: Earth'], ['Manifest Elements']])
  })
})

describe('petSweepKeeps', () => {
  const petPiece = (name: string, lines: string[]): PetPiece => {
    const sb = lines.join('<br>')
    return {
      item: { location: 'General1', name, id: 0, count: 1, augs: [] },
      from: 'bags',
      key: name.toLowerCase(),
      r: restrictions(sb),
      stats: parseStatsBlock(sb) as ItemStats,
      lore: false,
      noPet: false
    }
  }
  const profile: PetProfile = {
    spell: 'Test Earth',
    classes: ['war'],
    level: 49,
    hp: 3000,
    stats: { STR: 150, STA: 150, AGI: 100, DEX: 100, WIS: 50, INT: 50 },
    casts: false,
    melee: { damage: 20, delay: 30, bonus: 10, dualWield: 0.5 },
    unsure: []
  }
  const factors = { war: { hp: 20, mana: 0, end: 15 } }

  it("keeps what the mage pet's best sets wear: a warrior's or a magician's, the better-ratio weapons", () => {
    const fast = petPiece('Fast Blade', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 16', 'Class: WAR'])
    const slow = petPiece('Slow Club', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Blunt Atk Delay: 40', 'DMG: 20', 'Class: WAR'])
    const fast2 = petPiece('Fast Blade II', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 15', 'Class: WAR'])
    const robe = petPiece('Mage Robe', ['Slot: CHEST', 'AC: 20', 'HP: 50', 'Class: MAG'])
    const clrHelm = petPiece('Cleric Helm', ['Slot: HEAD', 'AC: 40', 'HP: 80', 'Class: CLR'])
    const rings = Array.from({ length: 12 }, (_, i) => petPiece(`Ring ${i}`, ['Slot: FINGERS', `HP: ${100 - i}`, 'Class: ALL']))
    const { keep, searches } = petSweepKeeps([fast, slow, fast2, robe, clrHelm, ...rings], [{ profile, factors }])
    expect(searches).toBe(9)
    expect(keep.get('Fast Blade')?.why).toMatch(/^the Test Earth pet's best set wears it \(/)
    expect(keep.has('Fast Blade II')).toBe(true)
    // A worse ratio, but one of only three one-handers: kept among the pet's top 3.
    expect(keep.get('Slow Club')?.why).toMatch(/best 3 one-handers/)
    expect(keep.has('Mage Robe')).toBe(true)
    expect(keep.has('Cleric Helm')).toBe(false)
    // Two ring slots: only the two best rings.
    expect(rings.filter((r) => keep.has(r.item.name)).map((r) => r.item.name)).toEqual(['Ring 0', 'Ring 1'])
    expect(PET_SWEEP_SLOTS).toBe(10)
  })

  it("keeps a pet's top 3 one-handers and its best two-hander, though the mage pet's own fists beat them, stats counted", () => {
    const strong: PetProfile = { ...profile, melee: { damage: 30, delay: 20, bonus: 20, dualWield: 0.7 } }
    const w1h = (name: string, delay: number, dmg: number, more: string[] = []) =>
      petPiece(name, ['Slot: PRIMARY SECONDARY', `Skill: 1H Slashing Atk Delay: ${delay}`, `DMG: ${dmg}`, ...more, 'Class: WAR'])
    const serpent = w1h('Serpent Tooth', 27, 20)
    const blood = w1h('Blood Fire', 24, 17)
    // A worse ratio than Painbringer's, but AC 20 and HP 100: it ranks above.
    const dagas = w1h('Dagas', 21, 11, ['AC: 20', 'HP: 100', 'STR: 3'])
    const pain = w1h('Painbringer', 23, 12)
    const sword = petPiece('Big Sword', ['Slot: PRIMARY', 'Skill: 2H Slashing Atk Delay: 40', 'DMG: 30', 'Class: WAR'])
    const axe = petPiece('Small Axe', ['Slot: PRIMARY', 'Skill: 2H Slashing Atk Delay: 40', 'DMG: 20', 'Class: WAR'])
    const { keep } = petSweepKeeps([serpent, blood, dagas, pain, sword, axe], [{ profile: strong, factors }])
    // Dagas is in the pet's best set for its stats as well; ranked third of the one-handers.
    expect([serpent, blood, dagas].every((p) => keep.has(p.item.name))).toBe(true)
    const wearer = { classes: ['war', 'mag'], race: '', level: 50 }
    const ranked = petWeaponRanking([pain, dagas, blood, serpent], wearer, petWeights(PET_ROLE_PRESETS.Damage, strong, factors), strong.level, false)
    expect(ranked.map((p) => p.item.name)).toEqual(['Serpent Tooth', 'Blood Fire', 'Dagas', 'Painbringer'])
    expect(keep.has('Painbringer')).toBe(false)
    expect(keep.get('Big Sword')?.why).toBe("the Test Earth pet's best two-hander (Damage)")
    expect(keep.has('Small Axe')).toBe(false)
  })

  it('keeps what the pet wears now', () => expect(onPetKeeps(['Belt of the Four Winds +4']).get('Belt of the Four Winds +4')?.why).toBe('your pet wears it now'))
})

describe('withChosen', () => {
  it('keeps what the player chose to keep, leaving the check its own reasons', () => {
    const s = { version: 1 as const, at: 1, fingerprint: '', searches: 2, judged: ['A', 'B', 'C'], keep: { A: 'a trio wears it' } }
    expect(withChosen(s, ['A', 'B']).keep).toEqual({ A: 'a trio wears it', B: CHOSEN_WHY })
    expect(withChosen(s, [])).toBe(s)
  })
})

describe('withCollections', () => {
  it('keeps what a Collections page takes, naming the place, and leaves the check its own reasons', () => {
    const s = { version: 1 as const, at: 1, fingerprint: '', searches: 2, judged: ['A', 'Claw', 'Crown', 'Rusty Axe'], keep: { A: 'a trio wears it' } }
    const places: Record<string, string[]> = {
      A: ['EverQuest › Sky › Druid'],
      Claw: ['X › Y › Bst', 'X › Z › Bst'],
      Crown: ['EverQuest › The Planes of Hate and Fear › Apothic Armor']
    }
    expect(withCollections(s, (n) => places[n] ?? []).keep).toEqual({
      A: 'a trio wears it',
      Claw: 'the Collections take it (X › Y › Bst and 1 more)',
      Crown: 'the Collections take it (EverQuest › The Planes of Hate and Fear › Apothic Armor)'
    })
    expect(withCollections(s, () => [])).toBe(s)
  })
})

describe('epicKeeps', () => {
  it('keeps what an epic takes, naming the quest, and nothing else', () => {
    const uses: Record<string, string[]> = { Fangol: [], 'Robe of the Kedge': ['the Magician epic'], Gem: ['the Bard epic', 'the Rogue epic'] }
    const kept = epicKeeps(Object.keys(uses), (n) => uses[n] ?? [])
    expect([...kept]).toEqual([
      ['Robe of the Kedge', { why: 'the Magician epic takes it' }],
      ['Gem', { why: 'the Bard epic and 1 more takes it' }]
    ])
  })
})

describe('goByPlace', () => {
  it('a section a kind of place; bags and bank a box a bag in slot order; Storage and the pet A to Z', () => {
    const sections = goByPlace([
      { name: 'Zed', from: 'bags', location: 'General 10-Slot2' },
      { name: 'Amber', from: 'bags', location: 'General 2-Slot11' },
      { name: 'Bolt', from: 'bags', location: 'General 2-Slot3' },
      { name: 'Loose', from: 'bags', location: 'General 5' },
      { name: 'Cape', from: 'storage', location: 'Equipment' },
      { name: 'Axe', from: 'storage', location: 'Equipment' },
      { name: 'Ring', from: 'bank', location: 'Bank3-Slot1' },
      { name: 'Fang', from: 'pet', location: 'Primary' }
    ])
    const flat = sections.map((s) => [s.label, s.count, s.boxes.map((b) => [b.label, b.rows.map((r) => (r.slot ? `${r.slot}: ${r.name}` : r.name))])])
    expect(flat).toEqual([
      [
        'Bags',
        4,
        [
          ['Bag 2', ['Slot 3: Bolt', 'Slot 11: Amber']],
          ['Bag 5', ['In the slot itself: Loose']],
          ['Bag 10', ['Slot 2: Zed']]
        ]
      ],
      ['Bank', 1, [['Bank slot 3', ['Slot 1: Ring']]]],
      ['Storage', 2, [['', ['Axe', 'Cape']]]],
      ['On your pet', 1, [['', ['Fang']]]]
    ])
  })
})

describe('modifierKeeps', () => {
  it('reads skill and instrument modifiers as either site writes them', () => {
    expect(skillModsOf('Slot: PRIMARY<br>Skill Mod: Baking 5%<br>')).toEqual({ Baking: 5 })
    expect(skillModsOf('Skill Mod: [[Pick Lock]] +10%<br>Skill Mod: Fishing +5%  (75 Max)')).toEqual({ 'Pick Lock': 10, Fishing: 5 })
    // Some eqlwiki pages put the skill before the colon (Chardoki Golem Frame, Boots of Concentration).
    expect(skillModsOf('Skill Mod Block: 3%<br>Skill Mod Channeling: 3% (7 Max)<br>Skill Mod: ?')).toEqual({ Block: 3, Channeling: 3 })
    expect(instrumentModsOf('Wind Resonance: 12 | STR: +8')).toEqual({ Wind: 12 })
    expect(instrumentModsOf('Stringed Instrument: 9<br>Brass Instruments: 4')).toEqual({ String: 9, Brass: 4 })
  })
  it('keeps the best of each skill and each instrument, ties all, and nothing without a modifier', () => {
    const kept = modifierKeeps([
      { name: 'Worn Corpse Chopper', statsblock: 'Skill Mod: Baking 5%' },
      { name: 'Rolling Pin', statsblock: 'Skill Mod: Baking 3%' },
      { name: "Ervaj's Flute of Flight", statsblock: 'Wind Resonance: 12' },
      { name: 'Old Flute', statsblock: 'Wind Resonance: 8' },
      { name: 'Lute A', statsblock: 'String Resonance: 9' },
      { name: 'Lute B', statsblock: 'String Resonance: 9' },
      { name: 'Sword', statsblock: 'DMG: 10' }
    ])
    expect(Object.fromEntries([...kept].map(([n, k]) => [n, k.why]))).toEqual({
      'Worn Corpse Chopper': 'the best Baking modifier you own (+5%)',
      "Ervaj's Flute of Flight": 'the best Wind instrument modifier you own (12)',
      'Lute A': 'the best String instrument modifier you own (9)',
      'Lute B': 'the best String instrument modifier you own (9)'
    })
  })
})

describe('rangedKeeps', () => {
  const ranged = (name: string, classes: string, delay: number, dmg: number) => {
    const sb = `Slot: RANGE AMMO<br>Skill: Throwing Atk Delay: ${delay}<br>DMG: ${dmg}<br>Class: ${classes}<br>Race: ALL<br>`
    return { item: { location: 'General1', name, id: 0, count: 1, augs: [] }, r: restrictions(sb), stats: parseStatsBlock(sb) }
  }
  it("keeps each trio's best-ratio ranged weapon it can use, in each pass", () => {
    const now = [ranged('Shuriken', 'MNK', 20, 12), ranged('Boulder', 'WAR ROG', 35, 18), ranged('Rock', 'WAR', 35, 10)]
    const full = [ranged('Shuriken', 'MNK', 20, 12), ranged('Boulder', 'WAR ROG', 35, 18), ranged('Rock', 'WAR', 35, 40)]
    const kept = rangedKeeps(
      [
        { pieces: now, label: 'as merged now' },
        { pieces: full, label: 'at +10' }
      ],
      [
        ['war', 'clr', 'mnk'],
        ['war', 'clr', 'shm'],
        ['clr', 'dru', 'shm']
      ],
      ''
    )
    expect(Object.fromEntries([...kept].map(([n, k]) => [n, k.why]))).toEqual({
      Shuriken: "War/Clr/Mnk's best ranged weapon (as merged now)",
      Boulder: "War/Clr/Shm's best ranged weapon (as merged now)",
      Rock: "War/Clr/Mnk's best ranged weapon (at +10)"
    })
  })
})

describe('rangedKeeps with bows', () => {
  const piece = (name: string, slot: string, skill: string, delay: number, dmg: number, classes: string) => {
    const sb = `Slot: ${slot}<br>Skill: ${skill} Atk Delay: ${delay}<br>DMG: ${dmg}<br>Class: ${classes}<br>Race: ALL<br>`
    return { item: { location: 'General1', name, id: 0, count: 1, augs: [] }, r: restrictions(sb), stats: parseStatsBlock(sb) }
  }
  it("counts a bow with the trio's best arrow, and keeps that arrow with it", () => {
    const pieces = [
      piece('Bow', 'RANGE', 'Archery', 50, 20, 'RNG'),
      piece('Boulder', 'RANGE AMMO', 'Throwing', 35, 18, 'RNG'),
      piece('Good Arrow', 'AMMO', 'Archery', 0, 11, 'RNG'),
      piece('Poor Arrow', 'AMMO', 'Archery', 0, 6, 'RNG')
    ]
    const kept = rangedKeeps([{ pieces, label: 'as merged now' }], [['rng', 'clr', 'shm']], '')
    // Alone the bow (0.4) loses to the boulder (0.51); with its best arrow (31 / 50 = 0.62) it wins.
    expect(Object.fromEntries([...kept].map(([n, k]) => [n, k.why]))).toEqual({
      Bow: "Rng/Clr/Shm's best ranged weapon (as merged now)",
      'Good Arrow': "the best arrow for Rng/Clr/Shm's best ranged weapon (as merged now)"
    })
    expect(rangedKeeps([{ pieces: pieces.slice(0, 2), label: 'now' }], [['rng', 'clr', 'shm']], '').has('Boulder')).toBe(true)
  })
})
