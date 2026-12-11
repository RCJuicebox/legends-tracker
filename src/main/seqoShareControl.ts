import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { app } from 'electron'
import { num } from '../core/format'
import type { AppContext } from './context'
import { modulesOn } from './appFeature'
import { log } from './log'
import { characterName, logStem } from './storeCore'
import { jobs } from './sources/jobs'
import { sources } from './sources/registry'
import type { ShareRun, ShareSource, ShareStatus } from './seqoShare'
// oxlint-disable-next-line import/default -- electron-vite's ?modulePath import: the build supplies the default export
import seqoShareWorkerPath from './seqoShareWorker?modulePath'

// Sharing the player's logs with SEQO's community data, only after they said yes (the Share part of
// the Community data module, off until switched on). The reading and sending is seqoShare.ts, in a
// worker; this side says when: a minute after the start, every ten minutes after, and soon after the
// switch goes on. The first run reads every log there is, then each run only what the logs gained.
// Switched off (or the module off), nothing is read or sent; what was read stays, and switched on
// again it carries on from there.

export type SeqoShareToWorker = { kind: 'run'; id: number; force: boolean; sources: ShareSource[] } | { kind: 'status'; id: number } | { kind: 'flush'; id: number }

export type SeqoShareFromWorker =
  | { kind: 'ran'; id: number; run: ShareRun }
  | { kind: 'status'; id: number; status: ShareStatus }
  | { kind: 'flushed'; id: number }
  | { kind: 'error'; id: number; message: string }
  | { kind: 'progress'; message: string }

const EVERY_MS = 10 * 60_000
const LOOK_MS = 60_000

type Ctx = Pick<AppContext, 'store' | 'logCharacters' | 'historyOf' | 'logFolders'>

export class SeqoShare {
  private worker: Worker | null = null
  private nextId = 1
  private readonly waiting = new Map<number, { ok: (m: SeqoShareFromWorker) => void; fail: (e: Error) => void }>()
  private lastRun = 0
  private wasOn = false
  private timer: NodeJS.Timeout | null = null
  private onProgress: ((message: string) => void) | null = null

  constructor(
    private readonly ctx: Ctx,
    private readonly dir = join(app.getPath('userData'), 'seqo-share')
  ) {}

  /** Whether the player has said yes, and the module it is part of is on. */
  on(): boolean {
    return this.ctx.store.settings.get().seqoShare && modulesOn(this.ctx, 'community')
  }

  start(): void {
    this.report(null)
    this.timer = setInterval(() => void this.look(), LOOK_MS)
    this.timer.unref()
  }

  /** Once a minute: runs when just switched on, or when ten minutes have gone by; ends the worker when switched off. */
  private async look(): Promise<void> {
    const on = this.on()
    const justOn = on && !this.wasOn
    if (!on && this.wasOn) {
      await this.stopWorker()
      this.report(null)
    }
    this.wasOn = on
    if (on && (justOn || Date.now() - this.lastRun >= EVERY_MS)) await this.run(justOn)
  }

  /** Reads and sends now (the source row's Refresh); `force` sends even while the server's daily limit holds it back. */
  run(force = true): Promise<unknown> {
    if (!this.on()) {
      this.report(null)
      return Promise.resolve()
    }
    return jobs.run('seqoShare', 'Sharing your logs with SEQO', async (job) => {
      this.lastRun = Date.now()
      this.onProgress = (message) => job.progress(null, message)
      try {
        const m = await this.ask({ kind: 'run', force, sources: await this.sources() })
        if (m.kind !== 'ran') return
        const r = m.run
        if (r.files) log.info(`SEQO sharing: read ${r.files} log files (${num(r.bytes / 1e6)} MB); sent ${r.upload.sent} batches, ${r.upload.records} records`)
        this.report(r.status)
      } catch (e) {
        sources.fail('seqoShare', e)
      } finally {
        this.onProgress = null
      }
    })
  }

  /** Every character's logs: on this PC, and in each other PC's Logs folder that answers now. */
  private async sources(): Promise<ShareSource[]> {
    const out: ShareSource[] = []
    for (const character of await this.ctx.logCharacters()) {
      const w = this.ctx.historyOf(character)
      const me = characterName(`${logStem(character)}.txt`)
      out.push({ key: `here|${character}`, me, archiveDir: w.archiveDir, stem: w.stem, live: w.logPath })
      for (const e of w.elsewhere ?? []) {
        if (await this.ctx.logFolders.reachable(e.folder)) out.push({ key: `${e.folder}|${character}`, me, archiveDir: e.archiveDir, stem: w.stem, live: e.logPath })
      }
    }
    return out
  }

  private report(s: ShareStatus | null): void {
    if (!this.on()) return sources.missing('seqoShare', 'Off. Switch on “Share my logs with SEQO” under Settings › Modules › Community data.')
    if (!s) return sources.missing('seqoShare', 'On: the first read and send start within a minute.')
    const made = Object.entries(s.made)
      .filter(([k, v]) => typeof v === 'number' && !['first', 'last'].includes(k))
      .reduce((a, [, v]) => a + (v as number), 0)
    const parts = [`${num(made)} records made from your logs`]
    if (s.last) parts.push(`last sent ${new Date(s.last).toLocaleString()} (${num(s.lastRecords)})`)
    parts.push(s.waiting ? `${num(s.waiting)} waiting to go` : 'all sent')
    const what = parts.join('; ')
    if (s.error) sources.stale('seqoShare', `${what}. ${s.error[0].toUpperCase()}${s.error.slice(1)}.`)
    else sources.ok('seqoShare', what)
  }

  private ask(m: Omit<Extract<SeqoShareToWorker, { kind: 'run' }>, 'id'> | { kind: 'status' | 'flush' }): Promise<SeqoShareFromWorker> {
    const w = this.ensureWorker()
    const id = this.nextId++
    return new Promise((ok, fail) => {
      this.waiting.set(id, { ok, fail })
      w.postMessage({ ...m, id } as SeqoShareToWorker)
    })
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker
    const w = new Worker(seqoShareWorkerPath, { workerData: { dir: this.dir, appVersion: app.getVersion() } })
    w.on('message', (m: SeqoShareFromWorker) => {
      if (m.kind === 'progress') return this.onProgress?.(m.message)
      const p = this.waiting.get(m.id)
      this.waiting.delete(m.id)
      if (m.kind === 'error') p?.fail(new Error(m.message))
      else p?.ok(m)
    })
    const gone = (e: Error) => {
      for (const p of this.waiting.values()) p.fail(e)
      this.waiting.clear()
      if (this.worker === w) this.worker = null
    }
    w.on('error', (e: Error) => {
      log.warn('SEQO sharing worker failed', e)
      gone(e)
    })
    w.on('exit', () => gone(new Error('The SEQO sharing worker stopped')))
    this.worker = w
    return w
  }

  /** Settles and writes what is waiting, then ends the worker. */
  private async stopWorker(): Promise<void> {
    if (!this.worker) return
    try {
      await this.ask({ kind: 'flush' })
    } catch (e) {
      log.warn('SEQO sharing: could not write what was waiting', e)
    }
    await this.worker?.terminate()
    this.worker = null
  }

  /** At quit: what is read but not yet written is written (it is sent at the next start). */
  async flush(): Promise<void> {
    if (this.timer) clearInterval(this.timer)
    await this.stopWorker()
  }
}
