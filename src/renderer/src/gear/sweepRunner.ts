import { runSweepJobs, type SweepJob, type SweepUse } from '../../../core/trioSweep'
import type { GearInput } from '../../../core/gearWork'
import type { GearReply, GearRequest } from './gearWorker'
import { workerClient, type WorkerClient } from '../workerClient'

// The every-trio sweep (core/trioSweep.ts) across a few gear workers at once: two thousand searches
// take minutes on one. Each worker takes a batch at a time; should the workers fail to load, the
// batches run on the page, slower but right.

/** Searches a worker takes at a time: small enough for steady progress. */
const BATCH = 8

let pool: WorkerClient<GearRequest, GearReply>[] = []

/** Workers to use: all but one of the machine's cores, at most eight. */
function workers(): WorkerClient<GearRequest, GearReply>[] {
  const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1))
  while (pool.length < n) pool.push(workerClient<GearRequest, GearReply>('The trio sweep', () => new Worker(new URL('./gearWorker.ts', import.meta.url), { type: 'module' })))
  return pool.slice(0, n)
}

/** Every job's use, in the jobs' order; `progress` hears how many are done; stops early when `cancelled` says so. */
export async function runSweep(input: GearInput, jobs: SweepJob[], progress: (done: number) => void, cancelled: () => boolean): Promise<SweepUse[] | null> {
  const out: SweepUse[] = new Array(jobs.length)
  let next = 0
  let done = 0
  const batch = async (w: WorkerClient<GearRequest, GearReply>, from: number, list: SweepJob[]): Promise<void> => {
    let uses: SweepUse[] | null = null
    if (!w.broken) {
      try {
        const r = await w.ask({ kind: 'sweep', input, jobs: list })
        if ('error' in r) throw new Error(r.error)
        if ('sweep' in r) uses = r.sweep
      } catch (err) {
        if (!w.broken) throw err
      }
    }
    uses ??= runSweepJobs(input, list)
    uses.forEach((u, k) => (out[from + k] = u))
    done += list.length
    progress(done)
  }
  await Promise.all(
    workers().map(async (w) => {
      while (next < jobs.length && !cancelled()) {
        const from = next
        next += BATCH
        await batch(w, from, jobs.slice(from, from + BATCH))
      }
    })
  )
  return cancelled() ? null : out
}
