// The Void's weekly rewards: a voidling hands out weekly tasks, one a raid boss, and each one done
// gives an item. "Potential of the Void - <boss> - Weekly" gives a Void-Touched Potential, three a
// week (three of them buy a Token of Reincarnation from a voidling); "Fragment of the Void - <boss> -
// Weekly" gives a Void Fragment of the Beyond, two a week (the player, 2026-12-09). Motes › Runs
// shows this week's as boxes, as Plan › Slayer does a raid lockout's kills today.
//
//   [Wed Dec 09 11:00:26 2026] Your task 'Potential of the Void - Faydedar - Weekly' has been updated.
//   [Wed Dec 09 11:00:26 2026] You have been given: Void-Touched Potential
//
// A Fragment of the Void task says nothing when it hands its fragment over: its last update is all the
// log has. Seen 2026-12-08 (Guardians of the Peak, one update, the fragment merged into an item two
// minutes later) and 2026-12-10 (Drusella Sathir, one update; Veeshans Guardians, three, the last a
// minute before a +11 merge). So each such task's last update this week counts as its fragment.
//
// A task finished past the week's limit gives no fragment: that week Juicebox finished three Fragment
// tasks, made two +11 merges and had no fragment left in the 16:21 export. So a week shows no more
// than its limit, the first ones finished.
//
// Since the week of 2026-12-15 a Fragment task gives a Void-Touched Potential as well, just as
// silently. The player saw both arrive for Drusella Sathir on 2026-12-25, and the exports agree: one
// Potential held on 2026-12-10 after three Fragment tasks, four on 2026-12-19, which is that one, the
// winter event's, and one for each of the two Fragment tasks of 2026-12-15. The quest journal lists a
// Fragment task's rewards as "Void-Touched Potential (up to 3 a week)" and "Void Fragment of the
// Beyond (up to 2 a week)", so a third such task gives a Potential alone.

export interface VoidItem {
  name: string
  /** How many the weekly tasks give in a week. */
  perWeek: number
  /** The tasks' names start with this. */
  task: string
  /** No gift line: the task's last update in a week is the gift. */
  silent?: boolean
}

export const VOID_ITEMS: readonly VoidItem[] = [
  { name: 'Void-Touched Potential', perWeek: 3, task: 'Potential of the Void' },
  { name: 'Void Fragment of the Beyond', perWeek: 2, task: 'Fragment of the Void', silent: true }
]

/** One handed to the character: which, when, and the boss whose task gave it, when the log said. */
export interface VoidGift {
  item: string
  at: number
  from?: string
  /** Read from a silent task's update, not a gift line: only the boss's last one in a week counts. */
  inferred?: true
}

/** A stretch of log's gifts, and the last weekly task it saw updated (the gift line follows it). */
export interface VoidLog {
  gifts: VoidGift[]
  task?: { name: string; boss: string; at: number }
}

const TASK_RE = /^Your task '(.+) - (.+) - Weekly' has been updated\.$/
const GIVEN_RE = /^You have been given: (.+)$/
// A chest's or a corpse's, in case one ever drops: "--You have looted a X from …--", "You looted a X from …".
const LOOTED_RE = /^(?:--)?You (?:have )?looted (?:an? |\d+ )?(.+?) from /
/** A task's update and the gift it gives share a second; a little slack for a slow tick. */
const TASK_SLACK_MS = 5_000

const byName = new Map(VOID_ITEMS.map((v) => [v.name.toLowerCase(), v]))
const silentByTask = new Map(VOID_ITEMS.filter((v) => v.silent).map((v) => [v.task, v]))

export function readVoidLine(into: VoidLog, text: string, time: number): void {
  if (!text.startsWith('You') && !text.startsWith('--You')) return
  const t = TASK_RE.exec(text)
  if (t) {
    into.task = { name: t[1], boss: t[2], at: time }
    const silent = silentByTask.get(t[1])
    if (silent) into.gifts.push({ item: silent.name, at: time, from: t[2], inferred: true })
    return
  }
  const g = GIVEN_RE.exec(text) ?? LOOTED_RE.exec(text)
  const item = g && byName.get(g[1].toLowerCase())
  if (!item) return
  const task = into.task
  const from = task && task.name === item.task && time - task.at <= TASK_SLACK_MS ? task.boss : undefined
  into.gifts.push(from ? { item: item.name, at: time, from } : { item: item.name, at: time })
}

/**
 * The weekly reset: Tuesday, 11:00 US Eastern. Read from the log, not told: a voidling gave no task at
 * 10:00 on Tuesday Oct 20 and one at 11:17, and every week since Sep 29 fits three at most with it.
 */
const RESET_ZONE = 'America/New_York'
const RESET_WEEKDAY = 2 // Tuesday
const RESET_HOUR = 11

const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: RESET_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric'
})

function wall(t: number): { y: number; m: number; d: number; ms: number } {
  const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, Number(x.value)]))
  return { y: p.year, m: p.month - 1, d: p.day, ms: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) }
}

/** The zone's offset at a time, asked again at the answer so a clock change that day lands right. */
const offset = (t: number) => wall(t).ms - Math.floor(t / 1000) * 1000
const resetOn = (y: number, m: number, d: number) => {
  const w = Date.UTC(y, m, d, RESET_HOUR)
  return w - offset(w - offset(w))
}

/** When the Void week a time falls in began: the last weekly reset at or before it. */
export function voidWeekStart(now: number = Date.now()): number {
  const { y, m, d } = wall(now)
  const back = (new Date(Date.UTC(y, m, d)).getUTCDay() - RESET_WEEKDAY + 7) % 7
  const start = resetOn(y, m, d - back)
  return start <= now ? start : resetOn(y, m, d - back - 7)
}

/** The next weekly reset after a week's start. */
export function voidWeekEnd(start: number): number {
  const { y, m, d } = wall(start)
  return resetOn(y, m, d + 7)
}

export interface VoidWeek {
  start: number
  end: number
  items: { name: string; perWeek: number; got: { at: number; from?: string }[] }[]
}

/**
 * A week's gifts of one item: the logged ones, and for each boss with none logged, its task's last
 * update (a silent task's updates are its steps, the last one the gift).
 */
function weekGifts(gifts: readonly VoidGift[]): VoidGift[] {
  const logged = gifts.filter((g) => !g.inferred)
  const loggedFrom = new Set(logged.flatMap((g) => (g.from ? [g.from] : [])))
  const last = new Map<string, VoidGift>()
  for (const g of gifts) {
    if (!g.inferred || !g.from || loggedFrom.has(g.from)) continue
    const seen = last.get(g.from)
    if (!seen || g.at > seen.at) last.set(g.from, g)
  }
  return [...logged, ...last.values()]
}

const POTENTIAL = 'Void-Touched Potential'
const FRAGMENT = 'Void Fragment of the Beyond'
/** The first week whose Fragment tasks gave a Potential too: Tuesday 2026-12-15, 11:00 Eastern. */
const BOTH_SINCE = Date.UTC(2026, 11, 15, 16)

/**
 * The Potentials this week's Fragment tasks gave without a word: one a boss, unless it was logged. A
 * task past the fragments' limit still gives one, as the two limits are the game's own, one an item.
 */
function silentPotentials(week: readonly VoidGift[]): VoidGift[] {
  const logged = week.filter((g) => g.item === POTENTIAL)
  return weekGifts(week.filter((g) => g.item === FRAGMENT))
    .filter((f) => f.inferred && f.at >= BOTH_SINCE && !logged.some((g) => Math.abs(g.at - f.at) <= TASK_SLACK_MS))
    .map((f) => ({ ...f, item: POTENTIAL }))
}

/** This week's gifts of each Void item, oldest first, no more than the week's limit. */
export function voidWeek(gifts: readonly VoidGift[], now: number = Date.now()): VoidWeek {
  const start = voidWeekStart(now)
  const week = gifts.filter((g) => g.at >= start && g.at <= now)
  const items = VOID_ITEMS.map((v) => ({
    name: v.name,
    perWeek: v.perWeek,
    got: [...weekGifts(week.filter((g) => g.item === v.name)), ...(v.name === POTENTIAL ? silentPotentials(week) : [])]
      .sort((a, b) => a.at - b.at)
      .slice(0, v.perWeek)
      .map((g) => (g.from ? { at: g.at, from: g.from } : { at: g.at }))
  }))
  return { start, end: voidWeekEnd(start), items }
}
