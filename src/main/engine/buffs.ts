import { computeDuration } from '../../core/durations'
import {
  addLast,
  askText,
  BuffWatch,
  buffOffers,
  buffPlan,
  defaultWanted,
  learnedSeconds,
  LEVEL_CAP,
  YOU,
  type ActiveBuff,
  type BuffOffer,
  type BuffPlan,
  type BuffView,
  type Person,
  unseenBuffSeconds
} from '../../core/buffs'
import { CATEGORY_COLORS } from '../../core/spellTracker'
import { characterKey, characterName } from '../storeCore'
import { CLASS_NAMES, CLASS_NUMBER, type ClassId } from '../../shared/game/classes'
import type { Spell, SpellBook } from '../../core/spells'
import type { TimerBoard } from '../../core/timers'
import type { TimerView } from '../../shared/types'
import type { MyClass } from '../../core/spellMotes'
import type { EngineOutputs, EngineStore } from './contracts'
import type { EngineFeature } from './feature'
import type { Notifier } from './notifier'
import type { SpellQueries } from './spellQueries'
import { Throttled } from '../../core/throttle'

/** Warned this long before someone else's buff on you is due to fade: time to ask for it again. */
const BUFF_WARN_SEC = 60
/** An unchanged "ask for" is said again after this long, while it still holds. */
const BUFF_REMIND_MS = 10 * 60_000

export interface BuffHooks {
  book: () => SpellBook | null
  /** The group as the meter knows it, by name. */
  group: () => string[]
  fighting: () => boolean
  /** Fights are being read back from the log: what they show is history, so nothing is said. */
  readingHistory: () => boolean
  /** The log is being watched live (not pasted lines): reminders may be given. */
  live: () => boolean
  /** The character being played, as the log names them. */
  self?: () => string
  /** The log being followed (another PC's while this one's game is closed); the settings' one without it. */
  logFile?: () => string
  /** A /who line about the character being played. */
  onSelf?: (p: Person) => void
  /** The buffs overlay's footer changed (LT-749): the timers go out again. */
  notesChanged?: () => void
}

/**
 * Buffs on the character from others, who is who, and what to ask the group for: an engine part of
 * its own, keeping buffs.json and pushing `state:buffs`. Its lines come through the combat feed
 * (`handle`), which reads the recent history into it with the meter.
 */
export class BuffCoordinator implements EngineFeature {
  readonly id = 'buffs'
  readonly watch: BuffWatch
  private offers: BuffOffer[] = []
  /** Prunes and reminds every five seconds; the page hears within a second of a change. */
  private readonly viewOut: Throttled
  /** The last "ask for" told, and when, so it is not said again every few seconds. */
  private lastAsk = { text: '', at: 0 }
  /** Groupmates the player has been told to /who, once each. */
  private readonly whoHinted = new Set<string>()
  /** Permanent self-only buffs already asked for this run. */
  private readonly selfSaid = new Set<string>()

  constructor(
    private readonly store: Pick<EngineStore, 'settings' | 'buffs'>,
    private readonly out: Pick<EngineOutputs, 'push'>,
    private readonly board: TimerBoard,
    private readonly queries: SpellQueries,
    private readonly notifier: Notifier,
    private readonly hooks: BuffHooks
  ) {
    this.viewOut = new Throttled(1000, () => this.publish(), {
      everyMs: 5000,
      beat: (now) => {
        this.watch.prune(now)
        this.remind(now)
      }
    })
    this.watch = new BuffWatch([], {
      seconds: (spell, rank, caster) => this.buffSeconds(spell, rank, caster),
      onChange: () => this.changed(),
      onLand: (b) => this.landed(b),
      onFade: (b, why, at) => {
        this.board.end(`buff:${b.spell}`, 'faded')
        if (why === 'faded' && at !== undefined) this.learnLast(b, at)
      },
      onWho: (p) => this.learnPerson(p)
    })
  }

  private get settings() {
    return this.store.settings.get()
  }

  private characterKey(): string {
    return characterKey(this.hooks.logFile?.() ?? this.settings.logFile)
  }

  /** A new spell book: the buffs on offer are read from it. */
  spellsLoaded(book: SpellBook): void {
    this.offers = buffOffers(book, this.settings.tracking.tierDurationPct)
    this.watch.setBook(book, this.offers)
    this.viewOut.mark()
  }

  /** Watching a character's log: their own buffs, the ones the last run saw on them, still running. */
  watching(logFile: string, now: number): void {
    this.watch.active = this.store.buffs.get().active[characterKey(logFile)] ?? []
    this.watch.prune(now)
    this.viewOut.mark()
  }

  /** A line, from the combat feed: live, or read back from the log's recent history. Whether it was a buff's. */
  handle(text: string, time: number): boolean {
    const book = this.hooks.book()
    return this.watch.handle(text, time, (name) => book?.resolve(name))
  }

  /** Settings changed: group buffs switched off take their timers off the overlay; switched on, the reminder shows again. */
  reconfigure(): void {
    if (!this.settings.tracking.groupBuffs) this.board.endWhere((t) => t.key.startsWith('buff:'), 'faded')
    else this.lastAsk = { text: '', at: 0 }
  }

  /** The group roster was changed by hand: the buff plan is built on it, so the page hears at once. */
  groupChanged(): void {
    this.viewOut.mark()
    this.lastAsk = { text: '', at: 0 }
  }

  /** Prunes and reminds every five seconds; the page hears within a second of a change. */
  tick(now: number): void {
    this.viewOut.tick(now)
  }

  private get wanted(): string[] {
    return this.store.buffs.get().wanted[this.characterKey()] ?? defaultWanted(this.offers)
  }

  /** The group as /who last described each member. */
  private groupPeople(): { name: string; person: Person | null }[] {
    const people = this.store.buffs.get().people
    return this.hooks.group().map((name) => ({ name, person: people[name.toLowerCase()] ?? null }))
  }

  /** You: what /who last said, or failing that the classes and levels on the character sheet. */
  me(): Person | null {
    const name = characterName(this.hooks.logFile?.() ?? this.settings.logFile)
    if (!name) return null
    const c = this.queries.character()
    // In the character record's order (the player's own, main class first), as every other page
    // shows them: /who and the class table go by class number.
    const order = Object.keys(c.classLevels)
    const rank = (id: ClassId) => {
      const i = order.indexOf(CLASS_NAMES[(CLASS_NUMBER[id] ?? 0) - 1] ?? '')
      return i < 0 ? order.length : i
    }
    const inOrder = (ids: string[]) => [...ids].sort((a, b) => rank(a as ClassId) - rank(b as ClassId))
    const seen = this.store.buffs.get().people[name.toLowerCase()]
    if (seen) return { ...seen, classes: inOrder(seen.classes) }
    // The sheet names classes the game's way (CLASS_NAMES, in class-number order); the tracker by id.
    const levels = (Object.entries(CLASS_NUMBER) as [ClassId, number][]).map(([id, n]) => [id, c.classLevels[CLASS_NAMES[n - 1]] ?? 0] as const).filter(([, l]) => l > 0)
    if (!levels.length) return null
    return { name, classes: inOrder(levels.map(([id]) => id)), level: Math.max(...levels.map(([, l]) => l)), race: '', at: 0 }
  }

  /**
   * The character's classes as the game names them, with the level each is at: the classes are what
   * /who last said (else the character sheet's), the level the sheet's for that class, else /who's,
   * never over the level cap.
   */
  myClasses(): MyClass[] {
    const me = this.me()
    if (!me) return []
    const sheet = this.queries.character().classLevels
    return me.classes.flatMap((id) => {
      const name = CLASS_NAMES[(CLASS_NUMBER[id as ClassId] ?? 0) - 1]
      return name ? [{ name, level: Math.min(LEVEL_CAP, sheet[name] || me.level || LEVEL_CAP) }] : []
    })
  }

  /**
   * The two plans last worked out, and what from: a view goes out every few seconds while group buffs
   * are on, and each plan is a search of up to 200,000 steps, so it is done again only when an input
   * changed (the offers, what is wanted, the group, what is on you, who you are).
   */
  private plans: { offers: BuffOffer[]; key: string; plan: BuffPlan; anyone: BuffPlan } | null = null

  view(): BuffView {
    const group = this.groupPeople()
    const active = this.watch.active
    const wanted = this.wanted
    const me = this.me()
    const people = group.flatMap((g) => (g.person ? [g.person] : []))
    // Keyed on what the plan depends on: which buffs are on and who cast them, not when each lands or
    // ends, so a refresh of a buff does not search the plan again (LT-552: 257 searches a session, 48 ms each).
    const key = JSON.stringify([wanted, people, active.map((b) => [b.spell, b.caster]), me])
    if (!this.plans || this.plans.offers !== this.offers || this.plans.key !== key)
      this.plans = {
        offers: this.offers,
        key,
        plan: buffPlan({ offers: this.offers, wanted, group: people, active, me }),
        anyone: buffPlan({ offers: this.offers, wanted, group: 'anyone', active, me })
      }
    const { plan, anyone } = this.plans
    return {
      offers: this.offers,
      wanted,
      defaults: !this.store.buffs.get().wanted[this.characterKey()],
      group,
      me,
      active,
      needs: plan.needs,
      plan,
      planAnyone: anyone,
      spellsLoaded: !!this.hooks.book()
    }
  }

  /** The offers last pushed whole: pushes after leave them out until they change (LT-555: 105 KB of 141 a push). */
  private offersPushed: BuffOffer[] | null = null

  /** The buffs still to get, said under the buffs overlay's bars; '' for none (LT-749). */
  private missing = ''

  private publish(): void {
    const v = this.pushView()
    this.out.push('state:buffs', v)
    const missing = this.settings.tracking.groupBuffs && v.needs.length ? `Missing: ${askText(v.needs, false)}` : ''
    if (missing !== this.missing) {
      this.missing = missing
      this.hooks.notesChanged?.()
    }
  }

  /**
   * The buffs overlay's footer, as a note among the timers (LT-749): what the plan still wants, kept in
   * view where the six-second reminder is gone. None with group buffs off or nothing missing.
   */
  notes(): TimerView[] {
    if (!this.missing) return []
    return [
      {
        id: 'note:buffs',
        label: this.missing,
        target: '',
        source: 'spell',
        color: CATEGORY_COLORS.buff,
        overlay: 'buffs',
        startedAt: 0,
        endsAt: Infinity,
        exact: true,
        warnSec: 0,
        note: true
      }
    ]
  }

  /** The view as pushed: without the offers while they are the ones pushed before; buffs:get always has them. */
  private pushView(): BuffView {
    const v = this.view()
    if (v.offers === this.offersPushed) return { ...v, offers: [], offersKept: true }
    this.offersPushed = v.offers
    return v
  }

  /** The buffs the character wants; null goes back to the defaults. */
  setWanted(list: string[] | null): BuffView {
    const f = this.store.buffs.get()
    const key = this.characterKey()
    const wanted = { ...f.wanted }
    // The order is the priority: kept as given.
    if (list) wanted[key] = [...new Set(list)]
    else delete wanted[key]
    this.store.buffs.set({ ...f, wanted })
    this.lastAsk = { text: '', at: 0 }
    this.viewOut.mark()
    return this.view()
  }

  /**
   * How long a buff lasts from this caster: yours with your focus, anyone else's at their /who level,
   * unfocused; one nobody was seen casting as yours when a class of yours casts it, else unknown (LT-510).
   */
  private buffSeconds(spell: Spell, rank: number, caster: string): number | null {
    const own = (s: Spell, r: number) => {
      const d = this.queries.durationFor(s, r)
      return d.permanent ? null : d.seconds
    }
    if (caster === 'You') return own(spell, rank)
    if (!caster) return unseenBuffSeconds(spell, rank, this.queries.character(), (s) => own(s, 0))
    // What their last fades on you said, with two or more of them (LT-748); else their /who level, unfocused.
    const learned = learnedSeconds(this.store.buffs.get().lasts?.[caster.toLowerCase()]?.[spell.name])
    if (learned !== null) return learned
    const level = this.store.buffs.get().people[caster.toLowerCase()]?.level ?? 50
    const d = computeDuration({ spell, rank, level, tierPct: this.settings.tracking.tierDurationPct, focusPct: 0 })
    return d.permanent ? null : d.seconds
  }

  /** Another caster's buff faded on you: how long it lasted, for the next one of theirs (LT-748). Not from history. */
  private learnLast(b: ActiveBuff, at: number): void {
    if (b.caster === 'You' || !b.caster || this.hooks.readingHistory()) return
    const f = this.store.buffs.get()
    const k = b.caster.toLowerCase()
    const next = addLast(f.lasts?.[k]?.[b.spell], (at - b.landedAt) / 1000)
    if (!next) return
    this.store.buffs.set({ ...f, lasts: { ...f.lasts, [k]: { ...f.lasts?.[k], [b.spell]: next } } })
  }

  private changed(): void {
    const f = this.store.buffs.get()
    const key = this.characterKey()
    if (key) this.store.buffs.set({ ...f, active: { ...f.active, [key]: this.watch.active } })
    this.viewOut.mark()
  }

  private learnPerson(p: Person): void {
    const self = this.hooks.self?.()
    if (self && p.name.toLowerCase() === self.toLowerCase()) this.hooks.onSelf?.(p)
    const f = this.store.buffs.get()
    const k = p.name.toLowerCase()
    if (f.people[k] && f.people[k].at >= p.at) return
    this.store.buffs.set({ ...f, people: { ...f.people, [k]: p } })
    this.viewOut.mark()
  }

  /** Someone else's buff on you: a timer on the buffs overlay, with a word before it fades. Only when group buffs are turned on. */
  private landed(b: ActiveBuff): void {
    if (b.caster === 'You' || b.endsAt === null || !this.settings.tracking.groupBuffs) return
    const inGroup = this.hooks.group().some((n) => n.toLowerCase() === b.caster.toLowerCase())
    this.board.upsert({
      key: `buff:${b.spell}`,
      id: this.board.get(`buff:${b.spell}`)?.id ?? this.board.nextId(),
      spell: b.spell,
      label: b.ranked,
      target: 'You',
      source: 'spell',
      category: 'buff',
      icon: this.hooks.book()?.named(b.ranked)?.icon,
      color: CATEGORY_COLORS.buff,
      overlay: 'buffs',
      startedAt: b.landedAt,
      endsAt: b.endsAt,
      exact: false,
      warnSec: BUFF_WARN_SEC,
      onWarn: this.hooks.readingHistory() ? [] : [{ kind: 'speak', text: `${b.spell} is fading${inGroup ? `, ask ${b.caster}` : ''}`, interrupt: false }],
      onExpire: [],
      warned: false,
      graceMs: 12_000
    })
  }

  /**
   * Shows what to ask the group for, when it changes and again every so often, but never mid-fight.
   * On screen only, no speech, and only while group buffs are turned on; the Buffs page always lists it.
   */
  private remind(now: number): void {
    if (this.hooks.readingHistory() || !this.hooks.live() || !this.settings.tracking.groupBuffs) return
    const group = this.groupPeople()
    for (const g of group) {
      if (g.person || this.whoHinted.has(g.name.toLowerCase())) continue
      this.whoHinted.add(g.name.toLowerCase())
      this.notifier.pushFeed('info', `Type /who ${g.name} so the buff tracker knows the classes ${g.name} plays.`)
    }
    // A permanent self-only buff (Rage, Shielding) is said once a run: it may well be on from before the
    // tracker was watching, and then it never shows as on. The plan still lists it.
    const permanent = (spell: string) => this.offers.find((o) => o.spell === spell)?.seconds === Infinity
    const needs = this.view().needs.filter((n) => !(n.from === YOU && permanent(n.spell) && this.selfSaid.has(n.spell)))
    const text = needs.length ? askText(needs) : ''
    if (!text) {
      this.lastAsk = { text: '', at: 0 }
      return
    }
    if (this.hooks.fighting()) return
    if (text === this.lastAsk.text && now - this.lastAsk.at < BUFF_REMIND_MS) return
    this.lastAsk = { text, at: now }
    for (const n of needs) if (n.from === YOU && permanent(n.spell)) this.selfSaid.add(n.spell)
    this.notifier.pushFeed('info', `Buffs: ${text}.`)
    this.notifier.notify([{ kind: 'text', text, color: CATEGORY_COLORS.buff, durationSec: 6 }])
  }
}
