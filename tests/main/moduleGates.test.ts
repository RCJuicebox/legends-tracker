import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LogLine } from '../../src/core/logLine'
import type { SpellBook } from '../../src/core/spells'

// What keeps a module that is off from doing anything (src/shared/modules.ts): its part in following
// the log sees no line and no lap of the clock, and its channels answer nothing.

type Handler = (e: unknown, ...args: unknown[]) => unknown
const h = vi.hoisted(() => ({ handlers: new Map<string, Handler>() }))
vi.mock('electron', () => ({
  app: { getPath: () => '', isPackaged: false },
  ipcMain: { handle: (channel: string, fn: Handler) => void h.handlers.set(channel, fn), on: () => {} }
}))
vi.mock('../../src/main/push', () => ({ fromOwnPage: () => true }))
vi.mock('../../src/main/log', () => ({ log: { error: () => {}, warn: () => {}, info: () => {} } }))

const { gated } = await import('../../src/main/engine/feature')
const { handle, gateChannels } = await import('../../src/main/ipc/handle')
const { channelRefusal } = await import('../../src/shared/modules')

const LINE = { text: 'You have slain a bixie drone!' } as LogLine

function part() {
  const seen: string[] = []
  return {
    seen,
    feature: {
      id: 'probe',
      line: (l: LogLine) => (seen.push(`line:${l.text}`), true),
      tick: (now: number) => void seen.push(`tick:${now}`),
      linesRead: (logFile: string, end: number) => void seen.push(`read:${logFile}:${end}`),
      reset: () => void seen.push('reset'),
      watching: (logFile: string) => void seen.push(`watching:${logFile}`),
      spellsLoaded: () => void seen.push('spells'),
      reconfigure: () => void seen.push('reconfigure')
    }
  }
}

describe('a gated part of the engine', () => {
  it('sees lines, laps and what was read only while its module is on', () => {
    const p = part()
    let on = true
    const switches: boolean[] = []
    const g = gated(
      p.feature,
      () => on,
      (now) => void switches.push(now)
    )
    expect(g.id).toBe('probe')
    expect(g.line?.(LINE)).toBe(true)
    g.tick?.(5)
    g.linesRead?.('log.txt', 10)
    expect(p.seen.splice(0)).toEqual(['line:You have slain a bixie drone!', 'tick:5', 'read:log.txt:10'])

    // Switched off: noticed with the next save of the settings, told once, and then nothing reaches it.
    // What it holds is not cleared for it: that is its own to do when told.
    on = false
    g.reconfigure?.()
    expect(switches).toEqual([false])
    expect(p.seen.splice(0)).toEqual([])
    expect(g.line?.(LINE)).toBeUndefined()
    g.tick?.(6)
    g.linesRead?.('log.txt', 20)
    g.reconfigure?.()
    expect(p.seen).toEqual([])
    expect(switches).toEqual([false])
  })

  it('is told when it is switched on again, and hears the settings only while on', () => {
    const p = part()
    let on = false
    const switches: boolean[] = []
    const g = gated(
      p.feature,
      () => on,
      (now) => void switches.push(now)
    )
    expect(g.line?.(LINE)).toBeUndefined()
    g.reconfigure?.()
    expect(p.seen).toEqual([])
    expect(switches).toEqual([])
    on = true
    g.reconfigure?.()
    expect(switches).toEqual([true])
    expect(p.seen.splice(0)).toEqual(['reconfigure'])
    g.reconfigure?.()
    expect(p.seen.splice(0)).toEqual(['reconfigure'])
    expect(g.line?.(LINE)).toBe(true)
  })

  it('is still told which log is followed and that the spells loaded, so it is right when it comes back', () => {
    const p = part()
    const g = gated(p.feature, () => false)
    g.watching?.('log.txt', 1)
    g.spellsLoaded?.({} as SpellBook)
    g.reset?.()
    expect(p.seen).toEqual(['watching:log.txt', 'spells', 'reset'])
  })

  it('has only the parts the feature has', () => {
    const g = gated({ id: 'bare' }, () => true)
    expect(g.line).toBeUndefined()
    expect(g.tick).toBeUndefined()
    expect(g.linesRead).toBeUndefined()
    expect(() => g.reconfigure?.()).not.toThrow()
  })
})

describe('a channel of a module that is off', () => {
  let switches: Record<string, boolean>
  beforeEach(() => {
    h.handlers.clear()
    switches = {}
    gateChannels((channel) => channelRefusal(channel, switches))
  })

  it('answers nothing and says why, and answers again once the module is on', async () => {
    const calls: unknown[] = []
    handle('sky:state', ((character: string) => (calls.push(character), { ok: true })) as never)
    const call = h.handlers.get('sky:state')!
    await expect(call({}, 'Tester_neriak')).rejects.toThrow('Plane of Sky is switched off. Turn it on under Settings › Modules.')
    expect(calls).toEqual([])
    switches = { sky: true }
    await expect(call({}, 'Tester_neriak')).resolves.toEqual({ ok: true })
    expect(calls).toEqual(['Tester_neriak'])
  })

  it('says which module it waits for when its own switch is on', async () => {
    handle('hunter:plan', (() => ({})) as never)
    switches = { slayer: false }
    await expect(h.handlers.get('hunter:plan')!({}, 'Tester_neriak')).rejects.toThrow('Hunter waits for Slayer. Turn Slayer on under Settings › Modules.')
    switches = { slayer: false, hunter: false }
    await expect(h.handlers.get('hunter:plan')!({}, 'Tester_neriak')).rejects.toThrow('Hunter is switched off.')
  })

  it('still refuses the wrong arguments first, and never refuses a channel of the app’s own', async () => {
    handle('sky:state', (() => ({})) as never)
    await expect(h.handlers.get('sky:state')!({}, 5)).rejects.toThrow('those are not the arguments it takes')
    handle('app:state', (() => 'state') as never)
    switches = { slayer: false, hunter: false, factions: false, crawl: false }
    await expect(h.handlers.get('app:state')!({})).resolves.toBe('state')
  })
})
