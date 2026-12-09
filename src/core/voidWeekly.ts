// The Void's weekly rewards: a voidling hands out weekly tasks, one a raid boss, and each one done
// gives an item. "Potential of the Void - <boss> - Weekly" gives a Void-Touched Potential, three a
// week (three of them buy a Token of Reincarnation from a voidling); "Fragment of the Void - <boss> -
// Weekly" gives a Void Fragment of the Beyond, two a week (the player, 2026-12-09). Motes › Runs
// shows this week's as boxes, as Plan › Slayer does a raid lockout's kills today.
//
//   [Wed Dec 09 11:00:26 2026] Your task 'Potential of the Void - Faydedar - Weekly' has been updated.
//   [Wed Dec 09 11:00:26 2026] You have been given: Void-Touched Potential

export interface VoidItem {
  name: string
  /** How many the weekly tasks give in a week. */
  perWeek: number
  /** The tasks' names start with this. */
  task: string
}

export const VOID_ITEMS: readonly VoidItem[] = [
  { name: 'Void-Touched Potential', perWeek: 3, task: 'Potential of the Void' },
  { name: 'Void Fragment of the Beyond', perWeek: 2, task: 'Fragment of the Void' }
]

/** One handed to the character: which, when, and the boss whose task gave it, when the log said. */
export interface VoidGift {
  item: string
  at: number
  from?: string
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

export function readVoidLine(into: VoidLog, text: string, time: number): void {
  if (!text.startsWith('You') && !text.startsWith('--You')) return
  const t = TASK_RE.exec(text)
  if (t) {
    into.task = { name: t[1], boss: t[2], at: time }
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

/** This week's gifts of each Void item, oldest first. */
export function voidWeek(gifts: readonly VoidGift[], now: number = Date.now()): VoidWeek {
  const start = voidWeekStart(now)
  const items = VOID_ITEMS.map((v) => ({
    name: v.name,
    perWeek: v.perWeek,
    got: gifts
      .filter((g) => g.item === v.name && g.at >= start && g.at <= now)
      .sort((a, b) => a.at - b.at)
      .map((g) => (g.from ? { at: g.at, from: g.from } : { at: g.at }))
  }))
  return { start, end: voidWeekEnd(start), items }
}
