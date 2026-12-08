import { clock, duration, num } from '../../../core/format'
import { ago } from '../api'
import { useActions, useLive, useSettled } from '../state'
import { useAchievementTrack, useLootView, useModule } from '../hooks'
import { remember } from '../remember'
import { useCombat } from '../combat'
import { useNow } from './TimerBars'
import { durationSec, sessionPace } from '../../../core/combatView'
import { fmtCoin } from '../../../core/loot'
import type { PageId } from '../main'
import type { Go, SettingsTab } from '../nav'
import type { SetupFlags } from '../../../shared/types'

// The Live page's summaries: what to set up still, a log that has gone quiet, the fight in hand and
// the session so far.

/** How long the log may go without a line while the game runs before the Live page asks why. */
const QUIET_MS = 5 * 60_000

interface Step {
  id: string
  done: boolean
  text: string
  page: PageId
  /** The Settings tab the step is done on. */
  tab?: SettingsTab
  button: string
  /** Marks a step as fine as it is, where "done" is a matter of taste (the audio device). */
  accept?: string
}

/** First-run setup, step by step, until every step is done or the player hides it. */
export function SetupChecklist({ go }: { go: Go }) {
  const { patchSettings } = useActions()
  const settings = useSettled((s) => s.settings)
  const classLevels = useSettled((s) => s.character.classLevels)
  const spellsLoaded = useLive((l) => l.status.spellsLoaded)
  const s = settings
  // Kept in settings.json; `arranged` is set by the main process whenever the overlays are arranged, from anywhere.
  const { hidden, accepted, arranged } = s.setup
  const setSetup = (patch: Partial<SetupFlags>) => void patchSettings((x) => ({ ...x, setup: { ...x.setup, ...patch } }))
  const steps: Step[] = [
    { id: 'folder', done: !!s.installDir && spellsLoaded > 0, text: 'Find the game folder, so spells can be timed', page: 'settings', tab: 'logs', button: 'Game and logs' },
    { id: 'log', done: !!s.logFile, text: 'Choose your character log (type /log on in game if there is none)', page: 'settings', tab: 'logs', button: 'Game and logs' },
    {
      id: 'classes',
      done: Object.keys(classLevels).length > 0,
      text: 'Set your classes and their levels, so durations use the right level',
      page: 'stats',
      button: 'Stats'
    },
    {
      id: 'audio',
      done: s.audio.deviceId !== 'default',
      text: 'Pick where speech and sounds play',
      page: 'settings',
      tab: 'audio',
      button: 'Audio',
      accept: 'The default is fine'
    },
    {
      id: 'overlays',
      done: arranged,
      text: 'Place the overlays over your game (Arrange, drag, then Lock)',
      page: 'settings',
      tab: 'overlays',
      button: 'Overlays',
      accept: 'They are fine where they are'
    },
    {
      id: 'modules',
      // Any switch touched counts: the player has been there.
      done: Object.keys(s.modules).length > 0,
      text: 'Switch off the parts of the app you will not use, and on the ones you will (Plane of Sky, Epics, Reincarnation)',
      page: 'settings',
      tab: 'modules',
      button: 'Modules',
      accept: 'They are fine as they are'
    }
  ]
  const left = steps.filter((x) => !x.done && !accepted.includes(x.id))
  if (hidden || !left.length) return null
  return (
    <div className="card mb-16">
      <div className="card-head">
        <h2>
          Getting set up{' '}
          <span className="chip">
            {steps.length - left.length} of {steps.length}
          </span>
        </h2>
        <span className="spacer" />
        <button className="btn small ghost" onClick={() => setSetup({ hidden: true })}>
          Hide
        </button>
      </div>
      <div className="stack gap-8">
        {steps.map((x) => {
          const ok = x.done || accepted.includes(x.id)
          return (
            <div key={x.id} className="row">
              <span className={`chip ${ok ? 'ok' : 'warn'}`}>{ok ? 'Done' : 'To do'}</span>
              <span className={`grow${ok ? ' faint' : ''}`}>{x.text}</span>
              {!ok && x.accept && (
                <button className="btn small ghost" onClick={() => setSetup({ accepted: [...accepted, x.id] })}>
                  {x.accept}
                </button>
              )}
              {!ok && (
                <button className="btn small" onClick={() => go(x.page, x.tab)}>
                  {x.button}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** The game runs but the watched log gets nothing: logging off, or another character being played. */
export function QuietLogNotice({ go }: { go: Go }) {
  const status = useLive((l) => l.status)
  const gameRunning = useLive((l) => l.archive.gameRunning)
  const now = useNow(30_000)
  const quiet = status.watching && gameRunning && status.lastLineAt > 0 && now - status.lastLineAt > QUIET_MS
  if (!quiet || status.elsewhere) return null
  return (
    <div className="notice warn mb-16">
      The game is running, but {status.character || 'this character'}&apos;s log has had nothing new since {ago(status.lastLineAt, now)}. Is logging on (type{' '}
      <span className="mono">/log on</span>), and is this the character you are playing?{' '}
      <button className="btn small" onClick={() => go('settings', 'logs')}>
        Follow another log on Settings › Game and logs
      </button>
    </div>
  )
}

/** The fight in hand (or the last one) and the session so far, with the meter a click away. */
export function FightSummary({ go }: { go: Go }) {
  const snap = useCombat()
  // The coin is the loot list's: with Loot off there is none to show (FEAT-044).
  const lootOn = useModule('loot')
  const lootQ = useLootView(lootOn)
  useNow(1000)
  const fight = snap?.liveFight ?? null
  const last = snap?.fights[0]
  const session = snap?.liveSession ?? null
  if (!snap || (!fight && !last && !session)) return null
  const fightsInSession = session ? snap.fights.filter((f) => f.startedAt >= session.startedAt).length : 0
  const coin = session ? lootQ.data?.coin[session.id] : undefined
  return (
    <div className="grid two mb-16">
      <button className="card stat card-button" onClick={() => go('meter')}>
        <span className="label">{fight?.open ? 'Fighting' : 'Last fight'}</span>
        <span className="value">{fight ? fight.name || 'Fight' : (last?.name ?? '—')}</span>
        <span className="sub">
          {fight
            ? `${clock(durationSec(fight))} · ${num(fight.kills)} killed`
            : last
              ? `${clock(durationSec(last))} · ${num(last.dps)} DPS, yours ${num(last.yours / durationSec(last))}`
              : ''}
        </span>
      </button>
      <button className="card stat card-button" onClick={() => go('meter')}>
        <span className="label">This session{session?.zone ? ` · ${session.zone}` : ''}</span>
        <span className="value">
          {fightsInSession} fight{fightsInSession === 1 ? '' : 's'} · {session?.kills ?? 0} killed · {session?.deaths ?? 0} died
        </span>
        <span className="sub">
          {session
            ? [`${clock(durationSec(session))}`, ...(lootOn ? [`coin ${fmtCoin((coin?.corpse ?? 0) + (coin?.sales ?? 0))}`] : []), ...sessionPace(session, Date.now())].join(' · ')
            : 'no session yet'}
        </span>
      </button>
    </div>
  )
}

/**
 * The faction plan's step being worked on, as the achievements overlay shows it: what to do, where,
 * how much is left, and what comes next, with the Plan tab a click away. Nothing when no plan is
 * followed.
 */
export function FactionNowCard({ go }: { go: Go }) {
  const plan = useAchievementTrack()?.faction
  const step = plan?.current
  if (!plan || !step) return null
  const units = step.kind === 'kill' ? 'kills' : 'hand-ins'
  return (
    <button
      className="card stat card-button mb-16"
      onClick={() => {
        remember('factions.view', 'plan')
        go('factions')
      }}
    >
      <span className="label">
        Faction plan · step {step.index + 1} of {plan.steps}
        {step.zone ? ` · ${step.zone}` : ''}
      </span>
      <span className="value">{step.title}</span>
      <span className="sub">
        {step.unitsLeft > 0 ? `${num(step.unitsLeft)} ${units} left, about ${duration(step.secondsLeft)}` : 'Done as soon as the log says so'}
        {' · '}
        {plan.next ? `next: ${plan.next.title}${plan.next.zone && plan.next.zone !== step.zone ? ` (${plan.next.zone})` : ''}` : 'the last step'}
        {` · about ${duration(plan.secondsLeft)} in all`}
      </span>
    </button>
  )
}
