import { describe, expect, it } from 'vitest'
import { inGame, parseItemPage, weaponFixedStatsblock, withRaceFix, withWeaponFix, type CatalogItem } from '../../src/core/wikiItem'
import { canWear, findUpgrades, restrictions } from '../../src/core/gearFinder'
import { parseInventory, parseStatsBlock, scaledStats } from '../../src/core/inventory'
import { PRESETS } from '../helpers'

const page = (name: string, era: string, block: string, drops = '') =>
  `{{${era} Era}}\n<onlyinclude>{{Itempage\n|itemname    = ${name}\n|lucy_img_ID = 616\n|statsblock  = \n${block}\n|dropsfrom = \n\n${drops}\n\n}}</onlyinclude>\n[[Category:Fingers]]`

describe('reading a wiki item page', () => {
  it('keeps the stats block, icon, era and where it drops', () => {
    const item = parseItemPage(
      "Engineer's Ring",
      page("Engineer's Ring", 'Classic', 'Slot: FINGER<br>\nAC: 20<br>\nClass: WAR SHD<br>\nRace: ALL<br>', '[[Plane of Hate]]\n\n* [[Innoruuk_(God)|Innoruuk]]')
    )!
    expect(item).toMatchObject({ icon: 616, era: 'Classic', zones: ['Plane of Hate'], mobs: ['Innoruuk'], quest: false })
    expect(item.statsblock).toContain('AC: 20')
  })

  it('skips pages that are not equipment', () => {
    expect(parseItemPage('Bone Chips', page('Bone Chips', 'Classic', 'WT: 0.1  Size: TINY<br>'))).toBeNull()
  })
})

describe('who can wear what', () => {
  const r = restrictions('Slot: PRIMARY SECONDARY<br>\nClass: MNK BST<br>\nRace: HUM IKS<br>\nRequired level of 45<br>')
  it('checks slot, class, race and level', () => {
    const monk = { classes: ['shd', 'mnk'], race: 'IKS', level: 50 }
    expect(canWear(r, monk, 'Primary')).toBe(true)
    expect(canWear(r, monk, 'Head')).toBe(false)
    expect(canWear(r, { ...monk, classes: ['war'] }, 'Primary')).toBe(false)
    expect(canWear(r, { ...monk, race: 'OGR' }, 'Primary')).toBe(false)
    expect(canWear(r, { ...monk, level: 40 }, 'Primary')).toBe(false)
    expect(canWear(r, { ...monk, race: '' }, 'Primary')).toBe(true)
  })

  it('reads class and race lists written with commas', () => {
    // As eqlwiki's Kunark pages write them (War-Hardened Legplates): every class counts, not the first.
    const legs = restrictions('Slot: LEGS<br>\nAC: 40<br>\nClass: WAR, PAL, SHD<br>\nRace: HUM, BAR, IKS<br>')
    expect(legs.classes).toEqual(['WAR', 'PAL', 'SHD'])
    expect(legs.races).toEqual(['HUM', 'BAR', 'IKS'])
    expect(canWear(legs, { classes: ['shd', 'mnk', 'shm'], race: 'IKS', level: 50 }, 'Legs')).toBe(true)
  })
})

describe('finding upgrades', () => {
  const inv = parseInventory(['Location\tName\tID\tCount\tSlots', 'Fingers\tPlain Ring +2\t1\t1\t10', 'Fingers\tGood Ring\t2\t1\t10', 'Bank1\tBetter Ring\t3\t1\t10'].join('\n'))
  const wornStats: Record<string, string> = { 'Plain Ring +2': 'Slot: FINGER<br>\nAC: 2<br>', 'Good Ring': 'Slot: FINGER<br>\nAC: 30<br>' }
  const item = (title: string, era: string, block: string) => parseItemPage(title, page(title, era, block))!
  const catalog = [
    item('Better Ring', 'Classic', 'Slot: FINGER<br>\nAC: 10<br>\nClass: ALL<br>\nRace: ALL<br>'),
    item('Velious Ring', 'Velious', 'Slot: FINGER<br>\nAC: 50<br>\nClass: ALL<br>\nRace: ALL<br>'),
    item('Summoned: Ring', 'Classic', 'Slot: FINGER<br>\nAC: 90<br>\nClass: ALL<br>\nRace: ALL<br>'),
    item('Warrior Ring', 'Classic', 'Slot: FINGER<br>\nAC: 40<br>\nClass: WAR<br>\nRace: ALL<br>')
  ]
  const run = (notLive: boolean) =>
    findUpgrades({
      worn: inv.worn,
      statsOf: (it) => parseStatsBlock(wornStats[it.name]),
      catalog,
      wearer: { classes: ['shd'], race: 'IKS', level: 50 },
      weights: PRESETS.Tank,
      compare: 'drop',
      hiddenEras: notLive ? [] : ['Kunark', 'Velious', 'Luclin', 'Other OOE'],
      owned: new Set(['better ring'])
    }).find((s) => s.slot === 'Fingers')!

  it('measures against the weaker of a pair, and leaves out summoned, unusable and not-live items', () => {
    const fingers = run(false)
    expect(fingers.current!.item.name).toBe('Plain Ring +2')
    expect(fingers.candidates.map((c) => c.item.title)).toEqual(['Better Ring'])
    expect(fingers.candidates[0]).toMatchObject({ owned: true, delta: 8 * PRESETS.Tank.ac })
    expect(run(true).candidates.map((c) => c.item.title)).toEqual(['Velious Ring', 'Better Ring'])
  })
})

describe('eras', () => {
  it("groups tags the way the wiki's in/out list says", async () => {
    const { normalizeEra, parseEraStatus } = await import('../../src/core/gearFinder')
    const one = (t: string) => normalizeEra(t)
    expect(['Classic', 'Fear', 'Hate', 'Hole', 'Temple', 'Sky', 'Paineel', 'Warrens', 'Stonebrunt'].map(one)).toEqual(Array(9).fill('Classic'))
    // Kunark is live (2026-12-08) and keeps a group of its own, Chardok's own tag and the epics with it.
    expect(['Kunark', 'kunark', 'Epics', 'EpicQuests', 'Chardok'].map(one)).toEqual(Array(5).fill('Kunark'))
    expect(['Velious', 'Chardok Revamp', 'Luclin', ''].map(one)).toEqual(['Velious', 'Velious', 'Luclin', ''])
    expect(['FearHateRevamp', 'HoleVP', 'WarrensFearHateRevamp', 'Unknown', 'Something New'].map(one)).toEqual(Array(5).fill('Other OOE'))
    // The live list wins: a tag the wiki moves in era counts as Classic, or as its expansion when it is one's.
    const status = parseEraStatus('{{#ifeq:{{#switch:{{{1}}}\n| classic = in\n| kunark = in\n| holevp = in\n| velious = in\n| #default = out\n}}|in|x|y}}')
    expect(status).toEqual({ classic: 'in', kunark: 'in', holevp: 'in', velious: 'in' })
    expect(normalizeEra('HoleVP', status)).toBe('Classic')
    expect(normalizeEra('Velious', status)).toBe('Velious')
    // Chardok Revamp is Velious', and out beside a Velious that has opened.
    expect(normalizeEra('Chardok Revamp', status)).toBe('Other OOE')
    // A list read before Kunark opened does not close it again, nor does the wiki's leaving the epics out.
    expect(normalizeEra('Kunark', { classic: 'in', kunark: 'out' })).toBe('Kunark')
    expect(normalizeEra('Epics', { kunark: 'in', epics: 'out', chardok: 'out' })).toBe('Kunark')
    expect(normalizeEra('Chardok', { kunark: 'in', epics: 'out', chardok: 'out' })).toBe('Kunark')
  })

  it('counts what drops in Veksar with Kunark, whatever era its page carries', async () => {
    const { eraOf, DEFAULT_HIDDEN_ERAS } = await import('../../src/core/gearFinder')
    const item = (era: string, zones: string[]) => ({ title: 'X', statsblock: '', icon: 0, focus: '', era, zones, mobs: [], quest: false, crafted: false })
    expect(eraOf(item('Ykesha', ['Veksar']), new Map())).toEqual({ era: 'Kunark', inferred: true, by: 'zone' })
    expect(eraOf(item('', ['Veksar']), new Map())).toEqual({ era: 'Kunark', inferred: true, by: 'zone' })
    expect(eraOf(item('Classic', ['Veksar', 'Lower Guk']), new Map())).toEqual({ era: 'Classic', inferred: false })
    expect(eraOf(item('Ykesha', ['Gunthak']), new Map())).toEqual({ era: 'Other OOE', inferred: false })
    // "Live eras only" keeps Kunark shown.
    expect(DEFAULT_HIDDEN_ERAS).toEqual(['Velious', 'Luclin', 'Other OOE'])
  })
})

describe('haste in the finder', () => {
  const page = (name: string, block: string) => `{{Classic Era}}\n<onlyinclude>{{Itempage\n|itemname    = ${name}\n|statsblock  = \n${block}\n|dropsfrom = \n\n}}</onlyinclude>`
  const blocks: Record<string, string> = {
    'Haste Cloak': 'Slot: BACK<br>\nHaste: +41%<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Plain Belt': 'Slot: WAIST<br>\nAC: 2<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Haste Belt': 'Slot: WAIST<br>\nHaste: +46%<br>\nClass: ALL<br>\nRace: ALL<br>'
  }
  it('counts only what a second haste item adds over the best worn', () => {
    expect(parseStatsBlock(blocks['Haste Belt']).haste).toBe(46)
    const inv = parseInventory(['Location\tName\tID\tCount\tSlots', 'Back\tHaste Cloak\t1\t1\t10', 'Waist\tPlain Belt\t2\t1\t10'].join('\n'))
    const weights = { ...PRESETS.Tank, ac: 1, haste: 10 }
    const waist = findUpgrades({
      worn: inv.worn,
      statsOf: (it) => parseStatsBlock(blocks[it.name]),
      catalog: [parseItemPage('Haste Belt', page('Haste Belt', blocks['Haste Belt']))!],
      wearer: { classes: ['shd'], race: '', level: 50 },
      weights,
      compare: 'drop',
      hiddenEras: [],
      owned: new Set()
    }).find((s) => s.slot === 'Waist')!
    // 5 more haste than the cloak's, at 10 a point, less the plain belt's 2 AC.
    expect(waist.candidates[0].delta).toBe(5 * 10 - 2)
    expect(waist.candidates[0].diffs.find((d) => d.key === 'haste')?.delta).toBe(5)
  })
})

describe('race lines the wiki has wrong', () => {
  // eqlwiki gives every dwarven cultural plate piece "Race: ALL"; they are for the small races.
  const greaves: CatalogItem = {
    title: 'Enchanted Dwarven Plate Greaves',
    icon: 540,
    focus: '',
    era: '',
    zones: [],
    mobs: [],
    quest: false,
    crafted: true,
    statsblock: 'MAGIC ITEM<br>\nSlot: LEGS<br>\nAC: 20<br>\nClass: WAR CLR PAL SHD<br>\nRace: ALL<br>'
  }
  const who = (race: string) => ({ classes: ['shd'], race, level: 50 })

  it('puts the dwarven plate right: dwarves, halflings, gnomes and frogloks, not iksar', () => {
    const r = restrictions(withRaceFix(greaves).statsblock)
    expect(r.races).toEqual(['DWF', 'HFL', 'GNM', 'FRG'])
    expect(canWear(r, who('IKS'), 'Legs')).toBe(false)
    expect(canWear(r, who('DWF'), 'Legs')).toBe(true)
    expect(canWear(restrictions(greaves.statsblock), who('IKS'), 'Legs')).toBe(true)
  })

  it('leaves every other item as its page has it', () => {
    const other = { ...greaves, title: 'Dwarven Ale Mug' }
    expect(withRaceFix(other)).toBe(other)
    for (const t of ['Imbued Dwarven Breastplate', 'Dwarven Plate Visor (Enchanted Imbued)', 'Dwarven Plate Boots'])
      expect(restrictions(withRaceFix({ ...greaves, title: t }).statsblock).races).toEqual(['DWF', 'HFL', 'GNM', 'FRG'])
  })
})

describe('items not in game', () => {
  it('leaves out the Cord chain quest rewards the game does not have, not the Cord (a drop) or its pieces', () => {
    for (const title of ['Regal Band of Bathezid', "Di'Zok Signet of Service", 'Essence Lens']) expect(inGame({ title })).toBe(false)
    expect(inGame({ title: 'Spirit Wracked Cord' })).toBe(true)
    for (const title of ['Spirit Wracked Urn', 'Undead Dragon Sinew', 'Green Goblin Skin']) expect(inGame({ title })).toBe(true)
  })
})

describe('weapon lines the wiki lacks', () => {
  // eqlwiki's Celestial Fists page has no damage or delay; in game the +10 reads 44 / 26 (Dan, 2026-12-08).
  const fists = parseItemPage(
    'Celestial Fists',
    page('Celestial Fists', 'Epics', 'MAGIC ITEM  LORE ITEM  NO DROP  <br>\nSlot: HANDS<br>\nAC: 15<br>\nSTR: +20<br>\nWT: 0.1  Size: SMALL<br>\nClass: MNK<br>\nRace: ALL<br>')
  )!

  it('gives Celestial Fists its hand-to-hand damage and delay, 44 / 26 at +10', () => {
    const fixed = withWeaponFix(fists)
    const r = restrictions(fixed.statsblock)
    expect(r.skill).toBe('Hand to Hand')
    expect(r.slots).toEqual(['HANDS'])
    const s = parseStatsBlock(fixed.statsblock)
    expect([s.damage, s.delay, s.ac, s.stats.STR]).toEqual([22, 26, 15, 20])
    const ten = scaledStats(s, 10)
    expect([ten.damage, ten.delay, ten.ac]).toEqual([44, 26, 30])
  })

  it('leaves a page that has weapon lines, and every other item, as it is', () => {
    const other = { ...fists, title: 'Celestial Gloves' }
    expect(withWeaponFix(other)).toBe(other)
    const block = 'Slot: HANDS<br>\nSkill: Hand to Hand  Atk Delay: 20<br>\nDMG: 30<br>'
    expect(weaponFixedStatsblock('Celestial Fists', block)).toBe(block)
  })
})

describe('a Ranger who fights with the bow, in the finder', () => {
  // Dan, 2026-12-07: when the bow is a Ranger's best ratio weapon, bow and shield out-damage dual
  // wielding. Worn: Fine Blade (16 / 20, 0.8), Keen Blade in the offhand, Long Bow (20 / 30, 0.67);
  // with the Sharp Arrow owned the bow is (20 + 10) / 30, 1.0, and beats the main hand.
  const item = (title: string, block: string) => parseItemPage(title, page(title, 'Classic', block))!
  const blocks: Record<string, string> = {
    'Fine Blade': 'Slot: PRIMARY SECONDARY<br>\nSkill: 1H Slashing Atk Delay: 20<br>\nDMG: 16<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Keen Blade': 'Slot: PRIMARY SECONDARY<br>\nSkill: 1H Slashing Atk Delay: 20<br>\nDMG: 14<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Long Bow': 'Slot: RANGE<br>\nSkill: Archery Atk Delay: 30<br>\nDMG: 20<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Sharp Arrow': 'Slot: AMMO<br>\nSkill: Archery Atk Delay: 0<br>\nDMG: 10<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Swift Blade': 'Slot: PRIMARY SECONDARY<br>\nSkill: 1H Slashing Atk Delay: 20<br>\nDMG: 18<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Round Shield': 'Slot: SECONDARY<br>\nAC: 12<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Stout Idol': 'Slot: RANGE<br>\nAC: 10<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Slow Bow': 'Slot: RANGE<br>\nSkill: Archery Atk Delay: 40<br>\nDMG: 20<br>\nAC: 5<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Great Bow': 'Slot: RANGE<br>\nSkill: Archery Atk Delay: 30<br>\nDMG: 24<br>\nClass: ALL<br>\nRace: ALL<br>'
  }
  const catalog: CatalogItem[] = Object.entries(blocks).map(([t, b]) => item(t, b))
  const inv = parseInventory(['Location\tName\tID\tCount\tSlots', 'Primary\tFine Blade\t1\t1\t10', 'Secondary\tKeen Blade\t2\t1\t10', 'Range\tLong Bow\t3\t1\t10'].join('\n'))
  const weights = { ...PRESETS.Melee, ac: 1, hp: 0, str: 0, sta: 0, agi: 0, dex: 0, haste: 0, attack: 0, ratio: 40, rangedRatio: 0 }
  const run = (classes: string[], owned: string[]) =>
    findUpgrades({
      worn: inv.worn,
      statsOf: (it) => parseStatsBlock(blocks[it.name]),
      catalog,
      wearer: { classes, race: '', level: 50 },
      weights,
      compare: 'drop',
      hiddenEras: [],
      owned: new Set(owned)
    })
  const titles = (slots: ReturnType<typeof run>, slot: string) => slots.find((s) => s.slot === slot)!.candidates.map((c) => c.item.title)
  const ranger = ['rng', 'war', 'mnk']

  it('suggests a shield, not a weapon, for the offhand, and only better bows for Range', () => {
    const slots = run(ranger, ['sharp arrow'])
    expect(titles(slots, 'Secondary')).toEqual(['Round Shield'])
    expect(titles(slots, 'Range')).toEqual(['Great Bow'])
    expect(slots.find((s) => s.slot === 'Secondary')!.archer).toEqual({ ratio: 1, melee: 0.8 })
    // The main hand is still a weapon's.
    expect(titles(slots, 'Primary')).toEqual(['Swift Blade'])
  })

  it('suggests offhand weapons when the main hand beats the bow, or for no Ranger', () => {
    for (const slots of [run(ranger, []), run(['war', 'mnk', 'ber'], ['sharp arrow'])]) {
      expect(titles(slots, 'Secondary')[0]).toBe('Swift Blade')
      expect(titles(slots, 'Secondary')).not.toContain('Round Shield')
      expect(slots.find((s) => s.slot === 'Secondary')!.archer).toBeUndefined()
    }
  })
})

describe('a weapon worn on the hands, in the finder', () => {
  // Celestial Fists: a Hands item with damage strikes in each hand left empty, a weapon or shield held
  // taking its hand (parsed in live zones, 2026-12-10). In Hands it is worth its ratio in the empty
  // hands; in an empty hand, a piece taken up costs that hand's blows.
  const item = (title: string, block: string) => parseItemPage(title, page(title, 'Classic', block))!
  const blocks: Record<string, string> = {
    'Plain Gloves': 'Slot: HANDS<br>\nAC: 10<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Stout Gloves': 'Slot: HANDS<br>\nAC: 12<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Sky Fists': 'Slot: HANDS<br>\nSkill: Hand to Hand Atk Delay: 20<br>\nDMG: 30<br>\nAC: 5<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Fine Blade': 'Slot: PRIMARY SECONDARY<br>\nSkill: 1H Slashing Atk Delay: 20<br>\nDMG: 20<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Great Blade': 'Slot: PRIMARY<br>\nSkill: 1H Slashing Atk Delay: 20<br>\nDMG: 40<br>\nClass: ALL<br>\nRace: ALL<br>',
    'Tower Shield': 'Slot: SECONDARY<br>\nAC: 40<br>\nClass: ALL<br>\nRace: ALL<br>'
  }
  const catalog: CatalogItem[] = Object.entries(blocks).map(([t, b]) => item(t, b))
  const weights = { ...PRESETS.Melee, ac: 1, hp: 0, str: 0, sta: 0, agi: 0, dex: 0, haste: 0, attack: 0, ratio: 40, rangedRatio: 0 }
  const runAll = (rows: string[]) =>
    findUpgrades({
      worn: parseInventory(['Location\tName\tID\tCount\tSlots', ...rows].join('\n')).worn,
      statsOf: (it) => parseStatsBlock(blocks[it.name]),
      catalog,
      wearer: { classes: ['mnk'], race: '', level: 50 },
      weights,
      compare: 'drop',
      hiddenEras: [],
      owned: new Set()
    })
  const inSlot = (rows: string[], slot: string) => runAll(rows).find((s) => s.slot === slot)?.candidates ?? []
  const delta = (rows: string[], slot: string, title: string) => inSlot(rows, slot).find((x) => x.item.title === title)?.delta
  const blades = ['Primary\tFine Blade\t1\t1\t10', 'Secondary\tFine Blade\t1\t1\t10']

  it('values fists by the hands left empty: both, one, or none', () => {
    // Sky Fists 1.5: 40 x 100 x 1.5 = 6000 a hand, less the 5 AC they have under Plain Gloves.
    expect(delta(['Hands\tPlain Gloves\t2\t1\t10'], 'Hands', 'Sky Fists')).toBeCloseTo(12000 - 5, 6)
    expect(delta(['Hands\tPlain Gloves\t2\t1\t10', blades[0]], 'Hands', 'Sky Fists')).toBeCloseTo(6000 - 5, 6)
    // With both hands held they strike nowhere: gloves only, and weaker ones.
    expect(inSlot(['Hands\tPlain Gloves\t2\t1\t10', ...blades], 'Hands').map((x) => x.item.title)).toEqual(['Stout Gloves'])
  })

  it('keeps fists worn with empty hands: gloves are no upgrade on them', () => {
    expect(inSlot(['Hands\tSky Fists\t3\t1\t10'], 'Hands').map((x) => x.item.title)).toEqual([])
  })

  it('weighs fists worn behind held weapons as gloves', () => {
    expect(delta(['Hands\tSky Fists\t3\t1\t10', ...blades], 'Hands', 'Stout Gloves')).toBeCloseTo(12 - 5, 6)
  })

  it('charges a piece taken into an empty hand the blows it takes from the fists', () => {
    const rows = ['Hands\tSky Fists\t3\t1\t10']
    // A Fine Blade (1.0, 4000) or a Tower Shield (40 AC) is worth less than the fists' 6000 in its hand.
    expect(inSlot(rows, 'Primary').map((x) => x.item.title)).toEqual(['Great Blade'])
    expect(inSlot(rows, 'Secondary').map((x) => x.item.title)).toEqual([])
    // A Great Blade (2.0, 8000) is worth more: by the difference.
    expect(delta(rows, 'Primary', 'Great Blade')).toBeCloseTo(8000 - 6000, 6)
  })
})
