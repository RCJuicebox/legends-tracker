// The game's inventory export (/outputfile inventory): where every item is, and nothing about what
// it does. Stats come from the item's eqlwiki page (its in-game stats block), scaled for the item's
// +N merge level the way the wiki's own item level slider scales them.

import type { InvItem, Inventory } from '../shared/character'

export type { InvItem, Inventory }

/** Storage tabs by the export's kind names, as the game's Storage window titles them. */
const STORAGE_TABS: Record<string, string> = { Augmentation: 'Exaltations', Activated: 'Activated Items', Equipment: 'Equipment' }
export const storageTab = (kind: string): string => STORAGE_TABS[kind] ?? kind

/** Gear kept in Storage › Equipment, as items the character owns and can wear. */
export function storedEquipment(inv: Pick<Inventory, 'keyRing'>): InvItem[] {
  return inv.keyRing.filter((k) => k.kind === 'Equipment').map((k) => ({ location: 'Storage', name: k.name, id: k.id, count: 1, augs: [] }))
}

/** Worn slots in the order the game lists them. "Any Slot" is the charm slot. */
const WORN_SLOTS = [
  'Any Slot',
  'Ear',
  'Head',
  'Face',
  'Neck',
  'Shoulders',
  'Arms',
  'Back',
  'Wrist',
  'Range',
  'Hands',
  'Primary',
  'Secondary',
  'Fingers',
  'Chest',
  'Legs',
  'Feet',
  'Waist',
  'Ammo'
]

const EMPTY = (name: string) => !name || name === 'Empty'

export function parseInventory(text: string): Inventory {
  const inv: Inventory = { worn: [], bags: [], bank: [], sharedBank: [], depot: [], keyRing: [] }
  const lines = String(text).replace(/^﻿/, '').replace(/\r/g, '').split('\n')
  let inKeyRing = false
  // The item each nesting level last added, so "General 1-Slot3-Slot7" lands in the item at General 1-Slot3.
  const byLocation = new Map<string, InvItem>()
  for (const line of lines) {
    if (!line.includes('\t')) continue
    const [loc, name, id, count] = line.split('\t')
    if (loc === 'Location') continue
    if (loc === 'KeyRing') {
      inKeyRing = true
      continue
    }
    if (inKeyRing) {
      if (!EMPTY(name)) inv.keyRing.push({ kind: loc, name, id: Number(id) || 0 })
      continue
    }
    if (EMPTY(name)) continue
    const item: InvItem = { location: loc, name, id: Number(id) || 0, count: Number(count) || 1, augs: [] }
    if (/^Personal-Depot\d+$/.test(loc)) {
      inv.depot.push(item)
      continue
    }
    const cut = loc.lastIndexOf('-')
    const parent = cut > 0 ? byLocation.get(loc.slice(0, cut)) : undefined
    const top = loc.split('-')[0]
    byLocation.set(loc, item)
    if (parent) {
      // Inside worn gear, or inside an item that is itself in a bag, it is an augment. Inside a
      // bag or bank slot it is just what the bag holds.
      const isAug = /\(Exaltation\)$/i.test(name) || WORN_SLOTS.includes(parent.location) || parent.location.includes('-')
      if (isAug) parent.augs.push(item)
      else list(inv, top)?.push(item)
      continue
    }
    list(inv, top)?.push(item)
  }
  return inv
}

function list(inv: Inventory, top: string): InvItem[] | undefined {
  if (WORN_SLOTS.includes(top)) return inv.worn
  if (/^General \d+$/.test(top)) return inv.bags
  if (/^Bank\d+$/.test(top)) return inv.bank
  if (/^SharedBank\d+$/.test(top)) return inv.sharedBank
  return undefined
}

/** The worn slot an item sits in, as the game names it. The two Any slots take any piece of gear. */
export function slotLabel(location: string): string {
  const top = location.split('-')[0]
  return top === 'Any Slot' ? 'Any slot' : top
}

/** A readable place: "General 1-Slot3" → "Bag 1, slot 3". */
export function placeLabel(location: string): string {
  const parts = location.split('-')
  const top = parts[0]
  const slot = /^Slot(\d+)$/.exec(parts[1] ?? '')?.[1]
  const where = /^General (\d+)$/.test(top)
    ? `Bag ${top.slice(8)}`
    : /^Bank(\d+)$/.test(top)
      ? `Bank ${top.slice(4)}`
      : /^SharedBank(\d+)$/.test(top)
        ? `Shared bank ${top.slice(10)}`
        : slotLabel(top)
  return slot ? `${where}, slot ${slot}${parts[2] ? ' (augment)' : ''}` : where
}

/**
 * "Earring of Bashing +7" → 7. Merge levels run 0-11: a full +10 bar and a Void Fragment of the Beyond
 * make +11 (moteCalc's TOP_LEVEL), whose stats follow the merge formulas at 11 (Celestial Fists +11
 * reads STR 42, HP 210, AC 32 and damage 46, 2026-12-10).
 */
export function mergeLevel(name: string): number {
  const m = /\+(\d+)$/.exec(String(name).trim())
  return m ? Math.min(11, Number(m[1])) : 0
}

/** Whether an item holds an Amplification Exaltation: an exaltation in the export's Slot11. */
export function isAmplified(item: Pick<InvItem, 'augs'> | null | undefined): boolean {
  return !!item?.augs?.some((a) => /-Slot11$/.test(a.location) && /\(Exaltation\)$/i.test(a.name))
}

/**
 * An amplified item's stats: a tenth more on its merged damage, AC, stats, pools and saves, rounded
 * down. Fits what the game showed: Celestial Fists +11 damage 46 → 50, STR 42 → 46, STA 21 → 23;
 * Blood's Unity +11 damage 23 → 25, stats and saves 31 → 34. A point or two off on others (Fists HP
 * 210 → 230, AC 32 → 34; Blood's Unity Void 41 → 43): how amplification rounds is not settled.
 */
export function amplifiedStats(s: ItemStats): ItemStats {
  const up = (v: number) => (v > 0 ? v + Math.floor(v / 10) : v)
  const map = <K extends string>(o: Partial<Record<K, number>>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, up(v as number)])) as Partial<Record<K, number>>
  return { ...s, damage: up(s.damage), ac: up(s.ac), stats: map(s.stats), pools: map(s.pools), saves: map(s.saves) }
}

/** An owned item's stats from its base stats block: scaled to its +N, and amplified when it holds an Amplification Exaltation. */
export function itemStats(statsblock: string, item: Pick<InvItem, 'name' | 'augs'>): ItemStats {
  const s = scaledStats(parseStatsBlock(statsblock), mergeLevel(item.name))
  return isAmplified(item) ? amplifiedStats(s) : s
}

/** The item without its +N or " (Exaltation)": the name its wiki page has. */
export function baseName(name: string): string {
  return String(name)
    .replace(/\s*\(Exaltation\)\s*$/i, '')
    .replace(/\s*\+\d+$/, '')
    .replace(/`/g, "'")
    .trim()
}

/** A loose key for matching an item to its page: case, apostrophes and punctuation ignored. */
export function itemKey(name: string): string {
  return baseName(name)
    .replace(/['’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The focus effects an item carries, each with the exaltation or augment it comes from ('' for the
 * item's own). Gear holds its exaltations in slots 7-10: focus, click, worn and proc, as the item
 * window lists them. A focus exaltation's focus takes the place of the item's own (the window shows
 * only it); click, worn and proc exaltations bring no focus. An ordinary augment's focus adds to the
 * item's. `focusOf` is an item's own focus by name; '' or undefined for none or unknown.
 */
export function itemFoci(item: InvItem, focusOf: (name: string) => string | undefined): { name: string; via: string }[] {
  const exalted = (a: InvItem) => /\(Exaltation\)$/i.test(a.name)
  const focusSlot = item.augs.find((a) => exalted(a) && /-Slot7$/.test(a.location))
  // An exaltation with no focus known leaves the item's own in place.
  const replaced = focusSlot ? focusOf(focusSlot.name) : undefined
  const out: { name: string; via: string }[] = []
  const add = (name: string | undefined, via: string) => {
    if (name && !out.some((o) => o.name === name)) out.push({ name, via })
  }
  if (replaced) add(replaced, focusSlot!.name)
  else add(focusOf(item.name), '')
  for (const a of item.augs) if (!exalted(a)) add(focusOf(a.name), a.name)
  return out
}

/**
 * Whether an item's focus is really a modifier: the wiki's item pages put a bard instrument modifier
 * ("Wind Resonance 12") in the focus field. Modifiers, skill and instrument alike, stay with their item:
 * they do not come out as exaltations (Dan, 2026-12-14), unlike a true focus effect.
 */
export const isModifierFocus = (focus: string): boolean => /\b(?:Resonance|Instruments?)\b/i.test(focus)

export const STAT_KEYS = ['STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA'] as const
const POOL_KEYS = ['HP', 'MANA', 'END'] as const
export const SAVE_KEYS = ['COLD', 'DISEASE', 'FIRE', 'MAGIC', 'POISON', 'CORRUPTION', 'VOID'] as const

/** What an item's stats block says, at its base (unmerged) level. */
export interface ItemStats {
  ac: number
  stats: Partial<Record<(typeof STAT_KEYS)[number], number>>
  pools: Partial<Record<(typeof POOL_KEYS)[number], number>>
  saves: Partial<Record<(typeof SAVE_KEYS)[number], number>>
  haste: number
  hpRegen: number
  manaRegen: number
  endRegen: number
  attack: number
  /** Required level to equip, 0 when none. */
  reqLevel: number
  weight: number
  slots: string
  damage: number
  delay: number
  skill: string
  /** Skill modifiers by skill ("Offense": 5 for "Skill Mod: Offense +5%"), when it has any. */
  skillMods?: Record<string, number>
}

/**
 * A stats block's skill modifiers, by skill, in every wording the item pages use: "Skill Mod: Baking 5%"
 * (eqlegendstools), "Skill Mod: Fishing +5%" and "Skill Mod: [[Pick Lock]] +10%" (eqlwiki), and "Skill Mod
 * Block: 3%" -> { Baking: 5, Fishing: 5, "Pick Lock": 10, Block: 3 }. A "(7 Max)" after it is not kept.
 */
export function skillModsOf(statsblock: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const m of statsblock.matchAll(/Skill Mod\s*:?\s*(?:\[\[)?([A-Za-z' ]+?)(?:\]\])?\s*:?\s*\+?(\d+)\s*%/gi)) {
    const k = m[1].trim()
    out[k] = Math.max(out[k] ?? 0, Number(m[2]))
  }
  return out
}

// Built once: the upgrade finder parses every catalog item's block. None is global, so none carries lastIndex.
const RE_STAT = Object.fromEntries(STAT_KEYS.map((k) => [k, new RegExp(`\\b${k}:\\s*([+-]?\\d+)`)])) as Record<(typeof STAT_KEYS)[number], RegExp>
// Pages write "END:" and "End:" alike.
const RE_POOL = Object.fromEntries(POOL_KEYS.map((k) => [k, new RegExp(`\\b${k}:\\s*([+-]?\\d+)`, 'i')])) as Record<(typeof POOL_KEYS)[number], RegExp>
const RE_SAVE = Object.fromEntries(SAVE_KEYS.map((k) => [k, new RegExp(`\\bSV ${k}:\\s*([+-]?\\d+)`, 'i')])) as Record<(typeof SAVE_KEYS)[number], RegExp>

/** Reads the in-game stats block, as the wiki page holds it ("AC: 20<br>STR: +5  DEX: +5 …"). */
export function parseStatsBlock(block: string): ItemStats {
  const text = String(block)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'''?/g, '')
  const num = (re: RegExp) => {
    const m = re.exec(text)
    return m ? Number(m[1]) : 0
  }
  const out: ItemStats = {
    ac: num(/\bAC:\s*([+-]?\d+)/),
    stats: {},
    pools: {},
    saves: {},
    haste: num(/\bHaste:\s*\+?(\d+)%/i),
    // "HP Regen: +10", or a bare "Regen: 2" beside Mana Regen and End Regen.
    hpRegen: num(/(?:\bHP Regen|(?<!Mana |End )\bRegen):\s*\+?(\d+)/i),
    manaRegen: num(/\bMana Regen:\s*\+?(\d+)/i),
    endRegen: num(/\bEnd(?:urance)? Regen:\s*\+?(\d+)/i),
    attack: num(/\b(?:Attack|ATK):\s*\+?(\d+)/i),
    reqLevel: num(/Required level of (\d+)/i),
    weight: num(/\bWT:\s*([\d.]+)/),
    slots: /\bSlot:\s*([A-Z0-9 ]+)/.exec(text)?.[1].trim() ?? '',
    damage: num(/\bDMG:\s*(\d+)/),
    delay: num(/\bAtk Delay:\s*(\d+)/),
    skill: /\bSkill:\s*([A-Za-z0-9 ]+?)\s{2,}|\bSkill:\s*([A-Za-z0-9 ]+?)\s*(?:\n|$)/.exec(text)?.slice(1).find(Boolean)?.trim() ?? ''
  }
  for (const k of STAT_KEYS) {
    const v = num(RE_STAT[k])
    if (v) out.stats[k] = v
  }
  for (const k of POOL_KEYS) {
    const v = num(RE_POOL[k])
    if (v) out.pools[k] = v
  }
  for (const k of SAVE_KEYS) {
    const v = num(RE_SAVE[k])
    if (v) out.saves[k] = v
  }
  const mods = skillModsOf(text)
  if (Object.keys(mods).length) out.skillMods = mods
  return out
}

/** Round half away from zero: the wiki's excelRound, which JavaScript's Math.round is not. */
function excelRound(v: number): number {
  return v >= 0 ? Math.floor(v + 0.5) : Math.ceil(v - 0.5)
}

/**
 * A primary stat (AC, HP, mana, endurance, the seven stats, every save) at merge level n: small values
 * gain a flat point per level, larger ones a tenth of their base per level. Negatives mirror it, up to 0.
 */
export function scalePrimary(base: number, n: number): number {
  if (!base || !n) return base || 0
  if (base > 0 && base <= 10) return base + n
  if (base > 10) return Math.floor(base + excelRound((base * n) / 10))
  if (Math.abs(base) <= 10) return Math.min(0, base + n)
  return Math.min(0, base + excelRound((Math.abs(base) * n) / 10))
}

/** Weapon damage: a tenth of base per level, rounded down. */
function scaleDamage(base: number, n: number): number {
  return base + Math.floor((base * n) / 10)
}

/** Haste and regen: flat +1 per level. */
function scaleFlat(base: number, n: number): number {
  return base ? base + n : 0
}

/**
 * Weight falls by 9% of its base per merge level (each level doubles the merges: 2^n items make +n),
 * rounded up to a tenth. Very light items do not change.
 */
export function scaleWeight(base: number, n: number): number {
  if (base <= 0.1 || !n) return base
  const w = base * (1 - 0.09 * n)
  return Math.max(0, Math.ceil(w * 10 - 1e-9) / 10)
}

/** The stats and saves that make a merged item gain Void resist, two or more of them (voidFromMerge). */
const VOID_QUALIFIERS = { stats: ['STR', 'STA', 'INT', 'AGI', 'DEX', 'CHA', 'WIS'], saves: ['FIRE', 'COLD', 'POISON', 'MAGIC', 'DISEASE'] } as const

/**
 * Void resist a merge adds: +1 a merge level to an item with two or more of the seven stats and five
 * resists, whether or not it has Void of its own (eqlwiki's slider, 2026-09-30).
 */
export function voidFromMerge(s: ItemStats, n: number): number {
  if (n <= 0) return 0
  const has = VOID_QUALIFIERS.stats.filter((k) => (s.stats[k] ?? 0) !== 0).length + VOID_QUALIFIERS.saves.filter((k) => (s.saves[k] ?? 0) !== 0).length
  return has >= 2 ? n : 0
}

/** An item's stats at its merge level. */
export function scaledStats(s: ItemStats, n: number): ItemStats {
  const map = <K extends string>(o: Partial<Record<K, number>>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, scalePrimary(v as number, n)])) as Partial<Record<K, number>>
  const saves = map(s.saves)
  const voidBonus = voidFromMerge(s, n)
  if (voidBonus) saves.VOID = (saves.VOID ?? 0) + voidBonus
  return {
    ...s,
    ac: scalePrimary(s.ac, n),
    stats: map(s.stats),
    pools: map(s.pools),
    saves,
    haste: scaleFlat(s.haste, n),
    hpRegen: scaleFlat(s.hpRegen, n),
    manaRegen: scaleFlat(s.manaRegen, n),
    endRegen: scaleFlat(s.endRegen, n),
    damage: scaleDamage(s.damage, n),
    weight: scaleWeight(s.weight, n)
  }
}

export interface WornTotals {
  ac: number
  stats: Record<string, number>
  pools: Record<string, number>
  saves: Record<string, number>
  /** Haste does not stack: the best worn haste counts. */
  haste: number
  hpRegen: number
  manaRegen: number
  endRegen: number
  attack: number
  /** The highest required level among worn items. */
  reqLevel: number
  weight: number
  /** Worn items with no stats found. */
  unknown: number
}

/**
 * What the worn gear adds up to. Ammo is left out of AC, the way Dzarn's AC post leaves it out.
 * Exaltation augments add nothing on top: their effects are already in the item's own figures,
 * as the in-game AC check confirmed.
 */
export function wornTotals(worn: InvItem[], statsOf: (item: InvItem) => ItemStats | null, acOverride: (item: InvItem) => number | undefined = () => undefined): WornTotals {
  const t: WornTotals = { ac: 0, stats: {}, pools: {}, saves: {}, haste: 0, hpRegen: 0, manaRegen: 0, endRegen: 0, attack: 0, reqLevel: 0, weight: 0, unknown: 0 }
  for (const it of worn) {
    const s = statsOf(it)
    const override = acOverride(it)
    const top = it.location.split('-')[0]
    if (top !== 'Ammo') t.ac += override ?? s?.ac ?? 0
    if (!s) {
      if (override === undefined) t.unknown++
      continue
    }
    for (const [k, v] of Object.entries(s.stats)) t.stats[k] = (t.stats[k] ?? 0) + (v ?? 0)
    for (const [k, v] of Object.entries(s.pools)) t.pools[k] = (t.pools[k] ?? 0) + (v ?? 0)
    for (const [k, v] of Object.entries(s.saves)) t.saves[k] = (t.saves[k] ?? 0) + (v ?? 0)
    t.haste = Math.max(t.haste, s.haste)
    t.hpRegen += s.hpRegen
    t.manaRegen += s.manaRegen
    t.endRegen += s.endRegen
    t.attack += s.attack
    t.reqLevel = Math.max(t.reqLevel, s.reqLevel)
    t.weight += s.weight
  }
  t.weight = Math.round(t.weight * 10) / 10
  return t
}

/** Shield-like names in the secondary slot: its AC then lifts the soft cap too. */
export const SHIELD_NAME = /\b(shield|buckler|aegis|bulwark|targ|barrier|protector)\b/i
