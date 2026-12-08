import type { LogLine } from '../../core/logLine'
import type { SpellBook } from '../../core/spells'

/**
 * One part of what follows the log, as the engine sees it. The engine keeps an ordered list of these
 * and hands each of them every line, every tick, every change of character and of settings, in list
 * order: that order is part of the behaviour (the spell tracker sees a line before the triggers do,
 * the meter files a fight before the loot ledger looks for its session). Every hook is optional. A
 * part pushes its own views through `EngineOutputs.push`, on its own channel.
 */
export interface EngineFeature {
  /** A short name, for reading the list. */
  readonly id: string
  /**
   * A line from the watched log; true when the part took it (read something from it). A line no part
   * takes goes to the unread-line report (FEAT-025), chat left out.
   */
  line?(line: LogLine): boolean | void
  /** Every lap of the engine's clock (a fifth of a second), with the time now. */
  tick?(now: number): void
  /** Another character is being watched: nothing the last one had running applies any more. */
  reset?(): void
  /** The tailer has given every line up to `end` of `logFile`. */
  linesRead?(logFile: string, end: number): void
  /** Watching starts on `logFile`: the same character's log again, or another's (after `reset`). */
  watching?(logFile: string, now: number): void
  /** The spell data was read, or read again. */
  spellsLoaded?(book: SpellBook): void
  /** The settings changed. */
  reconfigure?(): void
}

/**
 * A part that works only while `on` says so (an optional module's, src/shared/modules.ts): off, it
 * is given no line, no lap of the clock and no word of how far the log is read, so it costs a
 * comparison a line. Whether it is on is asked when the settings change (`reconfigure`), not every
 * line. What it holds is its own to keep or drop: `switched` is told when it goes off or comes back on
 * (to end the timers it started, or to look again at where the player is), and what it has saved is
 * never touched here. What is rare and cheap is passed on either way, so a part that comes back on
 * knows which log is watched, which character, and has the spell data.
 */
export function gated(feature: EngineFeature, on: () => boolean, switched?: (on: boolean) => void): EngineFeature {
  let live = on()
  return {
    id: feature.id,
    line: feature.line && ((line) => (live ? feature.line!(line) : undefined)),
    tick: feature.tick && ((now) => (live ? feature.tick!(now) : undefined)),
    linesRead: feature.linesRead && ((logFile, end) => (live ? feature.linesRead!(logFile, end) : undefined)),
    reset: feature.reset && (() => feature.reset!()),
    watching: feature.watching && ((logFile, now) => feature.watching!(logFile, now)),
    spellsLoaded: feature.spellsLoaded && ((book) => feature.spellsLoaded!(book)),
    reconfigure: () => {
      const now = on()
      if (now !== live) {
        live = now
        switched?.(now)
      }
      if (live) feature.reconfigure?.()
    }
  }
}
