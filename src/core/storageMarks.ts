import type { Plan } from './gearOptimizer'

// Best in slot in the Storage window (Gear › Optimize): the game's Storage › Equipment and › Exaltations
// tabs are scrolling lists the client fills itself, so a mark cannot sit on an item's row (a label pinned
// to a row stays put when the list scrolls). A skin that says `storageMarks` in its legends-tracker.json
// (src/core/skinBuild.ts) instead draws a panel beside each list naming what the optimiser's best set
// takes from it and where it goes, from STORAGE_MARKS_FILE in its folder, which the Optimize tab writes
// before it runs the rebuild:
//
//   { "version": 1, "character": "Tester", "equipment": [{ "name": "Painbringer +8", "slot": "Primary" }],
//     "exaltations": [{ "name": "Fluxbladed Axe (Exaltation)", "slot": "Primary", "kind": "proc" }],
//     "totals": { "equipment": 138, "exaltations": 24 } }

/** A stored piece the best set wears, and the slot it goes in. */
export interface StoredPick {
  name: string
  slot: string
}

/** A stored exaltation the best set uses: the slot of the piece it goes in, and which of its slots. */
export interface StoredExaltPick extends StoredPick {
  kind: 'focus' | 'worn' | 'proc'
}

export interface StorageMarks {
  version: 1
  character: string
  equipment: StoredPick[]
  exaltations: StoredExaltPick[]
  /** Items on each tab, the export's count: the panel says how many the set leaves. */
  totals: { equipment: number; exaltations: number }
}

const MAX_PICKS = 30
const MAX_NAME = 80
const KINDS = new Set(['focus', 'worn', 'proc'])

/** What `plan` takes from Storage: its stored pieces and the stored exaltations put in any piece, slot by slot. */
export function storageMarksOf(plan: Plan, character: string, totals: StorageMarks['totals']): StorageMarks {
  const equipment: StoredPick[] = []
  const exaltations: StoredExaltPick[] = []
  plan.after.forEach((p, i) => {
    if (!p) return
    const slot = plan.slots[i]
    const piece = p.host ?? p
    if (piece.from === 'storage') equipment.push({ name: piece.item.name, slot })
    if (p.exalt?.from === 'storage' && p.exaltSlot) exaltations.push({ name: p.exalt.item.name, slot, kind: p.exaltSlot })
  })
  return { version: 1, character, equipment, exaltations, totals }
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

const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10000 ? v : 0)

/** Marks as the skin may be given them, whatever the renderer sent; null when they are not marks at all. */
export function sanitizeStorageMarks(v: unknown): StorageMarks | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const picks = (list: unknown): Record<string, unknown>[] =>
    Array.isArray(list) ? list.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)).slice(0, MAX_PICKS) : []
  const equipment = picks(o.equipment).flatMap((x): StoredPick[] => {
    const name = text(x.name)
    const slot = text(x.slot, 20)
    return name && slot ? [{ name, slot }] : []
  })
  const exaltations = picks(o.exaltations).flatMap((x): StoredExaltPick[] => {
    const name = text(x.name)
    const slot = text(x.slot, 20)
    return name && slot && typeof x.kind === 'string' && KINDS.has(x.kind) ? [{ name, slot, kind: x.kind as StoredExaltPick['kind'] }] : []
  })
  const t = o.totals && typeof o.totals === 'object' ? (o.totals as Record<string, unknown>) : {}
  return {
    version: 1,
    character: text(o.character, 64),
    equipment,
    exaltations,
    totals: { equipment: Math.max(count(t.equipment), equipment.length), exaltations: Math.max(count(t.exaltations), exaltations.length) }
  }
}
