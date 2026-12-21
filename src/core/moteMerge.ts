import { addCounts, applyMarks, type MoteCounts, type MoteSession, type MoteState, MoteTracker } from './motes'

// Mote history is one record across characters: live tracking keeps whichever character's log is
// being watched. A rebuild reads every character's logs, so its result is merged into what is kept
// rather than replacing it: sessions the logs no longer hold (a deleted log, a manual session) stay.

/** One character's history as main's moteHistory scan rebuilt it from its logs. */
export interface CharacterScan {
  logPath: string
  stem: string
  /** This character's history on its own, as of its last line. */
  state: MoteState
  lastTime: number
  /** How far into the live log was read, to the end of the last whole line. */
  end: number
}

export interface MoteScanResult {
  characters: CharacterScan[]
  /** Every day any of the logs has a line on, "2026-09-24". */
  days: string[]
}

export interface RebuiltMotes {
  sessions: MoteSession[]
  daily: Record<string, MoteCounts>
  /** Fragments looted per day, as `daily`. */
  dailyFragments: Record<string, MoteCounts>
  /** Days the logs read have any line on: for those days the logs' counts are the truth. */
  days: string[]
  active: MoteSession | null
}

/**
 * Puts each character's rebuilt history together. Runs still open are closed as of each log's last
 * line, except the watched character's while the game is running: that one may still be going.
 */
export function combineScans(scan: MoteScanResult, watchedLog: string, gameRunning: boolean): RebuiltMotes {
  const sessions: MoteSession[] = []
  const daily: Record<string, MoteCounts> = {}
  const dailyFragments: Record<string, MoteCounts> = {}
  let active: MoteSession | null = null
  for (const c of scan.characters) {
    const watched = samePath(c.logPath, watchedLog)
    const state = closeOpenRun(c, !(watched && gameRunning))
    sessions.push(...state.sessions)
    if (watched) active = state.active
    for (const [day, counts] of Object.entries(state.daily)) addCounts((daily[day] ??= {}), counts)
    for (const [day, counts] of Object.entries(state.dailyFragments ?? {})) addCounts((dailyFragments[day] ??= {}), counts)
  }
  return { sessions, daily, dailyFragments, days: scan.days, active }
}

function closeOpenRun(c: CharacterScan, close: boolean): MoteState {
  const a = c.state.active
  if (!close || !a || a.kind === 'manual') return c.state
  const t = new MoteTracker(c.state, { onChange: () => {} })
  t.gameClosed(c.lastTime)
  return t.state
}

/**
 * Merges a rebuild into the kept history. A rebuilt run replaces any kept run of the same instance
 * that overlaps it in time; kept runs nothing rebuilt overlaps, and every manual session, stay.
 * Days the logs cover take the logs' counts; other days keep theirs. Merging the same rebuild
 * twice gives the same history.
 */
export function mergeRebuilt(current: MoteState, rebuilt: RebuiltMotes): MoteState {
  const overlaps = (a: MoteSession, b: MoteSession) => a.name === b.name && a.startedAt <= (b.endedAt ?? Infinity) && b.startedAt <= (a.endedAt ?? Infinity)
  const fresh = rebuilt.active ? [...rebuilt.sessions, rebuilt.active] : rebuilt.sessions
  const known = (s: MoteSession) => fresh.some((r) => overlaps(r, s))
  const kept = current.sessions.filter((s) => s.kind === 'manual' || !known(s))
  const sessions = [...rebuilt.sessions, ...kept].sort((a, b) => b.startedAt - a.startedAt || a.id.localeCompare(b.id))

  const covered = new Set(rebuilt.days)
  const days = (kept: Record<string, MoteCounts> | undefined, read: Record<string, MoteCounts>) => {
    const out: Record<string, MoteCounts> = {}
    for (const [day, counts] of Object.entries(kept ?? {})) if (!covered.has(day)) out[day] = counts
    for (const [day, counts] of Object.entries(read)) out[day] = counts
    return out
  }
  const daily = days(current.daily, rebuilt.daily)
  const dailyFragments = days(current.dailyFragments, rebuilt.dailyFragments)

  // A manual session is the player's own doing: it keeps running over the rebuilt history (it is in `manual`, carried as kept).
  const a = current.active
  const active = rebuilt.active ?? (a && !known(a) ? a : null)
  return applyMarks({ ...current, active, sessions, daily, dailyFragments, fragmentsByDay: true })
}

export function samePath(a: string, b: string): boolean {
  return !!a && a.toLowerCase() === b.toLowerCase()
}

/** Another PC's log as mote tracking has read it (mote-others.json). */
export interface OtherMoteMark {
  /** The file's identity, and how far into it was read. */
  id: string
  offset: number
  /** That log's own tracking: the run it is in, runs not handed over yet, and every mote it held per day. */
  state: MoteState
  /** Its last line's time. */
  lastTime: number
}

/**
 * Hands what another PC's log added over to the history kept here: its motes and fragments per day,
 * and runs that are over. A run already handed over (the same id) is not taken twice.
 */
export function absorbOther(current: MoteState, added: Record<string, MoteCounts>, runs: MoteSession[], addedFragments: Record<string, MoteCounts> = {}): MoteState {
  const plus = (kept: Record<string, MoteCounts>, more: Record<string, MoteCounts>) => {
    const out = { ...kept }
    for (const [day, counts] of Object.entries(more)) out[day] = addCounts({ ...out[day] }, counts)
    return out
  }
  const daily = plus(current.daily, added)
  const dailyFragments = Object.keys(addedFragments).length ? plus(current.dailyFragments ?? {}, addedFragments) : current.dailyFragments
  const known = new Set(current.sessions.map((s) => s.id))
  const fresh = runs.filter((s) => !known.has(s.id))
  const sessions = fresh.length ? [...fresh, ...current.sessions].sort((a, b) => b.startedAt - a.startedAt || a.id.localeCompare(b.id)) : current.sessions
  return applyMarks({ ...current, daily, ...(dailyFragments ? { dailyFragments } : {}), sessions })
}
