import { describe, expect, it } from 'vitest'
import type { ClassId } from '../../../src/shared/game/classes'
import { parseAaLine } from '../../../src/core/aaHistory'
import {
  CAP_RAISED_AT,
  REINC_CLASSES,
  REINC_KEYS,
  REINC_RACES,
  classLevels,
  completionistRank,
  raceCompletionistRank,
  lastReincarnated,
  doneRanks,
  raceAtCap,
  raceLevel,
  loggedRanks,
  loggedReincarnations,
  logSawIt,
  makePlan,
  rankedLines,
  reincTimes,
  rankOf,
  reincarnationsLeft,
  reincHistory,
  reincKeyOf,
  sanitizePriority,
  sanitizeReincCharacter,
  tokenCount,
  trioNotes,
  type LineRank,
  type PlanInput,
  type PriorityEntry,
  type RankEvent,
  type ReincDone,
  type ReincKey
} from '../../../src/features/reincarnation/core'

// Goals › Reincarnation: the class and race AAs as the client names them, ranks from the log's AA lines
// and from the player, class levels, the plan made from a priority list, and a trio's stances and mana.

const T = Date.UTC(2026, 10, 11, 12)
/** After the cap went to 55. */
const K = CAP_RAISED_AT + 1000
const ranks = (r: Partial<Record<ReincKey, number>>): Partial<Record<ReincKey, LineRank>> =>
  Object.fromEntries(Object.entries(r).map(([k, n = 0]) => [k, { rank: n, from: 'log' as const, logged: n }]))
type Trio = ReincDone['classes']
const want = (...lines: [ReincKey, number][]): PriorityEntry[] => lines.map(([key, rank]) => ({ key, rank }))

describe('the Reincarnation AAs', () => {
  it('are one a class and one a playable race', () => {
    expect(REINC_CLASSES).toHaveLength(16)
    // Drakkin left out: its AA does nothing anyone can see.
    expect(REINC_RACES).toHaveLength(16)
    expect(REINC_KEYS).toHaveLength(32)
  })

  it('are read from the names the game gives them', () => {
    expect(reincKeyOf('Class Reincarnation: Shadow Knight')).toBe('class:shd')
    expect(reincKeyOf('Race Reincarnation: Wood Elf')).toBe('race:Wood Elf')
    // The client's AAs for races no one plays, and every other AA, are not lines.
    expect(reincKeyOf('Race Reincarnation: Half Dark Elf')).toBe('race:Half Dark Elf')
    expect(reincKeyOf('Race Reincarnation: Race 18')).toBeNull()
    expect(reincKeyOf('Race Reincarnation: Race 18')).toBeNull()
    expect(reincKeyOf('Race Reincarnation: Drakkin')).toBeNull()
    expect(reincKeyOf('Reincarnation: Completionist')).toBeNull()
    expect(reincKeyOf('Reincarnation: Class Completionist')).toBeNull()
    expect(reincKeyOf('Reincarnation: Race Completionist')).toBeNull()
    expect(reincKeyOf('Banestrike')).toBeNull()
  })

  it('say which classes have the stances and where their mana comes from', () => {
    const of = (id: string) => REINC_CLASSES.find((c) => c.id === id)!
    expect(REINC_CLASSES.filter((c) => c.stances.includes('defensive')).map((c) => c.id)).toEqual(['war', 'pal', 'shd'])
    expect(REINC_CLASSES.filter((c) => c.stances.includes('evasive')).map((c) => c.id)).toEqual(['rng', 'mnk', 'brd', 'rog', 'bst'])
    expect(REINC_CLASSES.filter((c) => c.mana === 'WIS').map((c) => c.id)).toEqual(['pal', 'rng', 'bst', 'clr', 'dru', 'shm'])
    expect(REINC_CLASSES.filter((c) => !c.mana).map((c) => c.id)).toEqual(['war', 'mnk', 'rog', 'ber'])
    expect(of('shd').mana).toBe('INT')
    expect(of('brd').mana).toBe('INT')
  })
})

describe('ranks', () => {
  // As the AA parser reads the game's lines (the wording of every AA rank, cost 0 for one the game gives).
  const ev = (text: string, at: number): RankEvent => {
    const p = parseAaLine(text)
    if (p?.kind !== 'rank') throw new Error(text)
    return { name: p.name, rank: p.rank, at }
  }

  it('come from the log, the newest line for each AA', () => {
    const got = loggedRanks([
      ev('You have gained the ability "Class Reincarnation: Rogue" at a cost of 0 ability points.', T),
      ev('You have improved Class Reincarnation: Rogue 2 at a cost of 0 ability points.', T + 1000),
      ev('You have gained the ability "Race Reincarnation: Dark Elf" at a cost of 0 ability points.', T),
      ev('You have improved Banestrike 3 at a cost of 0 ability points.', T)
    ])
    expect(got).toEqual({ 'class:rog': { rank: 2, at: T + 1000 }, 'race:Dark Elf': { rank: 1, at: T } })
  })

  it('take the player’s rank until the log says something newer', () => {
    expect(rankOf(undefined, undefined)).toEqual({ rank: 0, from: 'none', logged: 0 })
    expect(rankOf({ rank: 1, at: T }, undefined)).toEqual({ rank: 1, from: 'log', logged: 1 })
    expect(rankOf({ rank: 1, at: T }, { rank: 3, at: T + 1 })).toEqual({ rank: 3, from: 'hand', logged: 1 })
    expect(rankOf({ rank: 2, at: T + 2 }, { rank: 3, at: T + 1 })).toEqual({ rank: 2, from: 'log', logged: 2 })
  })

  it('give Completionist the rank every class has reached', () => {
    const all = (n: number) => Object.fromEntries(REINC_CLASSES.map((c) => [`class:${c.id}`, n])) as Partial<Record<ReincKey, number>>
    expect(completionistRank(ranks({}))).toBe(0)
    expect(completionistRank(ranks({ ...all(2), 'class:war': 1 }))).toBe(1)
    expect(completionistRank(ranks(all(3)))).toBe(3)
  })

  it('give Race Completionist the rank every race but Drakkin has reached', () => {
    const all = (n: number) => Object.fromEntries(REINC_RACES.map((r) => [`race:${r.race}`, n])) as Partial<Record<ReincKey, number>>
    expect(raceCompletionistRank(ranks({}))).toBe(0)
    expect(raceCompletionistRank(ranks({ ...all(2), 'race:Iksar': 1 }))).toBe(1)
    expect(raceCompletionistRank(ranks(all(2)))).toBe(2)
  })
})

describe('reincarnations from the log', () => {
  const at = (name: string, t: number, rank = 1): RankEvent => ({ name, rank, at: t })
  const seen = loggedReincarnations([
    at('Class Reincarnation: Rogue', T),
    at('Class Reincarnation: Shadow Knight', T),
    at('Class Reincarnation: Wizard', T + 1000),
    at('Race Reincarnation: Dark Elf', T + 1000),
    at('Banestrike', T + 5000),
    // A week later, another.
    at('Class Reincarnation: Monk', T + 7 * 86400_000),
    at('Class Reincarnation: Shaman', T + 7 * 86400_000),
    at('Class Reincarnation: Necromancer', T + 7 * 86400_000),
    at('Race Reincarnation: Dwarf', T + 7 * 86400_000)
  ])

  it('are the AA ranks given together', () => {
    expect(seen).toEqual([
      { at: T, classes: ['rog', 'shd', 'wiz'], race: 'Dark Elf', by: 'log' },
      { at: T + 7 * 86400_000, classes: ['mnk', 'shm', 'nec'], race: 'Dwarf', by: 'log' }
    ])
  })

  it('show once in the history when the player said so too', () => {
    const said = [
      { at: T + 3600_000, classes: ['rog', 'shd', 'wiz'] as Trio, race: 'Dark Elf', by: 'hand' as const },
      { at: T + 2 * 86400_000, classes: ['war', 'clr', 'pal'] as Trio, race: '', by: 'hand' as const }
    ]
    expect(reincHistory(seen, said).map((h) => [h.by, h.classes[0]])).toEqual([
      ['log', 'mnk'],
      ['hand', 'war'],
      ['log', 'rog']
    ])
  })

  it('add no rank when the player clicks Reincarnated for one the log already saw', () => {
    // 2026-12-01: the click came seconds after the game wrote the ranks, and Gnome went to 3 for 2.
    const keys: ReincKey[] = ['class:rog', 'class:shd', 'class:wiz', 'race:Dark Elf']
    const now: Partial<Record<ReincKey, { rank: number }>> = { 'class:rog': { rank: 1 }, 'race:Dark Elf': { rank: 1 } }
    expect(logSawIt(seen, ['wiz', 'rog', 'shd'], T + 25_000)).toBe(true)
    expect(doneRanks(keys, now, true, T + 25_000)).toEqual({})
    // One the log missed (a gap in the log) still adds a rank to each line.
    expect(logSawIt(seen, ['war', 'clr', 'pal'], T + 25_000)).toBe(false)
    expect(logSawIt(seen, ['rog', 'shd', 'wiz'], T + 2 * 86400_000)).toBe(false)
    expect(doneRanks(keys, { ...now, 'class:rog': { rank: 3 } }, false, T)).toEqual({
      'class:rog': { rank: 3, at: T },
      'class:shd': { rank: 1, at: T },
      'class:wiz': { rank: 1, at: T },
      'race:Dark Elf': { rank: 2, at: T }
    })
  })
})

describe('reincarnations left', () => {
  it('takes sixteen to finish every class from nothing', () => {
    expect(reincarnationsLeft(ranks({}))).toEqual({ classes: 16, races: 48 })
    expect(reincarnationsLeft(ranks({ 'class:rog': 1, 'class:shd': 1, 'class:wiz': 1 })).classes).toBe(15)
  })
})

describe('class levels', () => {
  const reinc = (at: number, classes: Trio) => ({ at, classes })

  it('are what was last seen, unless a reincarnation came after', () => {
    const got = classLevels({ mnk: { capped: true, at: K, by: 'hand' }, rog: { capped: true, at: K, by: 'who' } }, [reinc(K + 1, ['rog', 'shd', 'wiz'])])
    expect(got.mnk).toEqual({ capped: true, one: false, from: 'hand' })
    expect(got.rog).toEqual({ capped: false, one: true, from: 'reincarnated' })
    expect(got.war).toEqual({ capped: false, one: false, from: 'none' })
  })

  it('take what was said before the cap went to 55 as level 50, below it (the player, 2026-12-08)', () => {
    const got = classLevels({ mnk: { capped: true, at: T, by: 'hand' }, shm: { capped: false, at: T, by: 'hand' }, rog: { capped: true, at: T, by: 'hand' } }, [
      reinc(T - 1, ['rog', 'shd', 'wiz'])
    ])
    expect(got.mnk).toEqual({ capped: false, one: false, from: 'none' })
    // Said to be below 50: at level 1 from a reincarnation, not at 50.
    expect(got.shm).toEqual({ capped: false, one: true, from: 'hand' })
    expect(got.rog).toEqual({ capped: false, one: false, from: 'none' })
    expect(got.shd).toEqual({ capped: false, one: true, from: 'reincarnated' })
    expect(raceAtCap('Ogre', { Ogre: { capped: true, at: T } }, [])).toBe(false)
  })

  it('keep what the player said of a class or race below the cap: at level 1, or part way', () => {
    const said = { capped: false, at: K + 2, by: 'hand' as const }
    const got = classLevels({ rog: { ...said, one: true }, shd: { ...said, one: false }, wiz: said }, [reinc(K, ['rog', 'shd', 'wiz'])])
    expect([got.rog.one, got.shd.one, got.wiz.one]).toEqual([true, false, false])
    expect(raceLevel('Ogre', { Ogre: { capped: false, one: true, at: K } }, [])).toBe('one')
    const kept = sanitizeReincCharacter({
      levels: { rog: { ...said, one: true }, shd: { ...said, capped: true, one: true }, wiz: { ...said, one: 'x' } },
      races: { Ogre: { capped: false, one: true, at: K } }
    })
    expect(kept.levels).toEqual({ rog: { ...said, one: true }, shd: { ...said, capped: true }, wiz: said })
    expect(kept.races).toEqual({ Ogre: { capped: false, one: true, at: K } })
  })

  it('take the race played as below the cap until the player says it is at it, after any reincarnation as it', () => {
    const since = [{ at: K + 1, race: 'Ogre' }]
    expect(raceAtCap('Ogre', {}, [])).toBe(false)
    expect(raceAtCap('Ogre', {}, since)).toBe(false)
    // Levelled after the reincarnation: at the cap; before it, not.
    expect(raceAtCap('Ogre', { Ogre: { capped: true, at: K + 2 } }, since)).toBe(true)
    expect(raceAtCap('Ogre', { Ogre: { capped: true, at: K } }, since)).toBe(false)
    expect(raceAtCap('Gnome', { Ogre: { capped: true, at: K + 2 } }, since)).toBe(false)
  })

  it('take a race as at level 1 after a reincarnation since the cap went up, else below it until the player says', () => {
    expect(raceLevel('Ogre', {}, [])).toBe('below')
    // Reincarnated before Kunark: levelled to 50 since, as far as anyone knows.
    expect(raceLevel('Ogre', {}, [{ at: T, race: 'Ogre' }])).toBe('below')
    expect(raceLevel('Ogre', {}, [{ at: K + 1, race: 'Ogre' }])).toBe('one')
    expect(raceLevel('Ogre', { Ogre: { capped: true, at: K + 2 } }, [{ at: K + 1, race: 'Ogre' }])).toBe('capped')
    expect(raceLevel('Ogre', { Ogre: { capped: false, at: K + 2 } }, [])).toBe('below')
    expect(raceLevel('Ogre', { Ogre: { capped: true, at: K } }, [{ at: K + 1, race: 'Ogre' }])).toBe('one')
  })
})

describe('the plan', () => {
  // The test character: Rogue, Shadow Knight and Wizard reincarnated twice as Erudites, levelling them now
  // (the race too); every other class and race is taken as at the cap.
  const held: PlanInput['times'] = { 'class:rog': 2, 'class:shd': 2, 'class:wiz': 2, 'race:Erudite': 2 }
  const input = (over: Partial<PlanInput>): PlanInput => ({
    times: held,
    priority: [],
    capped: { rog: false, shd: false, wiz: false },
    anchor: 'wiz',
    race: 'Erudite',
    raceCapped: false,
    ...over
  })
  const allAt = (n: number): PlanInput['times'] => Object.fromEntries(REINC_KEYS.map((k) => [k, n]))

  it('counts every reincarnation, past rank 3 too', () => {
    const history = [
      { classes: ['rog', 'shd', 'wiz'] as Trio, race: 'Erudite' },
      { classes: ['rog', 'shd', 'wiz'] as Trio, race: 'Erudite' },
      { classes: ['rog', 'mnk', 'wiz'] as Trio, race: 'Erudite' },
      { classes: ['rog', 'mnk', 'wiz'] as Trio, race: '' }
    ]
    const got = reincTimes(ranks({ 'class:rog': 3, 'class:war': 1 }), history)
    expect([got['class:rog'], got['class:wiz'], got['class:mnk'], got['class:war'], got['race:Erudite'], got['class:pal']]).toEqual([4, 4, 2, 1, 3, 0])
  })

  it('ranks every class and race: those on the list in its order, then the rest in the game’s', () => {
    const got = rankedLines(want(['class:mnk', 3], ['race:Ogre', 3], ['class:dru', 3], ['class:mnk', 1]))
    expect(got.classes.slice(0, 5)).toEqual(['mnk', 'dru', 'war', 'pal', 'shd'])
    expect(got.classes).toHaveLength(16)
    expect(got.races.slice(0, 2)).toEqual(['Ogre', 'Human'])
    expect(got.races).toHaveLength(16)
  })

  it('reincarnates three classes and a race at the cap, then levels the anchor and two of them as that race', () => {
    const order = want(['class:mnk', 3], ['class:dru', 3], ['class:nec', 3], ['class:rng', 3], ['race:Ogre', 3], ['race:Gnome', 3])
    const stages = makePlan(input({ priority: order }))
    // First the levelling under way: the Wizard, Shadow Knight and Rogue as Erudite, from where they are.
    expect(stages[0].runs.map((r) => [r.classes.join('/'), r.race, r.raceLevels])).toEqual([['wiz/shd/rog', 'Erudite', true]])
    expect(stages[0].reinc).toMatchObject({ classes: ['mnk', 'dru', 'nec'], race: 'Ogre', extra: [] })
    expect(stages[0].reinc!.times).toEqual({ 'class:mnk': 1, 'class:dru': 1, 'class:nec': 1, 'race:Ogre': 1 })
    // Then one trio as Ogre: the Wizard and two of the three (Monk for its stance); Necromancer waits at level 1.
    expect(stages[1].runs.map((r) => [r.classes.join('/'), r.levels.join('/'), r.race, r.raceLevels, r.penalty])).toEqual([['wiz/mnk/dru', 'mnk/dru', 'Ogre', true, 20]])
    // The next takes classes not reincarnated yet, not Monk and Druid again, but Ogre again.
    expect(stages[1].reinc).toMatchObject({ classes: ['rng', 'war', 'pal'], race: 'Ogre' })
    expect(stages.every((st) => st.runs.every((r) => r.classes[0] === 'wiz'))).toBe(true)
  })

  it('goes round the classes, keeps a race to rank 3, and levels the classes that waited longest (the player, 2026-11-18)', () => {
    // The player's example, from Rogue, Shadow Knight, Wizard and Erudite at rank 3 and every class at 50.
    const order = want(
      ['class:rng', 3],
      ['class:ber', 3],
      ['class:mnk', 3],
      ['class:shm', 3],
      ['class:nec', 3],
      ['class:pal', 3],
      ['class:dru', 3],
      ['class:war', 3],
      ['class:mag', 3]
    )
    const races = want(['race:Ogre', 3], ['race:Gnome', 3], ['race:Kerran', 3])
    const times = { 'class:rog': 3, 'class:shd': 3, 'class:wiz': 3, 'race:Erudite': 3 }
    const stages = makePlan(input({ times, priority: [...order, ...races], capped: {}, raceCapped: true }))
    const steps = stages
      .slice(0, 3)
      .flatMap((st) => [...st.runs.map((r) => `level ${[...r.classes].sort().join('/')} ${r.race}`), `reinc ${[...st.reinc!.classes].sort().join('/')} ${st.reinc!.race}`])
    expect(steps).toEqual(['reinc ber/mnk/rng Ogre', 'level ber/rng/wiz Ogre', 'reinc nec/pal/shm Ogre', 'level mnk/shm/wiz Ogre', 'reinc dru/mag/war Ogre'])
    // Then the next race in the order, three times.
    expect(stages.slice(3, 6).map((st) => st.reinc!.race)).toEqual(['Gnome', 'Gnome', 'Gnome'])
    // Necromancer and Paladin, then (Druid, Warrior and Magician still at level 1) a second session to catch up (the player, 2026-12-01).
    expect(stages[3].runs.map((r) => [...r.levels].sort().join('/'))).toEqual(['nec/pal', 'dru/war'])
    // No class gets a rank before every other has the one below it.
    const seen: Record<string, number> = { ...times }
    for (const r of stages.flatMap((st) => (st.reinc ? [st.reinc] : []))) {
      for (const k of r.classes.map((c) => `class:${c}`)) {
        if ((seen[k] ?? 0) < 3)
          expect(Math.min(...REINC_KEYS.filter((x) => x.startsWith('class:') && x !== 'class:wiz').map((x) => seen[x] ?? 0))).toBeGreaterThanOrEqual(seen[k] ?? 0)
        seen[k] = (seen[k] ?? 0) + 1
      }
    }
  })

  it('goes on with the last reincarnation’s race before the next in the order', () => {
    const times = { 'class:rog': 3, 'class:shd': 3, 'class:wiz': 3, 'race:Erudite': 3, 'race:Troll': 1 }
    const priority = want(['race:Ogre', 3], ['race:Troll', 3])
    const going = makePlan(input({ times, priority, capped: {}, raceCapped: true, lastRace: 'Troll' }))
    expect(going.slice(0, 3).map((st) => st.reinc!.race)).toEqual(['Troll', 'Troll', 'Ogre'])
    const done = makePlan(input({ times, priority, capped: {}, raceCapped: true, lastRace: 'Erudite' }))
    expect(done[0].reinc!.race).toBe('Ogre')
  })

  it('levels the main classes first, and never leaves one at level 1 for the next reincarnation (the player, 2026-11-30)', () => {
    // Five classes waited as long; Monk is a main class.
    const times = { 'class:rog': 3, 'class:shd': 3, 'class:wiz': 3, 'race:Erudite': 3, 'class:clr': 1, 'class:mnk': 1, 'class:rng': 1, 'race:Ogre': 1 }
    const waiting = { ber: false, nec: false, clr: false, mnk: false, rng: false }
    const base = input({ times, capped: waiting, race: 'Ogre', raceCapped: false, lastRace: 'Ogre' })
    // Without mains: Ranger for its stance, Berserker first in the game's order.
    expect([...makePlan(base)[0].runs[0].levels].sort()).toEqual(['ber', 'rng'])
    const mains = makePlan({ ...base, mains: ['mnk', 'shd', 'shm'] })
    expect(mains[0].runs[0].levels).toContain('mnk')

    // All three mains reincarnated together: a second trio levels the third before the next reincarnation.
    const all = makePlan(input({ times: {}, capped: { mnk: false, shd: false, shm: false }, race: 'Ogre', raceCapped: false, mains: ['mnk', 'shd', 'shm'] }))
    // Monk and Shaman first (Shadow Knight's stance would double Monk's), then Shadow Knight.
    expect(all[0].runs.map((r) => [...r.levels].sort().join('/'))).toEqual(['mnk/shm', 'shd'])
    // After every reincarnation, no main class is below the cap when the next comes.
    for (const st of all.slice(1)) {
      if (!st.reinc) continue
      const reincarnatedBefore = all[all.indexOf(st) - 1].reinc!.classes.filter((c) => ['mnk', 'shd', 'shm'].includes(c))
      const levelled = st.runs.flatMap((r) => r.levels)
      for (const c of reincarnatedBefore) expect(levelled).toContain(c)
    }
  })

  it('levels a class with a stance before one that waited longer (the player, 2026-11-30)', () => {
    // Necromancer and Cleric wait at level 1 already; then Warrior, Paladin and Shadow Knight are reincarnated.
    const stages = makePlan(input({ times: { 'class:wiz': 3 }, capped: { nec: false, clr: false }, race: 'Gnome', raceCapped: true, lastRace: 'Gnome' }))
    expect([...stages[0].reinc!.classes].sort()).toEqual(['pal', 'shd', 'war'])
    // Waiting longest alone would level Necromancer and Cleric, with no stance; Warrior goes instead of one.
    expect([...stages[1].runs[0].levels].sort()).toEqual(['clr', 'war'])
  })

  it('levels the classes at level 1 before the plan oldest first, mains still first (the player, 2026-12-01)', () => {
    // Berserker and Necromancer (no stance) waited since two reincarnations ago, Cleric and Enchanter since the last.
    const history = [
      { at: T + 3 * 86400_000, classes: ['clr', 'enc', 'mnk'] as Trio },
      { at: T + 86400_000, classes: ['nec', 'shm', 'pal'] as Trio },
      { at: T, classes: ['ber', 'rng', 'mnk'] as Trio }
    ]
    expect(lastReincarnated(history)).toMatchObject({ ber: T, nec: T + 86400_000, clr: T + 3 * 86400_000, mnk: T + 3 * 86400_000 })
    // The anchor has a stance (Rogue), so stance does not decide it.
    const base = input({ anchor: 'rog', times: { 'class:rog': 3 }, capped: { ber: false, nec: false, clr: false, enc: false }, race: 'Gnome', raceCapped: false })
    // All taken as waiting as long: Cleric and Berserker by the game's order. By age: Berserker and Necromancer.
    expect([...makePlan(base)[0].runs[0].levels].sort()).toEqual(['ber', 'clr'])
    expect([...makePlan({ ...base, waitingSince: lastReincarnated(history) })[0].runs[0].levels].sort()).toEqual(['ber', 'nec'])
    // A main class at level 1 still comes first, whatever its age.
    const mains = makePlan({ ...base, capped: { ...base.capped, mnk: false }, mains: ['mnk', 'shd', 'shm'], waitingSince: lastReincarnated(history) })
    expect([...mains[0].runs[0].levels].sort()).toEqual(['ber', 'mnk'])
  })

  it('brings a class with a stance at the cap when none waiting has one, in place of the newest wait (the player, 2026-12-02)', () => {
    const at = { 'class:wiz': 3, 'class:brd': 1 }
    const waitingSince = { ber: T, nec: T + 1000 }
    const plan = makePlan(input({ times: at, capped: { ber: false, nec: false }, race: 'Gnome', raceCapped: false, waitingSince }))
    const run = plan[0].runs[0]
    expect(run.levels).toEqual(['ber'])
    expect(run.classes).toHaveLength(3)
    expect(trioNotes(run.classes).evasive.length + trioNotes(run.classes).defensive.length).toBe(1)
    // The class brought along adds no penalty to the Wizard's.
    expect(run.penalty).toBe(30)
    // Two main classes keep both places, stance or not.
    const mains = makePlan(input({ times: at, capped: { shm: false, nec: false, ber: false }, race: 'Gnome', raceCapped: false, mains: ['shm', 'nec'] }))
    expect([...mains[0].runs[0].levels].sort()).toEqual(['nec', 'shm'])
    // Every levelling trio up to the last reincarnation has a stance.
    const all = makePlan(input({ times: {}, capped: {}, race: 'Ogre', raceCapped: true }))
    const bare = all
      .filter((st) => st.reinc)
      .flatMap((st) => st.runs)
      .filter((r) => trioNotes(r.classes).evasive.length + trioNotes(r.classes).defensive.length === 0)
    expect(bare).toEqual([])
  })

  it('levels twice before a reincarnation when three or more classes wait at level 1, never three times (the player, 2026-12-01)', () => {
    const two = makePlan(input({ times: { 'class:wiz': 3 }, capped: { ber: false, nec: false }, race: 'Gnome', raceCapped: true }))
    expect(two[0].runs).toHaveLength(0)
    // One of the five has a stance (Beastlord), so two can level together with one.
    const five = makePlan(input({ times: { 'class:wiz': 3 }, capped: { ber: false, nec: false, clr: false, enc: false, bst: false }, race: 'Gnome', raceCapped: true }))
    expect(five[0].runs).toHaveLength(1)
    // Levelling under way already (the race at level 1): it and one more, not a third.
    const going = makePlan(
      input({ times: { 'class:wiz': 3 }, capped: { ber: false, nec: false, clr: false, enc: false, bst: false, brd: false }, race: 'Gnome', raceCapped: false })
    )
    expect(going[0].runs).toHaveLength(2)
    for (const st of going.slice(0, -1)) expect(st.runs.length).toBeLessThanOrEqual(2)
  })

  it('makes no catch-up trio that would level one class alone, until the last reincarnation is made (the player, 2026-12-31)', () => {
    // The player's own levels: of the five at level 1, Warrior alone has a stance, so Druid, Berserker and Necromancer are left without.
    const ones: ClassId[] = ['war', 'clr', 'dru', 'ber', 'nec']
    const base = input({
      times: { ...allAt(2), 'class:wiz': 3, 'class:rog': 3, 'class:shd': 3, 'class:mag': 1, 'class:bst': 1, 'class:brd': 1, 'race:Kerran': 1 },
      priority: want(['class:mag', 3], ['class:bst', 3], ['class:brd', 3]),
      capped: Object.fromEntries(ones.map((c) => [c, false])),
      fromOne: ones,
      race: 'Kerran',
      raceCapped: false,
      lastRace: 'Kerran',
      // The other races at the cap: none has to be levelled for a reincarnation, which would take a trio whoever is waiting.
      races: { ...Object.fromEntries(REINC_RACES.map((r) => [r.race, 'capped' as const])), Kerran: 'one' }
    })
    const stages = makePlan(base)
    expect(stages[0].runs).toHaveLength(1)
    expect(stages[0].runs[0].levels).toContain('war')
    expect(stages[0].reinc?.classes).toEqual(['mag', 'bst', 'brd'])
    // Beastlord and Bard, at level 1 now, each level with one of the three.
    expect(stages[1].runs.map((r) => r.levels.length)).toEqual([2, 2])
    expect(stages[1].runs.flatMap((r) => r.levels)).toEqual(expect.arrayContaining(['bst', 'brd']))
    // A catch-up trio (a stage's second) never levels one class alone, and every trio before the last reincarnation has a stance.
    const bare = (r: { classes: ClassId[] }) => trioNotes(r.classes).evasive.length + trioNotes(r.classes).defensive.length === 0
    for (const st of stages.filter((x) => x.reinc)) {
      if (st.runs[1]) expect(st.runs[1].levels.filter((c) => c !== 'wiz').length).toBeGreaterThanOrEqual(2)
      expect(st.runs.filter(bare)).toEqual([])
    }
    // With nothing left to reincarnate, two classes level together without a stance.
    const end = makePlan(input({ times: allAt(3), capped: { nec: false, dru: false }, race: 'Kerran', raceCapped: true }))
    expect(end).toHaveLength(1)
    expect(end[0].runs).toHaveLength(1)
    expect([...end[0].runs[0].levels].sort()).toEqual(['dru', 'nec'])
  })

  it('spends one class with a stance on a trio, keeping the other for the next (the player, 2026-11-30)', () => {
    // Monk (a main, evasive) levels now; Bard (evasive) and Enchanter (none) waited as long: Enchanter goes with Monk, Bard waits.
    const times = { 'class:wiz': 3, 'class:mnk': 3, 'class:brd': 2, 'class:enc': 2 }
    const stages = makePlan(input({ times, capped: { mnk: false, brd: false, enc: false }, race: 'Gnome', raceCapped: false, mains: ['mnk', 'shd', 'shm'] }))
    expect(stages[0].runs[0].classes).toEqual(['wiz', 'mnk', 'enc'])
  })

  it('levels again first when too few classes are at the cap', () => {
    const below = Object.fromEntries(REINC_CLASSES.map((c) => [c.id, false]))
    const stages = makePlan(input({ times: {}, capped: { ...below, mnk: true, brd: true }, race: 'Human', raceCapped: true }))
    // Monk and Bard alone are at the cap (the Wizard is not, and may not be the most-reincarnated anyway).
    expect(stages[0].runs).toHaveLength(1)
    expect(stages[0].runs[0]).toMatchObject({ race: 'Human', raceLevels: false })
    expect(stages[0].reinc?.classes).toHaveLength(3)
  })

  it('picks the levelling pair with a stance: evasive, else defensive', () => {
    const atCap = input({ times: {}, capped: {}, race: 'Human', raceCapped: true })
    const evasive = makePlan({ ...atCap, priority: want(['class:war', 3], ['class:clr', 3], ['class:mnk', 3]) })
    // Monk's evasive, and Cleric rather than Warrior: Warrior's defensive adds nothing to it, so it waits for the next trio.
    expect(evasive[1].runs[0].classes).toEqual(['wiz', 'clr', 'mnk'])
    const defensive = makePlan({ ...atCap, priority: want(['class:clr', 3], ['class:dru', 3], ['class:war', 3]) })
    expect(defensive[1].runs[0].classes).toEqual(['wiz', 'clr', 'war'])
  })

  it('spreads the reincarnations the races need, the anchor never the most-reincarnated', () => {
    const stages = makePlan(input({}))
    const reincs = stages.flatMap((st) => (st.reinc ? [st.reinc] : []))
    // Every class and race to rank 3: 46 reincarnations from the test character's two.
    expect(reincs).toHaveLength(46)
    const times: Record<string, number> = Object.fromEntries(REINC_CLASSES.map((c) => [c.id, held[`class:${c.id}`] ?? 0]))
    for (const r of reincs) {
      for (const c of r.classes) times[c]++
      if (r.classes.includes('wiz')) expect(times.wiz).toBeLessThanOrEqual(Math.max(...REINC_CLASSES.filter((c) => c.id !== 'wiz').map((c) => times[c.id])))
    }
    // Within two: a class with a stance may level before one that waited longer, which can miss a turn.
    const counts = Object.values(times)
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2)
  })

  it('ends with every class back at the cap, the anchor in each trio', () => {
    const stages = makePlan(input({}))
    const last = stages.at(-1)!
    expect(last.reinc).toBeNull()
    const atCap: Record<string, boolean> = Object.fromEntries(REINC_CLASSES.map((c) => [c.id, !['rog', 'shd', 'wiz'].includes(c.id)]))
    for (const st of stages) {
      for (const r of st.runs) for (const c of r.classes) atCap[c] = true
      for (const c of st.reinc?.classes ?? []) atCap[c] = false
    }
    expect(Object.entries(atCap).filter(([, v]) => !v)).toEqual([])
    // Two classes a trio beside the Wizard, all as the last race.
    expect(last.runs.length).toBeGreaterThan(1)
    expect(last.runs.every((r) => r.classes[0] === 'wiz' && r.race === stages.at(-2)!.reinc!.race)).toBe(true)
  })

  it('says when the race costs more than the classes', () => {
    const [stage] = makePlan(input({ times: { 'class:wiz': 1, 'race:Erudite': 3 } }))
    expect(stage.runs[0]).toMatchObject({ race: 'Erudite', penalty: 30, classPenalty: 10 })
  })

  it('levels the races at 50 too, a reincarnation waiting for its race to reach the cap (the player, 2026-12-14)', () => {
    // Rogue, Shadow Knight, Wizard and Erudite done, every class at the cap; of the races, Iksar alone is.
    const times = { 'class:rog': 3, 'class:shd': 3, 'class:wiz': 3, 'race:Erudite': 3 }
    const priority = want(['race:Erudite', 3], ['race:Kerran', 3], ['race:Iksar', 3])
    const stages = makePlan(input({ times, priority, capped: {}, race: 'Erudite', raceCapped: false, lastRace: 'Erudite', races: { Iksar: 'capped' } }))
    // Kerran, next in the order, is levelled to the cap first rather than Iksar taken in its place.
    expect(stages[0].runs[0]).toMatchObject({ race: 'Kerran', raceLevels: true, raceFromOne: false })
    expect(stages[0].reinc!.race).toBe('Kerran')
    // Then a trio as Kerran, from level 1.
    expect(stages[1].runs[0]).toMatchObject({ race: 'Kerran', raceLevels: true, raceFromOne: true })
    // While any race is below the cap every levelling trio levels one, and every race ends at the cap.
    const below = new Set(REINC_RACES.map((r) => r.race).filter((r) => r !== 'Iksar'))
    for (const st of stages) {
      for (const r of st.runs) {
        if (below.size) expect(r.raceLevels).toBe(true)
        below.delete(r.race)
      }
      if (st.reinc) below.add(st.reinc.race)
    }
    expect([...below]).toEqual([])
  })

  it('plays a race below the cap that adds no XP penalty before one that does, else the next in the order', () => {
    // Kerran, the next reincarnation's race, is at the cap; Troll (rank 2), Ogre (rank 0) and Erudite (rank 3, done) are not.
    const races = { ...Object.fromEntries(REINC_RACES.map((r) => [r.race, 'capped' as const])), Troll: 'below' as const, Ogre: 'below' as const, Erudite: 'below' as const }
    const base = input({
      times: { 'race:Troll': 2, 'race:Erudite': 3 },
      priority: want(['race:Kerran', 3], ['race:Erudite', 3], ['race:Troll', 3], ['race:Ogre', 3]),
      capped: Object.fromEntries(REINC_CLASSES.map((c) => [c.id, false])),
      race: 'Human',
      raceCapped: true,
      lastRace: '',
      races
    })
    // No anchor: Troll or Erudite would raise the trio's penalty, so Ogre.
    expect(makePlan({ ...base, anchor: '' })[0].runs[0]).toMatchObject({ race: 'Ogre', raceLevels: true })
    // A Wizard at rank 3 in every trio: none adds to it. Troll, next in the order of the races still to be reincarnated (Erudite is done).
    expect(makePlan({ ...base, times: { ...base.times, 'class:wiz': 3 } })[0].runs[0]).toMatchObject({ race: 'Troll', raceLevels: true, penalty: 30 })
  })

  it('never levels a class at level 1 beside one at 50 (the player, 2026-12-16)', () => {
    // The player's own levels: Necromancer, Cleric, Paladin and Druid at 1, six classes and Gnome at 50, Kerran next and at the cap.
    const ones: ClassId[] = ['nec', 'clr', 'pal', 'dru']
    const part: ClassId[] = ['war', 'rng', 'brd', 'bst', 'enc', 'mag']
    const base = input({
      times: { ...allAt(1), 'class:wiz': 3, 'class:rog': 3, 'class:shd': 3, 'race:Gnome': 3, 'race:Kerran': 0 },
      priority: want(['race:Kerran', 3]),
      capped: Object.fromEntries([...ones, ...part].map((c) => [c, false])),
      fromOne: ones,
      race: 'Gnome',
      raceCapped: false,
      lastRace: 'Gnome',
      races: { Kerran: 'capped' },
      mains: ['mnk', 'shd', 'shm'],
      waitingSince: { nec: T, clr: T + 1, pal: T + 2, dru: T + 2, war: T + 3 }
    })
    const stages = makePlan(base)
    // Necromancer waited longest, but Gnome is at 50: two classes at 50 go with it.
    const first = stages[0].runs[0]
    expect(first).toMatchObject({ race: 'Gnome', raceFromOne: false, fromOne: [] })
    expect(first.levels).toHaveLength(2)
    for (const c of first.levels) expect(part).toContain(c)
    // It levels with the race the reincarnation sets to level 1.
    expect(stages[1].runs[0]).toMatchObject({ race: 'Kerran', raceFromOne: true })
    expect(stages[1].runs[0].levels).toContain('nec')
    // In the whole plan every trio's classes are all from 1 or none is, and a race at level 1 never goes with classes at 50.
    for (const r of stages.flatMap((st) => st.runs)) {
      expect([0, r.levels.length]).toContain(r.fromOne.length)
      if (r.raceFromOne && r.levels.length) expect(r.fromOne).toEqual(r.levels)
    }
    // A main class at level 1 decides: the trio levels classes from 1.
    const main = makePlan({ ...base, mains: ['nec'] })[0].runs[0]
    expect(main.levels).toContain('nec')
    expect(main.fromOne).toEqual(main.levels)
    // The anchor at level 1 does too.
    const anchor = makePlan({ ...base, capped: { ...base.capped, wiz: false }, fromOne: [...ones, 'wiz'] })[0].runs[0]
    expect(anchor.levels).toHaveLength(3)
    expect(anchor.fromOne).toEqual(anchor.levels)
    // A race at the cap leaves both open: two classes that fit together come before one alone.
    const free = makePlan(input({ times: base.times, capped: { nec: false, war: false, mag: false, brd: false }, fromOne: ['nec'], race: 'Gnome', raceCapped: true }))[0].runs[0]
    expect(free.fromOne).toEqual([])
    expect(free.levels).toHaveLength(2)
  })

  it('needs nothing when every class and race is at rank 3 and the cap', () => {
    expect(makePlan(input({ times: allAt(3), capped: {}, raceCapped: true }))).toEqual([])
  })
})

describe('a trio’s notes', () => {
  it('names its stances and its mana stats, and warns of WIS and INT mixed', () => {
    expect(trioNotes(['rog', 'shd', 'wiz'])).toEqual({ evasive: ['rog'], defensive: ['shd'], wis: [], int: ['shd', 'wiz'], mixed: false })
    expect(trioNotes(['mnk', 'shm', 'nec']).mixed).toBe(true)
    expect(trioNotes(['war', 'mnk', 'ber'])).toEqual({ evasive: ['mnk'], defensive: ['war'], wis: [], int: [], mixed: false })
  })
})

describe('what is kept', () => {
  it('takes a priority list of lines and ranks from 1 to 3', () => {
    expect(
      sanitizePriority([
        { key: 'class:rog', rank: 3 },
        { key: 'race:Erudite', rank: 1 }
      ])
    ).toEqual(want(['class:rog', 3], ['race:Erudite', 1]))
    expect(sanitizePriority([{ key: 'class:rog', rank: 4 }])).toBeNull()
    expect(sanitizePriority([{ key: 'class:rog', rank: 0 }])).toBeNull()
    expect(sanitizePriority([{ key: 'race:Race 18', rank: 1 }])).toBeNull()
    expect(sanitizePriority('nope')).toBeNull()
  })

  it('keeps what it can use of a file', () => {
    const got = sanitizeReincCharacter({
      hand: { 'class:rog': { rank: 2, at: T }, 'class:nope': { rank: 1, at: T }, 'race:Troll': { rank: 4, at: T } },
      priority: [
        { key: 'class:mnk', rank: 2 },
        { key: 'class:nope', rank: 1 }
      ],
      levels: { mnk: { capped: true, at: T, by: 'hand' }, nope: { capped: true, at: T, by: 'hand' }, war: { capped: 'yes', at: T, by: 'who' } },
      races: { Ogre: { capped: true, at: T }, 'Race 18': { capped: true, at: T }, Gnome: { capped: 1, at: T } },
      anchor: 'wiz',
      mains: ['mnk', 'nope', 'shd', 'mnk'],
      done: [{ at: T, classes: ['rog', 'shd', 'wiz'], race: 'Dark Elf' }, { at: 'then' }]
    })
    expect(got).toEqual({
      hand: { 'class:rog': { rank: 2, at: T } },
      priority: want(['class:mnk', 2]),
      levels: { mnk: { capped: true, at: T, by: 'hand' } },
      races: { Ogre: { capped: true, at: T } },
      anchor: 'wiz',
      mains: ['mnk', 'shd'],
      done: [{ at: T, classes: ['rog', 'shd', 'wiz'], race: 'Dark Elf', by: 'hand' }]
    })
    expect(sanitizeReincCharacter(null)).toEqual({ hand: {}, priority: [], levels: {}, races: {}, anchor: '', mains: [], done: [] })
  })

  it('turns the trios an older file planned into a priority list', () => {
    const trio = (classes: string[], race: string) => ({ id: 'p', classes, race, since: T })
    const got = sanitizeReincCharacter({ plans: [trio(['mnk', 'dru', 'nec'], 'Ogre'), trio(['mnk', 'dru', 'nec'], 'Ogre'), trio(['rng', 'shm', 'ber'], '')] })
    expect(got.priority).toEqual(want(['class:mnk', 2], ['class:dru', 2], ['class:nec', 2], ['race:Ogre', 2], ['class:rng', 1], ['class:shm', 1], ['class:ber', 1]))
  })
})

describe('tokens', () => {
  it('are counted wherever the inventory export lists them', () => {
    const item = (name: string, count = 1) => ({ location: 'General 4-Slot1', name, id: 181107, count, augs: [] })
    expect(
      tokenCount({ bags: [item('Token of Reincarnation'), item('Token of Reincarnation', 2), item('Bread')], bank: [], sharedBank: [], depot: [], keyRing: [] } as never)
    ).toBe(3)
  })
})
