import { discordEscape } from './discord'

// Whether Legends' servers are up, as Daybreak's own status page (daybreakgames.com/status) has it.
// That page reads Daybreak's public census feed, and each server reports itself to it about once a
// minute, so it turns the moment a server unlocks: sooner than anyone can post on Discord. Legends'
// servers are the feed's game code `eqns`. Pure: the fetching is src/main/serverStatus.ts's.

/** The feed, Legends' servers only, with just what is shown. `s:dgc` is the status page's own service id. */
export const SERVER_STATUS_URL =
  'https://census.daybreakgames.com/s:dgc/json/get/global/game_server_status' + '?game_code=eqns&c:show=name,region_name,last_reported_state,last_reported_time&c:limit=100'

/** A server's state: up (the feed says low, medium or high: its population), locked (patching), down, or a word the feed has not used before. */
export type ServerState = 'up' | 'locked' | 'down' | 'unknown'

export interface ServerRow {
  /** "Neriak" */
  name: string
  /** "US English" */
  region: string
  state: ServerState
  /** The feed's own word: "low", "medium", "high", "locked", "down". */
  word: string
  /** When the server last reported itself (ms). */
  reportedAt: number
  /** The Test server: never one watched unless chosen by name. */
  test: boolean
}

/** What Live's card shows. */
export interface ServerStatusView {
  /** Legends' servers, live ones by name, Test last; empty before the first answer. */
  servers: ServerRow[]
  /** The servers an alert is given for, by name. */
  watched: string[]
  /** When the feed last answered (ms), or 0. */
  checkedAt: number
  /** What went wrong the last time it was asked, or empty. */
  error: string
  /** The last servers seen coming up while the app ran, and when; null before any. */
  lastUp: { names: string[]; at: number } | null
}

export function stateOf(word: string): ServerState {
  const w = word.trim().toLowerCase()
  if (w === 'low' || w === 'medium' || w === 'high') return 'up'
  if (w === 'locked' || w === 'down') return w
  return 'unknown'
}

/** The feed's answer as rows; null when it is not the feed's shape (an error page, a census error). */
export function parseServerStatus(json: unknown): ServerRow[] | null {
  if (typeof json !== 'object' || json === null) return null
  const list = (json as { game_server_status_list?: unknown }).game_server_status_list
  if (!Array.isArray(list)) return null
  const rows: ServerRow[] = []
  for (const s of list) {
    if (typeof s !== 'object' || s === null) continue
    const r = s as Record<string, unknown>
    const name = typeof r.name === 'string' ? r.name.trim() : ''
    if (!name) continue
    const word = typeof r.last_reported_state === 'string' ? r.last_reported_state : ''
    const secs = Number(r.last_reported_time)
    rows.push({
      name,
      region: typeof r.region_name === 'string' ? r.region_name : '',
      state: stateOf(word),
      word,
      reportedAt: Number.isFinite(secs) ? secs * 1000 : 0,
      test: /^test$/i.test(name)
    })
  }
  return rows.sort((a, b) => Number(a.test) - Number(b.test) || a.name.localeCompare(b.name))
}

/** "Juicebox_neriak" → "neriak": the server in a character key, or empty. */
export const serverOfCharacter = (characterKey: string): string => (characterKey.includes('_') ? characterKey.slice(characterKey.lastIndexOf('_') + 1) : '')

/**
 * The servers watched: the one named (the setting), else the server of the character being played,
 * else, with `any` or no character, every live one. Test only when named.
 */
export function watchedServers(rows: readonly ServerRow[], setting: string, characterKey: string): string[] {
  const live = rows.filter((r) => !r.test)
  if (setting !== 'any') {
    const want = (setting || serverOfCharacter(characterKey)).toLowerCase()
    const one = rows.find((r) => r.name.toLowerCase() === want)
    if (one) return [one.name]
  }
  return live.map((r) => r.name)
}

/**
 * The watched servers that came up between two answers: down or locked before, up now. A server not
 * seen before (the first answer since the app started) comes up for no one: it was already up.
 */
export function cameUp(before: readonly ServerRow[], now: readonly ServerRow[], watched: readonly string[]): string[] {
  const was = new Map(before.map((r) => [r.name, r.state]))
  return now.filter((r) => watched.includes(r.name) && r.state === 'up' && (was.get(r.name) === 'locked' || was.get(r.name) === 'down')).map((r) => r.name)
}

/** "Neriak", "Halas and Neriak", "Freeport, Halas and 4 more". */
export function serverNames(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' and ')
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`
}

const isAre = (names: readonly string[]) => (names.length === 1 ? 'is' : 'are')

/** What is said, shown and sent when servers come up. */
export function serverUpTexts(names: readonly string[]): { title: string; spoken: string; discord: string } {
  const who = serverNames(names)
  return {
    title: `${who} ${isAre(names)} up`,
    spoken: `EverQuest Legends: ${who} ${isAre(names)} up.`,
    discord: `**${discordEscape(who)}** ${isAre(names)} up: EverQuest Legends is open.`
  }
}
