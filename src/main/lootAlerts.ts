import { isDiscordWebhook } from '../core/discord'
import { parseLootLine } from '../core/loot'
import { SELF } from '../core/combatLines'
import { lootAlertText, namedItem } from '../core/lootAlert'
import type { AppContext } from './context'
import { modulesOn, type AppFeature } from './appFeature'
import type { EngineFeature } from './engine'
import { sources } from './sources/registry'
import { handle } from './ipc/handle'
import { log } from './log'

// The Loot page's phone alert: a Discord message when you loot an item you named. The game's
// auto-loot takes it; its loot line in the log ("--You have looted a Batfang Headband from …--", or
// "You looted … and sold it …") is the cue. The log is followed from its end, so an old loot line is
// never told again at start.

/** A Discord message's wait before it is given up on. */
const SEND_TIMEOUT_MS = 10_000

export class LootAlerts implements AppFeature {
  readonly id = 'lootAlerts'
  readonly modules = ['lootalerts'] as const
  private ctx!: AppContext

  register(ctx: AppContext): void {
    this.ctx = ctx
    sources.add('lootAlerts', {
      label: 'Loot alerts',
      kind: 'log',
      what: 'Your loot lines in the log, while the Loot page’s phone alert is on: a Discord message when you loot an item you named.'
    })
    handle('lootAlerts:test', (url: unknown) => this.test(url))
    const feature: EngineFeature = {
      id: 'lootAlerts',
      line: (l) => {
        if (!l.text.includes('looted ') || !this.on()) return false
        const e = parseLootLine(l.text)
        if (e?.kind !== 'loot' || e.looter !== SELF) return false
        const s = this.settings()
        const name = namedItem(e.item, s.items)
        if (!name) return false
        log.info(`Loot alert: ${e.item}`)
        this.ctx.engine.pushFeed('trigger', `Looted ${e.item}: telling your phone`)
        void send(s.discordWebhook, lootAlertText(this.character(), e)).then((err) => {
          if (err) sources.fail('lootAlerts', new Error(`Discord did not take the alert: ${err}`))
          else this.status()
        })
        return true
      },
      reconfigure: () => this.status()
    }
    ctx.engine.use(
      feature,
      () => modulesOn(ctx, 'lootalerts'),
      () => this.status()
    )
    this.status()
  }

  private settings() {
    return this.ctx.store.settings.get().lootAlerts
  }

  /** On, with somewhere to send to and something to listen for. */
  private on(): boolean {
    const s = this.settings()
    return s.enabled && isDiscordWebhook(s.discordWebhook) && s.items.length > 0
  }

  private status(): void {
    const s = this.settings()
    if (!modulesOn(this.ctx, 'lootalerts')) sources.missing('lootAlerts', 'Off: the Loot phone alert module is switched off (Settings › Modules).')
    else if (!s.enabled) sources.missing('lootAlerts', 'Off: switch it on on the Loot page.')
    else if (!isDiscordWebhook(s.discordWebhook)) sources.missing('lootAlerts', 'No Discord webhook set on the Loot page.')
    else if (!s.items.length) sources.missing('lootAlerts', 'No items named on the Loot page.')
    else sources.ok('lootAlerts', `Watching for ${s.items.join(', ')}.`)
  }

  /** The character's name, without its server. */
  private character(): string {
    return (this.ctx.characterKey() ?? '').split('_')[0] ?? ''
  }

  /** "Send a test": a message to the webhook typed in, saved or not. */
  private async test(url: unknown): Promise<{ ok: boolean; error?: string }> {
    if (typeof url !== 'string' || !isDiscordWebhook(url)) return { ok: false, error: 'That is not a Discord webhook address.' }
    const err = await send(url.trim(), 'Legends Tracker: loot alerts will arrive here.')
    return err ? { ok: false, error: err } : { ok: true }
  }
}

/** Posts `content` to a Discord webhook; what went wrong, or null. The address is never logged. */
export async function send(url: string, content: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, username: 'Legends Tracker', allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
    })
    if (res.ok) return null
    return res.status === 404 ? 'the webhook no longer exists (404)' : `Discord answered ${res.status}`
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
}
