import { createReadStream, mkdirSync, promises as fs, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { randomUUID } from 'node:crypto'
import { fileIdentity, sameFile } from '../core/fileIdentity'
import { characterArchivePaths, feedZip } from '../core/logReading'
import * as parser from './seqo/parser.js'
import * as communityDb from './seqo/communitydb.js'
import * as communityUpload from './seqo/communityupload.js'
import type { CommunitySession, CommunityStore } from './seqo/communitydb.js'
import type { Uploader, UploadStatus } from './seqo/communityupload.js'

// Sharing the player's logs with SEQO's community data, when they have said yes (Settings › Modules ›
// Community data). The records are made by SEQO's own code (src/main/seqo, unchanged), so they are the
// ones SEQO itself would send: kills, drops, faction hits and what caused them, quest hand-ins and
// their rewards, NPC dialog with the player's name taken out, tasks and finished Dungeon Crawls. They
// are kept as SEQO keeps them, one file a month in `<dir>/community`, and sent by SEQO's uploader,
// which remembers how far into each file it got. What was sent is never sent again; a log read twice
// (the live log, then the archive the archiver made of it) adds nothing the second time.
//
// This runs in a worker thread (seqoShareWorker.ts): the first run reads every log and archive there
// is, which is a lot of lines. Nothing here asks Electron for anything.

/** SEQO's community server (the same one src/core/community.ts downloads the compiled file from). */
export const SEQO_SERVER = 'https://seqo-community.seqo-community.workers.dev'

/** One character's logs in one place (this PC, or another PC's Logs folder), read in this order. */
export interface ShareSource {
  /** Where this chain of logs is, and whose: its reading state is kept by it. */
  key: string
  /** The character's name, taken out of NPC dialog ("Greetings, Kelwyn" → "{me}"). */
  me: string
  archiveDir: string
  /** "eqlog_Kelwyn_neriak": the archives named for it are this character's. */
  stem: string
  /** The live log; it may not exist. */
  live: string
}

export interface ShareRun {
  /** Logs and archives read this time, and how many bytes of them. */
  files: number
  bytes: number
  upload: { sent: number; records: number; error?: string }
  status: ShareStatus
}

export interface ShareStatus extends Omit<UploadStatus, 'share' | 'lastKinds'> {
  /** Records made from the logs so far, by kind name. */
  made: Record<string, number | string>
}

/** How far each live log was read, and the zone it was in there; which archives were read whole; the players seen. */
interface ReadState {
  version: 1
  archives: string[]
  live: Record<string, { id: string; size: number; offset: number; zone: string; tier: number }>
  /** Lower-cased names the logs showed as players (see learn()). */
  players?: string[]
}

/** A record as SEQO's files keep it: `r` its kind, `n` an NPC's name where it has one. */
interface CommunityRecord {
  r: string
  n?: string
  g?: unknown[]
  x?: string
  [key: string]: unknown
}

/**
 * A record as it may go, or null when it may not. SEQO's code takes a trade with another
 * player for a quest hand-in ("You complete the trade with Soandso."), and what that player then says
 * for NPC dialog, and its compiler publishes both under the player's name as an NPC. So a record that
 * names someone the logs showed as a player does not go, nor a "hand-in" where nothing was handed over;
 * and in NPC dialog, a player's name SEQO left in (one of your other characters) becomes {player}.
 */
export function shareable(r: CommunityRecord, isPlayer: (name: string) => boolean): CommunityRecord | null {
  if (r.r === 'q' && !(Array.isArray(r.g) && r.g.length)) return null
  if (typeof r.n === 'string' && isPlayer(r.n)) return null
  if (r.r === 's' && typeof r.x === 'string') {
    const x = r.x.replace(/\b[A-Z][a-z]{2,14}\b/g, (w) => (isPlayer(w) ? '{player}' : w))
    if (x !== r.x) return { ...r, x }
  }
  return r
}

/** A player's name: one capitalised word (as SEQO judges it). */
const PLAYERISH = /^[A-Z][a-z]+$/

/** What a chain of logs is reading with: SEQO's own session and fight tracker, and where the log is. */
interface Reader {
  session: CommunitySession
  tracker: parser.FightTracker
  zone: string
  tier: number
}

// SEQO's historyimport.js cleanZone and mobstats.js tierNum, which are in files that need much else.
/** "Lower Guk - Group (Adaptive) 2" → "Lower Guk" */
export function cleanZone(z: string): string {
  if (!z) return ''
  let zone = String(z)
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s+\d+\s*$/, '')
    .trim()
  const mm = /\s+-\s+(Solo|Duo|Trio|Group|Raid|Party|Heroic|Event)$/i.exec(zone)
  if (mm) zone = zone.slice(0, mm.index).trim()
  return zone
}
const TIER_WORDS = ['Awakened', 'Adaptive', 'Fused', 'Refined']
/** A zone copy's difficulty, 1–4, from its variant; 0 for none. */
export function tierNum(variant: string): number {
  for (let i = 0; i < TIER_WORDS.length; i++) if (new RegExp('\\b' + TIER_WORDS[i] + '\\b', 'i').test(variant || '')) return i + 1
  return 0
}

/**
 * A log's whole lines as they are (SEQO reads them as latin1, a byte a character), yielding now and
 * then. Returns the bytes up to the end of the last newline: a live log's last line may be half-written,
 * so with `whole` false it is left for the next read.
 */
export async function rawLines(stream: Readable, onLine: (raw: string) => void, whole: boolean): Promise<number> {
  let partial = ''
  let pos = 0
  let n = 0
  for await (const chunk of stream) {
    const lines = (partial + (chunk as Buffer).toString('latin1')).split('\n')
    partial = lines.pop() ?? ''
    for (const line of lines) {
      pos += line.length + 1
      const raw = line.replace(/\r$/, '')
      if (raw) onLine(raw)
    }
    if (++n % 16 === 0) await new Promise((r) => setImmediate(r))
  }
  if (whole && partial) {
    pos += partial.length
    const raw = partial.replace(/\r$/, '')
    if (raw) onLine(raw)
  }
  return pos
}

export class SeqoShareEngine {
  readonly store: CommunityStore
  readonly uploader: Uploader
  private readonly readers = new Map<string, Reader>()
  private state: ReadState
  /** Lower-cased: the player's own characters (each source's `me`) and every name the logs showed as a player. */
  private readonly players: Set<string>

  constructor(
    private readonly dir: string,
    appVersion: string,
    o: { server?: string; fetchImpl?: typeof fetch; log?: (message: string) => void } = {}
  ) {
    const log = o.log ?? (() => {})
    this.store = communityDb.create({ dir, log })
    this.uploader = communityUpload.create({
      dir,
      // Only ever asked while the player has said yes: the main process sends nothing to run otherwise.
      getSettings: () => ({ communityShare: true, communityInstall: this.install() }),
      saveSettings: (p) => {
        if (p.communityInstall) this.saveInstall(p.communityInstall)
      },
      server: o.server ?? SEQO_SERVER,
      // ≤ 20 characters (the server's limit), and not SEQO's own version: the server can tell what sent it.
      appVersion: `LT ${appVersion}`.slice(0, 20),
      flush: () => this.store.save(),
      fetchImpl: (url, init) => this.send(o.fetchImpl ?? fetch, url as string, init!),
      log
    })
    this.state = this.loadState()
    this.players = new Set(this.state.players ?? [])
  }

  private readonly isPlayer = (name: string): boolean => this.players.has(name.toLowerCase())

  /** Every batch SEQO's uploader sends passes here: what names a player is taken out (shareable()). */
  private async send(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<Response> {
    const body = JSON.parse(String(init.body)) as { records: CommunityRecord[] }
    body.records = body.records.map((r) => shareable(r, this.isPlayer)).filter((r): r is CommunityRecord => !!r)
    // Nothing left to send: taken as sent, so the uploader moves on past it.
    if (!body.records.length) return { ok: true, status: 200 } as Response
    return fetchImpl(url, { ...init, body: JSON.stringify(body) })
  }

  /**
   * Names the log shows as players: those talking in group, guild, raid, channels, OOC and auction, and
   * /who rows. Not say or shout, and not tells: NPCs use those too ("Bregna tells you, 'I'm busy right now.'").
   */
  private learn(ev: parser.SeqoEvent): void {
    let name = ''
    if (ev.type === 'chat' && ev['from'] !== 'You' && !['say', 'shout', 'tell'].includes(String(ev['channel']))) name = String(ev['from'] ?? '')
    else if (ev.type === 'zonemap') name = String(ev['player'] ?? '')
    if (PLAYERISH.test(name)) this.players.add(name.toLowerCase())
  }

  // ---- the random install ID SEQO's server knows this PC by: made on the first send, kept here ----
  private get installFile(): string {
    return join(this.dir, 'community', 'install.json')
  }
  private install(): string {
    try {
      const id = (JSON.parse(readFileSync(this.installFile, 'utf8')) as { install?: string }).install ?? ''
      if (/^[0-9a-f-]{36}$/.test(id)) return id
    } catch {
      // none yet
    }
    return this.saveInstall(randomUUID())
  }
  private saveInstall(id: string): string {
    writeAtomic(this.installFile, JSON.stringify({ install: id }))
    return id
  }

  // ---- how far each log was read ----
  private get stateFile(): string {
    return join(this.dir, 'community', 'read.json')
  }
  private loadState(): ReadState {
    try {
      const s = JSON.parse(readFileSync(this.stateFile, 'utf8')) as ReadState
      if (s.version === 1 && Array.isArray(s.archives) && s.live) return s
    } catch {
      // the first run
    }
    return { version: 1, archives: [], live: {} }
  }
  /** Written after the records read so far: a mark never runs ahead of what is on disk. */
  private saveState(): void {
    this.store.save()
    this.state.players = [...this.players].sort()
    writeAtomic(this.stateFile, JSON.stringify(this.state))
  }

  private reader(src: ShareSource, live: ReadState['live'][string] | undefined): Reader {
    let r = this.readers.get(src.key)
    if (!r) {
      r = { session: this.store.session({ me: src.me }), tracker: new parser.FightTracker(), zone: live?.zone ?? '', tier: live?.tier ?? 0 }
      this.readers.set(src.key, r)
    }
    return r
  }

  /** One line, as SEQO's own log readers feed it: the zone first, then the fight tracker, then the records. */
  private feed(r: Reader, raw: string): void {
    try {
      const ev = parser.parseLine(raw)
      if (ev?.type === 'zone') {
        r.zone = cleanZone(String(ev.zone ?? ''))
        r.tier = tierNum(String(ev.variant ?? ''))
      }
      if (ev) {
        this.learn(ev)
        r.tracker.feed(ev)
      }
      r.session.feed(raw, ev, { zone: r.zone, tier: r.tier, isEnemy: (n) => r.tracker.isEnemy(n) })
    } catch {
      // one odd line never stops the rest (as in SEQO)
    }
  }

  /** Reads what is new in every source's logs into the community files; how many files and bytes. */
  async read(sources: ShareSource[], progress: (message: string) => void = () => {}): Promise<{ files: number; bytes: number }> {
    let files = 0
    let bytes = 0
    const done = new Set(this.state.archives.map((p) => p.toLowerCase()))
    for (const src of sources) if (PLAYERISH.test(src.me)) this.players.add(src.me.toLowerCase())
    for (const src of sources) {
      const liveKey = src.live.toLowerCase()
      const was = this.state.live[liveKey]
      const r = this.reader(src, was)
      // Archives first: they are older than the live log. Each is read once, whole.
      for (const path of await characterArchivePaths(src.archiveDir, src.stem, () => {})) {
        if (done.has(path.toLowerCase())) continue
        progress(`Reading ${path.split(/[\\/]/).pop()}`)
        try {
          if (/\.zip$/i.test(path)) await feedZip(path, (s) => rawLines(s, (raw) => this.feed(r, raw), true).then((n) => (bytes += n)))
          else bytes += await rawLines(createReadStream(path), (raw) => this.feed(r, raw), true)
        } catch {
          continue // one that cannot be read now is tried again next time
        }
        files++
        done.add(path.toLowerCase())
        this.state.archives.push(path)
        this.saveState()
      }
      const st = await fs.stat(src.live, { bigint: true }).catch(() => null)
      if (!st) continue
      const now = { id: fileIdentity(st), size: Number(st.size) }
      // A log replaced at the same path (archived and begun again) is read from its start.
      let from = was && sameFile(was, now) ? was.offset : 0
      if (from > now.size) from = 0
      if (from < now.size) {
        if (!was) progress(`Reading ${src.live.split(/[\\/]/).pop()}`)
        const n = await rawLines(createReadStream(src.live, { start: from, end: now.size - 1 }), (raw) => this.feed(r, raw), false)
        bytes += n
        files++
        from += n
      }
      this.state.live[liveKey] = { ...now, offset: from, zone: r.zone, tier: r.tier }
      this.saveState()
    }
    // Written without settling: a kill's faction hits and a hand-in's reward may come in the next lines.
    this.store.save()
    return { files, bytes }
  }

  /** Reads, then sends what is waiting (SEQO's uploader: 60 batches a run at most, paced by the server). */
  async run(sources: ShareSource[], force: boolean, progress?: (message: string) => void): Promise<ShareRun> {
    const read = await this.read(sources, progress)
    progress?.('Sending to SEQO')
    const upload = await this.uploader.run({ force })
    return { ...read, upload, status: this.status() }
  }

  status(): ShareStatus {
    const { share: _share, lastKinds: _kinds, ...up } = this.uploader.status()
    return { ...up, made: this.store.stats() }
  }

  /** Settles everything waiting (faction hits, hand-ins) and writes it: at quit, and when switched off. */
  flush(): void {
    this.store.flush()
  }
}

function writeAtomic(path: string, text: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path + '.tmp', text)
  renameSync(path + '.tmp', path)
}
