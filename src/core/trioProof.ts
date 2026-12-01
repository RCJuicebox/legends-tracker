// Which classes are being played, proven from the log. The game prints nothing when a loadout is
// switched (it even swaps the spell gems without a line), so a switch only shows in what you do after
// it: a spell memorized, cast or activated, a monk's Mend, a stance. Each says "one of these classes"
// (the spell file's class levels); a trio is proven when it is the only one of the 560 trios of three
// classes that every sign in a stretch fits. A /who of yourself fits its own trio alone.
//
// A switch can happen anywhere out of combat, and one between two trios that share what you use goes
// unseen until you use something only one of them has (RNG/MNK/WIZ to PAL/SHM/WIZ, casting Lightning
// Shock, reads as no switch at all). So a fight's trio is confirmed only when the signs from PROOF_MS
// before it to its end prove one trio, the signs from its start to PROOF_MS after it prove the same
// one, and nothing in the whole span contradicts it: a switch the proof misses would have to go away
// just before the fight and back just after. Checked on a player's log (2026-12-01, 4,159 fights of
// 20 s or more): 1,448 confirmed, every one of the 104 with a /who within half an hour agreeing.
//
// Items cast class spells too (a Bramblecoat click is a druid's spell), so a cast says something only
// of a spell the character has memorized at some time, or of an ability (class level 254): memorizing
// is never an item's. Travel, illusion and size spells say nothing, cast or memorized: portals and
// items cast those for anyone.

import { parseWho } from './buffs'
import { CLASS_TABLE } from '../shared/game/classes'
import type { Spell, SpellBook } from './spells'
import type { LogLine } from './logLine'

/** How far before and after a fight the signs that prove its trio are looked for. */
export const PROOF_MS = 20 * 60_000
/** Signs kept: a fight's span on both sides, and the fight. */
const KEEP_MS = 3 * PROOF_MS

/** Classes as a 16-bit mask, bit i for class number i + 1. */
type Mask = number

const CODES: readonly string[] = CLASS_TABLE.map((c) => c.code)
const maskOf = (codes: readonly string[]): Mask => codes.reduce((m, c) => (CODES.includes(c) ? m | (1 << CODES.indexOf(c)) : m), 0)
/** A trio as /who writes it: "SHD/MNK/SHM", in class-number order. */
export const trioName = (m: Mask): string => CODES.filter((_, i) => m & (1 << i)).join('/')

/** Every trio of three classes. */
const TRIOS: readonly Mask[] = (() => {
  const out: Mask[] = []
  for (let a = 0; a < 16; a++) for (let b = a + 1; b < 16; b++) for (let c = b + 1; c < 16; c++) out.push((1 << a) | (1 << b) | (1 << c))
  return out
})()

/** Travel (gate, teleport, evacuate, succor), illusions and size: cast for anyone by portals and items. */
const SAYS_NOTHING_SPA = new Set([26, 58, 83, 88, 89, 104])
/** The class level that marks an ability (Harm Touch, Dragon Force), never an item's. */
const ABILITY = 254

const CAST = /^You begin (?:casting|singing) (.+)\.$/
const MEMORIZE = /^Beginning to memorize (.+)\.\.\.$/
const ACTIVATE = /^You activate (.+)\.$/
const AUTO_ATTACK = /^You will now use (.+) while auto attacking\.$/
/** Melee abilities set to fire with auto attack, by class. */
const AUTO_SKILLS: Record<string, string[]> = {
  'Flying Kick': ['MNK'],
  'Dragon Punch': ['MNK'],
  'Eagle Strike': ['MNK'],
  'Tiger Claw': ['MNK'],
  'Round Kick': ['MNK'],
  Backstab: ['ROG'],
  Frenzy: ['BER'],
  Reave: ['SHD'],
  Cleave: ['WAR'],
  Smite: ['PAL']
}
/** Lines only some classes print. Stances as eqlwiki's Stances & Invocations gives them (the Reincarnation planner's too). */
const CLASS_LINES: readonly [RegExp, string[], string][] = [
  [/^You (?:magically )?mend your wounds/, ['MNK'], 'Mend'],
  [/^You (?:try to )?backstab /, ['ROG'], 'Backstab'],
  [/^You (?:try to )?frenzy on /, ['BER'], 'Frenzy'],
  // Legends' own melee abilities: Reave only ever with a shadow knight in the /who (26,701 hits on one
  // player's log), Cleave first used as SHD/WAR/SHM, where the shadow knight's is Reave; Smite a paladin's.
  [/^You (?:try to )?reave /, ['SHD'], 'Reave'],
  [/^You (?:try to )?cleave /, ['WAR'], 'Cleave'],
  [/^You (?:try to )?smite /, ['PAL'], 'Smite'],
  [/^You assume an evasive stance\.$/, ['RNG', 'MNK', 'BRD', 'ROG', 'BST'], 'Evasive stance'],
  [/^You assume a defensive stance\.$/, ['WAR', 'PAL', 'SHD'], 'Defensive stance']
]

/** A spell's classes, or 0 when it says nothing of them (no class gets it, or anyone may cast it). */
function spellMask(s: Spell): Mask {
  if (s.effects.some((e) => SAYS_NOTHING_SPA.has(e.spa))) return 0
  let m = 0
  s.classLevels.forEach((l, i) => {
    if (l > 0 && l < 255) m |= 1 << i
  })
  return m
}

/** The spell a line memorizes ("Beginning to memorize Odium..."), or null. */
export function memorizedSpell(text: string): string | null {
  return text.charCodeAt(0) === 66 ? (MEMORIZE.exec(text)?.[1] ?? null) : null
}

/** One sign: when, what (for saying why), and the trios it fits. */
interface Sign {
  at: number
  what: string
  /** The classes one of which it needs; for a /who, the trio itself. */
  mask: Mask
  /** A /who: only its own trio fits. */
  exact?: boolean
}

const fits = (s: Sign, t: Mask) => (s.exact ? t === s.mask : (t & s.mask) !== 0)

/** The trios every sign fits; each sign once (a spell cast a hundred times is one sign). */
function trioCandidates(signs: readonly Sign[]): Mask[] {
  const distinct = new Map<string, Sign>()
  for (const s of signs) distinct.set(s.exact ? `/who ${s.mask}` : s.what, s)
  const list = [...distinct.values()]
  return TRIOS.filter((t) => list.every((s) => fits(s, t)))
}

/** What the signs say of a fight. */
export type TrioVerdict =
  | { state: 'confirmed'; trio: string }
  /** Not enough signs on one side or the other to prove one trio. */
  | { state: 'unproven' }
  /** Signs no single trio fits: a switch near the fight, or an item's spell. */
  | { state: 'contradicted' }

/** The trio being played as the signs of the last PROOF_MS prove it, for showing. */
export interface PlayingNow {
  /** '' when not proven. */
  trio: string
  /** How many trios still fit, when not proven (0: the signs contradict each other). */
  fitting: number
  /** The classes every fitting trio has, when not proven. */
  sure: string
  /** The newest sign's time; 0 when none. */
  lastSignAt: number
}

/**
 * The signs your own lines give, kept for KEEP_MS, and the verdicts on fights from them. The spells
 * you have memorized come from your logs (`knows`) and from what this reads; until those are known, a
 * cast says nothing, which only proves less.
 */
export class TrioProof {
  private signs: Sign[] = []
  private self = ''
  private readonly memorizedHere = new Set<string>()

  constructor(
    private readonly book: () => SpellBook | null,
    /** Whether the character has memorized a spell (by its base name) in its logs. */
    private readonly knows: (spell: string) => boolean = () => false
  ) {}

  setSelf(name: string): void {
    this.self = name
  }

  reset(): void {
    this.signs = []
  }

  /** Whether the character has memorized this spell, as far as is known. */
  private memorized(name: string): boolean {
    return this.memorizedHere.has(name) || this.knows(name)
  }

  /** A line of the log, in order: a sign kept when it is one. */
  line(line: LogLine): void {
    const sign = this.signOf(line)
    if (!sign) return
    this.signs.push(sign)
    // Old signs go a few at a time, not on every line.
    if (this.signs.length > 64 && line.time - this.signs[0].at > KEEP_MS) {
      const keepFrom = this.signs.findIndex((s) => line.time - s.at <= KEEP_MS)
      this.signs = keepFrom < 0 ? [] : this.signs.slice(keepFrom)
    }
  }

  private signOf(line: LogLine): Sign | null {
    const text = line.text
    const at = line.time
    const c = text.charCodeAt(0)
    if (c === 91 || c === 32 || c === 60 || c === 65) {
      const who = text.includes('] ') ? parseWho(text, at) : null
      if (who && this.self && who.name.toLowerCase() === this.self.toLowerCase() && who.classes.length === 3)
        return { at, what: '/who', mask: maskOf(who.classes.map((x) => x.toUpperCase())), exact: true }
    }
    if (c === 89) {
      const cast = CAST.exec(text) ?? ACTIVATE.exec(text)
      if (cast) {
        const s = this.book()?.resolve(cast[1])?.spell
        // An item's click casts class spells too: only one memorized at some time, or an ability, says anything.
        if (!s || !(this.memorized(s.name) || s.classLevels.includes(ABILITY))) return null
        const mask = spellMask(s)
        return mask ? { at, what: s.name, mask } : null
      }
      const auto = AUTO_ATTACK.exec(text)?.[1]
      if (auto && AUTO_SKILLS[auto]) return { at, what: auto, mask: maskOf(AUTO_SKILLS[auto]) }
      for (const [re, codes, what] of CLASS_LINES) if (re.test(text)) return { at, what, mask: maskOf(codes) }
      return null
    }
    const mem = memorizedSpell(text)
    if (mem) {
      const s = this.book()?.resolve(mem)?.spell
      if (!s) return null
      this.memorizedHere.add(s.name)
      const mask = spellMask(s)
      return mask ? { at, what: s.name, mask } : null
    }
    return null
  }

  /** The newest sign's time: a fight is judged once the log has gone PROOF_MS past its end. */
  get lastSignAt(): number {
    return this.signs.at(-1)?.at ?? 0
  }

  /** The verdict on a fight from `start` to `end`, from the signs PROOF_MS either side of it. */
  judge(start: number, end: number): TrioVerdict {
    const span = this.signs.filter((s) => s.at >= start - PROOF_MS && s.at <= end + PROOF_MS)
    if (!trioCandidates(span).length) return { state: 'contradicted' }
    const before = trioCandidates(span.filter((s) => s.at <= end))
    const after = trioCandidates(span.filter((s) => s.at >= start))
    if (before.length === 1 && after.length === 1 && before[0] === after[0]) return { state: 'confirmed', trio: trioName(before[0]) }
    return { state: 'unproven' }
  }

  /** What the last PROOF_MS of signs up to `now` prove. */
  playing(now: number): PlayingNow {
    const recent = this.signs.filter((s) => s.at >= now - PROOF_MS && s.at <= now)
    const c = trioCandidates(recent)
    const lastSignAt = recent.at(-1)?.at ?? 0
    if (c.length === 1) return { trio: trioName(c[0]), fitting: 1, sure: trioName(c[0]), lastSignAt }
    return { trio: '', fitting: c.length, sure: c.length ? trioName(c.reduce((a, b) => a & b)) : '', lastSignAt }
  }
}

/** The spells a stretch of log memorized, as the log names them ("Odium"), for the LogHistory. */
export function readMemorized(line: LogLine, into: string[]): void {
  const mem = memorizedSpell(line.text)
  if (mem && !into.includes(mem)) into.push(mem)
}
