// Alternate Advancement, read from the log. In game, /alternateadv list writes abilities to chat:
// "Ability #<id>: <Name>", "Description: <text>", "Cost per Level: <n>". Each description states the
// effect at one rank, so the numbers come straight out of the prose.
//
// Which rank: since Rulers of Kunark (2026-12-08) the list names an ability twice when a rank is left
// to buy, once at the rank held and once at the next, in no fixed order (Natural Durability lists
// its next rank first). The held one is the weaker. An ability not held at all is listed once, at its
// first rank; nothing in the list says so, so one is taken as not held when the list before had no
// line of it and the log shows no purchase of it since.

import { parseAaLine, abilityName } from './aaHistory'
import { LogClock, parseLogLine } from './logLine'

const ABILITY = /^Ability #(\d+): (.+?)\s*$/
const DESCRIPTION = /^Description: ?(.*)$/
const COST = /^Cost per Level: ?(\d+)/

/**
 * The AA effects read from `/alternateadv list`. This list is the one to keep: the workspace's
 * parse-aa.py follows it. Matched literally on purpose. "Melee avoidance" in particular must not be read loosely:
 * strikethrough abilities describe the opponent's defences.
 */
// Numbers can carry decimals (Natural Durability: 13.25%).
const EFFECTS: [AaEffect, RegExp][] = [
  ['softcap_pct', /armor class soft cap(?: of your class)? by (\d+(?:\.\d+)?)%/i],
  ['melee_crit_pct', /critical (?:melee )?hit with (?:all skills|your melee)[^.]*?by (\d+(?:\.\d+)?)%/i],
  ['attack', /increases your attack power by (\d+(?:\.\d+)?)/i],
  ['dual_wield_pct', /chance to successfully dual wield by (\d+(?:\.\d+)?)%/i],
  ['avoidance_pct', /increases your melee avoidance by (\d+(?:\.\d+)?)%/i],
  ['all_stats', /increases your strength, stamina, agility, dexterity, wisdom, intelligence, and charisma by (\d+(?:\.\d+)?)/i],
  ['base_hp_pct', /increases your maximum base health .*? by (\d+(?:\.\d+)?)%/i],
  ['hp_regen', /increases your health regeneration by (\d+(?:\.\d+)?)/i],
  ['resists_all', /improves your cold, disease, fire, magic, and poison resistances by (\d+(?:\.\d+)?)/i],
  ['double_riposte_pct', /(\d+(?:\.\d+)?)% chance to perform a double riposte/i],
  ['strikethrough_pct', /strike through your opponent[^.]*?by (\d+(?:\.\d+)?)%/i],
  ['melee_dmg_pct', /improves the base damage of your melee attacks[^.]*?by (\d+(?:\.\d+)?)%/i],
  // "grants a 10% increase in your current and maximum haste"; the Monk's: "increases the Monks current and maximum haste by 10%".
  ['haste_pct', /(\d+(?:\.\d+)?)% increase in your current and maximum haste|current and maximum haste by (\d+(?:\.\d+)?)%/i],
  ['ac', /increases your armor class by (\d+(?:\.\d+)?)/i]
]

export type AaEffect =
  | 'softcap_pct'
  | 'melee_crit_pct'
  | 'attack'
  | 'dual_wield_pct'
  | 'avoidance_pct'
  | 'all_stats'
  | 'base_hp_pct'
  | 'hp_regen'
  | 'resists_all'
  | 'double_riposte_pct'
  | 'strikethrough_pct'
  | 'melee_dmg_pct'
  | 'haste_pct'
  | 'ac'

/** What each effect feeds. Stats already include Innate Eminence, so it is shown, never added. */
export const AA_USES: Record<AaEffect, { label: string; unit: string; feeds: string; applied: boolean }> = {
  softcap_pct: { label: 'AC soft cap', unit: '%', feeds: 'AC: Combat Stability', applied: true },
  avoidance_pct: { label: 'Melee avoidance', unit: '%', feeds: 'AC: avoidance', applied: true },
  melee_crit_pct: { label: 'Melee crit chance', unit: '%', feeds: 'Combat: crit (classic model)', applied: true },
  attack: { label: 'Attack power', unit: '', feeds: 'Combat: ATK', applied: true },
  dual_wield_pct: { label: 'Dual wield chance', unit: '%', feeds: 'Combat: Ambidexterity', applied: true },
  all_stats: { label: 'All seven stats', unit: '', feeds: 'already in your window stats', applied: false },
  base_hp_pct: { label: 'Base hit points', unit: '%', feeds: 'shown only', applied: false },
  hp_regen: { label: 'HP regeneration', unit: '', feeds: 'shown only', applied: false },
  resists_all: { label: 'All resists', unit: '', feeds: 'shown only', applied: false },
  double_riposte_pct: { label: 'Double riposte', unit: '%', feeds: 'shown only', applied: false },
  strikethrough_pct: { label: 'Strikethrough', unit: '%', feeds: 'shown only', applied: false },
  melee_dmg_pct: { label: 'Melee base damage', unit: '%', feeds: 'shown only', applied: false },
  haste_pct: { label: 'Haste', unit: '%', feeds: 'shown only', applied: false },
  ac: { label: 'Armor class', unit: '', feeds: 'shown only', applied: false }
}

interface AaRankText {
  cost: number | null
  description: string
  effects: Partial<Record<AaEffect, number>>
}

interface AaAbility extends AaRankText {
  id: number
  name: string
  /** The next rank to buy, when the list names one. */
  next?: AaRankText
}

export interface AaSummary {
  /** The dump's timestamp as the log wrote it. */
  when: string
  /** Abilities held. */
  count: number
  abilities: AaAbility[]
  /** Listed at their first rank but not held: new to the list since the one before, with no purchase in the log since. */
  notHeld: AaAbility[]
  totals: Partial<Record<AaEffect, { sum: number; from: [string, number][] }>>
}

/** Ability entries further apart than this belong to different dumps. */
const DUMP_GAP_MS = 5000

interface RawEntry {
  id: number
  name: string
  description: string
  cost: number | null
  when: string
  inDescription: boolean
}

/** Every /alternateadv list dump in the lines, oldest first. A dump is a run of Ability entries seconds apart. */
export function findAaDumps(lines: string[]): RawEntry[][] {
  const dumps: RawEntry[][] = []
  let cur: RawEntry[] = []
  let entry: RawEntry | null = null
  let lastTime: number | null = null
  const clock = new LogClock()
  const close = () => {
    if (entry) cur.push(entry)
    entry = null
  }
  for (const line of lines) {
    const raw = line.replace(/\r$/, '')
    const l = clock.parse(raw)
    if (!l) {
      // Descriptions wrap onto untimestamped lines.
      if (entry?.inDescription && raw.trim()) entry.description += '\n' + raw.trim()
      continue
    }
    const body = l.text
    const a = ABILITY.exec(body)
    if (a) {
      close()
      if (lastTime !== null && cur.length && Math.abs(l.time - lastTime) > DUMP_GAP_MS) {
        dumps.push(cur)
        cur = []
      }
      // The stamp exactly as written (padded day and all), so callers can find the line again.
      const when = raw.slice(1, raw.indexOf(']'))
      entry = { id: Number(a[1]), name: a[2].trim(), description: '', cost: null, when, inDescription: false }
      lastTime = l.time
      continue
    }
    if (!entry) continue
    const d = DESCRIPTION.exec(body)
    if (d) {
      entry.description = d[1].trim()
      entry.inDescription = true
      continue
    }
    const c = COST.exec(body)
    if (c) {
      entry.cost = Number(c[1])
      entry.inDescription = false
      continue
    }
    close()
    if (cur.length) dumps.push(cur)
    cur = []
    lastTime = null
  }
  close()
  if (cur.length) dumps.push(cur)
  return dumps
}

export function aaEffects(description: string): Partial<Record<AaEffect, number>> {
  const out: Partial<Record<AaEffect, number>> = {}
  for (const [key, re] of EFFECTS) {
    const m = re.exec(description || '')
    if (m) out[key] = Number(m[1] ?? m[2])
  }
  return out
}

const numbers = (s: string): number[] => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)

/**
 * Of an ability's two lines, -1 when `a` is the weaker (the rank held), 1 when `b` is, 0 when they
 * cannot be told apart. The numbers are compared in order: the first that differs decides, smaller
 * held ("10%" against "13%", Harm Touch's "1101" against "1211"); when one line only adds a clause
 * (Purify Body's next rank adds "reuses 3 minutes sooner"), the shorter is held. Every pair in the
 * first list after Kunark (2026-12-08) fits this, but a rank written as a number that falls ("reuse
 * time of 10 minutes", then 8) would not.
 */
export function weakerRank(a: string, b: string): number {
  const x = numbers(a)
  const y = numbers(b)
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return Math.sign(x.length - y.length)
}

const rankText = (e: RawEntry): AaRankText => ({ cost: e.cost, description: e.description, effects: aaEffects(e.description) })

/**
 * Each ability once, at the rank held, with its next rank when listed; and every effect totalled with
 * who gave it. `notHeld(e)` says an ability listed once is not held at all.
 */
function summarizeAas(list: RawEntry[], notHeld: (e: RawEntry) => boolean = () => false): AaSummary {
  const lines = new Map<string, RawEntry[]>()
  for (const e of list) {
    const k = `${e.id}|${e.name}`
    const seen = lines.get(k)
    if (!seen) lines.set(k, [e])
    // The list can name one rank twice; a line the same as the first adds nothing.
    else if (!seen.some((s) => s.description === e.description)) seen.push(e)
  }
  const abilities: AaAbility[] = []
  const unheld: AaAbility[] = []
  const totals: AaSummary['totals'] = {}
  for (const [first, second] of lines.values()) {
    const [held, next] = second && weakerRank(second.description, first.description) < 0 ? [second, first] : [first, second]
    const ability: AaAbility = { id: held.id, name: held.name, ...rankText(held), ...(next && { next: rankText(next) }) }
    if (!next && notHeld(held)) {
      unheld.push(ability)
      continue
    }
    abilities.push(ability)
    for (const [key, v] of Object.entries(ability.effects) as [AaEffect, number][]) {
      const t = (totals[key] ??= { sum: 0, from: [] })
      t.sum += v
      t.from.push([held.name, v])
    }
  }
  abilities.sort((x, y) => x.name.localeCompare(y.name))
  unheld.sort((x, y) => x.name.localeCompare(y.name))
  return { when: list[0]?.when ?? '', count: abilities.length, abilities, notHeld: unheld, totals }
}

/** Names (lower case) of the abilities the log shows bought after a time, and every one when `after` is null. */
function boughtAfter(lines: string[], after: number): Set<string> {
  const names = new Set<string>()
  const clock = new LogClock()
  for (const raw of lines) {
    if (!raw.includes('ability')) continue
    const l = clock.parse(raw.replace(/\r$/, ''))
    if (!l || l.time <= after) continue
    const p = parseAaLine(l.text)
    if (p?.kind === 'rank') names.add(p.name.toLowerCase())
  }
  return names
}

/** The newest dump in some log text, or null when there is none. */
export function latestAas(text: string): AaSummary | null {
  const lines = text.split('\n')
  const dumps = findAaDumps(lines)
  if (!dumps.length) return null
  const latest = dumps[dumps.length - 1]
  const before = dumps.length > 1 ? dumps[dumps.length - 2] : null
  // With no list before it in the text, nothing can be called not held.
  if (!before) return summarizeAas(latest)
  const listed = new Set(before.map((e) => e.id))
  const since = parseLogLine(`[${before[before.length - 1].when}] Ability #`)?.time ?? 0
  const bought = boughtAfter(lines, since)
  return summarizeAas(latest, (e) => !listed.has(e.id) && !bought.has(abilityName(e.name).toLowerCase()))
}

export const aaTotal = (s: AaSummary | null | undefined, key: AaEffect) => s?.totals[key]?.sum ?? 0
