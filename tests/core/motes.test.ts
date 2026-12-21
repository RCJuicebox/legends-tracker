import { describe, expect, it } from 'vitest'
import {
  applyMarks,
  bestFor,
  farmPlaces,
  fragmentValue,
  haulValue,
  markKey,
  MoteTracker,
  moteValue,
  parseMoteLoot,
  sessionHours,
  sumDays,
  timeOnDay,
  totalMotes,
  type MoteSession
} from '../../src/core/motes'
import { parseLogLine } from '../../src/core/logLine'

function tracker() {
  const t = new MoteTracker({ active: null, sessions: [], daily: {} }, { onChange: () => {} })
  const feed = (text: string) => {
    for (const raw of text.trim().split('\n')) t.handle(parseLogLine(raw.trim())!)
  }
  return { t, feed }
}

describe('parseMoteLoot', () => {
  it('reads single, stacked and unnamed-rank motes', () => {
    expect(parseMoteLoot("You looted a Mote of Major Potential from a turmoil toad's corpse and stored it in your currency")).toEqual({
      rank: 'major',
      count: 1,
      source: 'a turmoil toad'
    })
    expect(parseMoteLoot('You looted 4 Mote of Major Potential from Reward Chest and stored it in your currency')).toEqual({
      rank: 'major',
      count: 4,
      source: 'Reward Chest'
    })
    expect(parseMoteLoot("You looted a Mote of Potential from a scareling's corpse and stored it in your currency")?.rank).toBe('potential')
    expect(parseMoteLoot("You looted a Puma Skin from a snow leopard's corpse and stored it in your tradeskill depot")).toBeNull()
  })

  it('reads Fragments of Potential as fragments, from chests and raid bosses (2026-11-12)', () => {
    expect(parseMoteLoot('You looted 4 Fragment of Major Potential from Reward Chest and stored it in your currency')).toEqual({
      rank: 'major',
      count: 4,
      source: 'Reward Chest',
      fragment: true
    })
    expect(parseMoteLoot("--You have looted a Fragment of Superior Potential from Lady Vox's corpse.--")).toEqual({
      rank: 'superior',
      count: 1,
      source: 'Lady Vox',
      fragment: true
    })
    expect(parseMoteLoot("--You have looted a Fragment of Potential from Lord Nagafen's corpse.--")?.rank).toBe('potential')
    expect(parseMoteLoot('--You have looted 4 Fragment of Minor Potential from Reward Chest.--')).toMatchObject({ rank: 'minor', count: 4, fragment: true })
    // There is no Fragment of Infinite Potential, nor any bone fragment.
    expect(parseMoteLoot('You looted a Fragment of Infinite Potential from Reward Chest and stored it in your currency')).toBeNull()
    expect(parseMoteLoot("You looted an Unicorn Horn Fragments from Equestrielle the Corrupted's corpse and sold it for 4 platinum.")).toBeNull()
  })

  it("keeps a run's fragments apart from its motes, and counts them by day on their own", () => {
    const { t, feed } = tracker()
    feed(`
      [Thu Nov 12 20:00:00 2026] You have entered The Plane of Fear 4 (Refined).
      [Thu Nov 12 20:10:00 2026] You looted a Mote of Major Potential from a boogeyman's corpse and stored it in your currency
      [Thu Nov 12 20:20:00 2026] You have completed the Dungeon Crawl and earned reward loot!
      [Thu Nov 12 20:20:00 2026] You looted 3 Fragment of Major Potential from Reward Chest and stored it in your currency
    `)
    const [run] = t.state.sessions
    expect(run.motes).toEqual({ major: 1 })
    expect(run.fragments).toEqual({ major: 3 })
    expect(Object.values(t.state.daily)).toEqual([{ major: 1 }])
    expect(Object.values(t.state.dailyFragments!)).toEqual([{ major: 3 }])
  })

  it('values fragments at what they give a spell, twice the mote of their rank', () => {
    expect(fragmentValue({ infinitesimal: 1, potential: 2, superior: 1 })).toBe(2 + 32 + 128)
    expect(haulValue({ major: 1 }, { major: 3 })).toBe(16 + 96)
    expect(haulValue({ major: 1 })).toBe(moteValue({ major: 1 }))
    expect(sumDays({ a: { minor: 1 }, b: { minor: 2, grand: 1 } })).toEqual({ minor: 3, grand: 1 })
    expect(sumDays(undefined)).toEqual({})
  })

  it('keeps a normal instance that dropped only fragments', () => {
    const { t, feed } = tracker()
    feed(`
      [Thu Nov 12 20:00:00 2026] You have entered Nagafen's Lair - Group 4 (Refined).
      [Thu Nov 12 20:10:00 2026] --You have looted a Fragment of Potential from Lord Nagafen's corpse.--
      [Thu Nov 12 20:15:00 2026] You have entered Lavastorm Mountains.
    `)
    t.tick(Date.UTC(2027, 0, 1))
    expect(t.state.sessions.map((s) => s.fragments)).toEqual([{ potential: 1 }])
  })
})

// Kelwyn's crawl of 2026-09-24, from the real log (lines trimmed to the ones that matter).
const TODAY = `
[Thu Sep 24 11:06:14 2026] You have entered The Plane of Fear.
[Thu Sep 24 11:06:26 2026] Player Kelwyn creating instance The Plane of Fear 45.
[Thu Sep 24 11:06:56 2026] You have entered The Plane of Fear 4 (Refined).
[Thu Sep 24 11:08:17 2026] You looted a Mote of Major Potential from Amygdalan warrior's corpse and stored it in your currency
[Thu Sep 24 11:09:54 2026] You have entered New Sebilis Expedition.
[Thu Sep 24 11:16:57 2026] You have entered The Feerrott.
[Thu Sep 24 11:20:54 2026] You have entered The Plane of Fear.
[Thu Sep 24 11:21:48 2026] You have entered The Plane of Fear 4 (Refined).
[Thu Sep 24 11:23:16 2026] You have entered The Plane of Fear.
[Thu Sep 24 11:24:18 2026] Player Kelwyn creating instance The Plane of Fear 57.
[Thu Sep 24 11:24:47 2026] You have entered The Plane of Fear 4 (Refined).
[Thu Sep 24 11:42:11 2026] You looted a Mote of Superior Potential from a boogeyman's corpse and stored it in your currency
[Thu Sep 24 11:46:02 2026] You looted a Mote of Major Potential from a shiverback's corpse and stored it in your currency
[Thu Sep 24 11:49:02 2026] You looted a Mote of Major Potential from a spinechiller spider's corpse and stored it in your currency
[Thu Sep 24 12:02:16 2026] You looted a Mote of Major Potential from a turmoil toad's corpse and stored it in your currency
[Thu Sep 24 12:02:27 2026] You looted a Mote of Major Potential from a fetid fiend's corpse and stored it in your currency
[Thu Sep 24 12:05:10 2026] You looted a Mote of Major Potential from phoboplasm's corpse and stored it in your currency
[Thu Sep 24 12:05:13 2026] You looted a Mote of Major Potential from phoboplasm's corpse and stored it in your currency
[Thu Sep 24 12:13:29 2026] You looted a Mote of Major Potential from a turmoil toad's corpse and stored it in your currency
[Thu Sep 24 12:14:06 2026] You have completed the Dungeon Crawl and earned reward loot!
[Thu Sep 24 12:14:06 2026] You looted 4 Mote of Major Potential from Reward Chest and stored it in your currency
`

describe('MoteTracker', () => {
  it("times a base (D0) crawl, whose instance carries the zone's own name (2026-12-01)", () => {
    const { t, feed } = tracker()
    feed(`
      [Tue Dec 01 14:05:13 2026] You have entered The Feerrott.
      [Tue Dec 01 14:09:41 2026] You have entered The Plane of Fear.
      [Tue Dec 01 14:09:47 2026] Kelwyn has been removed from Nagafen's Lair.
      [Tue Dec 01 14:09:52 2026] Player Kelwyn creating instance The Plane of Fear 53.
      [Tue Dec 01 14:10:10 2026] You have entered The Plane of Fear.
      [Tue Dec 01 14:12:00 2026] You looted a Mote of Major Potential from a shiverback's corpse and stored it in your currency
      [Tue Dec 01 14:13:00 2026] You have entered The Feerrott.
      [Tue Dec 01 14:15:27 2026] You have entered The Plane of Fear.
      [Tue Dec 01 14:34:48 2026] You have completed the Dungeon Crawl and earned reward loot!
      [Tue Dec 01 14:34:48 2026] You looted 4 Mote of Major Potential from Reward Chest and stored it in your currency
      [Tue Dec 01 14:35:43 2026] Kelwyn has been removed from The Plane of Fear.
      [Tue Dec 01 14:35:52 2026] You have entered The Plane of Fear.
      [Tue Dec 01 14:36:06 2026] Player Kelwyn creating instance The Plane of Fear 62.
      [Tue Dec 01 14:36:24 2026] You have entered The Plane of Fear.
    `)
    // The open zone at 14:09:41 started nothing; the instance at 14:10:10 did, and stepping out to the
    // Feerrott and back went on with it (2:27 outside).
    const [done] = t.state.sessions
    expect(done).toMatchObject({ kind: 'crawl', outcome: 'completed', name: 'The Plane of Fear', outsideMs: 147_000 })
    expect((done.endedAt! - done.startedAt) / 1000).toBe(24 * 60 + 38)
    expect(done.motes).toEqual({ major: 5 })
    // The open zone after the run (14:35:52) is not a run; the next instance is.
    expect(t.state.active).toMatchObject({ kind: 'instance', name: 'The Plane of Fear', startedAt: new Date(2026, 11, 1, 14, 36, 24).getTime() })
  })

  it('takes the open zone, with no instance made of it, as the open zone', () => {
    const { t, feed } = tracker()
    feed(`
      [Tue Dec 01 14:09:41 2026] You have entered The Plane of Fear.
      [Tue Dec 01 14:09:52 2026] Player Kelwyn creating instance Nagafen's Lair 53.
      [Tue Dec 01 14:10:10 2026] You have entered The Plane of Fear.
    `)
    expect(t.state.active).toBeNull()
  })

  it('does not go back into a base run after the game takes the player off its list', () => {
    const { t, feed } = tracker()
    feed(`
      [Tue Dec 01 14:09:52 2026] Player Kelwyn creating instance The Plane of Fear 53.
      [Tue Dec 01 14:10:10 2026] You have entered The Plane of Fear.
      [Tue Dec 01 14:11:00 2026] You have entered The Feerrott.
      [Tue Dec 01 14:12:00 2026] Kelwyn has been removed from The Plane of Fear.
      [Tue Dec 01 14:13:00 2026] You have entered The Plane of Fear.
    `)
    expect(t.state.active).toMatchObject({ name: 'The Plane of Fear', outsideSince: new Date(2026, 11, 1, 14, 11).getTime() })
  })

  it('times a real crawl: abandons the first instance, completes the second, and counts the chest', () => {
    const { t, feed } = tracker()
    feed(TODAY)
    expect(t.state.active).toBeNull()
    const [done, first] = t.state.sessions as MoteSession[]
    // The first instance: left for the hub, came back, then a fresh instance was created. It never
    // completed, so it stays an instance run, kept because it produced a mote.
    expect(first).toMatchObject({ kind: 'instance', outcome: 'abandoned' })
    expect(first.motes).toEqual({ major: 1 })
    // The real crawl: 11:24:47 → 12:14:06, 7 Major + 1 Superior from mobs, 4 Major from the chest.
    expect(done).toMatchObject({ kind: 'crawl', outcome: 'completed' })
    expect(done.name).toBe('The Plane of Fear 4 (Refined)')
    expect((done.endedAt! - done.startedAt) / 60_000).toBeCloseTo(49.32, 1)
    expect(done.motes).toEqual({ major: 11, superior: 1 })
    expect(totalMotes(done.motes)).toBe(12)
    // Major is worth 16 Infinitesimal, Superior 64.
    expect(moteValue(done.motes)).toBe(11 * 16 + 64)
    // Every mote counts towards the day, crawl or not.
    expect(t.state.daily['2026-09-24']).toEqual({ major: 12, superior: 1 })
  })

  it('keeps a crawl open while you bank and come back to the same instance', () => {
    const { t, feed } = tracker()
    feed(`
      [Thu Sep 24 11:06:56 2026] You have entered The Plane of Fear 4 (Refined).
      [Thu Sep 24 11:09:54 2026] You have entered New Sebilis Expedition.
      [Thu Sep 24 11:21:48 2026] You have entered The Plane of Fear 4 (Refined).`)
    expect(t.state.active?.startedAt).toBe(parseLogLine('[Thu Sep 24 11:06:56 2026] x')!.time)
    expect(t.state.active!.outsideMs).toBe((11 * 60 + 54) * 1000)
  })

  it('ends a run you have been out of for 30 minutes, as of when you left, and drops it if it found nothing', () => {
    const { t, feed } = tracker()
    feed(`
      [Thu Sep 24 11:06:56 2026] You have entered The Plane of Fear 4 (Refined).
      [Thu Sep 24 11:08:17 2026] You looted a Mote of Major Potential from Amygdalan warrior's corpse and stored it in your currency
      [Thu Sep 24 11:09:54 2026] You have entered New Sebilis Expedition.`)
    const left = parseLogLine('[Thu Sep 24 11:09:54 2026] x')!.time
    t.tick(left + 31 * 60_000)
    expect(t.state.sessions[0]).toMatchObject({ kind: 'instance', outcome: 'abandoned', endedAt: left })

    const empty = tracker()
    empty.feed(`
      [Thu Sep 24 13:00:00 2026] You have entered The Plane of Hate 4 (Refined).
      [Thu Sep 24 13:05:00 2026] You have entered The Plane of Hate.`)
    empty.t.tick(parseLogLine('[Thu Sep 24 13:36:00 2026] x')!.time)
    expect(empty.t.state.active).toBeNull()
    expect(empty.t.state.sessions).toEqual([])
  })

  it('remembers how far it has read, so a restart can catch up', () => {
    const { t, feed } = tracker()
    feed('[Thu Sep 24 12:27:52 2026] You have entered The Plane of Hate 4 (Refined).')
    expect(t.state.seenUntil).toBe(parseLogLine('[Thu Sep 24 12:27:52 2026] x')!.time)
  })

  it('leaves paused time out of the per-hour rate, including a pause backdated to when you left', () => {
    const { t, feed } = tracker()
    const at = (s: string) => parseLogLine(`[Thu Sep 24 ${s} 2026] x`)!.time
    feed(`
      [Thu Sep 24 12:27:52 2026] You have entered The Plane of Hate 4 (Refined).
      [Thu Sep 24 12:47:41 2026] You looted a Mote of Major Potential from a forsaken revenant's corpse and stored it in your currency`)
    // Stepped away at 12:50:06; only noticed at 13:33.
    t.pause(at('12:50:06'), at('13:33:00'))
    expect(sessionHours(t.state.active!, at('13:33:00')) * 60).toBeCloseTo(22.23, 1)
    t.resume(at('13:40:00'))
    expect(t.state.active!.pausedMs).toBe(at('13:40:00') - at('12:50:06'))
    // Paused runs are not abandoned for being away.
    feed('[Thu Sep 24 13:41:00 2026] You have entered The Plane of Hate.')
    t.pause(at('13:41:00'), at('13:41:00'))
    t.tick(at('14:30:00'))
    expect(t.state.active).not.toBeNull()
  })

  it('times instance runs and crawls beside a manual session, each loot counted in both', () => {
    const { t, feed } = tracker()
    const start = parseLogLine('[Thu Sep 24 10:00:00 2026] x')!.time
    t.startManual(start)
    feed(`
      [Thu Sep 24 10:10:00 2026] You looted a Mote of Minor Potential from a gnoll's corpse and stored it in your currency
      [Thu Sep 24 10:20:00 2026] You have entered The Plane of Fear 4 (Refined).
      [Thu Sep 24 10:30:00 2026] You looted a Mote of Major Potential from a fetid fiend's corpse and stored it in your currency
      [Thu Sep 24 10:40:00 2026] You have completed the Dungeon Crawl and earned reward loot!
      [Thu Sep 24 10:40:00 2026] You looted 4 Mote of Major Potential from Reward Chest and stored it in your currency`)
    expect(t.state.manual?.kind).toBe('manual')
    expect(t.state.active).toBeNull()
    expect(t.state.sessions[0]).toMatchObject({ kind: 'crawl', outcome: 'completed', name: 'The Plane of Fear 4 (Refined)', motes: { major: 5 } })
    t.stop(start + 3_600_000)
    expect(t.state.manual).toBeNull()
    expect(t.state.sessions[0]).toMatchObject({ kind: 'manual', outcome: 'stopped', motes: { minor: 1, major: 5 } })
    expect(t.state.sessions[1]).toMatchObject({ kind: 'crawl' })
  })

  it('starts a new manual session without ending the instance run, and Stop ends the manual one first', () => {
    const { t, feed } = tracker()
    feed(`[Thu Sep 24 10:00:00 2026] You have entered The Plane of Fear 4 (Refined).`)
    const at = parseLogLine('[Thu Sep 24 10:05:00 2026] x')!.time
    t.startManual(at)
    t.startManual(at + 60_000)
    expect(t.state.active?.name).toBe('The Plane of Fear 4 (Refined)')
    expect(t.state.sessions.map((s) => [s.kind, s.outcome])).toEqual([['manual', 'stopped']])
    t.stop(at + 120_000)
    expect(t.state.manual).toBeNull()
    expect(t.state.active?.name).toBe('The Plane of Fear 4 (Refined)')
    t.stop(at + 180_000)
    expect(t.state.active).toBeNull()
  })

  it('pauses and resumes both runs going, and moves a pause already made', () => {
    const { t, feed } = tracker()
    feed(`[Thu Sep 24 10:00:00 2026] You have entered The Plane of Fear 4 (Refined).`)
    const at = parseLogLine('[Thu Sep 24 10:05:00 2026] x')!.time
    t.startManual(at)
    t.pause(at + 600_000, at + 900_000)
    t.pause(at + 300_000, at + 900_000)
    expect([t.state.manual?.pausedSince, t.state.active?.pausedSince]).toEqual([at + 300_000, at + 300_000])
    t.resume(at + 900_000)
    expect([t.state.manual?.pausedMs, t.state.active?.pausedMs]).toEqual([600_000, 600_000])
  })

  it('moves a manual session kept in the old place out of the instance run', () => {
    const manual: MoteSession = { id: 'm', kind: 'manual', name: 'Manual session', startedAt: 1, endedAt: null, outcome: 'active', motes: {}, outsideSince: null, outsideMs: 0 }
    const t = new MoteTracker({ active: manual, sessions: [], daily: {} }, { onChange: () => {} })
    expect(t.state.active).toBeNull()
    expect(t.state.manual?.id).toBe('m')
  })
})

describe('time outside a run', () => {
  it('is measured on the log clock alone, whatever the computer clock says', () => {
    // A log from the future: mixing in Date.now() would clamp the time outside to nothing.
    const { t, feed } = tracker()
    feed(`
      [Thu Sep 24 11:06:56 2099] You have entered The Plane of Fear 4 (Refined).
      [Thu Sep 24 11:08:17 2099] You looted a Mote of Major Potential from Amygdalan warrior's corpse and stored it in your currency
      [Thu Sep 24 11:09:54 2099] You have entered New Sebilis Expedition.`)
    const left = parseLogLine('[Thu Sep 24 11:09:54 2099] x')!.time
    t.stop(left + 5 * 60_000)
    expect(t.state.sessions[0].outsideMs).toBe(5 * 60_000)
  })

  it('lets the player mark a run a crawl when the game never said so, and keeps the mark over a rescan', () => {
    // Someone else's instance: Innoruuk dies, motes drop, but the completion line is the owner's.
    const { t, feed } = tracker()
    feed(`
      [Fri Sep 25 21:17:28 2026] You have entered The Plane of Hate - Group 4 (Refined).
      [Fri Sep 25 21:30:13 2026] You looted a Mote of Major Potential from Innoruuk, the Prince of Hate's corpse and stored it in your currency
      [Fri Sep 25 21:32:41 2026] You have entered The Oasis of Marr.
      [Fri Sep 25 21:35:25 2026] You have entered The Plane of Hate 4 (Refined).`)
    const run = t.state.sessions[0]
    expect(run).toMatchObject({ name: 'The Plane of Hate - Group 4 (Refined)', kind: 'instance', outcome: 'abandoned' })
    expect(t.setKind(run.id, 'crawl')).toBe(true)
    expect(run).toMatchObject({ kind: 'crawl', outcome: 'completed', byHand: true })
    expect(t.state.marks).toEqual({ [markKey(run)]: 'crawl' })
    // A rescan rebuilds the run from the log with a new id; the mark finds it by name and start.
    const rebuilt = { ...run, id: 'instance-later-9', kind: 'instance' as const, outcome: 'abandoned' as const, byHand: undefined }
    const after = applyMarks({ ...t.state, sessions: [rebuilt] })
    expect(after.sessions[0]).toMatchObject({ id: 'instance-later-9', kind: 'crawl', outcome: 'completed', byHand: true })
    // And back to normal, if it was not one after all.
    expect(t.setKind(run.id, 'instance')).toBe(true)
    expect(run.kind).toBe('instance')
    expect(t.setKind('no-such-run', 'crawl')).toBe(false)
  })
})

describe('a time typed for a pause', () => {
  const day = new Date(2026, 9, 12, 8, 0).getTime()
  const at = (h: number, m: number, s = 0) => new Date(2026, 9, 12, h, m, s).getTime()
  it('reads either clock, as timeOfDay writes it (LT-695)', () => {
    expect(timeOnDay(day, '13:05')).toBe(at(13, 5))
    expect(timeOnDay(day, '1:05:30 PM')).toBe(at(13, 5, 30))
    expect(timeOnDay(day, '12:22:05 AM')).toBe(at(0, 22, 5))
    expect(timeOnDay(day, '12:00 pm')).toBe(at(12, 0))
  })
  it('refuses what is no time', () => {
    for (const bad of ['25:00', '13:05 PM', '9:61', 'noon', '']) expect(timeOnDay(day, bad)).toBeNull()
  })
})

describe('where to farm what you are short of (FEAT-035)', () => {
  const run = (name: string, hours: number, motes: Record<string, number>, ended = true): MoteSession => ({
    id: `${name}${hours}`,
    kind: 'crawl',
    name,
    startedAt: 0,
    endedAt: ended ? hours * 3_600_000 : null,
    outcome: 'completed',
    motes,
    outsideSince: null,
    outsideMs: 0
  })

  it("adds up a place's fragments beside its motes", () => {
    const withFragments = (s: MoteSession, fragments: Record<string, number>): MoteSession => ({ ...s, fragments })
    const [p] = farmPlaces([withFragments(run('Hate', 1, { major: 1 }), { superior: 1 }), withFragments(run('Hate', 1, {}), { superior: 2, minor: 1 })], 0)
    expect(p).toMatchObject({ motes: { major: 1 }, fragments: { superior: 3, minor: 1 } })
  })

  it("puts each place's runs together and ranks those that dropped a rank fastest, two runs or more", () => {
    const sessions = [
      run('The Plane of Hate 4 (Refined)', 1, { superior: 2 }),
      run('The Plane of Hate 4 (Refined)', 2, { superior: 4, major: 1 }),
      run('The Plane of Fear 4 (Refined)', 1, { superior: 9 }),
      run('Befallen 2 (Adaptive)', 1, { superior: 1 }),
      run('Befallen 2 (Adaptive)', 1, { superior: 1 }),
      run('Open now', 1, { superior: 50 }, false)
    ]
    const places = farmPlaces(sessions, 10 * 3_600_000)
    expect(places.map((p) => [p.name, p.runs, p.hours])).toEqual([
      ['The Plane of Hate 4 (Refined)', 2, 3],
      ['The Plane of Fear 4 (Refined)', 1, 1],
      ['Befallen 2 (Adaptive)', 2, 2]
    ])
    expect(bestFor(places, 'superior').map((p) => [p.name, p.perHour])).toEqual([
      ['The Plane of Hate 4 (Refined)', 2],
      ['Befallen 2 (Adaptive)', 1]
    ])
  })

  it("knows when each place's latest run ended", () => {
    const places = farmPlaces([run('Hate', 2, {}), run('Hate', 1, {}), run('Fear', 3, {}), run('Fear', 9, {}, false)], 10 * 3_600_000)
    expect(places.map((p) => [p.name, p.lastAt])).toEqual([
      ['Hate', 2 * 3_600_000],
      ['Fear', 3 * 3_600_000]
    ])
  })
})
