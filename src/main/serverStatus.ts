import { app } from 'electron'
import { isDiscordWebhook } from '../core/discord'
import { timeOfDay } from '../core/format'
import { cameUp, parseServerStatus, SERVER_STATUS_URL, serverNames, serverUpTexts, watchedServers, type ServerRow, type ServerStatusView } from '../core/serverStatus'
import type { AppContext } from './context'
import { modulesOn, type AppFeature } from './appFeature'
import { send } from './lootAlerts'
import { sources } from './sources/registry'
import { handle } from './ipc/handle'
import { log } from './log'

// Live's Servers card and its alert: Daybreak's status feed (src/core/serverStatus.ts) asked every
// few seconds while the server watched is down or locked, and seldom while it is up. The moment it
// comes up: a Windows notification, a spoken cue and a Discord message, each at the player's choice.
// A server already up when the app starts is not called out: only one seen locked or down first.

/** How often the feed is asked while a watched server is not up: each server reports about once a minute. */
const WAITING_MS = 15_000
/** How often while every watched server is up: only to see the next patch begin. */
const UP_MS = 2 * 60_000
/** After the feed did not answer. */
const RETRY_MS = 60_000
/** The first ask after the app starts, out of start-up's way. */
const FIRST_MS = 5_000
/** A request's wait before it is given up on. */
const FETCH_TIMEOUT_MS = 15_000

const userAgent = () => `LegendsTracker/${app?.getVersion?.() ?? 'dev'} (https://github.com/RCJuicebox/legends-tracker)`

export class ServerStatus implements AppFeature {
  readonly id = 'serverStatus'
  readonly modules = ['serverstatus'] as const
  private ctx!: AppContext
  private rows: ServerRow[] = []
  private checkedAt = 0
  private error = ''
  private lastUp: ServerStatusView['lastUp'] = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private running: Promise<void> | null = null

  constructor(private readonly fetchJson: (url: string) => Promise<unknown> = defaultFetch) {}

  register(ctx: AppContext): void {
    this.ctx = ctx
    sources.add('serverStatus', {
      label: 'Server status',
      kind: 'web',
      what: 'Daybreak’s server status feed (daybreakgames.com/status), for Live’s Servers card and the alert when your server comes up.',
      refresh: () => this.check()
    })
    handle('servers:get', () => this.view())
    handle('servers:check', async () => {
      await this.check()
      return this.view()
    })
    this.schedule(FIRST_MS)
  }

  private on(): boolean {
    return modulesOn(this.ctx, 'serverstatus')
  }

  private watched(): string[] {
    return watchedServers(this.rows, this.ctx.store.settings.get().serverAlerts.server, this.ctx.characterKey() ?? '')
  }

  view(): ServerStatusView {
    return { servers: this.rows, watched: this.on() ? this.watched() : [], checkedAt: this.checkedAt, error: this.error, lastUp: this.lastUp }
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.lap(), ms)
    this.timer.unref?.()
  }

  private async lap(): Promise<void> {
    await this.check()
    const watched = this.watched()
    const waiting = !this.rows.length || this.rows.some((r) => watched.includes(r.name) && r.state !== 'up')
    this.schedule(this.error ? RETRY_MS : waiting ? WAITING_MS : UP_MS)
  }

  /** Asks the feed once (a second ask while one is out waits for it), and calls out the servers that came up. */
  check(): Promise<void> {
    this.running ??= this.ask().finally(() => (this.running = null))
    return this.running
  }

  private async ask(): Promise<void> {
    if (!this.on()) {
      // Off, nothing is asked; what was seen is forgotten, so coming back on calls out nothing stale.
      this.rows = []
      sources.missing('serverStatus', 'Off: the Server status module is switched off (Settings › Modules).')
      return
    }
    try {
      const rows = parseServerStatus(await this.fetchJson(SERVER_STATUS_URL))
      if (!rows?.length) throw new Error('the feed answered without any Legends servers')
      const before = this.rows
      this.rows = rows
      this.checkedAt = Date.now()
      this.error = ''
      const up = cameUp(before, rows, this.watched())
      if (up.length) this.alert(up)
      const watched = this.watched()
      const notUp = rows.filter((r) => watched.includes(r.name) && r.state !== 'up')
      sources.ok('serverStatus', notUp.length ? `${serverNames(notUp.map((r) => r.name))}: ${notUp[0].word}` : `${serverNames(watched)}: up`)
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e)
      sources.fail('serverStatus', new Error(`Daybreak’s status feed did not answer: ${this.error}`))
    }
  }

  private alert(names: string[]): void {
    const s = this.ctx.store.settings.get()
    const t = serverUpTexts(names)
    log.info(`Servers up: ${names.join(', ')}`)
    this.lastUp = { names, at: Date.now() }
    this.ctx.engine.pushFeed('info', `${t.title} (${timeOfDay(Date.now())})`)
    if (s.serverAlerts.toast) this.ctx.windows.toast(t.title, 'EverQuest Legends is open: Daybreak’s server status says so.')
    if (s.serverAlerts.say)
      this.ctx.engine.notify([
        { kind: 'text', text: `✓ ${t.title}`, color: '#8fe0a6', durationSec: 15 },
        { kind: 'speak', text: t.spoken, interrupt: false, urgent: true }
      ])
    const hook = s.lootAlerts.discordWebhook
    if (s.serverAlerts.discord && isDiscordWebhook(hook))
      void send(hook, t.discord).then((err) => {
        if (err) log.warn(`Discord did not take the server alert: ${err}`)
      })
  }
}

async function defaultFetch(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { 'User-Agent': userAgent() }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: 'no-store' })
  if (!res.ok) throw new Error(`Daybreak answered ${res.status}`)
  return res.json()
}
