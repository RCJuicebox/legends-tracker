// Types for SEQO's communitydb.js (vendored as it is: see README.md here). Only what seqoShare.ts uses.
import type { SeqoEvent } from './parser'

export interface FeedContext {
  zone?: string
  tier?: number
  isEnemy?: (name: string) => boolean
}

export interface CommunitySession {
  feed(raw: string, ev: SeqoEvent | null, ctx?: FeedContext): void
  end(): void
}

export interface CommunityStore {
  session(o?: { me?: string }): CommunitySession
  /** Settles every session's waiting records, then writes. */
  flush(): void
  /** Writes what is queued without settling. */
  save(): void
  stats(): Record<string, number | string>
}

export function create(o: { dir: string | (() => string); log?: (message: string) => void; now?: () => number }): CommunityStore
