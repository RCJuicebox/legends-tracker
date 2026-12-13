import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  optimizePetGear,
  parsePetGuide,
  parseSummonPage,
  petConversions,
  petMelee,
  petSlots,
  petSwing,
  petWeights,
  PET_ROLE_PRESETS,
  PetGearReader,
  weaponDamageBonus,
  type PetGearReading,
  type PetMelee,
  type PetPiece,
  type PetProfile
} from '../../src/core/pets'
import { parseLogLine } from '../../src/core/logLine'
import { parseWikiTables } from '../../src/core/wikiTable'
import { parseStatsBlock, type ItemStats } from '../../src/core/inventory'
import { restrictions } from '../../src/core/gearFinder'
import { scanPetLog } from '../../src/main/pets'
import { tempDir } from '../tempDir'

// The gear list is the log's own (Kelwyn's, 2026-09-25). The wiki snippets are made up, in the
// layout the eqlwiki pet pages use; no wiki text is kept in this repo.

const GEAR_LINES = `[Fri Sep 25 12:19:36 2026] Your pet has the following items equipped:
[Fri Sep 25 12:19:36 2026] Arms: Lustrous Russet Vambraces +7
[Fri Sep 25 12:19:36 2026] Primary: Khyldorn the Blood Drinker +6
[Fri Sep 25 12:19:36 2026] Chest: Indicolite Breastplate +6
[Fri Sep 25 12:19:36 2026] Legs: Indicolite Greaves +6
[Fri Sep 25 12:19:36 2026] Waist: Belt of the Four Winds
[Fri Sep 25 12:19:40 2026] You begin casting Drain Spirit.`

describe('what the pet wears', () => {
  it('reads the /pet inventory check list from the log', () => {
    const got: PetGearReading[] = []
    const r = new PetGearReader((x) => got.push(x))
    for (const raw of GEAR_LINES.split('\n')) {
      const l = parseLogLine(raw)!
      r.handle(l.text, l.time)
    }
    expect(got).toHaveLength(1)
    expect(got[0].items).toEqual([
      { slot: 'Arms', name: 'Lustrous Russet Vambraces +7' },
      { slot: 'Primary', name: 'Khyldorn the Blood Drinker +6' },
      { slot: 'Chest', name: 'Indicolite Breastplate +6' },
      { slot: 'Legs', name: 'Indicolite Greaves +6' },
      { slot: 'Waist', name: 'Belt of the Four Winds' }
    ])
  })

  it('ends a list the log stopped adding to, and an empty one is still a list', () => {
    const got: PetGearReading[] = []
    const r = new PetGearReader((x) => got.push(x))
    r.handle('Your pet has the following items equipped:', 1000)
    r.tick(2000)
    expect(got).toEqual([])
    r.tick(5000)
    expect(got).toEqual([{ at: 1000, items: [] }])
  })

  it('finds the last list and the last pet summoned, reading the log backwards', async () => {
    const dir = tempDir('lt-pet-')
    const log = join(dir, 'eqlog_Kelwyn_test.txt')
    const text = [
      '[Fri Sep 25 11:00:00 2026] You begin casting Frenzied Spirit X.',
      '[Fri Sep 25 11:00:10 2026] Your pet has the following items equipped:',
      '[Fri Sep 25 11:00:10 2026] Arms: Old Vambraces',
      ...GEAR_LINES.split('\n'),
      '[Fri Sep 25 12:30:00 2026] You begin casting Spirit of the Puma X.'
    ].join('\r\n')
    writeFileSync(log, text + '\r\n', 'latin1')
    const s = await scanPetLog(log, (name) => (name.startsWith('Frenzied Spirit') ? 'Frenzied Spirit' : null), { maxBytes: 1 << 20 })
    expect(s.summon).toEqual({ spell: 'Frenzied Spirit', at: new Date(2026, 8, 25, 11, 0, 0).getTime() })
    expect(s.gear?.items.map((i) => i.slot)).toEqual(['Arms', 'Primary', 'Chest', 'Legs', 'Waist'])
  })
})

describe('pet slots', () => {
  it('are 4 plus the classes’ bonuses, 12 at most', () => {
    expect(petSlots(['shd', 'mnk', 'shm'])).toBe(5)
    expect(petSlots(['enc', 'dru', 'shm'])).toBe(7)
    expect(petSlots(['mag', 'bst', 'nec'])).toBe(12)
    expect(petSlots(['war', 'clr', 'rog'])).toBe(4)
  })
})

describe('the pet from the wiki', () => {
  it('reads a summon page', () => {
    const page = `<ul>
    <li>Summoning Spell: [[Test Spirit]]</li>
    <li>Pet Classes: [[Beastlord]] / [[Warrior]]</li>
    <li>Pet Level: 30</li>
    <li>Hit Points: 2000 (+1/tick)</li>
    </ul>
    <li>Dual Wield: 40%</li>
    <ul><li>Strength: 110</li>
    <li>Stamina: 100</li>
    <li>Agility: 90?</li></ul>`
    const p = parseSummonPage('Test Spirit', page)
    expect(p).toMatchObject({ classes: ['bst', 'war'], level: 30, hp: 2000, dualWield: 0.4 })
    expect(p.stats).toMatchObject({ STR: 110, STA: 100, AGI: 90 })
    expect(p.unsure).toEqual(['Agility'])
    expect(p.casts).toBe(false)
    expect(parseSummonPage('X', '<li>Pet Classes: [[Shadow Knight]] / [[Warrior]]</li>').classes).toEqual(['shd', 'war'])
  })

  it('reads whether the pet casts from its spell list', () => {
    const casting = `== Spell List ==
* [[Lifedraw|<span class='itemeff'>Lifedraw</span>]]

== Focus Items ==
* None`
    expect(parseSummonPage('X', casting).casts).toBe(true)
    expect(parseSummonPage('X', "== Spell List ==\n'''Needs Updated'''\n* [[Frost Dagger]]").casts).toBe(true)
    expect(parseSummonPage('X', '== Spell List ==\n* None\n== Notes ==\n* [[Somewhere]]').casts).toBe(false)
  })

  it('reads base melee from both table layouts, rowspans included', () => {
    const guide = `
{| class="eoTable2"
! Player Level
! Pet
! Pet Level
! Base Melee Ratio
!Bonus Damage
! Dual Wield
|-
| style="text-align:center;"|'''30'''
| [[Test Spirit Summon|Test Spirit]]
| 30
| 18/28 (0.643)
| +7
| 40%
|-
| '''2'''
| [[Test Animation Summon|Test Animation]]|| 5 || 7/30? (0.XXX)
| +?
|X?
|}

{| class="wikitable"
|+Tests
!Character Level
!Elemental
!Hit Points
!Damage
!Delay
!Ratio
!Bonus Damage
!Dual Wield
|-
|style="text-align: center;"|10
|style="text-align: center;"|[[Test: Water Summon|Water]]
|style="text-align: center;"|500
|style="text-align: center;" rowspan="2"| 12
|style="text-align: center;"|30
|style="text-align: center;"|0.400
|style="text-align: center;" rowspan="2"| +2
|style="text-align: center;" rowspan="2"| 20%
|-
|style="text-align: center;"|11
|style="text-align: center;"|[[Test: Fire Summon|Fire]]
|style="text-align: center;"|400
|style="text-align: center;"|24
|style="text-align: center;"|0.500
|}`
    expect(parseWikiTables(guide)[1].rows[1]).toEqual(['11', '[[Test: Fire Summon|Fire]]', '400', '12', '24', '0.500', '+2', '20%'])
    const m = parsePetGuide(guide)
    expect(m.get('test spirit')).toEqual({ damage: 18, delay: 28, bonus: 7, dualWield: 0.4, unsure: false })
    expect(m.get('test animation')).toMatchObject({ damage: 7, delay: 30, unsure: true })
    expect(m.get('test: water')).toMatchObject({ damage: 12, delay: 30, bonus: 2, dualWield: 0.2 })
    expect(m.get('test: fire')).toMatchObject({ damage: 12, delay: 24, bonus: 2, dualWield: 0.2 })
  })
})

describe('pet melee', () => {
  it('uses EQEmu’s weapon damage bonus', () => {
    expect(weaponDamageBonus(20, 30, false)).toBe(0)
    expect(weaponDamageBonus(36, 30, false)).toBe(3)
    expect(weaponDamageBonus(36, 30, false, true)).toBe(0)
    // Off-hand at 50: EQEmu divides in whole numbers, 1 + (10 / 3) × (25 / 30) = 1 + 3 × 0 (LT-524).
    expect(weaponDamageBonus(50, 25, false, true)).toBe(1)
    expect(weaponDamageBonus(50, 30, false, true)).toBe(4)
    expect(weaponDamageBonus(36, 43, true)).toBe(8)
    expect(weaponDamageBonus(50, 70, true)).toBe(26)
  })

  const wolf: PetMelee = { damage: 20, delay: 28, bonus: 11, dualWield: 0.55 }
  it('uses a weapon by its ratio alone (10-13 and 10-22 patches)', () => {
    // A better ratio: the weapon's damage, delay and bonus.
    expect(petSwing(wolf, 36, { damage: 57, delay: 43, twoHanded: true })).toEqual({ damage: 57, delay: 43, bonus: 8 })
    // A worse ratio changes nothing, however much more damage it has.
    expect(petSwing(wolf, 36, { damage: 30, delay: 60, twoHanded: false })).toEqual({ damage: 20, delay: 28, bonus: 11 })
    expect(petSwing(wolf, 36, { damage: 10, delay: 30, twoHanded: false })).toEqual({ damage: 20, delay: 28, bonus: 11 })
  })

  it('gives up the off hand for a two-hander', () => {
    const bare = petMelee(wolf, 36, null, null)
    expect(bare).toBeCloseTo((11 + 30) / 28 + (0.55 * 30) / 28, 6)
    expect(petMelee(wolf, 36, { damage: 57, delay: 43, twoHanded: true }, null)).toBeCloseTo((8 + 85.5) / 43, 6)
  })
})

describe('what a pet’s stats buy it', () => {
  const pet = (casts: boolean): PetProfile => ({
    spell: 'Test Fire',
    classes: ['wiz', 'war'],
    level: 41,
    hp: 3000,
    stats: { STR: 130, STA: 127, AGI: 90, DEX: 90, WIS: 50, INT: 150 },
    casts,
    melee: null,
    unsure: []
  })
  const factors = { wiz: { hp: 9, mana: 4, end: 0 }, war: { hp: 20, mana: 0, end: 15 } }

  it('counts STA as HP, and WIS and INT both as mana for a pet that casts (10-22 patch)', () => {
    const c = petConversions(pet(true), factors)
    expect(c.hpPerSta).toBe(29)
    // A wizard's mana factor from each stat, on each stat's own slope: WIS 50 (1), INT 150 (2.5).
    expect(c.manaPerWis).toBe(4)
    expect(c.manaPerInt).toBe(10)
    expect(c.avoidancePerAgi).toBe(0.5)
  })

  it('gives mana nothing for a pet that casts nothing', () => {
    expect(petConversions(pet(false), factors)).toMatchObject({ manaPerWis: 0, manaPerInt: 0 })
    const w = petWeights(PET_ROLE_PRESETS.Balanced, pet(false), factors)
    expect([w.mana, w.wis, w.int, w.manaRegen]).toEqual([0, 0, 0, 0])
    const cast = petWeights(PET_ROLE_PRESETS.Balanced, pet(true), factors)
    expect(cast.mana).toBe(PET_ROLE_PRESETS.Balanced.mana)
    expect(cast.int).toBeCloseTo(PET_ROLE_PRESETS.Balanced.mana * 10, 9)
  })
})

describe('pet gear optimizer', () => {
  const block = (lines: string[]) => lines.join('<br>')
  const piece = (name: string, lines: string[], from: PetPiece['from'] = 'bags', noPet = false): PetPiece => {
    const sb = block(lines)
    return {
      item: { location: 'General 1', name, id: 0, count: 1, augs: [] },
      from,
      key: name.toLowerCase(),
      r: restrictions(sb),
      stats: parseStatsBlock(sb) as ItemStats,
      lore: false,
      noPet
    }
  }
  const weights = {
    ac: 5,
    hp: 1,
    mana: 0,
    end: 0,
    str: 1,
    sta: 1,
    agi: 1,
    dex: 0,
    wis: 0,
    int: 0,
    cha: 0,
    resists: 0,
    haste: 10,
    attack: 1,
    hpRegen: 0,
    manaRegen: 0,
    endRegen: 0,
    ratio: 10,
    rangedRatio: 0,
    offenseMod: 0,
    dodgeMod: 0
  }
  const wearer = { classes: ['shd', 'mnk', 'shm', 'bst', 'war'], race: '', level: 36 }
  const wolf: PetMelee = { damage: 20, delay: 28, bonus: 11, dualWield: 0.55 }

  const chest = piece('Plate Chest', ['Slot: CHEST', 'AC: 30', 'Class: WAR'])
  const robe = piece('Silk Robe', ['Slot: CHEST', 'AC: 5', 'Class: WAR'])
  const belt = piece('Haste Belt', ['Slot: WAIST', 'AC: 2', 'Haste: 30%', 'Class: WAR'])
  const ring1 = piece('Ring A', ['Slot: FINGERS', 'HP: 50', 'Class: ALL'])
  const ring2 = piece('Ring B', ['Slot: FINGERS', 'HP: 40', 'Class: ALL'])
  const ring3 = piece('Ring C', ['Slot: FINGERS', 'HP: 30', 'Class: ALL'])
  const wizHat = piece('Wizard Hat', ['Slot: HEAD', 'AC: 50', 'Class: WIZ'])
  const noPetHelm = piece('Soulbound Helm', ['Slot: HEAD', 'AC: 40', 'Class: ALL'], 'bank', true)

  it('keeps to the slots the pet inventory holds, one per slot and two rings', () => {
    const plan = optimizePetGear({ pieces: [chest, robe, belt, ring1, ring2, ring3, wizHat, noPetHelm], current: [], capacity: 4, wearer, weights, melee: null, level: 36 })
    expect(plan.chosen.map((c) => c.piece.item.name).sort()).toEqual(['Haste Belt', 'Plate Chest', 'Ring A', 'Ring B'])
  })

  it('weighs a two-hander against dual wielding with the pet’s bare off hand', () => {
    const twoHander = piece('Big Axe', ['Slot: PRIMARY', 'Skill: 2H Slashing Atk Delay: 43', 'DMG: 57', 'Class: SHD'])
    const blade = piece('Fine Blade', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 16', 'Class: WAR'])
    const blade2 = piece('Fine Blade II', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 16', 'Class: WAR'])
    const plan = optimizePetGear({ pieces: [twoHander, blade, blade2], current: [], capacity: 3, wearer, weights, melee: wolf, level: 36 })
    const two = petMelee(wolf, 36, { damage: 57, delay: 43, twoHanded: true }, null)
    const dual = petMelee(wolf, 36, { damage: 16, delay: 20, twoHanded: false }, { damage: 16, delay: 20, twoHanded: false })
    const expected = dual > two ? ['Primary', 'Secondary'] : ['Primary']
    expect(plan.chosen.map((c) => c.slot)).toEqual(expected)
    expect(plan.chosen.some((c) => c.piece === twoHander && c.slot === 'Secondary')).toBe(false)
  })

  it('scores what the pet wears now against the plan', () => {
    const current = [{ piece: { ...robe, from: 'pet' as const }, slot: 'Chest' }]
    const plan = optimizePetGear({ pieces: [chest, current[0].piece], current, capacity: 1, wearer, weights, melee: null, level: 36 })
    expect(plan.chosen.map((c) => c.piece.item.name)).toEqual(['Plate Chest'])
    expect(plan.total - plan.current).toBe((30 - 5) * 5)
  })
  it('gives a pet holding a two-hander no shield, not even in the Back slot it fits', () => {
    const twoHander = piece('Big Axe', ['Slot: PRIMARY', 'Skill: 2H Slashing Atk Delay: 43', 'DMG: 57', 'Class: SHD'])
    const shield = piece('Chetari Bonecrafted Shield', ['Slot: BACK SECONDARY', 'AC: 19', 'Class: SHD'])
    const cloak = piece('Plain Cloak', ['Slot: BACK', 'AC: 2', 'Class: ALL'])
    const plan = optimizePetGear({ pieces: [twoHander, shield, cloak], current: [], capacity: 3, wearer, weights, melee: wolf, level: 36 })
    const names = plan.chosen.map((c) => c.piece.item.name)
    expect(names.includes('Big Axe') && names.includes('Chetari Bonecrafted Shield')).toBe(false)
    // With no two-hander the shield is fine in the Back slot.
    const noAxe = optimizePetGear({ pieces: [shield, cloak], current: [], capacity: 3, wearer, weights, melee: wolf, level: 36 })
    expect(noAxe.chosen.map((c) => c.piece.item.name)).toContain('Chetari Bonecrafted Shield')
  })

  describe('a weapon worn on the hands (Celestial Fists)', () => {
    // The fists strike in each empty hand, as a player's do; a pet wearing them holds nothing (Dan, 2026-12-11).
    const fists = piece('Sky Fists', ['Slot: HANDS', 'Skill: Hand to Hand Atk Delay: 20', 'DMG: 30', 'AC: 5', 'Class: WAR'])
    const blade = piece('Fine Blade', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 16', 'Class: WAR'])
    const blade2 = piece('Fine Blade II', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 16', 'Class: WAR'])
    const fw = { damage: 30, delay: 20, twoHanded: false }
    const bare = petMelee(wolf, 36, null, null)
    const meleeOf = (p: number) => weights.ratio * 100 * (p / bare - 1)

    it('fights with the fists in both hands and holds nothing', () => {
      const plan = optimizePetGear({ pieces: [fists, blade, blade2], current: [], capacity: 3, wearer, weights, melee: wolf, level: 36 })
      expect(plan.chosen.map((c) => `${c.slot}:${c.piece.item.name}`)).toEqual(['Hands:Sky Fists'])
      expect(plan.parts.melee).toBeCloseTo(meleeOf(petMelee(wolf, 36, fw, fw)), 9)
      expect(plan.fists).toEqual({ item: 'Sky Fists', ratio: 1.5 })
    })

    it('takes a hand from the fists for whatever is held there, whatever the ratios', () => {
      // Worn now with weapons in both hands: those swing, weaker or not, and the fists strike nowhere.
      const both = optimizePetGear({
        pieces: [fists, blade, blade2],
        current: [
          { piece: fists, slot: 'Hands' },
          { piece: blade, slot: 'Primary' },
          { piece: blade2, slot: 'Secondary' }
        ],
        capacity: 3,
        wearer,
        weights,
        melee: wolf,
        level: 36
      })
      const bw = { damage: 16, delay: 20, twoHanded: false }
      expect(both.currentParts.melee).toBeCloseTo(meleeOf(petMelee(wolf, 36, bw, bw)), 9)
      // The plan takes the weapons off for the fists.
      expect(both.chosen.map((c) => c.slot)).toEqual(['Hands'])
      // One weapon held: that hand swings it, the empty one the fists.
      const one = optimizePetGear({
        pieces: [],
        current: [
          { piece: fists, slot: 'Hands' },
          { piece: blade, slot: 'Primary' }
        ],
        capacity: 3,
        wearer,
        weights,
        melee: wolf,
        level: 36
      })
      expect(one.currentParts.melee).toBeCloseTo(meleeOf(petMelee(wolf, 36, bw, fw)), 9)
    })

    it('holds weapons that out-strike the fists, and then leaves the fists off', () => {
      const big = piece('Great Blade', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 40', 'Class: WAR'])
      const big2 = piece('Great Blade II', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 40', 'Class: WAR'])
      const gw = { damage: 40, delay: 20, twoHanded: false }
      expect(petMelee(wolf, 36, gw, gw)).toBeGreaterThan(petMelee(wolf, 36, fw, fw))
      const plan = optimizePetGear({ pieces: [fists, big, big2], current: [], capacity: 3, wearer, weights, melee: wolf, level: 36 })
      expect(plan.chosen.map((c) => c.slot).sort()).toEqual(['Primary', 'Secondary'])
      expect(plan.fists).toBeUndefined()
      expect(plan.parts.melee).toBeCloseTo(meleeOf(petMelee(wolf, 36, gw, gw)), 9)
    })
  })
})
