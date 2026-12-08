import { describe, expect, it, vi } from 'vitest'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppContext } from '../../../src/main/context'
import type { EngineFeature } from '../../../src/main/engine/feature'
import { tempDir } from '../../tempDir'

// Dungeon crawls switched off and on again (Settings › Modules) in the middle of a run: off, no line
// reaches the guide; the run in hand is kept as it was, and back on the guide looks again at where
// the player is rather than trusting what it knew before.

type Handler = (e: unknown, ...args: unknown[]) => unknown
const h = vi.hoisted(() => ({ dir: '', handlers: new Map<string, Handler>() }))
vi.mock('electron', () => ({ app: { getPath: () => h.dir }, ipcMain: { handle: (channel: string, fn: Handler) => void h.handlers.set(channel, fn), on: () => {} } }))

h.dir = tempDir('lt-crawl-module-')
process.env['EQL_USER_DATA'] = h.dir
const { CrawlGuide, sanitizeRun } = await import('../../../src/features/crawl/main')
const { gated } = await import('../../../src/main/engine/feature')

const game = join(h.dir, 'game')
mkdirSync(join(game, 'maps'), { recursive: true })

const status = { zone: '' }
const settings = { modules: {} as Record<string, boolean> }
let feature: EngineFeature | undefined
const ctx = {
  installDir: () => game,
  store: { settings: { get: () => settings } },
  engine: {
    status,
    use: (f: EngineFeature, on?: () => boolean, switched?: (on: boolean) => void) => void (feature = on ? gated(f, on, switched) : f),
    notify: () => {}
  }
} as unknown as AppContext
const guide = CrawlGuide.create({ dir: h.dir, logHistory: null as never })
const changed = vi.fn()
guide.onChange = changed
guide.register(ctx)
let now = 1_000_000
/** A line of the log: the engine knows the zone whatever the modules are, the guide only what it is given. */
const say = (text: string) => {
  const zone = /^You have entered (.+)\.$/.exec(text)?.[1]
  if (zone) status.zone = zone
  return feature!.line!({ text, time: (now += 1000) } as never)
}
const track = () => guide.track({ character: 'Kelwyn_neriak', zone: status.zone, exported: null }).crawl
const switchCrawls = (on: boolean) => {
  settings.modules = { crawl: on }
  feature!.reconfigure?.()
}
const kept = async () => {
  await guide.flush()
  return sanitizeRun(JSON.parse(readFileSync(join(h.dir, 'crawl.json'), 'utf8')).run)
}

describe('Dungeon crawls switched off in the middle of a run', () => {
  it('sees no line while off, and keeps the run in hand', async () => {
    say('Player Kelwyn creating instance Kedge Keep 453.')
    say('You have entered Kedge Keep 1 (Awakened).')
    expect(say('You have slain a fierce impaler!')).toBe(true)
    expect(track()).toMatchObject({ visited: 1, killed: 1 })

    switchCrawls(false)
    expect(say('Cauldronbubble has been slain by Jabartik!')).toBeUndefined()
    expect(await kept()).toMatchObject({ instance: 'Kedge Keep 1 (Awakened)', killed: { 'fierce impaler': expect.any(Number) } })
    expect(Object.keys((await kept())!.killed)).toEqual(['fierce impaler'])
  })

  it('goes on with the same run when switched back on in the instance', () => {
    changed.mockClear()
    switchCrawls(true)
    expect(changed).toHaveBeenCalled()
    expect(track()).toMatchObject({ zone: 'Kedge Keep 1 (Awakened)', visited: 1, killed: 1 })
    expect(say('Cauldronbubble has been slain by Jabartik!')).toBe(true)
    expect(track()).toMatchObject({ visited: 2, killed: 2 })
  })

  it('knows the player left while it was off, and still has the run for the way back in', async () => {
    switchCrawls(false)
    say('You have entered Kedge Keep.')
    switchCrawls(true)
    // Out of the instance: nothing on the overlay, and a rare dying out here is not the run's.
    expect(track()).toBeNull()
    expect(say('You have slain Undertow!')).toBe(false)
    expect(Object.keys((await kept())!.killed)).toHaveLength(2)
    say('You have entered Kedge Keep 1 (Awakened).')
    expect(track()).toMatchObject({ visited: 2, killed: 2 })
  })
})
