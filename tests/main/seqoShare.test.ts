import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { tempDir } from '../tempDir'
import { cleanZone, SeqoShareEngine, shareable, tierNum, type ShareSource } from '../../src/main/seqoShare'

// Sharing with SEQO: a log read by SEQO's own code (src/main/seqo) into community records, sent in
// SEQO's batch format, never twice; the live log read on from where it stopped, an archive once.

const stamp = (s: number) => `[Wed Dec 09 20:10:${String(s).padStart(2, '0')} 2026]`
const LINES = [
  `${stamp(0)} You have entered Lower Guk 3 (Adaptive).`,
  `${stamp(1)} You slash a froglok shin knight for 40 points of damage.`,
  `${stamp(2)} Your faction standing with Guktan Elders has been adjusted by -2.`,
  `${stamp(2)} You have slain a froglok shin knight!`,
  `${stamp(5)} --You have looted a Shin Ghoul Ichor from a froglok shin knight's corpse.--`,
  `${stamp(9)} Kelwyn tells the group, 'nice drop'`
]

/** A fake server: takes every batch, keeps what it was sent. */
function server() {
  const batches: { schema: number; install: string; app: string; records: { r: string; [k: string]: unknown }[] }[] = []
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    batches.push(JSON.parse(init.body))
    return { status: 200, ok: true }
  }) as unknown as typeof fetch
  return { batches, fetchImpl }
}

function setup() {
  const root = tempDir('lt-seqo-share-')
  const logs = join(root, 'Logs')
  mkdirSync(join(logs, 'archive'), { recursive: true })
  const live = join(logs, 'eqlog_Kelwyn_neriak.txt')
  const src: ShareSource = { key: 'here|Kelwyn_neriak', me: 'Kelwyn', archiveDir: join(logs, 'archive'), stem: 'eqlog_Kelwyn_neriak', live }
  return { root, logs, live, src, dir: join(root, 'share') }
}

describe('sharing with SEQO', () => {
  it('cleans zone names and reads difficulty tiers as SEQO does', () => {
    expect(cleanZone('Lower Guk 3')).toBe('Lower Guk')
    expect(cleanZone('The Plane of Fear - Solo')).toBe('The Plane of Fear')
    expect(cleanZone('Neriak - Commons')).toBe('Neriak - Commons')
    expect(tierNum('Adaptive')).toBe(2)
    expect(tierNum('')).toBe(0)
  })

  it("makes SEQO's records from a log and sends them once, as LT", async () => {
    const { live, src, dir } = setup()
    writeFileSync(live, LINES.join('\r\n') + '\r\n')
    const { batches, fetchImpl } = server()
    const engine = new SeqoShareEngine(dir, '2.38.0', { fetchImpl })

    const run = await engine.run([src], true)
    expect(run.upload).toMatchObject({ sent: 1 })
    expect(batches).toHaveLength(1)
    const b = batches[0]
    expect(b.schema).toBe(1)
    expect(b.app).toBe('LT 2.38.0')
    expect(b.install).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    const kill = b.records.find((r) => r.r === 'k')
    expect(kill).toMatchObject({ z: 'Lower Guk', m: 'a froglok shin knight', d: 2 })
    expect(b.records.find((r) => r.r === 'd')).toMatchObject({ z: 'Lower Guk', m: 'a froglok shin knight', i: 'Shin Ghoul Ichor', kt: kill!.t })
    // Nothing about the player: no name, no chat.
    expect(JSON.stringify(b)).not.toMatch(/Kelwyn|nice drop/)

    // Nothing new: nothing sent. The same install ID is kept.
    await engine.run([src], true)
    expect(batches).toHaveLength(1)

    // The log grows: only the new lines are read, and only their records go.
    appendFileSync(live, `${stamp(30)} You have slain a froglok shin knight!\r\n`)
    await engine.run([src], true)
    expect(batches).toHaveLength(2)
    expect(batches[1].records).toEqual([expect.objectContaining({ r: 'k', z: 'Lower Guk', m: 'a froglok shin knight' })])
    expect(batches[1].install).toBe(b.install)

    // A later start (a new engine on the same folder) carries on from the marks, the zone included.
    appendFileSync(live, `${stamp(50)} You have slain a froglok shin knight!\r\n`)
    const again = new SeqoShareEngine(dir, '2.38.0', { fetchImpl })
    await again.run([src], true)
    expect(batches).toHaveLength(3)
    expect(batches[2].records).toEqual([expect.objectContaining({ r: 'k', z: 'Lower Guk', d: 2 })])
    expect(again.status()).toMatchObject({ waiting: 0, error: '' })
  })

  it('reads an archive once, and adds nothing for lines already read from the live log', async () => {
    const { logs, live, src, dir } = setup()
    writeFileSync(live, LINES.join('\n') + '\n')
    const { batches, fetchImpl } = server()
    const engine = new SeqoShareEngine(dir, '2.38.0', { fetchImpl })
    await engine.run([src], true)
    const first = batches.flatMap((b) => b.records).length

    // The archiver moves the log aside (a plain-text archive here) and the game starts a new one.
    writeFileSync(join(logs, 'archive', 'eqlog_Kelwyn_neriak_thru-2026-12-09.txt'), LINES.join('\n') + '\n')
    writeFileSync(live, `${stamp(40)} You have entered Lower Guk 3 (Adaptive).\n${stamp(41)} You have slain a froglok shin knight!\n`)
    const fresh = new SeqoShareEngine(dir, '2.38.0', { fetchImpl })
    const run = await fresh.run([src], true)
    expect(run.files).toBe(2)
    const after = batches.flatMap((b) => b.records)
    expect(after.length).toBe(first + 1)
    expect(after.filter((r) => r.r === 'k')).toHaveLength(2)

    await fresh.run([src], true)
    expect(batches.flatMap((b) => b.records)).toHaveLength(first + 1)
  })

  it('keeps what the server could not take for the next run', async () => {
    const { live, src, dir } = setup()
    writeFileSync(live, LINES.join('\n') + '\n')
    const offline = (async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    const engine = new SeqoShareEngine(dir, '2.38.0', { fetchImpl: offline })
    const run = await engine.run([src], true)
    expect(run.upload.error).toMatch(/offline/)
    expect(run.status.waiting).toBeGreaterThan(0)

    const { batches, fetchImpl } = server()
    await new SeqoShareEngine(dir, '2.38.0', { fetchImpl }).run([src], true)
    expect(batches).toHaveLength(1)
    expect(batches[0].records.some((r) => r.r === 'k')).toBe(true)
  })

  it('keeps players out: a trade with one is no hand-in, and their names leave NPC dialog', () => {
    const isPlayer = (n: string) => ['tamsin', 'kelwyn'].includes(n.toLowerCase())
    expect(shareable({ r: 'q', z: 'Befallen', n: 'Tamsin', t: 1, g: [['Bone Chips', 1]] }, isPlayer)).toBeNull()
    expect(shareable({ r: 'q', z: 'Befallen', n: 'Guard Ostorm', t: 1, g: [] }, isPlayer)).toBeNull()
    expect(shareable({ r: 's', z: 'Befallen', n: 'Tamsin', t: 1, x: 'Hail, voidling' }, isPlayer)).toBeNull()
    expect(shareable({ r: 'f', z: 'Befallen', t: 1, f: 'Guards', v: 2, n: 'Tamsin' }, isPlayer)).toBeNull()
    expect(shareable({ r: 's', z: 'Befallen', n: 'Bregna', t: 1, x: 'Tell Tamsin I said hello.' }, isPlayer)).toMatchObject({ x: 'Tell {player} I said hello.' })
    const kept = { r: 'q', z: 'Befallen', n: 'Bregna', t: 1, g: [['Bone Chips', 4]] }
    expect(shareable(kept, isPlayer)).toBe(kept)
  })

  it('sends nothing that names a player the logs showed, nor a trade with one', async () => {
    const { live, src, dir } = setup()
    writeFileSync(
      live,
      [
        `${stamp(0)} You have entered Befallen.`,
        `${stamp(1)} Tamsin tells the group, 'trade me'`,
        `${stamp(2)} You complete the trade with Tamsin.`,
        `${stamp(3)} You offered 1 Bone Chips to Bregna.`,
        `${stamp(4)} You complete the trade with Bregna.`,
        `${stamp(5)} You have slain a skeleton!`,
        // A hand-in is written once the coin and experience lines after it have had their few seconds.
        `${stamp(20)} You have slain a skeleton!`
      ].join('\n') + '\n'
    )
    const { batches, fetchImpl } = server()
    await new SeqoShareEngine(dir, '2.38.0', { fetchImpl }).run([src], true)
    const sent = batches.flatMap((b) => b.records)
    expect(JSON.stringify(sent)).not.toMatch(/Tamsin|Kelwyn/)
    expect(sent.filter((r) => r.r === 'q')).toEqual([expect.objectContaining({ n: 'Bregna', g: [['Bone Chips', 1]] })])
  })

  it('skips a source whose live log is not there', async () => {
    const { src, dir } = setup()
    const { batches, fetchImpl } = server()
    const run = await new SeqoShareEngine(dir, '2.38.0', { fetchImpl }).run([src], true)
    expect(run).toMatchObject({ files: 0, bytes: 0 })
    expect(batches).toHaveLength(0)
  })
})
