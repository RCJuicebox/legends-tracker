import { useState } from 'react'
import { useActions, useSettled } from '../state'
import { act, showToast } from '../toast'
import { useRemembered } from '../remember'
import { Disclosure, Field, Switch } from './ui'
import { isDiscordWebhook } from '../../../core/discord'

// The Loot page's phone alert: a Discord message when you loot an item named here. The game's
// auto-loot takes it, and its loot line in the log is the cue.

export function LootAlertCard() {
  const { patchSettings } = useActions()
  const s = useSettled((x) => x.settings.lootAlerts)
  const [hook, setHook] = useState<string | null>(null)
  const [items, setItems] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [shut, setShut] = useRemembered('loot.alertShut', false)
  // Open until it has somewhere to send and something to send about; then as the player left it.
  const unset = !s.discordWebhook || !s.items.length
  const open = unset || !shut
  const setOpen = (o: boolean) => setShut(!o)
  const hookText = hook ?? s.discordWebhook
  const hookBad = hookText.trim() !== '' && !isDiscordWebhook(hookText)
  const patch = (p: Partial<typeof s>) => void patchSettings((x) => ({ ...x, lootAlerts: { ...x.lootAlerts, ...p } }))
  const saveHook = () => {
    if (hook === null) return
    if (hook.trim() === '' || isDiscordWebhook(hook)) patch({ discordWebhook: hook.trim() })
    setHook(null)
  }
  const saveItems = () => {
    if (items === null) return
    patch({
      items: [
        ...new Set(
          items
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
        )
      ].slice(0, 100)
    })
    setItems(null)
  }
  const test = async () => {
    setBusy(true)
    const r = await act('lootAlerts:test', hookText.trim())
    setBusy(false)
    if (r) showToast(r.ok ? 'Sent: look in your Discord channel.' : `Not sent: ${r.error}`, { tone: r.ok ? 'info' : 'bad' })
  }
  return (
    <div className="card mb-16">
      <div className="card-head">
        <h2>Phone alert</h2>
        <span className="faint small">{s.enabled ? `Watching for ${s.items.length ? s.items.join(', ') : 'nothing named yet'}` : 'Off'}</span>
        <span className="spacer" />
        <Switch on={s.enabled} label="Phone alert for loot" onChange={(on) => patch({ enabled: on })} />
      </div>
      <p className="faint small mb-8">
        A Discord message to your phone when you loot an item you name here, by hand or by the game&rsquo;s auto-loot (with what auto-loot did with it). Nothing is sent anywhere
        but the webhook below.
      </p>
      <Disclosure open={open} onToggle={() => setOpen(!open)}>
        Set up
      </Disclosure>
      {open && (
        <div className="mt-8">
          <div className="row wrap">
            <Field label="Items to watch for" hint="One a line, as the game names it; any +N of it counts." style={{ flex: '1 1 260px' }}>
              <textarea
                rows={4}
                value={items ?? s.items.join('\n')}
                placeholder="Batfang Headband"
                onChange={(e) => setItems(e.target.value)}
                onBlur={saveItems}
                spellCheck={false}
              />
            </Field>
            <Field
              label="Discord webhook"
              hint={
                hookBad ? (
                  <span className="bad">That is not a Discord webhook address; it is not saved.</span>
                ) : (
                  <>
                    In your own Discord server: a channel&rsquo;s Edit Channel › Integrations › Webhooks › New Webhook › Copy Webhook URL. Discord on your phone then shows each
                    alert. Kept on this PC only.
                  </>
                )
              }
              style={{ flex: '1 1 360px' }}
            >
              <input
                type="password"
                value={hookText}
                placeholder="https://discord.com/api/webhooks/…"
                onChange={(e) => setHook(e.target.value)}
                onBlur={saveHook}
                onKeyDown={(e) => e.key === 'Enter' && saveHook()}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
          </div>
          <div className="row">
            <span className="spacer" />
            <button className="btn small" disabled={!isDiscordWebhook(hookText) || busy} onClick={() => void test()}>
              {busy ? 'Sending…' : 'Send a test'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
