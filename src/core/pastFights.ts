// Best DPS from a log already written: the same meter and the same trio proof the live app uses, a
// log's lines in order, its fights judged as the live app judges them (core/trioProof.ts: proven
// PROOF_MS either side, nothing contradicting). Each log is read on its own: a proof never reaches
// across two files. A fight still waiting when the log ends is judged on what follows it there.

import { parseWho } from './buffs'
import { CombatMeter, durationMs, type MeterConfig } from './combatMeter'
import { bestFightOf, MIN_FIGHT_SEC, withFight, type BestFight } from './bestDps'
import { PROOF_MS, TrioProof } from './trioProof'
import { CLASS_NUMBER, type ClassId } from '../shared/game/classes'
import type { LogLine } from './logLine'
import type { SpellBook } from './spells'
import type { Segment } from '../shared/combat'

/** How the fights of a log were judged. */
export interface PastTally {
  confirmed: number
  unproven: number
  contradicted: number
}

/** A trio as /who prints it, in class-number order: "SHD/MNK/SHM". */
function whoTrio(classes: string[]): string {
  return [...classes]
    .sort((a, b) => (CLASS_NUMBER[a as ClassId] ?? 99) - (CLASS_NUMBER[b as ClassId] ?? 99))
    .map((c) => c.toUpperCase())
    .join('/')
}

export class PastFights {
  /** The confirmed fights, by trio. */
  readonly found: Record<string, BestFight[]> = {}
  readonly tally: PastTally = { confirmed: 0, unproven: 0, contradicted: 0 }
  private readonly proof: TrioProof
  private readonly meter: CombatMeter
  private pending: Segment[] = []
  /** Your last /who: a fight of its trio takes its level and race. */
  private who: { trio: string; level: number; race: string } | null = null

  constructor(
    private readonly self: string,
    book: () => SpellBook | null,
    knows: (spell: string) => boolean,
    meter: MeterConfig
  ) {
    this.proof = new TrioProof(book, knows)
    this.proof.setSelf(self)
    this.meter = new CombatMeter(meter, {
      onFightEnd: (f) => {
        if (f.mine && durationMs(f) >= MIN_FIGHT_SEC * 1000 && !this.pending.includes(f)) this.pending.push(f)
      }
    })
    this.meter.setSelf(self)
  }

  line(line: LogLine): void {
    this.proof.line(line)
    if (this.self && line.text.includes(`] ${this.self} (`)) {
      const w = parseWho(line.text, line.time)
      if (w && w.name === this.self && w.classes.length === 3) this.who = { trio: whoTrio(w.classes), level: w.level, race: w.race }
    }
    if (this.pending.length) {
      const due = this.pending.filter((f) => !f.open && line.time >= f.endedAt + PROOF_MS)
      if (due.length) {
        this.pending = this.pending.filter((f) => !due.includes(f))
        for (const f of due) this.judge(f)
      }
    }
    this.meter.handle(line)
  }

  /** The log has ended: the fight still open is closed, and every fight left is judged on what there is. */
  finish(): void {
    this.meter.tick(Number.MAX_SAFE_INTEGER / 2)
    for (const f of this.pending) if (!f.open) this.judge(f)
    this.pending = []
  }

  private judge(f: Segment): void {
    const v = this.proof.judge(f.startedAt, f.endedAt)
    this.tally[v.state]++
    if (v.state !== 'confirmed') return
    const fight = bestFightOf(f, { classLevels: {} })
    if (!fight) return
    if (this.who?.trio === v.trio) Object.assign(fight, { level: this.who.level, race: this.who.race })
    this.found[v.trio] = withFight(this.found[v.trio] ?? [], fight)
  }
}
