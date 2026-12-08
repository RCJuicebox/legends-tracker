import { summarize, type Spell, type SpellBook } from '../../core/spells'
import { casterLevel, computeDuration } from '../../core/durations'
import { focusFor } from '../../core/focus'
import { COOLDOWN_MIN_MS } from '../../core/spellTracker'
import { checkAgainstLog } from '../../core/logCheck'
import type { CharacterSettings, KnownSpell, LogCheckRow, SpellRule } from '../../shared/types'
import type { EngineStore } from './contracts'
import { jobs, type Job } from '../sources/jobs'
import { characterKey } from '../../core/validate'

/** Spell durations for the character being played, and the Spell Timers page's questions. */
export class SpellQueries {
  constructor(
    private readonly store: EngineStore,
    private readonly book: () => SpellBook | null,
    /** The log being followed: another PC's while this one's game is closed, else the settings' one. */
    private readonly playedLog: () => string = () => store.settings.get().logFile
  ) {}

  character(): CharacterSettings {
    return this.store.characterOf(this.playedLog())
  }

  ruleFor(name: string): SpellRule {
    return this.store.rules.get()[name] ?? {}
  }

  durationFor(spell: Spell, rank: number) {
    const c = this.character()
    const rule = this.ruleFor(spell.name)
    const level = casterLevel(spell, c, rank)
    const focus = focusFor(spell, c, level)
    const extra = rule.extraFocusPct ?? 0
    return computeDuration({
      spell,
      rank,
      level,
      tierPct: this.store.settings.get().tracking.tierDurationPct,
      focusPct: focus.pct + extra,
      focusSteps: extra ? [...focus.steps, `Extra focus set on this spell: +${extra}%`] : focus.steps,
      overrideSec: rule.durationOverrideSec
    })
  }

  /**
   * Spells the character has cast, or has settings for, newest first, each with its duration worked out.
   * An instant spell is here only for its ready-again bar (Frenzied Spirit's recast), to switch it off.
   */
  knownSpells(): KnownSpell[] {
    const book = this.book()
    if (!book) return []
    // The character being played's own casts: an alt's spells, worked out at this one's level and focus, are not its (LT-525).
    const casts = this.store.casts.get()[characterKey(this.playedLog())] ?? {}
    const rules = this.store.rules.get()
    const byBase = new Map<string, { rankedName: string; lastCast: number }>()
    for (const c of Object.values(casts)) {
      const r = book.resolve(c.rankedName)
      if (!r) continue
      const prev = byBase.get(r.spell.name)
      if (!prev || c.lastCast > prev.lastCast) byBase.set(r.spell.name, c)
    }
    // A rule's key is normally a base name; one left keyed by a ranked name ("Harm Touch X", from
    // when the file held that as its own spell) is placed by the spell it resolves to, or the page
    // would get two rows of one spell, and React two rows with one key (an orphaned row per refresh).
    for (const name of Object.keys(rules)) {
      const base = book.resolve(name)?.spell.name ?? name
      if (!byBase.has(base)) byBase.set(base, { rankedName: name, lastCast: 0 })
    }
    const out: KnownSpell[] = []
    for (const { rankedName, lastCast } of byBase.values()) {
      const r = book.resolve(rankedName)
      if (!r) continue
      const d = this.durationFor(r.spell, r.rank)
      if (d.ticks === 0 && r.spell.recastMs < COOLDOWN_MIN_MS) continue
      out.push({ ...summarize(r.spell), rank: r.rank, rankedName, lastCast, duration: d, rule: rules[r.spell.name] ?? {} })
    }
    return out.sort((a, b) => b.lastCast - a.lastCast)
  }

  /** The calculated durations against what the log saw, over its last `megabytes`. */
  checkLog(megabytes: number): Promise<LogCheckRow[]> {
    return jobs.run('checkLog', `Checking durations against the last ${megabytes} MB of the log`, (job) => this.check(megabytes, job))
  }

  private async check(megabytes: number, job: Job): Promise<LogCheckRow[]> {
    const book = this.book()
    const settings = this.store.settings.get()
    if (!book || !settings.logFile) return []
    const c = this.character()
    return checkAgainstLog({
      logPath: settings.logFile,
      book,
      megabytes,
      signal: job.signal,
      onProgress: (f) => job.progress(f),
      level: (name) => casterLevel(book.named(name)!, c),
      focusPct: (spell) => focusFor(spell, c, casterLevel(spell, c)).pct + (this.ruleFor(spell.name).extraFocusPct ?? 0),
      tierPct: settings.tracking.tierDurationPct
    })
  }
}
