import { HIGHEST_SPELL_LEVEL } from '../shared/game/levels'
import { SPA } from '../shared/game/spa'
import { CLASS_NAMES, type ResistType, type SpellCategory, type SpellSummary } from '../shared/types'

/**
 * One record from the client's `spells_us.txt`, joined with its messages from `spells_us_str.txt`.
 *
 * Field positions were established against the EQL client (2026-09): 4 range, 5 area range, 8 cast time (ms), 10 recast,
 * 11 duration formula, 12 duration cap in ticks, 14 mana, 28 beneficial flag, 36–51 class levels (255 = cannot
 * cast), 29 resist type (0 none, 1 magic … 9 corruption), 30 target type (13 lifetap), 32 casting skill (70 percussion…), 75 icon index, 172 effect
 * slots as `slot|spa|base|base2|formula|max` joined by `$`.
 */
export interface Spell {
  id: number
  name: string
  castMs: number
  recastMs: number
  mana: number
  formula: number
  cap: number
  beneficial: boolean
  classLevels: number[]
  /** The spell file's target type: 5 single, 6 self, 13 lifetap… */
  targetType: number
  /** What the target resists it with; 'none' for a spell that cannot be resisted this way. */
  resist: ResistType
  /** How far it reaches, and the radius it hits around its target (0 for one target). */
  range: number
  aeRange: number
  /** The casting skill: 24 evocation, 49 stringed, 54 wind, 70 percussion… */
  skill: number
  icon: number
  effects: SpellEffect[]
  category: SpellCategory
  landSelf: string
  landOther: string
  fade: string
}

export interface SpellEffect {
  /** The effect's slot, 1–12: two buffs with the same effect in the same slot do not stack. */
  slot?: number
  spa: number
  base: number
  base2: number
  /** How the value grows with the caster's level (100 = flat; see effectValue). */
  formula?: number
  /** The value's cap; 0 for none. */
  max?: number
}

export interface RankedSpell {
  spell: Spell
  /** The rank numeral, which is also the number of upgrade tiers. 0 for an unranked spell. */
  rank: number
  rankedName: string
}

const F = { id: 0, name: 1, range: 4, ae: 5, resist: 29, cast: 8, recast: 10, formula: 11, mana: 14, cap: 12, good: 28, target: 30, skill: 32, cls: 36 }
/** The fields read; the class levels are taken as one run of 16. */
const WANTED: boolean[] = []
for (const i of Object.values(F)) WANTED[i] = true

/**
 * Where a client keeps the icon, by how far its effect slots stand past field 172 (the 2026-09
 * client's): the 2026-10-12 patch put a column in at 57, so its effects are at 173 and its icon at
 * 76, not 75; the 2026-11-16 patch put sixteen more in at 173, just before the effects (colours, by
 * their values: 60^140^255^110…), so its effects are at 189 and its icon still at 76; the 2026-12-01
 * patch put one more among those (every field before them where it was), so its effects are at 190;
 * the patch after it put one more just before the effects (small counts, mostly 0), so its effects are
 * at 191 (read 2026-12-16). A move this version does not know is refused, not misread.
 */
const ICON_BY_SHIFT: Readonly<Record<number, number>> = { 0: 75, 1: 76, 17: 76, 18: 76, 19: 76 }
const EFFECTS_AT = 172
/** An effect slot list: "1|116|8|0|100|0$2|0|-217|0|103|325". */
const EFFECT_LIST = /^\d+\|-?\d+\|/

/**
 * The layout of a spell file, from its first row with effects: the effect slots' field (fields added
 * after them, or before, move nothing else that is read but the icon), whether they end the row, and
 * the icon's field.
 */
function layoutOf(text: string): { effects: number; last: boolean; icon: number } {
  for (const line of text.split('\n', 2000)) {
    const cells = line.replace(/\r$/, '').split('^')
    if (cells.length < 80 || line[0] === '#') continue
    const effects = cells.findIndex((c, i) => i > F.cls + 15 && EFFECT_LIST.test(c))
    if (effects < 0) continue
    const icon = ICON_BY_SHIFT[effects - EFFECTS_AT]
    if (icon === undefined) throw new Error(`spells_us.txt keeps its effects in field ${effects}, a layout this version does not know: the game may have changed it`)
    return { effects, last: effects === cells.length - 1, icon }
  }
  return { effects: EFFECTS_AT, last: true, icon: ICON_BY_SHIFT[0] }
}

/**
 * Effect slots, `slot|spa|base|base2|formula|max` joined by `$`. Of some 275,000 effects in the
 * file only 81,000 differ, and many spells have the same list, so each distinct effect and list is
 * held once (a third of the book's memory). Nothing changes a spell's effects once read.
 */
class EffectReader {
  private readonly lists = new Map<string, SpellEffect[]>()
  private readonly one = new Map<string, SpellEffect>()
  private readonly none: SpellEffect[] = []

  read(field: string | undefined): SpellEffect[] {
    if (!field) return this.none
    let out = this.lists.get(field)
    if (out) return out
    out = []
    for (const part of field.split('$')) {
      let effect = this.one.get(part)
      if (!effect) {
        const e = part.split('|')
        if (e.length <= 2) continue
        effect = { slot: +e[0] || 0, spa: +e[1], base: +e[2], base2: +(e[3] ?? 0), formula: +(e[4] ?? 100) || 100, max: +(e[5] ?? 0) || 0 }
        this.one.set(part, effect)
      }
      out.push(effect)
    }
    this.lists.set(field, out)
    return out
  }
}

/** The spell file's resist types, by number, as EverQuest has always numbered them. */
const RESISTS: ResistType[] = ['none', 'magic', 'fire', 'cold', 'poison', 'disease', 'chromatic', 'prismatic', 'physical', 'corruption']

const ROMAN: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
  XI: 11,
  XII: 12,
  XIII: 13,
  XIV: 14,
  XV: 15
}
const RANK_SUFFIX = /^(.*?) (?:Rk\. )?(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|XIII|XIV|XV)$/

// A spell no class can cast by the level cap, even at the top rank (HIGHEST_SPELL_LEVEL: 60), is not
// kept (32,172 of the 73,975 in the 2026-09 client, when the cap was 50): nobody in Legends casts it,
// and the book is read and held without it. An NPC's or an item's spell (every class at 255) is kept.

function categorize(beneficial: boolean, hasDuration: boolean, effects: SpellEffect[]): SpellCategory {
  const has = (spa: number, sign?: 1 | -1) => effects.some((e) => e.spa === spa && (sign === undefined || Math.sign(e.base) === sign))
  if (beneficial) {
    if (!hasDuration) return 'heal'
    return has(SPA.HEAL_OVER_TIME) || has(SPA.HP, 1) ? 'hot' : 'buff'
  }
  if (!hasDuration) return 'nuke'
  if (has(SPA.CHARM)) return 'charm'
  if (has(SPA.MEZ)) return 'mez'
  if (has(SPA.HP, -1)) return 'dot'
  return 'debuff'
}

export class SpellBook {
  private readonly byId = new Map<number, Spell>()
  private readonly byName = new Map<string, Spell>()
  /** Where the file kept its effects and icon: a patch that moves the columns shows here (FEAT-026). */
  layout = { effects: EFFECTS_AT, icon: ICON_BY_SHIFT[0] }

  static parse(spellsText: string, stringsText: string): SpellBook {
    const book = new SpellBook()
    // Each id's line of messages, split only for a spell kept.
    const messages = new Map<number, string>()
    for (const line of stringsText.split('\n')) {
      if (!line || line[0] === '#') continue
      messages.set(+line.slice(0, line.indexOf('^')), line)
    }
    // Most spells (an NPC's, an item's) have the same class levels, so each distinct set is held once,
    // with whether any class gets the spell by the level cap (or it is an NPC's or an item's).
    const levelSets = new Map<string, { levels: number[]; kept: boolean }>()
    const effectsOf = new EffectReader()
    let rows = 0
    let misread = 0
    // The wanted fields of a line are found with indexOf rather than by splitting all ~170 of them.
    const f: string[] = []
    const layout = layoutOf(spellsText)
    book.layout = { effects: layout.effects, icon: layout.icon }
    const wanted = [...WANTED]
    wanted[layout.icon] = true
    wanted[layout.effects] = true
    const text = spellsText
    for (let lineStart = 0; lineStart < text.length;) {
      let lineEnd = text.indexOf('\n', lineStart)
      if (lineEnd < 0) lineEnd = text.length
      const next = lineEnd + 1
      if (lineEnd > lineStart && text.charCodeAt(lineEnd - 1) === 13) lineEnd--
      if (lineEnd === lineStart || text[lineStart] === '#') {
        lineStart = next
        continue
      }
      f.length = 0
      let count = 0
      let clsFrom = -1
      let clsTo = -1
      // Effect slots that end the row are taken from the end, the scan stopping after the icon;
      // otherwise the scan goes on to them.
      const stopAt = layout.last ? layout.icon + 1 : layout.effects + 1
      let at = lineStart
      let beyondCap = false
      for (; at <= lineEnd && count < stopAt; count++) {
        let end = text.indexOf('^', at)
        if (end < 0 || end > lineEnd) end = lineEnd
        if (wanted[count]) f[count] = text.slice(at, end)
        if (count === F.cls) clsFrom = at
        if (count === F.cls + 15) {
          clsTo = end
          // Class levels seen before on a spell not kept (HIGHEST_SPELL_LEVEL): the rest of the row need not be read.
          if (levelSets.get(text.slice(clsFrom, clsTo))?.kept === false) {
            beyondCap = true
            break
          }
        }
        at = end + 1
      }
      if (beyondCap) {
        rows++
        lineStart = next
        continue
      }
      // Stopped after the icon with more of the row to come: a whole row, its effects the last field.
      let effectsField = f[layout.effects] ?? ''
      if (layout.last && count === stopAt && at <= lineEnd) {
        count = Infinity
        effectsField = text.slice(text.lastIndexOf('^', lineEnd - 1) + 1, lineEnd)
      }
      lineStart = next
      if (count < 80) continue
      rows++
      const id = +f[F.id]
      const formula = +f[F.formula]
      const cap = +f[F.cap]
      const beneficial = f[F.good] === '1'
      const levelKey = text.slice(clsFrom, clsTo)
      let set = levelSets.get(levelKey)
      if (!set) {
        const levels = levelKey.split('^').map(Number)
        const lowest = Math.min(...levels)
        // Kept: a spell some class can cast by the cap at the top rank; an ability granted outside the spell book (254:
        // Harm Touch X, the disciplines); an NPC's or item's spell (every class 255).
        levelSets.set(levelKey, (set = { levels, kept: lowest <= HIGHEST_SPELL_LEVEL || lowest >= ABILITY }))
      }
      const classLevels = set.levels
      // The row as this layout expects it: a whole id, a name, sixteen class levels 0-255, an icon.
      if (
        !Number.isInteger(id) ||
        !f[F.name] ||
        classLevels.length !== 16 ||
        !classLevels.every((l) => Number.isInteger(l) && l >= 0 && l <= 255) ||
        !Number.isFinite(+f[layout.icon])
      ) {
        misread++
        continue
      }
      if (!set.kept) continue
      const effects = effectsOf.read(effectsField)
      const msg = messages.get(id)?.replace(/\r$/, '').split('^') ?? []
      const spell: Spell = {
        id,
        name: f[F.name],
        // A blank or odd field reads as 0, not NaN: a NaN cast time would drop every pending cast.
        castMs: +f[F.cast] || 0,
        recastMs: +f[F.recast] || 0,
        mana: +f[F.mana] || 0,
        formula,
        cap,
        beneficial,
        classLevels,
        targetType: +f[F.target] || 0,
        resist: RESISTS[+f[F.resist]] ?? 'none',
        range: +f[F.range] || 0,
        aeRange: +f[F.ae] || 0,
        skill: +f[F.skill] || 0,
        icon: +f[layout.icon],
        effects,
        category: categorize(beneficial, formula !== 0 || cap !== 0, effects),
        // spells_us_str: id ^ caster-me ^ caster-other ^ cast-on-you ^ cast-on-other ^ spell-gone
        landSelf: msg[3] ?? '',
        landOther: msg[4] ?? '',
        fade: msg[5] ?? ''
      }
      book.byId.set(id, spell)
      // One spell a name: a class's spell over an ability of the name, either over an NPC's row.
      const existing = book.byName.get(spell.name)
      if (!existing || castRank(spell) > castRank(existing)) book.byName.set(spell.name, spell)
    }
    // A game patch that moves the columns shows as rows that no longer read right: say so, rather
    // than time every spell from the wrong fields.
    if (rows >= 100 && misread / rows > 0.01) {
      throw new Error(`spells_us.txt does not read as expected (${misread} of ${rows} rows): the game may have changed its layout`)
    }
    return book
  }

  get size(): number {
    return this.byId.size
  }

  get(id: number): Spell | undefined {
    return this.byId.get(id)
  }

  named(name: string): Spell | undefined {
    return this.byName.get(name)
  }

  /**
   * Resolves a name as the log prints it. EQL ranks spells with a roman numeral suffix
   * (`Envenomed Bolt X`) that the spell file does not carry, so an exact match wins and otherwise
   * the suffix is read as the rank.
   */
  resolve(rankedName: string): RankedSpell | undefined {
    const exact = this.byName.get(rankedName)
    if (exact) return { spell: exact, rank: 0, rankedName }
    const m = RANK_SUFFIX.exec(rankedName)
    if (!m) return undefined
    const base = this.byName.get(m[1])
    return base ? { spell: base, rank: ROMAN[m[2]], rankedName } : undefined
  }

  /**
   * The highest rank of each spell among names as the log prints them, by the spell's own name: what
   * a character has of a spell, since a rank lowers the level it is cast at (levelToCast).
   */
  ranksOf(rankedNames: Iterable<string>): Map<string, number> {
    const out = new Map<string, number>()
    for (const name of rankedNames) {
      const r = this.resolve(name)
      if (r && r.rank > (out.get(r.spell.name) ?? 0)) out.set(r.spell.name, r.rank)
    }
    return out
  }

  /** Every spell, one per name. */
  all(): IterableIterator<Spell> {
    return this.byName.values()
  }

  /**
   * The first `limit` spells, alphabetically, whose name contains `query`. Focus spells belong to
   * items, not classes, so `anyone` includes them.
   */
  search(query: string, limit = 50, anyone = false): Spell[] {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const out: Spell[] = []
    for (const s of this.byName.values()) {
      if (s.name.toLowerCase().includes(q) && (anyone || castable(s))) out.push(s)
    }
    // Sorted before cutting, so an early match in file order cannot push out one earlier in the alphabet.
    return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit)
  }
}

/** Whether some class casts the spell (a level, or an ability): an NPC's or item's row has every class at 255. */
export function castable(s: Spell): boolean {
  return s.classLevels.some((l) => l > 0 && l < 255)
}

/** The class level that marks an ability granted outside the spell book (Harm Touch X), not a level. */
const ABILITY = 254

/** Which row a name should mean: a spell a class gets by level (2), an ability (1), an NPC's or item's (0). */
function castRank(s: Spell): number {
  if (s.classLevels.some((l) => l > 0 && l < ABILITY)) return 2
  return s.classLevels.some((l) => l === ABILITY) ? 1 : 0
}

export function summarize(s: Spell): SpellSummary {
  return {
    id: s.id,
    name: s.name,
    category: s.category,
    beneficial: s.beneficial,
    icon: s.icon,
    castMs: s.castMs,
    recastMs: s.recastMs,
    resist: s.resist,
    formula: s.formula,
    cap: s.cap,
    // 254 marks an ability granted outside the spell book (Harm Touch), not a level.
    classes: s.classLevels
      .map((l, i) => (l > 0 && l < 255 ? `${CLASS_NAMES[i]} ${l === 254 ? '(ability)' : l}` : ''))
      .filter(Boolean)
      .join(', '),
    landSelf: s.landSelf,
    landOther: s.landOther,
    fade: s.fade
  }
}
