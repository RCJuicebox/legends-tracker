import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, promises as fs } from 'node:fs'
import { join } from 'node:path'
import { Engine, type EngineEnv, type EngineFeature, type EngineStore } from '../../src/main/engine'
import { scanMoteHistory } from '../../src/main/moteHistory'
import { defaultSettings } from '../../src/main/storeCore'
import { log } from '../../src/main/log'
import type { BoardTimer } from '../../src/core/timers'
import type { MoteSession, MoteState } from '../../src/core/motes'
import type { FeedItem, MoteStock } from '../../src/shared/types'
import { respawnTrigger } from '../../src/core/respawns'
import type { Trigger } from '../../src/shared/triggers'
import { tempDir } from '../tempDir'
import { sleep, waitFor } from '../helpers'

const LOOT = (stamp: string, n = 4, rank = 'Major') => `[${stamp}] You looted ${n} Mote of ${rank} Potential from Reward Chest and stored it in your currency.\r\n`

function cell<T>(value: T) {
  return {
    value,
    get(): T {
      return this.value
    },
    set(v: T) {
      this.value = v
    }
  }
}

let dir: string
let game: string
let logs: string
let engines: Engine[] = []

beforeEach(async () => {
  dir = tempDir('lt-engine-')
  game = join(dir, 'game')
  logs = join(game, 'Logs')
  await fs.mkdir(logs, { recursive: true })
  engines = []
})

afterEach(async () => {
  for (const e of engines) e.shutdown()
  // Let tailers close their handles before the folder goes.
  await sleep(50)
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

function makeEngine(o: { logFile: string; motes?: MoteState; stock?: MoteStock }) {
  const feed: FeedItem[] = []
  const store = {
    settings: cell({ ...defaultSettings(), installDir: game, logFile: o.logFile }),
    triggers: cell([]),
    rules: cell({}),
    casts: cell({}),
    motes: cell<MoteState>(o.motes ?? { active: null, sessions: [], daily: {} }),
    stock: cell<MoteStock>(o.stock ?? { counts: {}, item: { name: '', lvl: 0, xp: 0, to: 1 }, autoAdd: true }),
    respawns: cell({}),
    buffs: cell({ people: {}, wanted: {}, active: {} }),
    motesFresh: false,
    characterOf: () => ({ level: 50, classLevels: {}, focusSources: [] })
  } satisfies EngineStore
  const env: EngineEnv = {
    moteWorkerPath: '',
    isGameRunning: async () => false,
    findInstall: async () => '',
    soundDirs: () => [],
    dataDir: dir,
    // In-process in place of the worker thread: the same scan, without a built worker script.
    scanMotes: (job, progress) => ({ done: scanMoteHistory(job, progress), stop: () => {} }),
    // The log looked at every 10 ms, not every second as with the game closed (LT-642).
    pollMs: 10
  }
  const noop = () => {}
  let combatPushes = 0
  const engine = new Engine(
    store,
    { synthesize: async () => Buffer.alloc(0) },
    {
      timers: noop,
      alert: noop,
      audio: noop,
      status: noop,
      feed: (i) => feed.push(i),
      archive: noop,
      motes: noop,
      moteScan: noop,
      stock: noop,
      combat: () => void combatPushes++,
      loot: noop,
      respawns: noop,
      pet: noop,
      push: noop
    },
    env
  )
  engines.push(engine)
  return { engine, store, feed, combatPushes: () => combatPushes }
}

/** Until the engine's tailer has looked at the log once: a line written after it is read as new. */
function tailing(engine: Engine): Promise<void> {
  const tailer = () => (engine as unknown as { follower: { tail?: { tailer: { stats: { polls: number } } } } }).follower.tail?.tailer
  return waitFor(() => (tailer()?.stats.polls ?? 0) > 0)
}

function timer(key: string): BoardTimer {
  const now = Date.now()
  return {
    key,
    id: key,
    label: 'Envenomed Bolt',
    target: 'a ratman',
    source: 'spell',
    color: '#fff',
    overlay: 'targets',
    startedAt: now,
    endsAt: now + 60_000,
    exact: false,
    warnSec: 12,
    onWarn: [],
    onExpire: [],
    warned: false,
    graceMs: 0
  } as BoardTimer
}

describe('Engine', () => {
  it('two quick starts attach one tailer, so a loot line counts once', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '[Thu Sep 24 16:00:00 2026] You have entered The Plane of Fear 4 (Refined).\r\n')
    const { engine, feed } = makeEngine({ logFile })
    await Promise.all([engine.startWatching(), engine.startWatching()])
    await tailing(engine)
    await fs.appendFile(logFile, LOOT('Thu Sep 24 16:23:16 2026'))
    await waitFor(() => engine.motes.state.daily['2026-09-24']?.major !== undefined)
    // A second tailer would count it again on its next poll: five polls on.
    await sleep(50)
    expect(engine.motes.state.daily['2026-09-24']).toEqual({ major: 4 })
    expect(feed.filter((f) => f.text.startsWith('Watching')).length).toBe(1)
  })

  it('a part that throws on a line loses it to itself only, and the log row says so (LT-340)', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '')
    const warn = vi.spyOn(log, 'warn')
    const { engine } = makeEngine({ logFile })
    const seen: string[] = []
    // A part that throws ahead of the last: the one after it still sees every line.
    const features = (engine as unknown as { features: EngineFeature[] }).features
    features.unshift({
      id: 'broken',
      line: () => {
        throw new Error('broken part')
      }
    })
    engine.use({ id: 'after', line: (l) => void seen.push(l.text) })
    await engine.startWatching()
    await tailing(engine)
    await fs.appendFile(logFile, LOOT('Thu Sep 24 16:23:16 2026') + '[Thu Sep 24 16:23:17 2026] One more line.\r\n')
    await waitFor(() => seen.includes('One more line.'))
    expect(engine.motes.state.daily['2026-09-24']).toEqual({ major: 4 })
    expect(engine.status.logError).toMatch(/broken part failed on a line: broken part/)
    expect(engine.failures).toBeGreaterThanOrEqual(2)
    // Said in main.log once, not once a line.
    expect(warn.mock.calls.filter((c) => String(c[0]).startsWith('The broken part')).length).toBe(1)
  })

  it('counts the lines no part took by shape, and leaves out what a part read and chat (FEAT-025)', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '')
    const { engine } = makeEngine({ logFile })
    await engine.startWatching()
    await tailing(engine)
    await fs.appendFile(
      logFile,
      LOOT('Thu Sep 24 16:23:16 2026') +
        "[Thu Sep 24 16:23:17 2026] Dorran says, 'ready'\r\n" +
        '[Thu Sep 24 16:23:18 2026] Your target is too far away, get closer!\r\n' +
        '[Thu Sep 24 16:23:19 2026] Your target is too far away, get closer!\r\n'
    )
    await waitFor(() => engine.unread.total >= 2, 10_000)
    // The mote loot is read; the talk is chat.
    expect(engine.unread.top(5)).toEqual([{ shape: 'Your target is too far away, get closer!', n: 2, example: 'Your target is too far away, get closer!' }])
    // Its wait is up to ten seconds; the test's own limit must be longer, or a busy full run times it out.
  }, 15_000)

  it('says skill-ups, AA points and your death in the feed, follows a merge in the planner, and starts a timer a feature asks for (LT-726, LT-727, LT-740)', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '')
    const { engine, feed } = makeEngine({ logFile, stock: { counts: {}, item: { name: 'Cloak of Flames +5', lvl: 5, xp: 0, to: 6 }, autoAdd: true } })
    await engine.startWatching()
    await tailing(engine)
    const d = new Date()
    const at = (offset: number) => {
      const t = new Date(d.getTime() + offset * 1000)
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const p = (n: number) => String(n).padStart(2, '0')
      return `[${days[t.getDay()]} ${months[t.getMonth()]} ${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())} ${t.getFullYear()}]`
    }
    await fs.appendFile(
      logFile,
      [
        `${at(0)} You have become better at Kick! (113)`,
        `${at(0)} You have gained an ability point!  You now have 12 ability points.`,
        `${at(1)} You have successfully merged two items together to create a new item: Cloak of Flames +7`,
        `${at(2)} A fetid fiend hits YOU for 500 points of damage.`,
        `${at(3)} You have been slain by a fetid fiend!`,
        ''
      ].join('\r\n')
    )
    await waitFor(() => feed.some((f) => f.text.startsWith('You died')), 10_000)
    expect(feed.map((f) => f.text)).toEqual(expect.arrayContaining(['Kick 113', 'AA point: 12 unspent', 'Merge planner: Cloak of Flames +7 is +7 by your log.']))
    expect(engine.stock.view().item.lvl).toBe(7)
    engine.startTimer({ key: 'hunter:gynok', label: 'Gynok Moltor', seconds: 60, overlay: 'respawns', color: '#fff', warnSec: 0, warnSpeech: '', endSpeech: 'up', at: Date.now() })
    expect(engine.board.get('hunter:gynok')?.label).toBe('Gynok Moltor')
  })

  it('logs the size of the meter push while fighting (README, Measuring)', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '')
    const info = vi.spyOn(log, 'info')
    const { engine, combatPushes } = makeEngine({ logFile })
    await engine.startWatching()
    await tailing(engine)
    const d = new Date()
    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const two = (n: number) => String(n).padStart(2, '0')
    const now = `${DAYS[d.getDay()]} ${MONTHS[d.getMonth()]} ${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())} ${d.getFullYear()}`
    await fs.appendFile(
      logFile,
      `[${now}] You punch a fetid fiend for 100 points of damage.
`
    )
    await waitFor(() => engine.meter.fighting)
    // The engine's own clock starts in init(), which these tests leave out: its lap, by hand. The first
    // push goes at once; the next only half a second after it, so that lap is told it is later.
    const lap = (later = 0) => {
      const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + later)
      ;(engine as unknown as { tick(): void }).tick()
      now.mockRestore()
    }
    lap()
    expect(info.mock.calls.some((c) => String(c[0]).startsWith('Meter push:'))).toBe(true)
    // With the live fight's own size, and who is in it (LT-557).
    expect(info.mock.calls.find((c) => String(c[0]).startsWith('Meter push:'))![0]).toMatch(/the live fight \d+ KB with \d+ in it/)
    // Once in five minutes, not every push.
    const pushLines = () => info.mock.calls.filter((c) => String(c[0]).startsWith('Meter push:')).length
    const logged = pushLines()
    const pushes = combatPushes()
    await fs.appendFile(
      logFile,
      `[${now}] You punch a fetid fiend for 50 points of damage.
`
    )
    await waitFor(() => Object.values(engine.meter.liveFight?.entities ?? {}).reduce((n, e) => n + e.out.total, 0) >= 150)
    lap(600)
    expect(combatPushes()).toBe(pushes + 1)
    expect(pushLines()).toBe(logged)
    expect(engine.meter.fighting).toBe(true)
    info.mockRestore()
  })

  it('a stop during a start wins', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '')
    const { engine } = makeEngine({ logFile })
    const started = engine.startWatching()
    engine.stopWatching()
    await started
    expect(engine.status.watching).toBe(false)
  })

  it('says what pasted lines did: the lines read, and the timers and triggers that started (LT-679)', async () => {
    // The spell file in the game folder, so the timers run.
    for (const f of ['spells_us.txt', 'spells_us_str.txt']) await fs.copyFile(join(__dirname, '..', 'fixtures', f), join(game, f))
    const { engine } = makeEngine({ logFile: join(logs, 'eqlog_Kelwyn_neriak.txt') })
    await engine.loadSpells()
    expect(engine.simulate('not a log line')).toEqual({ lines: 0, timers: 0, triggers: 0 })
    expect(engine.simulate('[Thu Sep 24 16:00:00 2026] Kelwyn hits a gnoll for 20 points of damage.')).toEqual({ lines: 1, timers: 0, triggers: 0 })
    expect(engine.simulate('[Tue Sep 01 12:15:08 2026] You begin casting Envenomed Bolt X.\n[Tue Sep 01 12:15:09 2026] Bazzt Zzzt has been poisoned.')).toEqual({
      lines: 2,
      timers: 1,
      triggers: 0
    })
  })

  it('pasted test lines leave mote history and stock alone', () => {
    const { engine, store } = makeEngine({ logFile: join(logs, 'eqlog_Kelwyn_neriak.txt') })
    const before = JSON.stringify(engine.motes.state)
    const stock = JSON.stringify(store.stock.get())
    engine.simulate(
      '[Thu Sep 24 16:00:00 2026] You have entered The Plane of Fear 4 (Refined).\n' +
        LOOT('Thu Sep 24 16:23:16 2026') +
        '[Thu Sep 24 16:24:00 2026] You have completed the Dungeon Crawl!'
    )
    expect(JSON.stringify(engine.motes.state)).toBe(before)
    expect(JSON.stringify(store.stock.get())).toBe(stock)
  })

  it('clears the timers when the log switches to another character, not when the same log restarts', async () => {
    const a = join(logs, 'eqlog_Kelwyn_neriak.txt')
    const b = join(logs, 'eqlog_Aldric_neriak.txt')
    await fs.writeFile(a, '')
    await fs.writeFile(b, '')
    const { engine, store } = makeEngine({ logFile: a })
    await engine.startWatching()
    engine.board.upsert(timer('dot'))
    await engine.startWatching()
    expect(engine.board.list().length).toBe(1)
    store.settings.set({ ...store.settings.get(), logFile: b })
    await engine.startWatching()
    expect(engine.board.list().length).toBe(0)
  })

  it('clears every bar but buffs and recasts when you say "Reset Timers"', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '')
    const { engine, feed } = makeEngine({ logFile })
    await engine.startWatching()
    await tailing(engine)
    engine.board.upsert({ ...timer('malo'), category: 'debuff' })
    engine.board.upsert({ ...timer('trigger:respawn|x'), source: 'trigger' })
    engine.board.upsert({ ...timer('buff:Spirit of Wolf'), category: 'buff' })
    engine.board.upsert({ ...timer('cooldown:Malo'), category: 'debuff' })
    // Someone else saying it, and the custom timer's singular "Reset Timer", clear nothing.
    await fs.appendFile(logFile, "[Thu Sep 24 16:00:00 2026] Aldric says, 'Reset Timers'\r\n[Thu Sep 24 16:00:01 2026] You say, 'Reset Timer'\r\n")
    await fs.appendFile(logFile, "[Thu Sep 24 16:00:02 2026] You tell your party, 'reset timers!'\r\n")
    await waitFor(() => feed.some((f) => f.text.startsWith('Reset Timers')))
    expect(
      engine.board
        .list()
        .map((t) => t.key)
        .sort()
    ).toEqual(['buff:Spirit of Wolf', 'cooldown:Malo'])
    expect(feed.filter((f) => f.text.startsWith('Reset Timers')).map((f) => f.text)).toEqual(['Reset Timers: 2 timers cleared'])
  })

  it('reports a vanished log instead of carrying on as if watching', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '')
    const { engine, feed } = makeEngine({ logFile })
    await engine.startWatching()
    await tailing(engine)
    await fs.rm(logFile)
    await waitFor(() => !engine.status.watching)
    expect(feed.some((f) => f.kind === 'warn' && f.text.includes('is gone'))).toBe(true)
    await fs.writeFile(logFile, '')
    await waitFor(() => engine.status.watching)
  })

  it('refuses to archive or compress anything but a character log', async () => {
    const notes = join(dir, 'notes.txt')
    await fs.writeFile(notes, 'keep me')
    const { engine } = makeEngine({ logFile: join(logs, 'eqlog_Kelwyn_neriak.txt') })
    for (const r of [await engine.archives.archiveNow(notes), await engine.archives.archiveNow(join(dir, 'eqlog_Kelwyn_neriak.txt')), await engine.archives.compressLoose(notes)]) {
      expect(r.status).toBe('failed')
    }
    // A character log, but not a loose one in the archive folder.
    expect((await engine.archives.compressLoose(join(logs, 'eqlog_Kelwyn_neriak.txt'))).status).toBe('failed')
    expect(await fs.readFile(notes, 'utf8')).toBe('keep me')
  })

  it('catches up from where it stopped, including more loot in the same second', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, '[Thu Sep 24 16:00:00 2026] You have entered Neriak.\r\n')
    const first = makeEngine({ logFile })
    await first.engine.startWatching()
    await tailing(first.engine)
    await fs.appendFile(logFile, LOOT('Thu Sep 24 16:23:16 2026', 4) + LOOT('Thu Sep 24 16:23:16 2026', 2))
    await waitFor(() => first.engine.motes.state.daily['2026-09-24']?.major === 6)
    first.engine.shutdown()
    expect(existsSync(join(dir, 'catchup.json'))).toBe(true)

    // Logged while the app was closed: a third chest line in that same second, and one later.
    await fs.appendFile(logFile, LOOT('Thu Sep 24 16:23:16 2026', 3) + LOOT('Thu Sep 24 16:30:00 2026', 1, 'Greater'))
    const saved = JSON.parse(JSON.stringify(first.engine.motes.state)) as MoteState
    const second = makeEngine({ logFile, motes: saved, stock: first.store.stock.get() })
    await second.engine.catchUpMotes()
    expect(second.engine.motes.state.daily['2026-09-24']).toEqual({ major: 9, greater: 1 })
    expect(second.store.stock.get().counts).toEqual({ major: 9, greater: 1 })
  })

  it('catching up without a saved offset reads only what is newer than the last line seen', async () => {
    const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
    await fs.writeFile(logFile, LOOT('Thu Sep 24 16:00:00 2026', 4) + LOOT('Thu Sep 24 16:10:00 2026', 1, 'Greater'))
    const seen = new Date(2026, 8, 24, 16, 0, 0).getTime()
    const { engine } = makeEngine({ logFile, motes: { active: null, sessions: [], daily: { '2026-09-24': { major: 4 } }, seenUntil: seen } })
    await engine.catchUpMotes()
    expect(engine.motes.state.daily['2026-09-24']).toEqual({ major: 4, greater: 1 })
  })

  it('rebuilds history from every character log and archive, keeping what only the kept history has, the same every time', async () => {
    await fs.writeFile(
      join(logs, 'eqlog_Alpha_srv.txt'),
      [
        '[Thu Sep 24 10:00:00 2026] You have entered The Plane of Fear 4 (Refined).',
        LOOT('Thu Sep 24 10:05:00 2026', 1).trimEnd(),
        '[Thu Sep 24 10:10:00 2026] You have completed the Dungeon Crawl!',
        ''
      ].join('\r\n')
    )
    await fs.writeFile(
      join(logs, 'eqlog_Beta_srv.txt'),
      [
        "[Thu Sep 24 11:00:00 2026] You have entered Nagafen's Lair 3 (Refined).",
        LOOT('Thu Sep 24 11:05:00 2026', 1).trimEnd(),
        '[Thu Sep 24 11:10:00 2026] You have completed the Dungeon Crawl!'
      ].join('\r\n')
    )
    await fs.mkdir(join(logs, 'archive'))
    await fs.writeFile(join(logs, 'archive', 'eqlog_Beta_srv_2026-09-02_to_2026-09-02.txt'), LOOT('Wed Sep  2 09:00:00 2026', 2, 'Minor'))

    const old: MoteSession = {
      id: 'crawl-1',
      kind: 'crawl',
      name: 'Old Zone 3 (Refined)',
      startedAt: new Date(2026, 8, 1, 9).getTime(),
      endedAt: new Date(2026, 8, 1, 10).getTime(),
      outcome: 'completed',
      motes: { minor: 3 },
      outsideSince: null,
      outsideMs: 0
    }
    const manual: MoteSession = {
      ...old,
      id: 'manual-1',
      kind: 'manual',
      name: 'Manual session',
      startedAt: new Date(2026, 8, 24, 10, 1).getTime(),
      endedAt: new Date(2026, 8, 24, 10, 2).getTime(),
      outcome: 'stopped'
    }
    const current: MoteState = {
      active: null,
      sessions: [old, manual],
      daily: { '2026-09-01': { minor: 3 }, '2026-09-24': { major: 99 } },
      seenUntil: new Date(2026, 8, 24, 11, 10).getTime()
    }
    const { engine } = makeEngine({ logFile: join(logs, 'eqlog_Alpha_srv.txt'), motes: current })
    await engine.rebuildMoteHistory()
    const once = JSON.stringify(engine.motes.state)
    await engine.rebuildMoteHistory()
    expect(JSON.stringify(engine.motes.state)).toBe(once)

    const s = engine.motes.state
    expect(s.sessions.map((x) => x.name).sort()).toEqual(['Manual session', "Nagafen's Lair 3 (Refined)", 'Old Zone 3 (Refined)', 'The Plane of Fear 4 (Refined)'])
    expect(s.sessions.filter((x) => x.kind === 'crawl').length).toBe(3)
    expect(s.daily).toEqual({ '2026-09-01': { minor: 3 }, '2026-09-02': { minor: 2 }, '2026-09-24': { major: 2 } })
    expect(engine.moteScan).toBe('')
  })

  it('a rescan while watching counts what the tailer already gave once, and carries on live', async () => {
    const logFile = join(logs, 'eqlog_Alpha_srv.txt')
    await fs.writeFile(logFile, '[Thu Sep 24 09:00:00 2026] You have entered Neriak.\r\n')
    const { engine } = makeEngine({ logFile })
    await engine.startWatching()
    await tailing(engine)
    await fs.appendFile(logFile, LOOT('Thu Sep 24 10:05:00 2026', 1))
    await waitFor(() => engine.motes.state.daily['2026-09-24']?.major === 1)
    await engine.rebuildMoteHistory()
    expect(engine.motes.state.daily['2026-09-24']).toEqual({ major: 1 })
    await fs.appendFile(logFile, LOOT('Thu Sep 24 10:05:00 2026', 2))
    await waitFor(() => engine.motes.state.daily['2026-09-24']?.major !== 1)
    // A few polls on, nothing counted twice.
    await sleep(50)
    expect(engine.motes.state.daily['2026-09-24']).toEqual({ major: 3 })
  })

  it('says so when a rescan is asked for while one runs', async () => {
    await fs.writeFile(join(logs, 'eqlog_Alpha_srv.txt'), LOOT('Thu Sep 24 10:05:00 2026', 1))
    const { engine, feed } = makeEngine({ logFile: join(logs, 'eqlog_Alpha_srv.txt') })
    const first = engine.rebuildMoteHistory()
    await engine.rebuildMoteHistory()
    await first
    expect(feed.some((f) => f.text === 'Already reading your logs.')).toBe(true)
  })

  // FEAT-044: the Damage Meter, Loot and Respawns as modules, sharing one reading of the fights.
  describe('with the Damage Meter, Loot or Respawns switched off', () => {
    const stamp = (offset: number) => {
      const t = new Date(Date.now() + offset * 1000)
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const p = (n: number) => String(n).padStart(2, '0')
      return `[${days[t.getDay()]} ${months[t.getMonth()]} ${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())} ${t.getFullYear()}]`
    }
    const RATMAN = respawnTrigger({ name: 'a ratman', seconds: 600, overlay: 'respawns', warnSec: 0, announce: false })

    async function play(modules: Record<string, boolean>, lines: string[]) {
      const logFile = join(logs, 'eqlog_Kelwyn_neriak.txt')
      await fs.writeFile(logFile, '')
      const made = makeEngine({ logFile, stock: { counts: {}, item: { name: 'Indicolite Bracer +4', lvl: 4, xp: 0, to: 5 }, autoAdd: true } })
      made.store.settings.set({ ...made.store.settings.get(), modules })
      ;(made.store.triggers as { set(v: Trigger[]): void }).set([RATMAN])
      made.engine.reconfigure()
      await made.engine.startWatching()
      await tailing(made.engine)
      await fs.appendFile(logFile, lines.map((l, i) => `${stamp(i)} ${l}`).join('\r\n') + '\r\n')
      await waitFor(() => made.engine.meter.fights.length > 0 && !made.engine.meter.fights[0].open, 10_000)
      return made
    }
    const FIGHT = ['You punch a ratman for 48 points of damage.', 'You have slain a ratman!']
    const LOOT = ["--You have looted a Rat Ear from a ratman's corpse.--", 'You looted an Indicolite Bracer +4 from Reward Chest to create an Indicolite Bracer +6']

    it('still reads the fights, and the meter says nothing on the feed', async () => {
      const { engine, feed } = await play({ meter: false }, [...FIGHT, 'You have been slain by a ratman!'])
      expect(engine.meter.fights.map((f) => f.name.toLowerCase())).toContain('a ratman')
      await sleep(300)
      expect(feed.filter((f) => f.kind === 'fight')).toEqual([])
    })

    it('keeps no loot list with Loot off, but a merge looted into an item still reaches the planner', async () => {
      const { engine, feed } = await play({ loot: false }, [...FIGHT, ...LOOT])
      await waitFor(() => engine.stock.view().item.lvl === 6, 10_000)
      expect(engine.loot.snapshot().entries).toEqual([])
      // The merge planner's own line stays (Motes is always on); the loot list's "Looted …" lines do not.
      expect(feed.filter((f) => f.kind === 'loot').map((f) => f.text)).toEqual(['Merge planner: Indicolite Bracer +6 is +6 by your log.'])
    })

    it('keeps the loot list with Loot on', async () => {
      const { engine } = await play({}, [...FIGHT, ...LOOT])
      await waitFor(() => engine.loot.snapshot().entries.length === 2, 10_000)
    })

    it('learns no respawn and starts no respawn timer with Respawns off, and ends those running when it goes off', async () => {
      const off = await play({ respawns: false }, FIGHT)
      expect(Object.keys(off.store.respawns.get())).toEqual([])
      expect(off.engine.board.get('trigger:respawn-a-ratman|a ratman')).toBeUndefined()

      const on = await play({}, FIGHT)
      await waitFor(() => !!on.engine.board.get('trigger:respawn-a-ratman|a ratman'), 10_000)
      on.store.settings.set({ ...on.store.settings.get(), modules: { respawns: false } })
      on.engine.reconfigure()
      expect(on.engine.board.get('trigger:respawn-a-ratman|a ratman')).toBeUndefined()
    })
  })
})
