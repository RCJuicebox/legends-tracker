import { parentPort, workerData } from 'node:worker_threads'
import { SeqoShareEngine } from './seqoShare'
import type { SeqoShareFromWorker, SeqoShareToWorker } from './seqoShareControl'

// Sharing with SEQO, off the main process thread (seqoShare.ts says what it does): the first run reads
// every log and archive, and SEQO's code holds every record's key to tell what it already has. One job
// at a time; each message gets one answer.

const port = parentPort!
const post = (m: SeqoShareFromWorker) => port.postMessage(m)
// `server` only for trying a build against a server of one's own; the app never passes it.
const { dir, appVersion, server } = workerData as { dir: string; appVersion: string; server?: string }
const engine = new SeqoShareEngine(dir, appVersion, server ? { server } : {})

let queue = Promise.resolve()
port.on('message', (m: SeqoShareToWorker) => {
  queue = queue.then(async () => {
    try {
      if (m.kind === 'run') post({ kind: 'ran', id: m.id, run: await engine.run(m.sources, m.force, (message) => post({ kind: 'progress', message })) })
      else if (m.kind === 'status') post({ kind: 'status', id: m.id, status: engine.status() })
      else {
        engine.flush()
        post({ kind: 'flushed', id: m.id })
      }
    } catch (e) {
      post({ kind: 'error', id: m.id, message: e instanceof Error ? e.message : String(e) })
    }
  })
})
