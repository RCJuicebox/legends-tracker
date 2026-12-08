import { clock, num } from '../../core/format'
import { createReadStream } from 'node:fs'
import { zoneEntered, type LogLine } from '../../core/logLine'
import { CombatMeter, durationMs, SAME_NAME_MS, summarize as summarizeFight } from '../../core/combatMeter'
import { LootLedger, parseLootLine } from '../../core/loot'
import { RespawnLog, respawnView, type RespawnFallback, type RespawnView } from '../../core/respawns'
import { deathText, durationSec } from '../../core/combatView'
import { PROOF_MS, TrioProof } from '../../core/trioProof'
import { MIN_FIGHT_SEC } from '../../core/bestDps'
import { skillUp } from '../../core/skillAchievements'
import { MERGED_ITEM } from '../../core/phrases'
import { readLines } from '../../core/logReading'
import { lineStartAfter, offsetBefore } from '../sources/logHistory'
import { lastZoneLine } from '../game'
import { log } from '../log'
import { Backlog, Throttled } from '../../core/throttle'
import type { SpellBook } from '../../core/spells'
import { LandingIndex } from '../../core/spellLandings'
import type { CombatSnapshot, Segment } from '../../shared/types'
import { moduleOn, type ModuleId } from '../../shared/modules'
import type { EngineOutputs, EngineStore, LootView } from './contracts'
import type { EngineFeature } from './feature'
import type { Notifier } from './notifier'
import type { BuffCoordinator } from './buffs'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** How often the size of the meter's push is logged while fighting. */
const MEASURE_MS = 5 * 60_000
/** The most of the log read back for recent fights: a raid's last ten minutes or so, a second or two of reading. */
const SEED_MAX_BYTES = 24 * 2 ** 20

export interface CombatHooks {
  book: () => SpellBook | null
  /** An item merged up, by the log ("… to create a new item: X +7", or looted into it): the merge planner follows (LT-740). */
  merged?: (name: string, at: number) => void
  /** The zone the status line shows, for a line the meter has not placed. */
  zone: () => string
  /** A /loc put a kill at a pinned spawn: its timer starts from the death line. */
  spotKill?: (spawn: string, death: LogLine) => void
  /** Whether the character being played has memorized a spell in its logs: the trio proof's word on casts. */
  memorized?: (spell: string) => boolean
}

/** How many fights the trio proof has judged since the meter last started, by verdict. */
export interface TrioVerdicts {
  confirmed: number
  unproven: number
  contradicted: number
  /** Waiting for PROOF_MS of log after their end. */
  waiting: number
}

/**
 * The damage meter, the loot ledger and the respawn log, which all read the same lines and file what
 * they find under the meter's fights and sessions. Recent fights are read back from the log when
 * watching starts, with live lines held until that is done so everything is seen in order.
 *
 * Each of the three is an optional module (FEAT-044). The fights are read whatever the switches say:
 * Live's session card, Motes › Next and Gear's worn-effect values go by them, and the loot ledger and
 * the respawn log go by the meter's sessions and its idea of who is a mob. Off, the Damage Meter says
 * no fight or death on the feed and keeps no Best DPS; Loot keeps no list; Respawns learns nothing.
 */
export class CombatFeed implements EngineFeature {
  readonly id = 'combat'
  /** SEED_MAX_BYTES, which a test may lower. */
  static seedMaxBytes = SEED_MAX_BYTES
  readonly meter: CombatMeter
  readonly loot: LootLedger
  /** How long mobs take to respawn, from kills and sightings. */
  readonly respawns: RespawnLog
  readonly backlog = new Backlog<LogLine>()
  /** Which classes are being played, proven from your own lines (core/trioProof.ts). */
  readonly trio: TrioProof
  /** Fights of yours long enough for Best DPS, until the log has gone PROOF_MS past their end. */
  private pending: Segment[] = []
  private verdicts = { confirmed: 0, unproven: 0, contradicted: 0 }
  /** What the spawn tables say of a mob's respawn where its record says nothing (LT-736): the Slayer feature sets it. */
  respawnFallback: ((zone: string, name: string) => RespawnFallback | null) | undefined
  private readonly combatOut: Throttled
  private readonly lootOut: Throttled
  private readonly respawnsOut: Throttled

  constructor(
    private readonly store: EngineStore,
    private readonly out: Pick<EngineOutputs, 'combat' | 'loot' | 'respawns' | 'fightOver'>,
    private readonly notifier: Notifier,
    private readonly buffs: BuffCoordinator,
    private readonly hooks: CombatHooks
  ) {
    this.trio = new TrioProof(
      () => this.hooks.book(),
      (spell) => this.hooks.memorized?.(spell) ?? false
    )
    this.combatOut = new Throttled(500, () => {
      const snap = this.meter.snapshot()
      this.out.combat(snap)
      this.measure(snap)
    })
    this.lootOut = new Throttled(500, () => this.out.loot(this.lootView()))
    this.respawnsOut = new Throttled(1000, () => this.out.respawns(this.respawnView()))
    this.loot = new LootLedger({
      onChange: () => this.lootOut.mark(),
      onLoot: (e) => {
        // What was kept or merged is news; what auto-loot sold or stored is not, and history is not.
        if (this.backlog.active || (e.outcome !== 'kept' && e.outcome !== 'merged')) return
        if (e.outcome === 'merged' && e.into) this.hooks.merged?.(e.into, e.at)
        const who = e.looter === 'You' ? 'Looted' : `${e.looter} looted`
        this.notifier.pushFeed('loot', `${who} ${e.count > 1 ? `${e.count} × ` : ''}${e.item} from ${e.source}${e.into ? ` → ${e.into}` : ''}`)
      }
    })
    this.meter = new CombatMeter(this.meterConfig(), {
      onChange: () => this.combatOut.mark(),
      onFightEnd: (f) => {
        // Best DPS and the feed's fight lines are the Damage Meter's: with it off, neither.
        if (!this.on('meter')) return
        // Long enough to be one of your best: judged once the log has gone PROOF_MS past it, history too.
        if (f.mine && durationMs(f) >= MIN_FIGHT_SEC * 1000 && !this.pending.includes(f)) this.pending.push(f)
        // Fights read from history are not news. Said once it is over for good: another of the same
        // name may take it up again for a few seconds (SAME_NAME_MS), and it is said at its real end.
        if (this.backlog.active || !f.mine) return
        setTimeout(() => {
          if (f.open || this.said.has(f)) return
          this.said.add(f)
          const sum = summarizeFight(f)
          this.notifier.pushFeed('fight', `${sum.name} · ${clock(durationSec(f))} · ${num(sum.dps)} DPS (yours ${num(sum.yours / durationSec(f))})`)
        }, SAME_NAME_MS + 250).unref?.()
      },
      onDeath: (fight, killer, at) => {
        if (!this.backlog.active && this.on('meter')) this.notifier.pushFeed('fight', deathText(fight, killer, at))
      }
    })
    this.respawns = new RespawnLog(store.respawns.get(), {
      onChange: () => {
        this.store.respawns.set(this.respawns.records)
        this.respawnsOut.mark()
      },
      kindOf: (name) => this.meter.kindOf(name).kind,
      // A kill read back from history is not news, as a trigger's phrase would not fire on it.
      onSpot: (r, death) => {
        if (!this.backlog.active) this.hooks.spotKill?.(r.name, death)
      }
    })
  }

  /** Whether one of the three modules is at work (src/shared/modules.ts). */
  private on(id: ModuleId): boolean {
    return moduleOn(id, this.store.settings.get().modules)
  }

  /** Fights said in the feed, so one taken up again is said once. */
  private said = new WeakSet<Segment>()
  private measuredAt = 0

  /**
   * Every five minutes of fighting, how big the meter's push is and how many are in the session:
   * the cost of sending the live fight and every summary twice a second (the session goes as a summary;
   * a page showing it fetches it), which grows with a raid (README, Measuring).
   */
  private measure(snap: CombatSnapshot): void {
    const now = Date.now()
    if (!this.meter.fighting || this.backlog.active || now - this.measuredAt < MEASURE_MS || !this.on('meter')) return
    this.measuredAt = now
    const started = performance.now()
    const kb = JSON.stringify(snap).length / 1024
    const entities = Object.keys(this.meter.liveSession?.entities ?? {}).length
    // The open session as a page showing it fetches it every two seconds (LT-366: kept so, but seen).
    const sessionKb = this.meter.liveSession ? JSON.stringify(this.meter.liveSession).length / 1024 : 0
    // The live fight alone, with how many are in it: what each meter host and the main window get whole
    // twice a second, which a raid would grow (LT-557: measure on a raid log before trimming it).
    const live = snap.liveFight
    const liveKb = live ? JSON.stringify(live).length / 1024 : 0
    const inFight = Object.keys(live?.entities ?? {}).length
    log.info(
      `Meter push: ${kb.toFixed(0)} KB, the live fight ${liveKb.toFixed(0)} KB with ${inFight} in it, ${entities} in the session, ${snap.fights.length} fights kept; the session itself ${sessionKb.toFixed(0)} KB a fetch (${Math.round(performance.now() - started)} ms to measure)`
    )
  }

  meterConfig() {
    const c = this.store.settings.get().combat
    return {
      fightGapSec: c.fightGapSec,
      newSessionOnZone: c.newSessionOnZone,
      charmPets: c.charmPets,
      charmLand: (spell: string) => {
        const s = this.hooks.book()?.resolve(spell)?.spell
        return s?.category === 'charm' && s.landOther ? s.landOther : undefined
      },
      landing: (text: string) => this.landings()?.find(text)
    }
  }

  /** The spell book's landing messages, indexed once per book. */
  private landingIndex: { book: SpellBook; index: LandingIndex } | null = null

  private landings(): LandingIndex | null {
    const book = this.hooks.book()
    if (!book) return null
    if (this.landingIndex?.book !== book) this.landingIndex = { book, index: new LandingIndex(book) }
    return this.landingIndex.index
  }

  /** New settings; true when charm pets were switched, which changes whose every past blow was. */
  applySettings(): boolean {
    const charmWas = this.meter.charmPets
    this.meter.configure(this.meterConfig())
    return charmWas !== this.meter.charmPets
  }

  /** A live line: held while history is read, else through the meter and the rest. Whether one of them took it. */
  line(line: LogLine): boolean {
    if (this.backlog.hold(line)) return true
    return this.read(line)
  }

  /**
   * A line through the damage meter, then the loot ledger, which files loot under the meter's
   * session, and the respawn log, which goes by the meter's idea of who is a mob. Experience, skill-ups
   * and ability points are the session's too, and news (LT-720, LT-727).
   */
  private read(line: LogLine): boolean {
    this.trio.line(line)
    if (this.pending.length) this.settle(line.time)
    const progress = this.meter.progress(line)
    if (progress) {
      const unspent = this.meter.liveSession?.xp?.unspent
      if (progress === 'point' && !this.backlog.active) this.notifier.pushFeed('info', `AA point: ${unspent ?? '?'} unspent`)
      return true
    }
    const up = line.text.startsWith('You have become better at ') ? skillUp(line.text) : null
    if (up) {
      if (!this.backlog.active) this.notifier.pushFeed('info', `${up.skill} ${up.value}`)
      return true
    }
    const merged = line.text.startsWith('You have successfully merged ') ? MERGED_ITEM.exec(line.text) : null
    if (merged) {
      if (!this.backlog.active) this.hooks.merged?.(merged[1], line.time)
      return true
    }
    const ev = this.meter.handle(line)
    const buff = this.buffs.handle(line.text, line.time)
    if (this.on('respawns')) this.respawns.handle(line, this.meter.currentZone || this.hooks.zone(), ev)
    const c = line.text.charCodeAt(0)
    const lootLine = c === 89 || c === 45
    if (lootLine && !this.on('loot')) return !!ev || buff || this.mergedOnly(line)
    const loot = lootLine && this.loot.handle(line, this.meter.currentZone, this.meter.sessionAt(line.time).id)
    return !!ev || buff || loot
  }

  /**
   * With Loot off, the one loot line still wanted: an item looted straight into a merge, which the merge
   * planner follows (LT-740) and Motes is always on.
   */
  private mergedOnly(line: LogLine): boolean {
    if (!line.text.startsWith('You looted ')) return false
    const ev = parseLootLine(line.text)
    if (ev?.kind !== 'loot' || ev.outcome !== 'merged' || !ev.into) return false
    if (!this.backlog.active) this.hooks.merged?.(ev.into, line.time)
    return true
  }

  /**
   * Recent fights: the live tailer starts at the end of the log, so the last `minutes` of it are read
   * here first, with live lines held back until the read is done. The meter's clock is held too, or
   * an old fight would be cut off mid-read. `attachedAt` answers where the tailer took over, -1 until
   * it knows; `current` turns false when watching has moved on; `after` is a read to wait for first.
   */
  async seed(logFile: string, attachedAt: () => number, current: () => boolean, minutes: number, after?: Promise<unknown>): Promise<void> {
    if (minutes <= 0 || this.backlog.active) return
    this.backlog.begin()
    this.meter.reading = `Reading the last ${minutes} minutes of the log…`
    this.loot.reading = this.meter.reading
    this.combatOut.mark()
    this.lootOut.mark()
    try {
      // Another read of the same log goes first (catching up on motes at start-up): one at a time.
      await after
      // The tailer reads on from where it attached; history is everything before that.
      for (let i = 0; i < 200 && attachedAt() < 0 && current(); i++) await sleep(25)
      const end = attachedAt()
      if (end > 0 && current()) {
        const since = Date.now() - minutes * 60_000
        // The read starts a few kilobytes early, so a line from before the window only tells the meter
        // which zone it is in; the zone it began in is the last zone line before the read. A raid's hour
        // can be 150 MB: past SEED_MAX_BYTES, only the last of it is read.
        let from = await offsetBefore(logFile, since)
        const cap = CombatFeed.seedMaxBytes
        if (end - from > cap) {
          log.info(`Recent fights: the last ${minutes} minutes are ${Math.round((end - from) / 2 ** 20)} MB of log; reading the last ${Math.round(cap / 2 ** 20)} MB of them.`)
          from = await lineStartAfter(logFile, end - cap)
        }
        const entered = from > 0 ? await lastZoneLine(logFile, { end: from }) : null
        if (entered && current()) this.meter.handle(entered)
        if (end > from && current()) {
          const take = (line: LogLine) => {
            if (!current()) return
            if (line.time >= since) this.read(line)
            else if (zoneEntered(line.text)) this.meter.handle(line)
          }
          // A chunk at a time between yields, so the timers and overlays keep going while it reads; and
          // it gives up once the live lines held back while it reads grow too many.
          const stop = () => !current() || this.backlog.full
          await readLines(createReadStream(logFile, { start: from, end: end - 1 }), take, { flushLast: false, yieldEvery: 1, stop })
          if (this.backlog.full) log.warn(`Recent fights: the log grew faster than it could be read back; stopped reading history at ${this.backlog.size} live lines held.`)
        }
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') log.warn(`Reading recent fights from ${logFile} failed:`, e)
    } finally {
      for (const line of this.backlog.end()) this.read(line)
      this.meter.reading = ''
      this.loot.reading = ''
      this.combatOut.mark()
      this.lootOut.mark()
    }
  }

  /**
   * The fights the log has gone PROOF_MS past: each its verdict, and one whose trio is confirmed goes to
   * Best DPS. One taken up again (another of the same name) waits for its new end.
   */
  private settle(now: number): void {
    const due = this.pending.filter((f) => !f.open && now >= f.endedAt + PROOF_MS)
    if (!due.length) return
    this.pending = this.pending.filter((f) => !due.includes(f))
    for (const f of due) {
      const v = this.trio.judge(f.startedAt, f.endedAt)
      this.verdicts[v.state]++
      if (v.state === 'confirmed') this.out.fightOver?.(f, v.trio)
    }
  }

  /** The trio proof's verdicts since the meter last started, and the fights still waiting. */
  trioVerdicts(): TrioVerdicts {
    return { ...this.verdicts, waiting: this.pending.length }
  }

  /** Another character: nothing the last one had running applies any more. */
  reset(): void {
    this.pending = []
    this.verdicts = { confirmed: 0, unproven: 0, contradicted: 0 }
    this.trio.reset()
    this.meter.reset()
    this.loot.reset()
  }

  tick(now: number): void {
    if (!this.backlog.active) {
      this.meter.tick(now)
      if (this.pending.length) this.settle(now)
    }
    this.combatOut.tick(now)
    if (this.on('loot')) this.lootOut.tick(now)
    if (this.on('respawns')) this.respawnsOut.tick(now)
  }

  /** The page shows which mobs have timers, so it hears when the triggers change. */
  triggersChanged(): void {
    this.respawnsOut.mark()
  }

  respawnView(): RespawnView {
    return respawnView(this.respawns.records, this.store.triggers.get(), this.hooks.zone(), this.respawnFallback)
  }

  lootView(): LootView {
    return { ...this.loot.snapshot(), sessions: [...this.meter.sessions].reverse().map((s) => this.meter.summaryOf(s)) }
  }

  snapshot(): CombatSnapshot {
    return this.meter.snapshot()
  }

  segment(id: string): Segment | null {
    return this.meter.segment(id)
  }

  newSession(): CombatSnapshot {
    this.meter.newSession(Date.now())
    this.notifier.pushFeed('fight', 'New session started.')
    return this.meter.snapshot()
  }
}
