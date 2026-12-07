import { itemKey, mergeLevel, type Inventory } from './inventory'
import type { SweepResult } from './trioSweep'

// What can go from the Storage window (Gear › What can go's every-trio sweep, core/trioSweep.ts): the game's
// Storage › Equipment and › Exaltations tabs are scrolling lists the client fills itself, so a mark cannot
// sit on an item's row (a label pinned to a row stays put when the list scrolls). A skin that says
// `storageMarks` in its legends-tracker.json (src/core/skinBuild.ts) instead draws a panel beside each
// list naming the items no trio's best set wears, from STORAGE_MARKS_FILE in its folder, which the
// Optimize tab writes before it runs the rebuild:
//
//   { "version": 1, "character": "Tester", "searches": 2240,
//     "tabs": { "equipment": { "total": 138, "kept": 40, "go": [{ "name": "Gladius", "count": 1 }] },
//               "exaltations": { "total": 24, "kept": 9, "go": [{ "name": "Gladius (Exaltation)", "count": 2 }] } } }
//
// An item the sweep did not judge (no wiki page, not gear) is neither kept nor listed: total less kept
// less what can go. A spare of something worn below +10 is kept, to merge it up (gearJudge.ts's fodder).

/** An item that can go, and how many copies of it the tab holds. */
export interface GoItem {
  name: string
  count: number
}

export interface StorageTabMarks {
  total: number
  kept: number
  go: GoItem[]
}

export interface StorageMarks {
  version: 1
  character: string
  searches: number
  tabs: { equipment: StorageTabMarks; exaltations: StorageTabMarks }
}

const MAX_GO = 400
const MAX_NAME = 80

/** Whether `name` is a spare of a worn item that it can still merge up. */
export function isMergeSpare(name: string, worn: readonly string[]): boolean {
  const k = itemKey(name)
  return worn.some((w) => itemKey(w) === k && mergeLevel(w) < 10)
}

/** The Storage tabs' verdicts from a sweep: per tab, what it keeps and what can go (by name, A to Z). */
export function storageMarksOf(sweep: SweepResult, keyRing: Inventory['keyRing'], character: string, worn: readonly string[] = []): StorageMarks {
  const judged = new Set(sweep.judged)
  const tab = (kind: string): StorageTabMarks => {
    const items = keyRing.filter((k) => k.kind === kind)
    const go = new Map<string, number>()
    let kept = 0
    for (const k of items) {
      if (sweep.keep[k.name] !== undefined || isMergeSpare(k.name, worn)) kept++
      else if (judged.has(k.name)) go.set(k.name, (go.get(k.name) ?? 0) + 1)
    }
    return { total: items.length, kept, go: [...go].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)) }
  }
  return { version: 1, character, searches: sweep.searches, tabs: { equipment: tab('Equipment'), exaltations: tab('Augmentation') } }
}

/** Plain text held to `max` characters, no control characters; '' for anything else. */
function text(v: unknown, max = MAX_NAME): string {
  if (typeof v !== 'string') return ''
  return [...v]
    .filter((c) => c.charCodeAt(0) >= 32)
    .join('')
    .trim()
    .slice(0, max)
    .trim()
}

const count = (v: unknown, max = 100_000): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0)

function sanitizeTab(v: unknown): StorageTabMarks {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  const go = (Array.isArray(o.go) ? o.go : []).slice(0, MAX_GO).flatMap((x): GoItem[] => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return []
    const g = x as Record<string, unknown>
    const name = text(g.name)
    return name ? [{ name, count: Math.max(1, count(g.count, 1000)) }] : []
  })
  const listed = go.reduce((n, g) => n + g.count, 0)
  const kept = count(o.kept)
  return { total: Math.max(count(o.total), kept + listed), kept, go }
}

/** Marks as the skin may be given them, whatever the renderer sent; null when they are not marks at all. */
export function sanitizeStorageMarks(v: unknown): StorageMarks | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const tabs = o.tabs && typeof o.tabs === 'object' && !Array.isArray(o.tabs) ? (o.tabs as Record<string, unknown>) : {}
  return {
    version: 1,
    character: text(o.character, 64),
    searches: count(o.searches),
    tabs: { equipment: sanitizeTab(tabs.equipment), exaltations: sanitizeTab(tabs.exaltations) }
  }
}
