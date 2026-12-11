// The best way to wear what a character already owns: every piece they carry, bank or wear, tried in
// every slot it fits (Legends' two Any slots take anything), scored with the finder's weights plus
// what the focus effects worn are worth. A local search from what is worn now: move one piece into a
// slot (swapping, or refilling the slot it left), keep the move that adds most, repeat until no move
// adds anything.
//
// Only one haste item is needed: the best worn is all that counts. One move at a time cannot trade the
// haste gloves for a haste belt so that better gloves can go on (the belt alone costs the old belt,
// the gloves alone cost the haste), so the search is run again with each haste item owned as the one,
// the rest of the set free to drop its haste, and the best set of the lot is kept.
//
// Worn mana and endurance regen stop at 15 each (WORN_REGEN_CAP): they are counted for the whole set,
// up to the cap, so regen past it is worth nothing and a piece carrying it is judged on the rest.
//
// Gear on the pet counts as owned. Exaltations kept in Storage may go into a piece's focus, worn or
// proc slot: each is tried as an exalted copy of every piece of its own slot kind that one of the
// character's classes may wear with it (the piece and the exaltation share the class), bringing its focus,
// worn effect or proc in place of the piece's own, and a set wears a piece once (as it is or exalted)
// and uses each exaltation once. The focus of any item owned can be made into an exaltation too, the
// item kept, and goes the same way (Exaltation.fromItem). Worn effects count once however many carry
// them, wherever worn; a proc counts on a weapon in Primary or Secondary.
//
// A piece may be locked into a slot: it stays there (exalted, if an exaltation is worth putting in it),
// no other slot takes it, and the rest of the set is worn around it.

import { itemKey, storedEquipment, type Inventory, type InvItem, type ItemStats } from './inventory'
import {
  ANY_SLOT,
  canWear,
  handsWeaponRatio,
  isArchery,
  isTwoHanded,
  itemOnlyWeights,
  regenGain,
  regenSum,
  regenWorth,
  score,
  weightsForSlot,
  type HandWeights,
  type Restrictions,
  type Wearer,
  type Weights
} from './gearFinder'
import { offHandProcShare, procRateFactor } from './itemEffects'

/** Every slot gear is worn in, one entry per slot: two ears, two wrists, two rings, two Any slots. */
export const SLOT_LAYOUT = [
  'Head',
  'Face',
  'Ear',
  'Ear',
  'Neck',
  'Shoulders',
  'Back',
  'Arms',
  'Chest',
  'Wrist',
  'Wrist',
  'Hands',
  'Fingers',
  'Fingers',
  'Waist',
  'Legs',
  'Feet',
  'Primary',
  'Secondary',
  'Range',
  'Any Slot',
  'Any Slot'
]

/**
 * Where a piece is now; 'looted' is one the log saw kept on looting since the inventory export,
 * 'collection' one kept in the game's Collections (taken out to be worn; Goals › Collections says which,
 * the inventory export never lists them), and 'catalog' one the character does not own, from the wiki
 * (the optimizer's all-gear mode).
 */
export type PieceSource = 'worn' | 'bags' | 'bank' | 'sharedBank' | 'storage' | 'pet' | 'looted' | 'collection' | 'catalog'

export interface Piece {
  item: InvItem
  from: PieceSource
  key: string
  /** What the wiki says may wear it; null when it has no page, and then it stays where it is. */
  r: Restrictions | null
  stats: ItemStats | null
  /** Its focus effect and its exaltations'. */
  foci: string[]
  /** Its worn effect and combat proc (its exaltations' in their place); absent for none. */
  worn?: string[]
  procs?: string[]
  /** Its proc's rate bonus in percent ("Rate +64%"); absent for none. */
  procRate?: number
  lore: boolean
  /** For an exalted copy: the exaltation put in it, the slot it goes in, and the piece it is a copy of. */
  exalt?: Exaltation
  exaltSlot?: ExaltSlot
  host?: Piece
}

/** An exaltation slot: 7 focus, 9 worn, 10 proc. */
export type ExaltSlot = 'focus' | 'worn' | 'proc'

/**
 * An exaltation the character keeps, free to put in a piece's focus, worn or proc slot; or one they
 * could make from an item they own (`fromItem`): any item's focus can be made into an exaltation and
 * the item stays (Dan, 2026-12-10), so an owned focus goes on whichever piece of its kind is best.
 */
export interface Exaltation {
  item: InvItem
  from: PieceSource
  /** What the item it was made from carries: a slot of each kind takes that one of it. '' for none. */
  focus: string
  worn?: string
  proc?: string
  procRate?: number
  /**
   * What the item it was made from may be worn by: its slot words ("FINGER", "CHEST") say which
   * pieces it goes in (one of the same kind), its classes, race and level who may use it.
   */
  r: Restrictions
  /** Not made yet: the focus of `item`, an item the character owns, which stays when it is made. */
  fromItem?: boolean
}

/** What worn effects and procs are worth, in the weights' terms. */
export interface EffectValue {
  /** Worn effects worn together; one worn twice counts once. */
  worn: (names: string[]) => number
  /** One proc on one weapon in hand. */
  proc: (name: string) => number
}

export interface OptimizeOptions {
  pieces: Piece[]
  wearer: Wearer
  weights: Weights
  twoHanders: boolean
  focusValue: (names: string[]) => number
  /** Worn effects and procs; left out, they count for nothing. */
  effects?: EffectValue
  /** Where the search starts, one entry per slot; what is worn when absent. */
  from?: (Piece | null)[]
  /** Exaltations kept, to try in pieces' focus, worn and proc slots. */
  exaltations?: Exaltation[]
  /** How much each hand's weapon counts, from how often it swings; alike when absent. */
  hands?: HandWeights | null
  /** Pieces to keep in a slot, by the slot's index in SLOT_LAYOUT, whatever the weights say. */
  locks?: GearLock[]
  /**
   * Worth worked out by an earlier search, to use again: only for searches with the same weights,
   * hands, focusValue and effects (judging in the round runs one per candidate, LT-391).
   */
  cache?: OptimizerCache
}

/** What a search works out piece by piece and set by set, kept for the next search alike. */
export interface OptimizerCache {
  /** A piece's score in each slot, by the slot's index. */
  score: Map<Piece, number[]>
  /** Foci worn together, worn effects together, a proc: by their names. */
  focus: Map<string, number>
  worn: Map<string, number>
  proc: Map<string, number>
}

export const optimizerCache = (): OptimizerCache => ({ score: new Map(), focus: new Map(), worn: new Map(), proc: new Map() })

export interface GearLock {
  slot: number
  piece: Piece
}

// One exalted copy per piece, exaltation and slot, kept across searches so a set from one search (a
// baseline, say) means the same pieces in the next, and a plan from the gear worker finds the page's
// own copies (gearWork.ts).
const exaltedCopies = new WeakMap<Piece, WeakMap<Exaltation, Partial<Record<ExaltSlot, Piece>>>>()
export function exaltedCopy(h: Piece, e: Exaltation, slot: ExaltSlot): Piece {
  let byExalt = exaltedCopies.get(h)
  if (!byExalt) exaltedCopies.set(h, (byExalt = new WeakMap()))
  let bySlot = byExalt.get(e)
  if (!bySlot) byExalt.set(e, (bySlot = {}))
  const put: Partial<Piece> = slot === 'focus' ? { foci: [e.focus] } : slot === 'worn' ? { worn: [e.worn!] } : { procs: [e.proc!], procRate: e.procRate }
  return (bySlot[slot] ??= { ...h, ...put, exalt: e, exaltSlot: slot, host: h })
}

/** A piece by name, with the exaltation to put in it when it is an exalted copy (one to make from an item: its focus). */
export const pieceName = (p: Piece): string =>
  p.exalt ? `${p.item.name} with ${p.exalt.item.name}${p.exalt.fromItem ? '’s focus' : p.exaltSlot && p.exaltSlot !== 'focus' ? ` (${p.exaltSlot} slot)` : ''}` : p.item.name

/**
 * Whether a piece and an exaltation are both for one of the character's classes: an exalted piece
 * may be worn only by a class both allow, so an SK exaltation in a monk weapon is no use to anyone.
 */
function sharedClass(host: Restrictions, exalt: Restrictions, wearer: Wearer): boolean {
  return wearer.classes.some((c) => {
    const one = { ...wearer, classes: [c] }
    return canWear(host, one, ANY_SLOT) && canWear(exalt, one, ANY_SLOT)
  })
}

/**
 * Every piece, and an exalted copy of each for every exaltation of its slot kind and every slot that
 * exaltation brings something worth having to, other than what the piece has there now. Exaltations
 * bringing the same thing to the same kind are one: a second copy of it is worth nothing more.
 */
function withExalted(pieces: Piece[], exaltations: Exaltation[], o: Pick<OptimizeOptions, 'focusValue' | 'effects' | 'wearer'>): Piece[] {
  const kinds = new Map<string, { e: Exaltation; slot: ExaltSlot; what: string }>()
  for (const e of exaltations) {
    // One the character's classes, race or level may not use does nothing for them.
    if (!canWear(e.r, o.wearer, ANY_SLOT)) continue
    const offers: [ExaltSlot, string | undefined, number][] = [
      ['focus', e.focus, e.focus ? o.focusValue([e.focus]) : 0],
      ['worn', e.worn, e.worn && o.effects ? o.effects.worn([e.worn]) : 0],
      ['proc', e.proc, e.proc && o.effects ? o.effects.proc(e.proc) : 0]
    ]
    for (const [slot, what, worth] of offers) {
      if (!what || worth <= 0) continue
      const k = `${slot}|${what}|${[...e.r.slots].sort().join(' ')}|${[...e.r.classes].sort().join(' ')}`
      if (!kinds.has(k)) kinds.set(k, { e, slot, what })
    }
  }
  if (!kinds.size) return pieces
  const out = [...pieces]
  for (const h of pieces) {
    if (!h.r || !h.stats) continue
    for (const { e, slot, what } of kinds.values()) {
      if (!e.r.slots.some((s) => h.r!.slots.includes(s)) || !sharedClass(h.r, e.r, o.wearer)) continue
      const now = slot === 'focus' ? h.foci : slot === 'worn' ? (h.worn ?? []) : (h.procs ?? [])
      if (now.length === 1 && now[0] === what) continue
      out.push(exaltedCopy(h, e, slot))
    }
  }
  return out
}

export interface Plan {
  slots: string[]
  before: (Piece | null)[]
  after: (Piece | null)[]
  /** Stat score of each slot's piece, before and after, haste and capped regen aside. */
  slotScoreBefore: number[]
  slotScoreAfter: number[]
  /** What the best haste worn is worth, before and after. */
  hasteBefore: number
  hasteAfter: number
  /** What the set's worn mana and endurance regen are worth, up to the cap, before and after. */
  regenBefore: number
  regenAfter: number
  focusBefore: number
  focusAfter: number
  /** What the worn effects and the procs in hand are worth, before and after. */
  effectsBefore: number
  effectsAfter: number
  /**
   * The slots held by a lock. A lock is dropped when its piece cannot go in the slot, is locked in an
   * earlier slot, is lore like an earlier lock's piece, or wants Secondary empty for a locked two-hander.
   */
  locked: number[]
  /**
   * Set when a Ranger's best bow (with the best arrow owned) beats every melee weapon by ratio: the
   * bow, its ratio and the best melee ratio. The offhand then takes a shield or another non-weapon.
   */
  archer?: { bow: string; ratio: number; melee: number }
  /**
   * Set when the set fights with a weapon worn on the hands (Celestial Fists) in at least one hand: the
   * piece, its ratio, and the hands it swings in (those left empty).
   */
  fists?: { item: string; ratio: number; hands: 'both' | 'main' | 'off' }
}

/**
 * A weapon worn in the Hands slot, as Legends made Celestial Fists (Dan, 2026-12-08): it strikes with
 * its damage and delay, as hand to hand ("punch"), in each hand left empty. A weapon or shield held
 * takes its hand, whatever the ratios: in live zones after the 2026-12-10 restart, Blood's Unity with
 * a shield swung alone, with the off hand empty it swung in the main hand and the epic in the off hand,
 * and with both empty the epic swung in both. (Earlier that day, in the Arena, the epic swung as "hit"
 * in both hands whatever was held; the restart changed that.)
 */
export function isHandsWeapon(p: Piece | null | undefined): boolean {
  return handsWeaponRatio(p?.r, p?.stats) > 0
}

/**
 * Where a hands weapon worn in set `a` (laid out as `slots`) strikes: its ratio and the hands left
 * empty, a two-hander filling both. Null with none worn, or no hand empty for it.
 */
export function fistsHands(a: readonly (Piece | null)[], slots: readonly string[] = SLOT_LAYOUT): { ratio: number; main: boolean; off: boolean } | null {
  const hands = a[slots.indexOf('Hands')]
  const ratio = handsWeaponRatio(hands?.r, hands?.stats)
  if (!ratio) return null
  const main = a[slots.indexOf('Primary')]
  const e = { main: !main, off: !a[slots.indexOf('Secondary')] && !(main?.r && isTwoHanded(main.r)) }
  return e.main || e.off ? { ratio, ...e } : null
}

export function optimizeGear(o: OptimizeOptions): Plan {
  const slots = SLOT_LAYOUT
  const pieces = withExalted(o.pieces, o.exaltations ?? [], o)
  const exalted = pieces.length > o.pieces.length
  const hostOf = (p: Piece) => p.host ?? p
  // Where each worn piece starts: the first free entry for its slot.
  const start: (Piece | null)[] = slots.map(() => null)
  for (const p of pieces) {
    if (p.from !== 'worn') continue
    const i = slots.findIndex((s, k) => s === p.item.location && !start[k])
    if (i >= 0) start[i] = p
  }
  const home = new Map(start.map((p, i) => [p, i] as const))
  const fits = (p: Piece, i: number): boolean => {
    if (!p.r) return home.get(p) === i
    if (!canWear(p.r, o.wearer, slots[i])) return false
    return !(slots[i] === 'Primary' && isTwoHanded(p.r) && !o.twoHanders)
  }
  // Locked slots, in the order asked: each lock's piece (not an exalted copy), where it may go.
  const primary = slots.indexOf('Primary')
  const secondary = slots.indexOf('Secondary')
  const lockedAt = new Map<number, Piece>()
  for (const l of o.locks ?? []) {
    const p = hostOf(l.piece)
    const i = l.slot
    if (!slots[i] || lockedAt.has(i) || !pieces.includes(p)) continue
    // Locked by hand: a two-hander may go in Primary even when they are left out of suggestions.
    if (p.r ? !canWear(p.r, o.wearer, slots[i]) : home.get(p) !== i) continue
    const others = [...lockedAt.values()]
    if (others.includes(p) || (p.lore && others.some((q) => q.lore && q.key === p.key))) continue
    const twoHander = (q: Piece | undefined) => !!q?.r && isTwoHanded(q.r)
    if ((i === secondary && twoHander(lockedAt.get(primary))) || (i === primary && twoHander(p) && lockedAt.has(secondary))) continue
    lockedAt.set(i, p)
  }
  const lockedPieces = new Set(lockedAt.values())
  // What may go in each slot, worked out once: the search asks it for every move. A locked slot takes
  // its piece or an exalted copy of it, and no other slot takes either.
  const fitting = slots.map((_, i) => {
    const l = lockedAt.get(i)
    return l ? pieces.filter((p) => hostOf(p) === l) : pieces.filter((p) => fits(p, i) && !lockedPieces.has(hostOf(p)))
  })
  // A Ranger whose best bow beats every melee weapon by ratio fights with the bow, and a shield in the
  // offhand out-damages dual wielding (Dan, 2026-12-07): Secondary then takes no weapon, unless locked.
  // The Range slot then wears that bow (or an exalted copy of it).
  const range = slots.indexOf('Range')
  const archer = archerBow(fitting[range], fitting[primary], pieces, o.wearer)
  const offhandWeapon = (p: Piece | null) => !!p?.stats && p.stats.damage > 0
  if (archer) {
    if (!lockedAt.has(secondary)) fitting[secondary] = fitting[secondary].filter((p) => !offhandWeapon(p))
    if (!lockedAt.has(range)) fitting[range] = fitting[range].filter((p) => hostOf(p) === hostOf(archer.bow))
  }
  // Weapon ratio counts in the hands, ranged ratio in the Range slot. Haste is counted once for the
  // whole set: only the best worn works. Mana and endurance regen too: the set's, up to the cap.
  const slotWeights = slots.map((s) => itemOnlyWeights(weightsForSlot(o.weights, s, o.hands)))
  const hasteOf = (a: (Piece | null)[]) => Math.max(0, ...a.map((p) => p?.stats?.haste ?? 0)) * o.weights.haste
  const regenCounts = o.weights.manaRegen !== 0 || o.weights.endRegen !== 0
  const regenOf = (a: (Piece | null)[]) => (regenCounts ? regenWorth(regenSum(a.map((p) => p?.stats)), o.weights) : 0)
  const kept = o.cache ?? optimizerCache()
  const scoreCache = kept.score
  const slotScore = (p: Piece | null, i: number): number => {
    if (!p?.stats) return 0
    let row = scoreCache.get(p)
    if (!row) scoreCache.set(p, (row = []))
    return (row[i] ??= score(p.stats, slotWeights[i]))
  }
  const valid = (a: (Piece | null)[]): boolean => {
    let lore: Set<string> | null = null
    for (const p of a) {
      if (!p?.lore) continue
      if (lore?.has(p.key)) return false
      ;(lore ??= new Set()).add(p.key)
    }
    // A piece is worn once, as it is or exalted, and an exaltation goes in one piece.
    if (exalted) {
      const used = new Set<unknown>()
      for (const p of a) {
        if (!p) continue
        const h = hostOf(p)
        if (used.has(h) || (p.exalt && used.has(p.exalt))) return false
        used.add(h)
        if (p.exalt) used.add(p.exalt)
      }
    }
    const main = a[primary]
    return !(main?.r && isTwoHanded(main.r) && a[secondary])
  }
  // Most moves leave the foci worn unchanged, and their worth does not depend on the order they are
  // worn in, so it is worked out once per set.
  const focusCache = kept.focus
  const focusOf = (a: (Piece | null)[]) => {
    const names: string[] = []
    for (const p of a) if (p?.foci.length) names.push(...p.foci)
    const key = names.length > 1 ? names.slice().sort().join('\u0001') : (names[0] ?? '')
    let v = focusCache.get(key)
    if (v === undefined) focusCache.set(key, (v = o.focusValue(names)))
    return v
  }
  // A weapon worn on the hands swings in each empty hand (see isHandsWeapon); never for an archer.
  const handsSlot = slots.indexOf('Hands')
  const fistsWorn = (a: (Piece | null)[]): boolean => !archer && isHandsWeapon(a[handsSlot])
  // Worn effects count once each wherever worn; a proc counts on a weapon in either hand.
  const wornCache = kept.worn
  const procCache = kept.proc
  const effectsOf = (a: (Piece | null)[]): number => {
    const fx = o.effects
    if (!fx) return 0
    let names: string[] | null = null
    let t = 0
    for (let i = 0; i < a.length; i++) {
      const p = a[i]
      if (!p) continue
      if (p.worn?.length) (names ??= []).push(...p.worn)
      if ((i === primary || i === secondary) && p.procs?.length)
        for (const n of p.procs) {
          let v = procCache.get(n)
          if (v === undefined) procCache.set(n, (v = fx.proc(n)))
          // An offhand proc fires as often as measured against the main hand's, by the main hand's delay.
          t += v * procRateFactor(p.procRate) * (i === secondary ? offHandProcShare(a[primary]?.stats?.delay) : 1)
        }
    }
    if (names) {
      const unique = [...new Set(names)].sort()
      const key = unique.join('\u0001')
      let v = wornCache.get(key)
      if (v === undefined) wornCache.set(key, (v = fx.worn(unique)))
      t += v
    }
    return t
  }
  // A weapon on the hands strikes in each hand left empty (a two-hander fills both): its ratio, weighed
  // as that hand weighs a weapon's, goes with the Hands slot's score. What is held swings and procs as
  // ever. Not for an archer, whose bow is the weapon.
  const fistsOf = (a: (Piece | null)[]): number => {
    const f = archer ? null : fistsHands(a, slots)
    return f ? f.ratio * ((f.main ? slotWeights[primary].ratio : 0) + (f.off ? slotWeights[secondary].ratio : 0)) : 0
  }
  const scoreIn = (a: (Piece | null)[], i: number): number => slotScore(a[i], i) + (i === handsSlot ? fistsOf(a) : 0)
  const statsOf = (a: (Piece | null)[]): number => {
    let t = focusOf(a) + effectsOf(a) + regenOf(a)
    for (let i = 0; i < a.length; i++) t += scoreIn(a, i)
    return t
  }
  const total = (a: (Piece | null)[]): number => (valid(a) ? statsOf(a) + hasteOf(a) : -Infinity)
  // With `h` the one haste item: it must be worn, its haste counts whatever else is, and every other
  // piece is judged on its stats alone. Without, the set's best haste counts.
  const value = (a: (Piece | null)[], h: Piece | null): number => (!h ? total(a) : valid(a) && a.includes(h) ? statsOf(a) + (h.stats?.haste ?? 0) * o.weights.haste : -Infinity)

  // Slot j of b takes the piece that adds most, or stays empty. Only that slot changes, so b is
  // weighed once with it empty, and each piece by what it brings: its own score, the foci if it
  // carries any, the haste if it is quicker, its regen up to the cap.
  const refill = (b: (Piece | null)[], j: number, h: Piece | null): void => {
    b[j] = null
    const base = value(b, h)
    let fill: Piece | null = null
    let fillScore = base
    if (base === -Infinity) {
      // Only a piece put back can make it whole (the haste item itself): weigh each in full.
      for (const q of fitting[j]) {
        if (b.includes(q)) continue
        b[j] = q
        const t = value(b, h)
        if (t > fillScore) [fill, fillScore] = [q, t]
      }
      b[j] = fill
      return
    }
    const main = b[primary]
    if (j === secondary && main?.r && isTwoHanded(main.r)) return
    const focusBase = focusOf(b)
    const effectsBase = o.effects ? effectsOf(b) : 0
    const hasteBase = h ? 0 : hasteOf(b)
    const regenBase = regenCounts ? regenSum(b.map((p) => p?.stats)) : null
    const lore = new Set(b.filter((p) => p?.lore).map((p) => p!.key))
    const used = exalted ? new Set(b.flatMap((p) => (p ? [hostOf(p), p.exalt] : []))) : null
    // With fists worn, a piece taken into a hand takes that hand from them: weighed in the whole set, as
    // is a hands weapon put on.
    const heldUnderFists = (j === primary || j === secondary) && fistsWorn(b)
    for (const q of fitting[j]) {
      if (b.includes(q) || (q.lore && lore.has(q.key))) continue
      if (used && (used.has(hostOf(q)) || (q.exalt && used.has(q.exalt)))) continue
      if (j === primary && q.r && isTwoHanded(q.r) && b[secondary]) continue
      if (heldUnderFists || (j === handsSlot && isHandsWeapon(q))) {
        b[j] = q
        const t = value(b, h)
        b[j] = null
        if (t > fillScore) [fill, fillScore] = [q, t]
        continue
      }
      let t = base + slotScore(q, j)
      if (q.foci.length || (o.effects && (q.worn?.length || ((j === primary || j === secondary) && q.procs?.length)))) {
        b[j] = q
        t += focusOf(b) - focusBase + (o.effects ? effectsOf(b) - effectsBase : 0)
        b[j] = null
      }
      if (!h) t += Math.max(0, (q.stats?.haste ?? 0) * o.weights.haste - hasteBase)
      if (regenBase) t += regenGain(regenBase, q.stats, o.weights)
      if (t > fillScore) [fill, fillScore] = [q, t]
    }
    b[j] = fill
  }

  // Move one piece at a time while a move adds to the set's value.
  const search = (from: (Piece | null)[], h: Piece | null): (Piece | null)[] => {
    let a = from.slice()
    let best = value(a, h)
    for (let pass = 0; pass < 12; pass++) {
      let moved = false
      for (let i = 0; i < slots.length; i++) {
        let bestMove: (Piece | null)[] | null = null
        let bestChanges = Infinity
        for (const p of fitting[i]) {
          if (a[i] === p) continue
          const b = a.slice()
          b[i] = p
          // Moved from another slot: that slot takes the piece it replaced, if it fits, or the best of the rest.
          const j = a.indexOf(p)
          if (j >= 0) refill(b, j, h)
          const t = value(b, h)
          // Of moves worth the same, the one that changes fewest slots: no swapping two pieces for nothing.
          const changes = j >= 0 && b[j] !== a[j] ? 2 : 1
          if (t > best + 1e-6 || (bestMove && t > best - 1e-6 && changes < bestChanges)) [best, bestMove, bestChanges] = [Math.max(t, best), b, changes]
        }
        if (bestMove) {
          a = bestMove
          moved = true
        }
      }
      if (!moved) break
    }
    return a
  }

  // The search starts with every locked piece on: off any other slot it was in, the other copies of a
  // lore piece off, and Secondary empty for a locked two-hander.
  const first = (o.from ?? start).slice()
  // Nothing the wearer cannot wear, though it is worn now: another trio's search (the every-trio sweep)
  // starts from the character's own gear, and one move at a time never took a Monk's worn fists off a
  // Berserker trio, as a two-hander needs both hands free (Dan, 2026-12-07: Cudgel of the Fool).
  for (let k = 0; k < first.length; k++) {
    const q = first[k]
    if (q?.r && !canWear(q.r, o.wearer, slots[k])) first[k] = null
  }
  // An archer starts with the bow on, off any other slot, and no weapon in the offhand.
  if (archer) {
    if (!lockedAt.has(secondary) && offhandWeapon(first[secondary])) first[secondary] = null
    if (!lockedAt.has(range) && (!first[range] || hostOf(first[range]!) !== hostOf(archer.bow))) {
      for (let k = 0; k < first.length; k++) if (first[k] && hostOf(first[k]!) === hostOf(archer.bow)) first[k] = null
      first[range] = archer.bow
    }
  }
  for (const [i, l] of lockedAt) {
    for (let k = 0; k < first.length; k++) {
      const q = first[k]
      if (q && k !== i && (hostOf(q) === l || (l.lore && q.lore && q.key === l.key))) first[k] = null
    }
    if (!first[i] || hostOf(first[i]!) !== l) first[i] = l
    if (i === primary && l.r && isTwoHanded(l.r)) first[secondary] = null
  }
  // The search and, after it, each haste item owned tried as the one worn.
  const solve = (from: (Piece | null)[]): (Piece | null)[] => {
    let a = search(from, null)
    let best = total(a)
    if (o.weights.haste > 0) {
      // Each haste item owned as the one worn (one of each, however many copies). The one already giving
      // the haste is skipped: with its haste counted either way, no move helps that did not already.
      const seen = new Set<string>()
      for (const h of pieces) {
        const haste = h.stats?.haste ?? 0
        if (haste <= 0 || seen.has(h.key)) continue
        seen.add(h.key)
        if (a.includes(h) && haste * o.weights.haste >= hasteOf(a)) continue
        // Start from the best set so far, with the haste item put on where it costs least.
        let from: (Piece | null)[] | null = a.includes(h) ? a : null
        let fromScore = -Infinity
        if (!from) {
          for (let i = 0; i < slots.length; i++) {
            if (!fitting[i].includes(h)) continue
            const b = a.slice()
            b[i] = h
            const t = value(b, h)
            if (t > fromScore) [from, fromScore] = [b, t]
          }
        }
        if (!from) continue
        const b = search(from, h)
        if (total(b) > best + 1e-6) {
          // Settled with every haste counted again, so the next haste item starts from a set no move improves.
          a = search(b, null)
          best = total(a)
        }
      }
    }
    return a
  }
  let a = solve(first)
  // Fighting with a weapon on the hands: searches from each, put on, with the hands as found and with
  // both emptied (one move at a time may not give up a weapon and a shield together), and one with it
  // off when it is worn. The better set is kept.
  const fistsPieces = archer || lockedAt.has(handsSlot) ? [] : fitting[handsSlot].filter(isHandsWeapon)
  if (fistsPieces.length) {
    let best = total(a)
    let fists: (Piece | null)[] | null = null
    if (fistsWorn(a)) {
      // Searched with no hands weapon to put back on, or the first move takes it up again.
      const from = a.slice()
      from[handsSlot] = null
      const hands = fitting[handsSlot]
      fitting[handsSlot] = hands.filter((p) => !isHandsWeapon(p))
      const b = solve(from)
      fitting[handsSlot] = hands
      const t = total(b)
      if (t > best + 1e-6) [fists, best] = [b, t]
    }
    const seen = new Set<string>()
    for (const g of fistsPieces) {
      if (seen.has(g.key) && !g.exalt) continue
      seen.add(g.key)
      if ((fists ?? a)[handsSlot] === g) continue
      const from = a.map((p) => (p && hostOf(p) === hostOf(g) ? null : p))
      from[handsSlot] = g
      const empty = from.slice()
      if (!lockedAt.has(primary)) empty[primary] = null
      if (!lockedAt.has(secondary)) empty[secondary] = null
      for (const s of [from, empty]) {
        const b = solve(s)
        const t = total(b)
        if (t > best + 1e-6) [fists, best] = [b, t]
      }
    }
    if (fists) a = fists
  }
  // Slots that come in pairs (ears, wrists, rings, Any slots) are one slot twice: of the two ways to
  // wear a pair, keep the one that leaves more where the search started, so nothing shows as moving
  // from one ear to the other.
  const origin = o.from ?? start
  for (let i = 0; i < slots.length; i++) {
    const k = slots.indexOf(slots[i], i + 1)
    if (k < 0 || lockedAt.has(i) || lockedAt.has(k)) continue
    const kept = Number(a[i] === origin[i]) + Number(a[k] === origin[k])
    const swapped = Number(a[k] === origin[i]) + Number(a[i] === origin[k])
    if (swapped > kept) [a[i], a[k]] = [a[k], a[i]]
  }
  return {
    slots,
    before: start,
    after: a,
    // The Hands slot's score carries the hands weapon's blows in the empty hands.
    slotScoreBefore: start.map((_, i) => scoreIn(start, i)),
    slotScoreAfter: a.map((_, i) => scoreIn(a, i)),
    hasteBefore: hasteOf(start),
    hasteAfter: hasteOf(a),
    regenBefore: regenOf(start),
    regenAfter: regenOf(a),
    focusBefore: focusOf(start),
    focusAfter: focusOf(a),
    effectsBefore: effectsOf(start),
    effectsAfter: effectsOf(a),
    locked: [...lockedAt.keys()].sort((x, y) => x - y),
    ...(archer ? { archer: { bow: archer.bow.item.name, ratio: archer.ratio, melee: archer.melee } } : {}),
    ...(() => {
      const f = archer ? null : fistsHands(a, slots)
      return f ? { fists: { item: a[handsSlot]!.item.name, ratio: f.ratio, hands: f.main && f.off ? ('both' as const) : f.main ? ('main' as const) : ('off' as const) } } : {}
    })()
  }
}

/**
 * The bow a Ranger fights with: the best that fits Range, its ratio counted with the best arrow owned
 * that the wearer can use (as the every-trio sweep counts it), when it is at least the best melee
 * weapon's that fits Primary. Null for a wearer with no Ranger, or when a melee weapon is better.
 */
export function archerBow(range: Piece[], primary: Piece[], pieces: Piece[], wearer: Wearer): { bow: Piece; ratio: number; melee: number } | null {
  if (!wearer.classes.includes('rng')) return null
  const arrow = Math.max(
    0,
    ...pieces
      .filter((p) => p.r && p.stats && isArchery(p.r) && p.r.slots.includes('AMMO') && !p.r.slots.includes('RANGE') && canWear(p.r, wearer, 'Ammo'))
      .map((p) => p.stats!.damage)
  )
  const ratioOf = (p: Piece, extra = 0) => (p.stats && p.stats.damage > 0 && p.stats.delay > 0 ? (p.stats.damage + extra) / p.stats.delay : 0)
  let bow: Piece | null = null
  let ratio = 0
  for (const p of range) {
    if (!isArchery(p.r)) continue
    const r = ratioOf(p, arrow)
    if (r > ratio) [bow, ratio] = [p, r]
  }
  if (!bow) return null
  const melee = Math.max(0, ...primary.map((p) => ratioOf(p)))
  return ratio >= melee ? { bow, ratio: Math.round(ratio * 100) / 100, melee: Math.round(melee * 100) / 100 } : null
}

/** A piece for every item the character has: worn, in bags, in the bank, the shared bank, Storage › Equipment, on the pet and in the Collections. */
export function ownedPieces(
  inv: { worn: InvItem[]; bags: InvItem[]; bank: InvItem[]; sharedBank: InvItem[]; keyRing?: Inventory['keyRing'] },
  describe: (item: InvItem) => { r: Restrictions | null; stats: ItemStats | null; foci: string[]; worn?: string[]; procs?: string[]; procRate?: number; lore: boolean } | null,
  /** What the pet wears, from the log's list of its gear. */
  pet: InvItem[] = [],
  /** Gear kept on looting since the export, from the log. */
  looted: InvItem[] = [],
  /** Gear kept in the Collections (Goals › Collections). */
  collection: InvItem[] = []
): Piece[] {
  const out: Piece[] = []
  const add = (items: InvItem[], from: PieceSource) => {
    for (const item of items) {
      if (from === 'worn' && !SLOT_LAYOUT.includes(item.location)) continue
      const d = describe(item)
      if (!d || (!d.r && from !== 'worn')) continue
      out.push({ item, from, key: itemKey(item.name), ...d })
    }
  }
  add(inv.worn, 'worn')
  add(inv.bags, 'bags')
  add(inv.bank, 'bank')
  add(inv.sharedBank, 'sharedBank')
  if (inv.keyRing) add(storedEquipment({ keyRing: inv.keyRing }), 'storage')
  add(pet, 'pet')
  add(looted, 'looted')
  add(collection, 'collection')
  return out
}
