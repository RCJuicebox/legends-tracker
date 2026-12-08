import { useActions, useSettled } from '../state'
import { api } from '../api'
import { act, showError, showToast } from '../toast'
import { ShareSetup } from '../components/ShareSetup'
import { useUpdate, type UpdateState } from '../update'
import { Ago, Field, Fold, Segmented, Switch, Tabs } from '../components/ui'
import type { ReactNode } from 'react'
import { GameFolderCard } from '../components/GameFolder'
import { TAB_KEY, type SettingsTab } from '../nav'
import { Modules } from './Modules'
import { useRemembered } from '../remember'
import { HOTKEYS, hotkeyLabel } from '../../../shared/hotkeys'
import { Overlays } from './Overlays'
import { Audio } from './Audio'
import { Logs } from './Logs'
import { DataSources } from './DataSources'
import { UiSkins } from './UiSkins'
import { CHANGELOG_URL } from '../constants'

/** One line on where updates stand. */
function updateText(u: UpdateState | null): ReactNode {
  if (!u) return 'Running from source: updates apply to the installed app only.'
  switch (u.state) {
    case 'dev':
      return 'Running from source: updates apply to the installed app only.'
    case 'checking':
      return 'Checking for updates…'
    case 'downloading':
      return `Downloading ${u.version}… ${u.percent}%`
    case 'ready':
      return `Version ${u.version} is downloaded and installs when you restart.`
    case 'error':
      return `Could not check for updates: ${u.message}`
    default:
      return (
        <>
          Up to date
          {u.checkedAt ? (
            <>
              , checked <Ago t={u.checkedAt} />
            </>
          ) : (
            ''
          )}
          . Checks again every hour, and a new version is announced with a notification.
        </>
      )
  }
}

/** Why "Check for updates" is greyed out, when it is. */
function noCheckReason(u: UpdateState | null): string | undefined {
  if (!u || u.state === 'dev') return 'This copy runs from source; only the installed app updates'
  if (u.state === 'checking') return 'Already checking'
  if (u.state === 'downloading') return 'An update is downloading'
  return undefined
}

/**
 * The tabs, by what they are about: the app itself; which of its parts are on; where the game and its
 * logs are; what is drawn over the game; what is said; the game's own interface; and where the data
 * comes from, with what a bug report needs. The ids are older than the names: `go` and remembered tabs keep them.
 */
const TABS: [SettingsTab, string][] = [
  ['general', 'General'],
  ['modules', 'Modules'],
  ['logs', 'Game and logs'],
  ['overlays', 'Overlays'],
  ['audio', 'Audio'],
  ['ui', 'Game UI'],
  ['sources', 'Data and support']
]

/**
 * What is set once, each subject a tab. What a page alone uses is set on that page (the damage meter's
 * fights, Spell Timers' defaults), and which optional parts of the app are at work on Modules.
 */
export function Settings() {
  const [saved, setTab] = useRemembered<SettingsTab>(TAB_KEY.settings, 'general')
  const tab = TABS.some(([id]) => id === saved) ? saved : 'general'
  return (
    <>
      <div className="page-head">
        <h1>Settings</h1>
      </div>
      <Tabs className="mb-16" label="Settings view" value={tab} onChange={setTab} tabs={TABS} />
      {/* The panel's own heading, for heading navigation from "Settings" (LT-707). */}
      <h2 className="sr-only">{TABS.find(([id]) => id === tab)?.[1]}</h2>
      {tab === 'modules' ? (
        <Modules />
      ) : tab === 'overlays' ? (
        <Overlays />
      ) : tab === 'audio' ? (
        <Audio />
      ) : tab === 'ui' ? (
        <UiSkins />
      ) : tab === 'logs' ? (
        <Logs lead={<Game openUi={() => setTab('ui')} />} />
      ) : tab === 'sources' ? (
        <>
          <DataSources />
          <div className="stack">
            <ShareSetup />
            <Support />
          </div>
        </>
      ) : (
        <General />
      )}
    </>
  )
}

function General() {
  const { patchSettings } = useActions()
  const s = useSettled((x) => x.settings)
  const hotkeysTaken = useSettled((x) => x.hotkeysTaken)
  const update = useUpdate()
  const u = update.status
  const noCheck = noCheckReason(u)

  return (
    <>
      <div className="page-head">
        <p>The app itself: its version and updates, how this window looks, and how it behaves beside the game.</p>
      </div>

      <div className="stack">
        <div className="card stack gap-12">
          <h2>Version and updates</h2>
          <div className="row">
            <div className="grow">
              <div className="strong">Legends Tracker {update.version}</div>
              <div className="muted small">{updateText(u)}</div>
              <div className="small">
                <a href={CHANGELOG_URL} target="_blank" rel="noreferrer">
                  Changelog
                </a>
                <span className="faint">: what every version changed. A new version shows its own when it first starts.</span>
              </div>
              {(u?.state === 'ready' || u?.state === 'downloading') && u.notes && (
                <Fold className="small" title={`What’s new in ${u.version}`}>
                  <div className="notes">{u.notes}</div>
                </Fold>
              )}
            </div>
            {u?.state === 'ready' ? (
              <button className="btn primary" onClick={() => void act('update:install')}>
                Restart and update
              </button>
            ) : (
              <button className="btn" disabled={!!noCheck} title={noCheck} onClick={() => void act('update:check')}>
                Check for updates
              </button>
            )}
          </div>
          <label className="check">
            <Switch on={s.autoRestartUpdates} onChange={(v) => patchSettings((x) => ({ ...x, autoRestartUpdates: v }))} />
            Restart into updates by itself
          </label>
          <div className="faint small">
            Once an update has downloaded, the app restarts into it without asking, at the first lull in play (out of combat, or the game not in front): the overlays blink and come
            back, and the window stays in the tray unless you were using it. Timers running then do not survive it. Off, an update installs when the app closes, or when you choose
            Restart and update.
          </div>
        </div>

        {/* This window's own look and keys, under a heading of their own (LT-457). */}
        <div className="card stack gap-16">
          <h2>This window</h2>
          <p className="hint">
            Closing this window keeps Legends Tracker running in the tray, so timers, overlays and speech carry on. To end it, use Quit on the tray icon&apos;s menu.
          </p>
          <Field label="Appearance" hint="Light or dark, or as Windows is set. Overlays stay dark over the game either way.">
            <div>
              <Segmented
                value={s.theme}
                options={[
                  ['system', 'System'],
                  ['light', 'Light'],
                  ['dark', 'Dark']
                ]}
                onChange={(v) => patchSettings((x) => ({ ...x, theme: v }))}
                label="Appearance"
              />
            </div>
          </Field>
          <Field
            label="UI size"
            hint="The size of everything in this window; Ctrl and + or − change it, Ctrl+0 puts it back. Overlays have their own text sizes, on the Overlays tab."
          >
            <select value={s.uiScale} onChange={(e) => patchSettings((x) => ({ ...x, uiScale: Number(e.target.value) }))}>
              {[0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map((f) => (
                <option key={f} value={f}>
                  {Math.round(f * 100)}%
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="card stack gap-12">
          <h2>Beside the game</h2>
          <label className="check">
            <Switch on={s.yieldToGame} onChange={(v) => patchSettings((x) => ({ ...x, yieldToGame: v }))} />
            <span>
              Yield CPU to EverQuest
              <span className="faint small block">Runs this app below normal priority, so the game wins every tie for a frame; sound stays normal.</span>
            </span>
          </label>
          <label className="check">
            <Switch on={s.hotkeys} onChange={(v) => patchSettings((x) => ({ ...x, hotkeys: v }))} />
            Hotkeys, even with the game in front
          </label>
          {s.hotkeys && (
            <div className="small stack gap-8 indent-switch">
              {(
                [
                  [HOTKEYS.mute, 'Mute or unmute'],
                  [HOTKEYS.newSession, 'New damage meter session'],
                  [HOTKEYS.arrange, 'Arrange or lock the overlays']
                ] as const
              ).map(([k, what]) => (
                <div key={k}>
                  <span className="mono">{hotkeyLabel(k)}</span> {what}
                  {hotkeysTaken.includes(k) && <span className="chip warn"> another program holds this key</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

/** Where the game is, at the head of Game and logs: every page that reads a game file starts from it. */
function Game({ openUi }: { openUi: () => void }) {
  return (
    <div className="card stack gap-16 mb-16">
      <h2>Game folder</h2>
      <GameFolderCard />
      <p className="hint">
        Rebuilding your UI skins, and what runs when the game starts, are on{' '}
        <button className="link-button inline" onClick={openUi}>
          Game UI
        </button>
        .
      </p>
    </div>
  )
}

/** What a bug report needs, in one place: beside the data sources, which say what went wrong. */
function Support() {
  return (
    <div className="card stack gap-12">
      <h2>If something is wrong</h2>
      <div className="row">
        <button className="btn" onClick={() => void act('app:openLogs')}>
          Open log folder
        </button>
        <span className="faint small">What the app wrote while it ran. Attach the newest file to a bug report.</span>
      </div>
      <div className="row">
        <button className="btn" onClick={() => void copyDiagnostics()}>
          Copy diagnostics
        </button>
        <span className="faint small">
          The version, your PC, the settings that matter and the end of the log, ready to paste into a bug report. No keys, and no Windows user name.
        </span>
      </div>
      <div className="row">
        <button className="btn" onClick={() => void act('app:bugReport')}>
          Save bug report…
        </button>
        <span className="faint small">
          One zip to attach to an issue: the diagnostics, the app&apos;s logs, your settings and the end of your game log, with player and guild names swapped for made-up ones and
          what anyone said cut.
        </span>
      </div>
    </div>
  )
}

/** Copies the diagnostics text for a bug report. */
async function copyDiagnostics(): Promise<void> {
  try {
    await navigator.clipboard.writeText(await api.invoke('app:diagnostics'))
    showToast('Diagnostics copied. Paste them into your bug report.')
  } catch (e) {
    showError('Could not copy the diagnostics', e)
  }
}
