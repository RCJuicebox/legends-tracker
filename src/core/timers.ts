import type { Notification, TimerView } from '../shared/types'
import { isBeneficialCategory } from './durations'

export interface BoardTimer extends TimerView {
  /** Identity: the same spell on two targets is two timers; refreshing one never resets the other. */
  key: string
  /** Base spell name, for spell timers. */
  spell?: string
  onWarn: Notification[]
  onExpire: Notification[]
  warned: boolean
  /** Spell timers end on the log's fade line. Past their estimate they linger this long before being dropped. */
  graceMs: number
  meta?: Record<string, unknown>
}

/** The key prefix of a countdown set by hand on Respawns › Custom timer. */
export const CUSTOM_TIMER = 'custom:'
/** The id prefix of a custom timer's trigger, one with a phrase that starts it again. */
export const CUSTOM_TRIGGER = 'custom-'
/** Whether a timer is one set on Respawns › Custom timer, started by hand or by its phrase. */
export const isCustomTimer = (key: string) => key.startsWith(CUSTOM_TIMER) || key.startsWith(`trigger:${CUSTOM_TRIGGER}`)

/**
 * What saying "Reset Timers" in game leaves running: buffs (yours, and others' on you) and recast
 * bars. Those end on lines of your own and do not stick; a debuff or DoT on a mob that died out of
 * sight, or a trigger's countdown, can sit on an overlay for its whole estimate.
 */
export function keptOnReset(t: BoardTimer): boolean {
  if (t.key.startsWith('cooldown:')) return true
  return t.source === 'spell' && t.category !== undefined && isBeneficialCategory(t.category)
}

/** A reschedule this much later than the old end counts as a refresh and re-arms the warning. */
const REARM_MS = 500
/** The most grace an exact end (a DoT pinned by its ticks) gets. */
const EXACT_GRACE_MS = 3000

export type EndReason = 'faded' | 'expired' | 'died' | 'zoned' | 'cleared' | 'replaced'

export interface BoardEvents {
  onChange: () => void
  /** A timer not running before: its cue phrases can be got ready. */
  onAdd?: (timer: BoardTimer) => void
  onNotify: (n: Notification[], timer: BoardTimer) => void
  onEnd?: (timer: BoardTimer, reason: EndReason) => void
}

/**
 * Every running timer, spell-tracked or trigger-made, in one place. `tick` is a pure function of the
 * clock it is given, so tests advance time instead of waiting for it.
 */
/** What sets a timer, for a page to open: the spell's base name, or the trigger's id from its key ("trigger:<id>|…"). */
function ruleOf(t: BoardTimer): { rule?: string } {
  if (t.source === 'spell') return t.spell ? { rule: t.spell } : {}
  return t.key.startsWith('trigger:') ? { rule: t.key.slice('trigger:'.length).split('|')[0] } : {}
}

export class TimerBoard {
  private readonly timers = new Map<string, BoardTimer>()
  private seq = 0

  constructor(private readonly events: BoardEvents) {}

  nextId(): string {
    return `t${++this.seq}`
  }

  get(key: string): BoardTimer | undefined {
    return this.timers.get(key)
  }

  list(): BoardTimer[] {
    return [...this.timers.values()]
  }

  /** The running timers without copying them. Ending timers while walking this is safe. */
  values(): IterableIterator<BoardTimer> {
    return this.timers.values()
  }

  views(): TimerView[] {
    return this.list()
      .sort((a, b) => a.endsAt - b.endsAt)
      .map((t) => ({
        id: t.id,
        label: t.label,
        target: t.target,
        source: t.source,
        category: t.category,
        icon: t.icon,
        color: t.color,
        overlay: t.overlay,
        startedAt: t.startedAt,
        endsAt: t.endsAt,
        exact: t.exact,
        warnSec: t.warnSec,
        rank: t.rank,
        ...(t.untilActed ? { untilActed: true as const } : {}),
        ...(t.caster ? { caster: t.caster } : {}),
        ...(t.tickDamage ? { tickDamage: t.tickDamage } : {}),
        ...(isCustomTimer(t.key) ? { custom: t.key } : {}),
        ...ruleOf(t)
      }))
  }

  upsert(timer: BoardTimer): void {
    const added = !this.timers.has(timer.key)
    this.timers.set(timer.key, timer)
    if (added) this.events.onAdd?.(timer)
    this.events.onChange()
  }

  /** Moves a timer's end, re-arming its warning if the new end is later. */
  reschedule(key: string, endsAt: number, exact: boolean): void {
    const t = this.timers.get(key)
    if (!t) return
    if (endsAt > t.endsAt + REARM_MS) t.warned = false
    t.endsAt = endsAt
    t.exact = exact
    this.events.onChange()
  }

  /** A DoT's tick: what it did, for the bar. */
  ticked(key: string, damage: number): void {
    const t = this.timers.get(key)
    if (!t || t.tickDamage === damage) return
    t.tickDamage = damage
    this.events.onChange()
  }

  /** Moves the ends of the timers `pred` picks `ms` later, a cue already said staying said: time that did not count. */
  delay(pred: (t: BoardTimer) => boolean, ms: number): void {
    if (ms <= 0) return
    let moved = false
    for (const t of this.timers.values()) {
      if (!pred(t)) continue
      t.endsAt += ms
      moved = true
    }
    if (moved) this.events.onChange()
  }

  end(key: string, reason: EndReason): BoardTimer | undefined {
    const t = this.timers.get(key)
    if (!t) return undefined
    this.timers.delete(key)
    this.events.onEnd?.(t, reason)
    this.events.onChange()
    return t
  }

  endWhere(pred: (t: BoardTimer) => boolean, reason: EndReason): BoardTimer[] {
    const ended = this.list().filter(pred)
    for (const t of ended) {
      this.timers.delete(t.key)
      this.events.onEnd?.(t, reason)
    }
    if (ended.length) this.events.onChange()
    return ended
  }

  tick(now: number): void {
    let changed = false
    // Deleting from a Map while walking it is safe, so no copy is made per tick.
    for (const t of this.timers.values()) {
      // An exact end (a DoT pinned by its ticks) needs little grace: some, like Harm Touch, print no
      // "worn off" line at all, and should not sit on "fading…" for long.
      const grace = t.exact ? Math.min(t.graceMs, EXACT_GRACE_MS) : t.graceMs
      if (!t.warned && t.warnSec > 0 && now >= t.endsAt - t.warnSec * 1000 && now < t.endsAt + grace) {
        t.warned = true
        if (t.onWarn.length) this.events.onNotify(t.onWarn, t)
      }
      if (now >= t.endsAt + grace) {
        this.timers.delete(t.key)
        if (t.onExpire.length) this.events.onNotify(t.onExpire, t)
        this.events.onEnd?.(t, 'expired')
        changed = true
      }
    }
    if (changed) this.events.onChange()
  }

  clear(): void {
    this.timers.clear()
    this.events.onChange()
  }
}
