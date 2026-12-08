import type { ServerRow } from '../../../core/serverStatus'
import { timeOfDay } from '../../../core/format'
import { isDiscordWebhook } from '../../../core/discord'
import { useInvoke, useModule, useVisibleInterval } from '../hooks'
import { useActions, useSettled } from '../state'
import { act } from '../toast'
import { Ago, Switch } from './ui'
import { useNow } from './TimerBars'
import type { Go } from '../nav'

// Live's Servers card: shown while the server watched is down or locked (patch day), and for a while
// after it comes up. The main process asks Daybreak's status feed; this only reads what it last heard.

/** How long "Neriak is up" stays on Live after it came up. */
const UP_SHOWN_MS = 30 * 60_000
/** How often the card asks the main process for what the feed last said. */
const READ_MS = 5_000

const TONE: Record<ServerRow['state'], string> = { up: 'ok', locked: 'warn', down: 'bad', unknown: '' }

export function ServerStatusCard({ go }: { go: Go }) {
  const on = useModule('serverstatus')
  const q = useInvoke(on ? 'servers:get' : null)
  useVisibleInterval(q.reload, READ_MS, on)
  const now = useNow(15_000)
  const { patchSettings } = useActions()
  const alerts = useSettled((s) => s.settings.serverAlerts)
  const hook = useSettled((s) => s.settings.lootAlerts.discordWebhook)
  const v = q.data
  if (!on || !v?.servers.length) return null
  const watched = v.servers.filter((r) => v.watched.includes(r.name))
  const waiting = watched.filter((r) => r.state !== 'up')
  const justUp = v.lastUp && now - v.lastUp.at < UP_SHOWN_MS ? v.lastUp : null
  if (!waiting.length && !justUp) return null
  const patch = (p: Partial<typeof alerts>) => void patchSettings((s) => ({ ...s, serverAlerts: { ...s.serverAlerts, ...p } }))
  // The character's server, as the main process picked it: one server watched with none chosen.
  const mineName = alerts.server === '' && v.watched.length === 1 ? v.watched[0] : ''
  const hookSet = isDiscordWebhook(hook)
  const who = watched.length === 1 ? watched[0].name : 'your servers'
  return (
    <div className="card mb-16">
      <div className="card-head">
        <h2>Servers</h2>
        <span className="faint small">
          Daybreak&rsquo;s status, checked <Ago t={v.checkedAt} />
        </span>
        <span className="spacer" />
        <button className="btn small" onClick={() => void act('servers:check').then((r) => r && q.setData(r))}>
          Check now
        </button>
      </div>
      {justUp && (
        <div className="hunt-down" role="status">
          ✓ <b>{justUp.names.join(', ')}</b> came up at {timeOfDay(justUp.at)}
        </div>
      )}
      {waiting.length > 0 && (
        <p className="mb-8">
          <b>{waiting.length === 1 ? waiting[0].name : `${waiting.length} servers`}</b> {waiting.length === 1 ? 'is' : 'are'} {waiting[0].word || 'not up'}. You&rsquo;ll be told
          the moment {who === 'your servers' ? 'one comes' : `${who} comes`} up.
        </p>
      )}
      <div className="row wrap mb-8">
        {v.servers.map((r) => (
          <span
            key={r.name}
            className={`chip pill ${TONE[r.state]}${v.watched.includes(r.name) ? '' : ' faint'}`}
            title={`${r.region} · reported ${timeOfDay(r.reportedAt, true)}`}
          >
            {v.watched.includes(r.name) && v.watched.length < v.servers.length ? <b>{r.name}</b> : r.name} {r.word}
          </span>
        ))}
      </div>
      <div className="row wrap">
        <label className="small">
          Watch{' '}
          <select value={alerts.server} onChange={(e) => patch({ server: e.target.value })}>
            <option value="">{mineName ? `My server (${mineName})` : 'My server'}</option>
            <option value="any">Any server</option>
            {v.servers.map((r) => (
              <option key={r.name} value={r.name}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="check small">
          <Switch on={alerts.toast} onChange={(toast) => patch({ toast })} />
          Notify me
        </label>
        <label className="check small">
          <Switch on={alerts.say} onChange={(say) => patch({ say })} />
          Say it
        </label>
        <label className="check small" title={hookSet ? 'To the webhook set on Loot › Phone alert' : 'Set a Discord webhook on Loot › Phone alert first'}>
          <Switch on={alerts.discord && hookSet} disabled={!hookSet} onChange={(discord) => patch({ discord })} />
          Discord
        </label>
        {!hookSet && (
          <button className="link-button inline small" onClick={() => go('loot')}>
            Set a webhook on Loot › Phone alert
          </button>
        )}
      </div>
    </div>
  )
}
