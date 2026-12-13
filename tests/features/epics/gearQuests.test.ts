import { describe, expect, it } from 'vitest'
import {
  ANY_CLASS,
  emptyEpicCharacter,
  EPIC_LISTS,
  epicUsesOf,
  everyStep,
  GEAR_QUESTS,
  gearQuestList,
  isEpicItem,
  stepName,
  type EpicState
} from '../../../src/features/epics/core'
import { classViews, everyView, itemRows, listName, pickClasses, targets, type StepView } from '../../../src/features/epics/views'
import { dropsOf, lootCue, wantedBy } from '../../../src/features/epics/cue'
import { wantedHere } from '../../../src/features/epics/here'
import { CORD_CHAIN } from './cordChain'

// Goals › Quests' gear quests: a quest chain that gives a piece of gear any class may wear, as a list
// like an epic's, counted, ticked, wanted and cued the same way, whatever the character's classes.
// There are none in game for now; the Spirit Wracked Cord chain they had (cordChain.ts) walks the
// machinery through.

const state = (p: Partial<EpicState> = {}): EpicState => ({
  character: 'Kelwyn_neriak',
  ...emptyEpicCharacter(),
  logged: {},
  last: {},
  classes: ['Shadow Knight'],
  exported: null,
  ...p
})
const cord = gearQuestList(CORD_CHAIN)
const find = (views: readonly StepView[], name: string): StepView => everyView(views).find((v) => v.name === name)!

describe('the gear quests', () => {
  it('has none in game: the Spirit Wracked Cord chain came off (its quests are not in game, the Cord drops)', () => {
    expect(GEAR_QUESTS).toEqual([])
    expect(EPIC_LISTS.some((c) => c.kind === 'gear')).toBe(false)
    expect(pickClasses({ cls: 'all' }, [], 'gear')).toEqual([])
    expect(itemRows('gear')).toEqual([])
    // Nothing of the chain is counted, wanted, cued or kept for it.
    for (const item of ['Regal Band of Bathezid', "Drogan Warlord's Insignia", 'Green Goblin Skin', 'Spirit Wracked Cord']) expect(isEpicItem(item)).toBe(false)
    expect(epicUsesOf('Regal Band of Bathezid')).toEqual([])
    expect(wantedBy(state(), 'Spirit Wracked Urn')).toEqual([])
    expect(dropsOf('Warlord Skargus')).toEqual([])
    expect(wantedHere(state(), 'The Ruins of Old Sebilis', ['gear'])).toEqual([])
  })

  it('are lists for every class, the gear what finishes each, its chain of pages in order', () => {
    expect(cord).toMatchObject({ kind: 'gear', cls: ANY_CLASS, epic: ['Spirit Wracked Cord'] })
    expect(cord.walk?.map((p) => p.page)).toEqual(["Di'Zok Signet of Service Quest", 'Regal Band of Bathezid Quest', 'Spirit Wracked Cord Quest'])
    expect(cord.steps[0].item).toBe('Spirit Wracked Cord')
    const names = everyStep(cord.steps).map(stepName)
    expect(new Set(names).size).toBe(names.length)
    expect(everyStep(cord.steps).every((s) => s.how && s.qty >= 1)).toBe(true)
  })

  it('is a walkthrough in order, every step of it once in the tree under the cord', () => {
    expect(cord.walk?.map((p) => p.steps)).toEqual([
      ['Warmly with the Brood of Di`Zok', "Di'Zok Signet of Service"],
      [
        "Traitor's note",
        'Forged Note to Courier',
        "Drogan Warlord's Insignia",
        'Report to Skargus',
        'Warlord Skargus spawned',
        'Head of Skargus',
        'Ally with the Brood of Di`Zok',
        'Regal Band of Bathezid'
      ],
      ['Spirit Wracked Urn', 'Undead Dragon Sinew', 'Spirit Wracked Cord']
    ])
    // Each step's uses make the tree: the cord takes the band, the band the signet, the head and Ally.
    const tree = everyStep(cord.steps).map(stepName)
    expect(tree.toSorted()).toEqual(cord.walk!.flatMap((p) => p.steps).toSorted())
    const top = cord.steps[0]
    expect(top.parts.map(stepName)).toEqual(['Spirit Wracked Urn', 'Undead Dragon Sinew', 'Regal Band of Bathezid'])
    expect(top.parts[2].parts.map(stepName)).toEqual(["Di'Zok Signet of Service", 'Head of Skargus', 'Ally with the Brood of Di`Zok'])
  })

  it('counts the faction hand-ins held, two salts a hand-in, without wanting them', () => {
    const s = state({ logged: { 'green goblin skin': 120, 'mt death mineral salts': 41 } })
    const v = find(classViews([cord], s, 'log')[0].steps, 'Warmly with the Brood of Di`Zok')
    expect(v.handIns).toEqual({
      faction: 'Brood of Di`Zok',
      items: [
        { item: 'Green Goblin Skin', per: 1, have: 120 },
        { item: 'Mt. Death Mineral Salts', per: 2, have: 41 }
      ],
      held: 140,
      fromNone: 604,
      reach: 750,
      reachWord: 'Warmly',
      gain: 3,
      reached: false
    })
    expect(v.done).toBe(false)
  })

  it('is named by its reward', () => {
    expect(listName(cord)).toBe('Spirit Wracked Cord')
  })

  it('reads where you stand with the faction: hand-ins left to the con, and done once it is there', () => {
    const standing = (value: number, con: number | null) => ({
      'Brood of Di`Zok': { value, con, band: { word: 'Kindly', tone: 'ok' as const }, file: 'Testchar_test-MNK-Factions.txt', modified: 1 }
    })
    const kindly = classViews([cord], state({ factions: standing(700, 715) }), 'log')[0].steps
    const warmly = find(kindly, 'Warmly with the Brood of Di`Zok')
    // 715 cons Kindly: 35 to go at +3 a hand-in.
    expect(warmly.handIns?.now).toEqual({ con: 715, modified: true, band: { word: 'Kindly', tone: 'ok' }, file: 'Testchar_test-MNK-Factions.txt', written: 1, left: 12 })
    expect(warmly.done).toBe(false)
    expect(find(kindly, 'Ally with the Brood of Di`Zok').handIns?.now?.left).toBe(129)
    const there = classViews([cord], state({ factions: standing(740, 800) }), 'log')[0].steps
    expect(find(there, 'Warmly with the Brood of Di`Zok')).toMatchObject({ done: true, handIns: { reached: true } })
    expect(find(there, 'Ally with the Brood of Di`Zok').done).toBe(false)
    // Without a race on the record the standing itself is the con.
    expect(find(classViews([cord], state({ factions: standing(760, null) }), 'log')[0].steps, 'Warmly with the Brood of Di`Zok').handIns).toMatchObject({
      now: { con: 760, modified: false },
      reached: true
    })
  })

  it('covers the first parts once the band is in hand, and nothing once the cord is', () => {
    const band = classViews([cord], state({ logged: { 'regal band of bathezid': 1 } }), 'log')
    expect(find(band[0].steps, 'Head of Skargus').covered).toBe('Regal Band of Bathezid in hand')
    expect(find(band[0].steps, 'Spirit Wracked Urn').done).toBe(false)
    const done = classViews([cord], state({ logged: { 'spirit wracked cord': 1 } }), 'log')
    expect(done[0].finished).toBe('Spirit Wracked Cord')
    expect(done[0].done).toBe(done[0].pieces)
    // Progress counts every step of the walkthrough, not only the pieces at the bottom.
    expect(done[0].pieces).toBe(13)
  })

  it('sends you where the pieces are, by the game’s zone names', () => {
    const t = targets(classViews([cord], state(), 'log'))
    expect(t.map((z) => z.zone)).toEqual(expect.arrayContaining(['Ruins of Old Sebilis', 'The Howling Stones', 'Temple of Droga']))
  })

  it('cues a piece by its reward', () => {
    const w = [{ cls: ANY_CLASS, gear: 'Spirit Wracked Cord', forWhat: 'Spirit Wracked Cord', epic: false }]
    expect(lootCue('Spirit Wracked Urn', w)).toBe('Spirit Wracked Urn dropped: Spirit Wracked Cord quest, for the Spirit Wracked Cord')
  })
})
