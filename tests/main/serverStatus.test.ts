import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppContext } from '../../src/main/context'
import type { AppSettings } from '../../src/shared/settings'
import { sources } from '../../src/main/sources/registry'

// Live's Servers card's main side with Daybreak's feed stood in: what it says when the server watched
// comes up, and what it does not.

const h = vi.hoisted(() => ({ sent: [] as { url: string; text: string }[] }))
vi.mock('electron', () => ({ app: { getVersion: () => '0.0.0' }, ipcMain: { handle: () => {}, on: () => {} } }))
vi.mock('../../src/main/lootAlerts', () => ({
  send: async (url: string, text: string) => {
    h.sent.push({ url, text })
    return null
  }
}))

const { ServerStatus } = await import('../../src/main/serverStatus')

const HOOK = 'https://discord.com/api/webhooks/123456789012/abcdefghijklmnopqrstuvwxyz'

const feed = (states: Record<string, string>) => ({
  game_server_status_list: Object.entries(states).map(([name, state]) => ({ name, region_name: 'US English', last_reported_state: state, last_reported_time: '1796742000' }))
})

function setup(o: { server?: string; modules?: Record<string, boolean>; discord?: boolean } = {}) {
  let answer: unknown = feed({ Neriak: 'locked', Halas: 'locked', Test: 'low' })
  const toasts: string[] = []
  const notified: unknown[] = []
  const feedLines: string[] = []
  const settings = {
    modules: o.modules ?? {},
    serverAlerts: { toast: true, say: true, discord: o.discord ?? true, server: o.server ?? '' },
    lootAlerts: { enabled: false, discordWebhook: HOOK, items: [] }
  } as unknown as AppSettings
  const ctx = {
    store: { settings: { get: () => settings } },
    characterKey: () => 'Tester_neriak',
    engine: { pushFeed: (_k: string, t: string) => feedLines.push(t), notify: (ns: unknown[]) => notified.push(...ns) },
    windows: { toast: (title: string) => toasts.push(title) }
  } as unknown as AppContext
  let asked = 0
  const s = new ServerStatus(async () => {
    asked++
    if (answer instanceof Error) throw answer
    return answer
  })
  s.register(ctx)
  return { s, toasts, notified, feedLines, answer: (a: unknown) => (answer = a), asked: () => asked }
}

beforeEach(() => {
  vi.useFakeTimers()
  h.sent = []
})
afterEach(() => vi.useRealTimers())

describe('the server status alert', () => {
  it('tells every way the moment the character’s server comes up, once', async () => {
    const t = setup()
    await t.s.check()
    expect(t.s.view()).toMatchObject({ watched: ['Neriak'], error: '', lastUp: null })
    expect(t.toasts).toEqual([])
    t.answer(feed({ Neriak: 'low', Halas: 'locked', Test: 'low' }))
    await t.s.check()
    expect(t.toasts).toEqual(['Neriak is up'])
    expect(t.notified).toContainEqual(expect.objectContaining({ kind: 'speak', text: 'EverQuest Legends: Neriak is up.' }))
    expect(h.sent).toEqual([{ url: HOOK, text: '**Neriak** is up: EverQuest Legends is open.' }])
    expect(t.feedLines[0]).toMatch(/^Neriak is up/)
    expect(t.s.view().lastUp?.names).toEqual(['Neriak'])
    await t.s.check()
    expect(t.toasts).toHaveLength(1)
  })

  it('says nothing for a server already up at start, or one not watched', async () => {
    const t = setup()
    t.answer(feed({ Neriak: 'low', Halas: 'locked' }))
    await t.s.check()
    t.answer(feed({ Neriak: 'low', Halas: 'high' }))
    await t.s.check()
    expect(t.toasts).toEqual([])
    expect(h.sent).toEqual([])
  })

  it('leaves out what is switched off', async () => {
    const t = setup({ discord: false })
    await t.s.check()
    t.answer(feed({ Neriak: 'medium', Halas: 'locked' }))
    await t.s.check()
    expect(t.toasts).toEqual(['Neriak is up'])
    expect(h.sent).toEqual([])
  })

  it('asks nothing while the module is off', async () => {
    const t = setup({ modules: { serverstatus: false } })
    await t.s.check()
    expect(t.asked()).toBe(0)
    expect(t.s.view()).toMatchObject({ servers: [], watched: [] })
    expect(sources.list().find((r) => r.id === 'serverStatus')?.status).toBe('missing')
  })

  it('keeps what it last saw when the feed fails, and says why', async () => {
    const t = setup()
    await t.s.check()
    t.answer(new Error('fetch failed'))
    await t.s.check()
    expect(t.s.view()).toMatchObject({ error: 'fetch failed' })
    expect(t.s.view().servers).toHaveLength(3)
    t.answer({ error: 'Service Unavailable' })
    await t.s.check()
    expect(t.s.view().error).toMatch(/without any Legends servers/)
  })
})
