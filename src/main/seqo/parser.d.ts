// Types for SEQO's parser.js (vendored as it is: see README.md here). Only what seqoShare.ts uses.

export interface SeqoEvent {
  type: string
  when?: number
  zone?: string
  variant?: string
  [key: string]: unknown
}

export function parseLine(raw: string): SeqoEvent | null

export class FightTracker {
  feed(ev: SeqoEvent): void
  isEnemy(name: string): boolean
  end(): void
}
