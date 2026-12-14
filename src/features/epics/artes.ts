import { zoneEntered, type LogLine } from '../../core/logLine'
import { baseZone, zoneKey } from '../../core/zones'

// Goals › Quests › Artes: the three Arte tasks of Rulers of Kunark (2026-12-08). Each is begun by reading
// a "Treatise on the … Arte" bought from a forbidden scribe in Cabilis, and is a run of named kills done
// in order: the task window shows the next one only once the one before is done ("???" past it), so
// nothing lists them all. What is known, from where:
//   - Unyielding: all six, from a player's own log (2026-12-12), each kill the "You have slain …" line
//     that follows its "Your task 'Arte of the Unyielding' has been updated.";
//   - Summoner: the first two from eqlwiki's Summoner Arte Quest (revision 204097), the other four from
//     a player's walkthrough video (its chapters and its quest journal on screen: Kaesora, Lake of Ill
//     Omen, Karnor's Castle, The Ruins of Sebilis), the names checked against SEQO's kills there;
//   - Triumvirate: the first two from a player's own log (2026-12-12), all six from the same player's task
//     window (2026-12-14: its Task Progression lists each step done with its zone), the names checked
//     against SEQO's kills.
// A step not known here is filled in from the character's own log as it is done: the zone it was in and
// the kill that the update line names. The game prints no step's name, so a log reveals a step only
// once it is done.
//
// The log's lines (eqstr 16000+ is Legends' own; none of these is in the client's string files):
//   You have been assigned the task 'Arte of the Summoner'.
//   Your task 'Arte of the Summoner' has been updated.
//   You have slain Grachnist the Destroyer!            (right after the update, the same second)
//   You have learned the Unyielding Arte.

/** The three Artes. */
export const ARTE_NAMES = ['Summoner', 'Triumvirate', 'Unyielding'] as const
export type ArteName = (typeof ARTE_NAMES)[number]

/** One step: who to slay and where; either may be unknown. */
export interface ArteStep {
  mob?: string
  /** The zone as the game names it on zoning in ("The Temple of Droga"). */
  zone?: string
  /** Where in the zone, when a source says. */
  note?: string
  /** Where it is known from. */
  source: 'wiki' | 'video' | 'log' | 'window' | 'yours'
}

export interface ArteData {
  name: ArteName
  /** What the Arte does, as eqlwiki's Stances & Invocations has it. */
  does: string
  /** Who may use it: "All classes", or the classes. */
  classes: string
  /** The steps in order; one unknown is { source } alone. */
  steps: readonly ArteStep[]
  /** Whether the number of steps is known. */
  countKnown: boolean
}

/** Kunark's zones as the game names them on zoning in: what a step's zone may be typed as. */
export const KUNARK_ZONES = [
  'The Burning Woods',
  'Cabilis',
  'Chardok',
  'The City of Mist',
  'The Crypt of Dalnir',
  'The Dreadlands',
  'The Emerald Jungle',
  'The Field of Bone',
  'Firiona Vie',
  'Frontier Mountains',
  'Howling Stones',
  'Kaesora',
  "Karnor's Castle",
  "Kurn's Tower",
  'Lake of Ill Omen',
  'The Mines of Nurga',
  'The Overthere',
  'The Ruins of Sebilis',
  'The Skyfire Mountains',
  'The Swamp of No Hope',
  'The Temple of Droga',
  'Timorous Deep',
  "Trakanon's Teeth",
  "Veeshan's Peak",
  'Veksar',
  'The Warsliks Woods'
] as const

/** Where the books are sold. */
export const ARTE_SCRIBE = { npc: 'a forbidden scribe', zone: 'Cabilis', loc: '-101, 638' }

export const ARTES: readonly ArteData[] = [
  {
    name: 'Summoner',
    does: 'Allows multiple pets based on the number of pet classes in your loadout.',
    classes: 'Beastlord, Enchanter, Magician, Necromancer',
    countKnown: true,
    steps: [
      { mob: 'Atheling Plague', zone: 'The Burning Woods', note: "by Chardok's walls", source: 'wiki' },
      { mob: 'Soothsayer Dregzak', zone: 'The Temple of Droga', source: 'wiki' },
      { mob: 'Xalgoz', zone: 'Kaesora', source: 'video' },
      { mob: 'Chancellor of Di`Zok', zone: 'Lake of Ill Omen', source: 'video' },
      { mob: 'Caller of Sathir', zone: "Karnor's Castle", source: 'video' },
      { mob: 'Emperor Chottal', zone: 'The Ruins of Sebilis', note: 'the end of the crypt, on the first level', source: 'video' }
    ]
  },
  {
    name: 'Triumvirate',
    does: 'Increases accuracy by 15%, reduces damage by 15%, reduces detrimental spell resists by 35%, adds a 25% chance to resist loss of control effects; doubles HP regeneration out of combat.',
    classes: 'All classes',
    countKnown: true,
    steps: [
      { mob: 'Kerosh Blackhand', zone: 'The Field of Bone', source: 'log' },
      { mob: 'the Kly Overseer', zone: 'The Crypt of Dalnir', source: 'log' },
      { mob: 'a goblin bodyguard', zone: 'The Temple of Droga', source: 'window' },
      { mob: 'a drolvarg pawbuster', zone: "Karnor's Castle", source: 'window' },
      { mob: 'Tzirathk', zone: 'The City of Mist', source: 'window' },
      { mob: 'the myconid spore king', zone: 'The Ruins of Sebilis', source: 'window' }
    ]
  },
  {
    name: 'Unyielding',
    does: 'Reduces damage by 55% and gives immunity to loss of control effects, but movement speed is reduced by 33%. Endurance costs are 5% less than defensive stance.',
    classes: 'Berserker, Monk, Paladin, Rogue, Shadow Knight, Warrior',
    countKnown: true,
    steps: [
      { mob: 'Grachnist the Destroyer', zone: 'The Warsliks Woods', source: 'log' },
      { mob: 'Chief RokGus', zone: 'The Temple of Droga', source: 'log' },
      { mob: 'a black reaver', zone: 'The City of Mist', source: 'log' },
      { mob: 'Knight of Sathir', zone: "Karnor's Castle", source: 'log' },
      { mob: 'Skeletal Procurator', zone: 'Howling Stones', source: 'log' },
      { mob: 'Baron Yosig', zone: 'The Ruins of Sebilis', source: 'log' }
    ]
  }
]

// ---- The log ----

/** One update the log saw: when, in which zone, and the kill that made it (the slain line after it). */
export interface ArteUpdate {
  at: number
  zone: string
  mob?: string
}

/** One Arte as a stretch of log saw it. */
export interface ArteRun {
  /** When it was last assigned (a new assignment starts the steps over). */
  assigned?: number
  /** The updates since, in order. */
  updates: ArteUpdate[]
  /** When it was learned. */
  learned?: number
}

/** A stretch of log's Arte lines (a LogHistory consumer's value). */
export type ArteTally = Partial<Record<ArteName, ArteRun>>

export const emptyArteTally = (): ArteTally => ({})

const ASSIGNED = /^You have been assigned the task 'Arte of the (\w+)'\.$/
const UPDATED = /^Your task 'Arte of the (\w+)' has been updated\.$/
const LEARNED = /^You have learned the (\w+) Arte\.$/
const SLAIN_BY_YOU = /^You have slain (.+)!$/
const SLAIN = /^(.+?) has been slain by .+!$/
/** The kill that made an update is said within this long after it. */
const SLAIN_WITHIN_MS = 5000

const isArte = (n: string): n is ArteName => (ARTE_NAMES as readonly string[]).includes(n)

/** A reader for one stretch of log: the zone it is in, and the update still waiting for its kill. */
export function arteReader(): (line: LogLine, into: ArteTally) => void {
  let zone = ''
  let waiting: { name: ArteName; i: number; at: number } | null = null
  return (line, into) => {
    const text = line.text
    const z = zoneEntered(text)
    if (z) {
      zone = baseZone(z)
      waiting = null
      return
    }
    if (waiting) {
      if (line.time - waiting.at > SLAIN_WITHIN_MS) waiting = null
      else {
        const m = SLAIN_BY_YOU.exec(text) ?? SLAIN.exec(text)
        if (m) {
          const u = into[waiting.name]?.updates[waiting.i]
          if (u) u.mob = m[1]
          waiting = null
          return
        }
      }
    }
    let m: RegExpExecArray | null
    if ((m = UPDATED.exec(text)) && isArte(m[1])) {
      const run = (into[m[1]] ??= { updates: [] })
      run.updates.push({ at: line.time, zone })
      waiting = { name: m[1], i: run.updates.length - 1, at: line.time }
    } else if ((m = ASSIGNED.exec(text)) && isArte(m[1])) {
      into[m[1]] = { assigned: line.time, updates: [] }
      waiting = null
    } else if ((m = LEARNED.exec(text)) && isArte(m[1])) (into[m[1]] ??= { updates: [] }).learned = line.time
  }
}

/** Every stretch's tally as one, the stretches oldest first: an assignment starts an Arte over. */
export function joinArteTallies(stretches: readonly ArteTally[]): ArteTally {
  const out: ArteTally = {}
  for (const s of stretches)
    for (const name of ARTE_NAMES) {
      const r = s[name]
      if (!r) continue
      const had = out[name]
      out[name] =
        r.assigned !== undefined || !had
          ? { ...r, updates: [...r.updates] }
          : { ...had, updates: [...had.updates, ...r.updates], ...(r.learned !== undefined ? { learned: r.learned } : {}) }
    }
  return out
}

// ---- What the page shows ----

export interface ArteStepView extends ArteStep {
  n: number
  done: boolean
  /** When the log saw it done. */
  at?: number
  /** Its zone is one the player typed. */
  typed?: boolean
}

export interface ArteView {
  name: ArteName
  does: string
  classes: string
  status: 'not started' | 'in progress' | 'learned'
  done: number
  total: number
  countKnown: boolean
  steps: ArteStepView[]
  /** When it was assigned, and learned. */
  assigned?: number
  learned?: number
}

/** Zones the player typed for steps not known here (from the task window), by Arte and step number. */
export type ArteZones = Partial<Record<ArteName, Record<number, string>>>

/** The views with the zones the player typed put on steps that have none. */
export function withTypedZones(views: readonly ArteView[], typed: ArteZones): ArteView[] {
  return views.map((v) => ({
    ...v,
    steps: v.steps.map((s) => {
      const z = typed[v.name]?.[s.n]?.trim()
      return s.zone || !z ? s : { ...s, zone: z, typed: true }
    })
  }))
}

/** Each Arte's steps with what the log says is done; a step not known here takes the zone and kill the log saw. */
export function arteViews(log: ArteTally, data: readonly ArteData[] = ARTES): ArteView[] {
  return data.map((a) => {
    const run = log[a.name]
    const learned = run?.learned
    const done = learned !== undefined ? a.steps.length : Math.min(run?.updates.length ?? 0, a.steps.length)
    const steps = a.steps.map((s, i): ArteStepView => {
      const seen = run?.updates[i]
      const fill = !s.mob && seen?.mob ? { mob: seen.mob, zone: seen.zone || s.zone, source: 'yours' as const } : {}
      return { ...s, ...fill, n: i + 1, done: i < done, ...(seen ? { at: seen.at } : {}) }
    })
    return {
      name: a.name,
      does: a.does,
      classes: a.classes,
      status: learned !== undefined ? 'learned' : run ? 'in progress' : 'not started',
      done,
      total: a.steps.length,
      countKnown: a.countKnown,
      steps,
      ...(run?.assigned !== undefined ? { assigned: run.assigned } : {}),
      ...(learned !== undefined ? { learned } : {})
    }
  })
}

// ---- The route ----

/**
 * Kunark's zone lines, as the game's own map files draw them (LT's World Map, read 2026-12-14): each pair
 * is one walk across a zone line. What the route counts as running.
 */
export const KUNARK_WAYS: readonly (readonly [string, string])[] = [
  ['The Burning Woods', 'Chardok'],
  ['The Burning Woods', 'The Dreadlands'],
  ['The Burning Woods', 'Frontier Mountains'],
  ['The Burning Woods', 'The Skyfire Mountains'],
  ['Cabilis West', 'Lake of Ill Omen'],
  ['Cabilis West', 'The Warsliks Woods'],
  ['Cabilis', 'Cabilis West'],
  ['Cabilis', 'The Field of Bone'],
  ['Cabilis', 'The Swamp of No Hope'],
  ['The City of Mist', 'The Emerald Jungle'],
  ['The Crypt of Dalnir', 'The Warsliks Woods'],
  ['The Dreadlands', 'Frontier Mountains'],
  ['The Dreadlands', "Karnor's Castle"],
  ['The Dreadlands', "Tomar's Terrorfields"],
  ['The Emerald Jungle', 'The Field of Bone'],
  ['The Emerald Jungle', "Trakanon's Teeth"],
  ['The Field of Bone', 'Kaesora'],
  ['The Field of Bone', "Kurn's Tower"],
  ['The Field of Bone', 'The Swamp of No Hope'],
  ['The Field of Bone', 'The Warsliks Woods'],
  ['Frontier Mountains', 'Lake of Ill Omen'],
  ['Frontier Mountains', 'The Mines of Nurga'],
  ['Frontier Mountains', 'The Overthere'],
  ['Frontier Mountains', 'The Temple of Droga'],
  ['Howling Stones', 'The Overthere'],
  ['Lake of Ill Omen', "Tomar's Terrorfields"],
  ['Lake of Ill Omen', 'Veksar'],
  ['Lake of Ill Omen', 'The Warsliks Woods'],
  ['The Mines of Nurga', 'The Temple of Droga'],
  ['The Overthere', 'The Skyfire Mountains'],
  ['The Overthere', 'The Warsliks Woods'],
  ['The Ruins of Sebilis', "Trakanon's Teeth"],
  ['The Skyfire Mountains', "Veeshan's Peak"],
  ['The Swamp of No Hope', "Tomar's Terrorfields"],
  ['The Swamp of No Hope', "Trakanon's Teeth"]
]

/** Where the route begins when the page does not know where you are: the scribe's city. */
export const ROUTE_FROM = ARTE_SCRIBE.zone

/** Zone lines between two zones neither of which is in KUNARK_WAYS (a zone typed in from elsewhere): a guess. */
const FAR = 4

const WAY_NAMES = new Map(KUNARK_WAYS.flat().map((z) => [zoneKey(z), z]))
const NEXT_TO = new Map<string, string[]>()
for (const [a, b] of KUNARK_WAYS) {
  NEXT_TO.set(zoneKey(a), [...(NEXT_TO.get(zoneKey(a)) ?? []), zoneKey(b)])
  NEXT_TO.set(zoneKey(b), [...(NEXT_TO.get(zoneKey(b)) ?? []), zoneKey(a)])
}

/** Whether a zone is one of KUNARK_WAYS': where the route can begin. */
export const onKunarkWays = (zone: string): boolean => NEXT_TO.has(zoneKey(zone))

/** The fewest zone lines from one zone to another, and the zones walked through between them (zoneKeys in, names out). */
function walk(from: string, to: string): { lines: number; through: string[] } {
  if (from === to) return { lines: 0, through: [] }
  if (!NEXT_TO.has(from) || !NEXT_TO.has(to)) return { lines: FAR, through: [] }
  const back = new Map<string, string>([[from, '']])
  const queue = [from]
  while (queue.length) {
    const z = queue.shift()!
    for (const n of NEXT_TO.get(z) ?? [])
      if (!back.has(n)) {
        back.set(n, z)
        queue.push(n)
      }
  }
  if (!back.has(to)) return { lines: FAR, through: [] }
  const path: string[] = []
  for (let z = back.get(to)!; z && z !== from; z = back.get(z)!) path.unshift(WAY_NAMES.get(z) ?? z)
  return { lines: path.length + 1, through: path }
}

/**
 * Where a wizard's and a druid's ports land in Kunark, as the game's spell file has them (LT's World Map,
 * read 2026-12-14): one zone each, so one hop from anywhere (Dan: "Use wizard and druid ports to make the
 * travel faster").
 */
export const KUNARK_PORTS: readonly { zone: string; druid: string; wizard: string }[] = [
  { zone: 'The Dreadlands', druid: 'Ring of the Combines, Circle of the Combines', wizard: 'Combine Gate, Combine Portal' },
  { zone: 'The Emerald Jungle', druid: 'Wind of the South', wizard: "Markar's Relocation" },
  { zone: 'The Skyfire Mountains', druid: 'Wind of the North', wizard: "Tishan's Relocation" }
]

/** One way from zone to zone: a port first (into `port`), or none, and then the zones run through. */
interface Leg {
  lines: number
  port?: string
  through: string[]
}

/** The quickest way from one zone to another: walked, or a port (taken as one zone line) and walked from where it lands. Walking wins a tie. */
function travel(from: string, to: string, ports: boolean): Leg {
  let best: Leg = walk(from, to)
  if (!ports) return best
  for (const p of KUNARK_PORTS) {
    const at = zoneKey(p.zone)
    if (at === from) continue
    const w = walk(at, to)
    if (1 + w.lines < best.lines) best = { lines: 1 + w.lines, port: p.zone, through: w.through }
  }
  return best
}

/** One stop of the route: a zone, how it is reached from the stop before, and the steps done there, in order. */
export interface RouteStop {
  zone: string
  /** Zone lines crossed to get here from the stop before (or where the route begins). */
  lines: number
  /** The zones run through on the way, in order: after the port, when it begins with one. */
  through: string[]
  /** The zone a port takes you to first, when porting is quicker (KUNARK_PORTS). */
  port?: string
  steps: { arte: ArteName; n: number; mob?: string; note?: string }[]
}

export interface ArteRoute {
  /** Where it begins. */
  from: string
  stops: RouteStop[]
  /** Zone lines crossed in all. */
  lines: number
  /** Artes the route stops short in: the step it reaches next has no known zone. */
  blocked: { arte: ArteName; n: number }[]
}

/**
 * The least running that finishes every Arte asked for, each in its own order: the fewest zone lines
 * crossed from `from` (KUNARK_WAYS), a port counting as one when `ports` (KUNARK_PORTS), and of those the
 * fewest stops. A search over how far each Arte has
 * got and where you stand (7³ × the zones). At a stop every Arte whose next step is there does it, and
 * the step after too when that is there as well. A zone with a step that the way runs through anyway is
 * a stop at no cost, so the search finds that too.
 * An Arte stops at the first step whose zone is not known; ties go to the Arte listed first, so the
 * route is the same each time.
 */
export function arteRoute(
  views: readonly ArteView[],
  which: readonly ArteName[] = ARTE_NAMES,
  from: string = ROUTE_FROM,
  /** Whether wizard and druid ports may be taken (KUNARK_PORTS), each as one zone line. */
  ports = false
): ArteRoute {
  const runs = views.filter((v) => which.includes(v.name) && v.status !== 'learned')
  // Each Arte's steps still to do, up to the first with no zone.
  const todo = runs.map((v) => {
    const left = v.steps.slice(v.done)
    const stop = left.findIndex((s) => !s.zone)
    return { v, steps: stop < 0 ? left : left.slice(0, stop), blockedAt: stop < 0 ? null : v.done + stop + 1 }
  })
  const zoneAt = (i: number, p: number) => {
    const s = todo[i].steps[p]
    return s?.zone ? zoneKey(s.zone) : null
  }
  /** Where every Arte has got after a stop in `zone`. */
  const after = (pos: number[], zone: string) =>
    pos.map((p, i) => {
      let q = p
      while (zoneAt(i, q) === zone) q++
      return q
    })
  // Zone lines weigh far more than stops: a stop saved never costs a line.
  const STOP = 1 / 64
  const memo = new Map<string, { cost: number; zone: string | null }>()
  const keyOf = (pos: number[], at: string) => `${pos.join(',')}@${at}`
  const best = (pos: number[], at: string): number => {
    const k = keyOf(pos, at)
    const had = memo.get(k)
    if (had) return had.cost
    const zones = [...new Set(pos.map((p, i) => zoneAt(i, p)).filter((z): z is string => !!z))]
    let pick: { cost: number; zone: string | null } = { cost: 0, zone: null }
    if (zones.length) {
      pick = { cost: Infinity, zone: null }
      for (const z of zones) {
        const c = travel(at, z, ports).lines + STOP + best(after(pos, z), z)
        if (c < pick.cost - 1e-9) pick = { cost: c, zone: z }
      }
    }
    memo.set(k, pick)
    return pick.cost
  }
  const stops: RouteStop[] = []
  let pos = todo.map(() => 0)
  let at = zoneKey(from)
  best(pos, at)
  for (;;) {
    const z = memo.get(keyOf(pos, at))?.zone
    if (!z) break
    const next = after(pos, z)
    const steps = todo.flatMap((t, i) =>
      t.steps.slice(pos[i], next[i]).map((s, j) => ({ arte: t.v.name, n: t.v.done + pos[i] + j + 1, ...(s.mob ? { mob: s.mob } : {}), ...(s.note ? { note: s.note } : {}) }))
    )
    const named = todo.flatMap((t, i) => t.steps.slice(pos[i], next[i]).map((s) => s.zone ?? ''))[0] ?? z
    const w = travel(at, z, ports)
    stops.push({ zone: named, lines: w.lines, through: w.through, ...(w.port ? { port: w.port } : {}), steps })
    pos = next
    at = z
    if (!memo.has(keyOf(pos, at))) best(pos, at)
  }
  const blocked = todo.flatMap((t) => (t.blockedAt !== null ? [{ arte: t.v.name, n: t.blockedAt }] : []))
  return { from: WAY_NAMES.get(zoneKey(from)) ?? from, stops, lines: stops.reduce((n, s) => n + s.lines, 0), blocked }
}
