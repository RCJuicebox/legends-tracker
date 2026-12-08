import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { COMMUNITY_URL, CommunityIndex, keepCommunity, type CommunityKept } from '../core/community'
import { num } from '../core/format'
import type { CommunityStatus } from '../shared/ipc'
import { cacheDir } from './paths'
import { log } from './log'
import { JsonFile } from './storeCore'
import { sources } from './sources/registry'
import { expired } from './sources/freshness'
import { jobs } from './sources/jobs'

// SEQO's community file (src/core/community.ts says what it holds): downloaded once a day while the
// Community data module is on, and kept in the cache folder. Should its server ever tag the file, a
// copy the same as the one kept (its ETag) is not sent again. The server is one player's free Cloudflare
// plan, so nothing here asks for it more than daily unless the player presses Refresh.

/** How long a copy serves before the next is fetched: the file is rebuilt hourly, but nothing here needs it fresher. */
const FRESH_MS = 24 * 3600_000
/** After a failed download, how long before trying again. */
const RETRY_MS = 60 * 60_000
/** Bumped when what is kept changes shape: a copy at another number is thrown away and fetched again. */
const CACHE_VERSION = 1

interface CommunityFile {
  version: number
  fetchedAt: number
  etag: string
  data: CommunityKept
}

const userAgent = () => `LegendsTracker/${app?.getVersion?.() ?? 'dev'} (https://github.com/RCJuicebox/legends-tracker)`

type Fetch = (url: string, etag: string) => Promise<{ status: number; etag: string; json: () => Promise<unknown> }>

export class CommunityData {
  private file: CommunityFile | null = null
  private loaded = false
  private disk: JsonFile<CommunityFile> | null = null
  private built: CommunityIndex | null = null
  private running: Promise<boolean> | null = null
  private failedAt = 0

  /** `onChange`: a new copy came, for the pages showing it to ask again. */
  constructor(
    private readonly onChange: () => void,
    private readonly fetchFile: Fetch = defaultFetch,
    private readonly dir: () => string = cacheDir
  ) {}

  private get path(): string {
    return join(this.dir(), 'community.json')
  }

  private async load(): Promise<CommunityFile | null> {
    if (this.loaded) return this.file
    this.loaded = true
    try {
      const f = JSON.parse(await fs.readFile(this.path, 'utf8')) as CommunityFile
      if (f.version === CACHE_VERSION && f.data?.mobs) this.file = f
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') log.warn('Could not read community.json; downloading it again', e)
    }
    this.report()
    return this.file
  }

  /** The kept copy, indexed; null before the first download. */
  async index(): Promise<CommunityIndex | null> {
    const f = await this.load()
    if (!f) return null
    this.built ??= new CommunityIndex(f.data)
    return this.built
  }

  async status(): Promise<CommunityStatus | null> {
    const f = await this.load()
    return f && { built: f.data.built, fetchedAt: f.fetchedAt, players: f.data.installs, records: f.data.records, mobs: f.data.mobs.length }
  }

  /** Downloads again in the background when the copy kept is a day old (or there is none); whether it started. */
  async refreshIfDue(): Promise<boolean> {
    const f = await this.load()
    if (!expired(f?.fetchedAt, FRESH_MS) || this.running || Date.now() - this.failedAt < RETRY_MS) return false
    void this.refresh()
    return true
  }

  /** One download, one at a time; whether a new copy came. */
  refresh(): Promise<boolean> {
    this.running ??= jobs.run('community', "Downloading other players' drops (SEQO)", () => this.download()).finally(() => (this.running = null))
    return this.running
  }

  private async download(): Promise<boolean> {
    const had = await this.load()
    sources.reading('community', 'Downloading')
    try {
      const res = await this.fetchFile(COMMUNITY_URL, had?.etag ?? '')
      if (res.status === 304 && had) {
        had.fetchedAt = Date.now()
        await this.save(had)
        this.report()
        return false
      }
      if (res.status !== 200) throw new Error(`SEQO's community server answered ${res.status}`)
      const data = keepCommunity(await res.json())
      this.file = { version: CACHE_VERSION, fetchedAt: Date.now(), etag: res.etag, data }
      this.built = null
      await this.save(this.file)
      this.report()
      log.info(`SEQO community data: ${data.mobs.length} mobs from ${data.installs} players`)
      this.onChange()
      return true
    } catch (e) {
      this.failedAt = Date.now()
      sources.fail('community', e)
      return false
    }
  }

  /** Written before the download counts as done, so a later run (or a test) finds it. */
  private async save(f: CommunityFile): Promise<void> {
    this.disk ??= new JsonFile(this.path, f, { pretty: false })
    this.disk.set(f)
    await this.disk.flush()
  }

  private report(): void {
    const f = this.file
    if (!f) return sources.missing('community', 'Not downloaded yet: it comes the first time the module is on.')
    const d = f.data
    const what = `${num(d.mobs.length)} mobs from ${num(d.installs)} players, built ${new Date(d.built).toLocaleString()}`
    if (expired(f.fetchedAt, FRESH_MS)) sources.stale('community', what)
    else sources.ok('community', what)
  }
}

async function defaultFetch(url: string, etag: string): ReturnType<Fetch> {
  const res = await fetch(url, { headers: { 'User-Agent': userAgent(), ...(etag ? { 'If-None-Match': etag } : {}) }, signal: AbortSignal.timeout(60_000) })
  return { status: res.status, etag: res.headers.get('etag') ?? '', json: () => res.json() as Promise<unknown> }
}
