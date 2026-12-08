import type { MoteState } from '../../core/motes'
import type { RespawnRecords, RespawnView } from '../../core/respawns'
import type { PetGearReading } from '../../core/pets'
import type { IllusionSeen, SelfWho } from '../../core/selfWho'
import type { BuffsFile } from '../../core/buffs'
import type { Cell } from '../../core/moteStock'
import type { MoteScanJob, MoteScanResult } from '../moteHistory'
import type { SpeechWorker } from '../speech'
import type { AppSettings, ArchiveStatus, CharacterSettings, CombatSnapshot, Segment, FeedItem, MoteStock, SpellRule, TimerView, Trigger, WatchStatus } from '../../shared/types'
import type { AudioCommand, LootView, MoteScan, MoteView, PushChannel, Pushes } from '../../shared/ipc'

// What the engine is given and what it gives back: passed in, so the engine runs anywhere, tests
// included.

export interface EngineOutputs {
  /** A /who line about the character being played, typed now (not read back from the log): its race and classes, for the character record. */
  selfSeen?: (who: SelfWho) => void
  /** An illusion landing on the character being played, or fading (race ''): the record keeps it, so /who's race is read right. */
  illusion?: (seen: IllusionSeen) => void
  timers: (views: TimerView[]) => void
  alert: (payload: { text: string; color: string; durationSec: number }) => void
  audio: (payload: AudioCommand) => void
  status: (status: WatchStatus) => void
  feed: (item: FeedItem) => void
  archive: (status: ArchiveStatus) => void
  motes: (state: MoteView) => void
  /** Progress of a mote history rebuild alone, without the history itself. */
  moteScan: (scan: MoteScan) => void
  stock: (stock: MoteStock) => void
  /** A Windows notification. */
  toast?: (title: string, body: string) => void
  combat: (snapshot: CombatSnapshot) => void
  /** A fight of yours of 20 s or more whose trio the log proves (core/trioProof.ts), live or read back: Damage Meter › Best DPS keeps it. */
  fightOver?: (fight: Segment, trio: string) => void
  loot: (snapshot: LootView) => void
  respawns: (view: RespawnView) => void
  /** A `/pet inventory check` list, or a pet summoned, as the log reports it. */
  pet: (update: { gear?: PetGearReading; summon?: { spell: string; at: number } }) => void
  /**
   * A view for the windows alone, on the part's own channel: a part that nothing else listens to
   * pushes this way (buffs, `state:buffs`), with no callback of its own here.
   */
  push: <K extends PushChannel>(channel: K, ...args: Parameters<Pushes[K]>) => void
}

/** Reads mote history somewhere (a worker thread in the app); `stop` abandons it. */
export type MoteScanner = (job: MoteScanJob, progress: (message: string, fraction: number) => void) => { done: Promise<MoteScanResult>; stop: () => void }

/** What the engine needs from the running app. */
export interface EngineEnv {
  /** The mote history worker's script (electron-vite's `./moteWorker?modulePath`). */
  moteWorkerPath: string
  isGameRunning: () => Promise<boolean>
  findInstall: () => Promise<string>
  soundDirs: () => string[]
  /** Where the engine keeps its own files: catchup.json. */
  dataDir: string
  /**
   * Run from source, not an installed release: the player's own copy, where checks meant only for it
   * run (a fragment rank whose item xp is still a guess, looted).
   */
  localBuild?: boolean
  /** Reads mote history in place of the worker thread; for tests. */
  scanMotes?: MoteScanner
  /** Other PCs' Logs folders (Settings › Game and logs), for the motes looted there. */
  logFolders?: OtherLogFolders
  /** Whether a character has memorized a spell in its logs (MemorizedSpells): the trio proof's word on casts. */
  memorized?: (character: string, spell: string) => boolean
  /** How often the log is looked at, game or no game; for tests, which would wait a second a poll (LT-642). */
  pollMs?: number
}

/** Other PCs' Logs folders as last looked at (LogFolders). */
export interface OtherLogFolders {
  /** Each folder the settings name: whether it answers now, and the character logs it held at its last answer. */
  lookAll(): Promise<{ dir: string; reachable: boolean; logs: { path: string; modified: number }[] }[]>
}

/** The parts of the settings store the engine uses. */
export interface EngineStore {
  settings: Cell<AppSettings>
  triggers: { get(): Trigger[] }
  rules: { get(): Record<string, SpellRule> }
  /** By character key. */
  casts: Cell<Record<string, Record<string, { rankedName: string; lastCast: number; count: number }>>>
  motes: Cell<MoteState>
  stock: Cell<MoteStock>
  respawns: Cell<RespawnRecords>
  buffs: Cell<BuffsFile>
  readonly motesFresh: boolean
  characterOf(logFile: string): CharacterSettings
}

export type Speaker = Pick<SpeechWorker, 'synthesize'> & { warm?(voice: string): void }

export type { AudioCommand, LootView, MoteView }
