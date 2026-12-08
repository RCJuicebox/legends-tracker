import { useEffect, useState } from 'react'
import { useActions, useSettled } from '../state'
import { act } from '../toast'
import { useInvoke } from '../hooks'
import { useCharacterChoice } from '../character'
import { who } from '../../../core/format'
import { startKey, type SkinBuild } from '../../../core/skinBuild'
import { NAMES_SKIN_SUFFIX, type LoadoutNamesSaved } from '../../../core/loadoutNames'
import { Ago, ErrorText, GameCommand, Switch } from '../components/ui'
import { SkinBuildOutcome, useSkinBuild } from '../components/SkinBuild'

/**
 * Settings › Game UI: Live's player models and loadout names, for anyone (src/core/liveModels.ts, src/core/loadoutNames.ts), then what the UI skins in the game folder offer through a legends-tracker.json in their folder
 * (src/core/skinBuild.ts): a rebuild, run after a game patch or a bag swap, and a command to run each time
 * the game starts, which runs only once switched on here, with the whole command in view.
 */
export function UiSkins() {
  const { character } = useCharacterChoice('inventory')
  const builds = useInvoke('skins:builds')
  const rebuild = useSkinBuild(character)
  return (
    <>
      <div className="page-head">
        <p>
          How the game looks: Live&apos;s player models, names for your loadouts on the Inventory window&apos;s Loadouts tab (any skin), and your UI skins&apos; own options
          (rebuilding them, and what runs each time the game starts). A skin offers its own options in a legends-tracker.json in its folder; one without the file gets no card of
          its own below.
        </p>
      </div>
      <div className="stack">
        <LiveModels />
        <LoadoutNames rebuild={rebuild} />
        {builds.error && <ErrorText>Could not look at the skins: {builds.error}</ErrorText>}
        {builds.data && !builds.data.length && <div className="card muted">No UI skin in the game folder offers anything here.</div>}
        {builds.data?.map((b) => (
          <div key={b.skin} className="card stack gap-12">
            <h2>{b.skin}</h2>
            <div className="row">
              <button className="btn" disabled={!!rebuild.busy} title={b.command.join(' ')} onClick={() => void rebuild.run(b.skin)}>
                {rebuild.busy === b.skin ? 'Rebuilding…' : b.label}
              </button>
              <span className="faint small">
                After a game patch, or a bag swapped for a bigger one: rebuilt from the game&apos;s own windows and {character ? `${who(character)}'s` : 'the'} inventory export.
              </span>
            </div>
            {rebuild.result?.skin === b.skin && <SkinBuildOutcome build={rebuild} character={character} />}
            {b.onGameStart && <GameStart build={b} />}
          </div>
        ))}
      </div>
    </>
  )
}

/**
 * Loadout names (src/core/loadoutNames.ts): the game keeps no name for a loadout, so Legends Tracker writes them
 * beside the rows of the Inventory window's Loadouts tab, into a copy of the chosen skin (`<skin>_LT`), or into
 * a skin that draws them itself, which is then rebuilt.
 */
function LoadoutNames({ rebuild }: { rebuild: ReturnType<typeof useSkinBuild> }) {
  const view = useInvoke('skins:loadoutNames')
  const [edits, setEdits] = useState<Record<string, string> | null>(null)
  const [skinChoice, setSkinChoice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<LoadoutNamesSaved | null>(null)
  const v = view.data
  if (!v) return view.error ? <ErrorText>Could not read the loadout names: {view.error}</ErrorText> : null
  const names = edits ?? v.names
  const skin = skinChoice ?? v.skin
  const chosen = v.skins.find((s) => s.skin === skin)
  /** The skin to /loadskin: the chosen one when it draws the names, else its copy. */
  const target = chosen?.draws ? skin : `${skin}${NAMES_SKIN_SUFFIX}`
  const rows = Array.from({ length: v.rows }, (_, i) => String(i + 1))
  const changed = (edits !== null && rows.some((r) => (edits[r] ?? '').trim() !== (v.names[r] ?? ''))) || skin !== v.skin
  const save = async () => {
    setSaving(true)
    setSaved(null)
    // act() says what went wrong itself; names that were not written are not rebuilt.
    const r = await act('skins:saveLoadoutNames', skin, names)
    if (r) {
      setEdits(null)
      setSkinChoice(null)
      view.reload()
      setSaved(r)
      if (r.draws) await rebuild.run(r.skin)
    }
    setSaving(false)
  }
  const busy = saving || (!!chosen?.draws && rebuild.busy === skin)
  return (
    <div className="card stack gap-8">
      <h2>Loadout names</h2>
      <span className="faint small">
        The game keeps no name for a loadout, so Legends Tracker writes these beside the rows of the Inventory window&apos;s Loadouts tab, by row number: a loadout deleted or added
        in the middle moves the others&apos; rows. Every character playing that skin sees the same names.
      </span>
      <ol className="steps">
        <li>Pick the skin you play with (it starts on your character&apos;s).</li>
        <li>Open the Inventory window&apos;s Loadouts tab in game and type a name beside each row number here, in the same order. Leave a row empty for no name.</li>
        <li>Press {chosen?.draws ? 'Save and rebuild' : 'Save'}.</li>
        <li>
          In game, type {chosen ? <GameCommand cmd={`/loadskin ${target} 1`} /> : 'the /loadskin line'} once (or copy it with its button and paste it into the chat box)
          {chosen && !chosen.draws ? `: it switches you to ${target}, your skin with the names` : ''}. After that the names show each time you log in.
        </li>
      </ol>
      <span className="faint small">To change a name later: edit it here, save, and type the /loadskin line again.</span>
      {!v.skins.length ? (
        <span className="muted">No UI skins in the game folder.</span>
      ) : (
        <>
          <label className="row">
            Skin
            <select value={skin} onChange={(e) => setSkinChoice(e.target.value)}>
              {v.skins.map((s) => (
                <option key={s.skin} value={s.skin}>
                  {s.skin}
                </option>
              ))}
            </select>
            <span className="faint small">
              {chosen?.draws
                ? 'This skin draws the names itself: saving rebuilds it.'
                : `Saving makes ${skin}${NAMES_SKIN_SUFFIX}: a copy of ${skin} with the names (and the Inventory window widened if it is too narrow), made again when the game starts after a patch. Your ${skin} folder is not changed.`}
            </span>
          </label>
          <div className="stack gap-4">
            {rows.map((r) => (
              <label key={r} className="row">
                <span className="mono faint" style={{ width: '1.5em' }}>
                  {r}
                </span>
                <input className="grow" maxLength={v.max} value={names[r] ?? ''} placeholder="No name" onChange={(e) => setEdits({ ...names, [r]: e.target.value })} />
              </label>
            ))}
          </div>
          <div className="row">
            <button className="btn primary" disabled={!changed || busy} onClick={() => void save()}>
              {busy ? 'Saving…' : chosen?.draws ? 'Save and rebuild' : 'Save'}
            </button>
            <button className="btn ghost" disabled={!changed || busy} onClick={() => (setEdits(null), setSkinChoice(null))}>
              Undo changes
            </button>
          </div>
          {saved?.draws && rebuild.result?.skin === saved.skin && <SkinBuildOutcome build={rebuild} character="" />}
          {saved && !saved.draws && (
            <span>
              Made {saved.target}
              {saved.widened ? `, its Inventory window ${saved.widened} pixels wider` : ''}. In game: <GameCommand cmd={`/loadskin ${saved.target} 1`} />
            </span>
          )}
        </>
      )}
    </div>
  )
}

/** A skin's game-start command: its switch, the command it runs, and how it last went. */
function GameStart({ build }: { build: SkinBuild }) {
  const { patchSettings } = useActions()
  const enabled = useSettled((s) => s.settings.skinStartCommands)
  const start = build.onGameStart!
  const key = startKey(start.command)
  const on = enabled.includes(key)
  const set = (v: boolean) =>
    void patchSettings((s) => ({ ...s, skinStartCommands: v ? [...s.skinStartCommands.filter((k) => k !== key), key] : s.skinStartCommands.filter((k) => k !== key) }))
  const last = build.lastStart
  return (
    <div className="stack gap-8">
      <label className="row">
        <Switch on={on} onChange={set} />
        {start.label}
        <span className="faint small">each time the game starts</span>
      </label>
      <span className="faint small">Runs this program, in the skin&apos;s folder; switch it on only if you trust where the skin came from:</span>
      <code className="mono small">{start.command.join(' ')}</code>
      {last && (
        <span className={`small ${last.ok ? 'faint' : ''}`}>
          {last.ok ? 'Last ran ' : 'Failed '}
          <Ago t={last.at} />
          {last.output ? `: ${last.output.split('\n').pop()}` : ''}
        </span>
      )}
    </div>
  )
}

/** Live's newer ("Luclin") player models: the switch, and whether the game's file loads them now. */
function LiveModels() {
  const { patchSettings } = useActions()
  const on = useSettled((s) => s.settings.liveModels)
  const status = useInvoke('skins:liveModels')
  const { reload } = status
  // The lines go in or out as the setting is saved: look again a moment later.
  useEffect(() => {
    const t = setTimeout(reload, 600)
    return () => clearTimeout(t)
  }, [on, reload])
  const s = status.data
  return (
    <div className="card stack gap-8">
      <h2>Player models</h2>
      <label className="row">
        <Switch on={on} onChange={(v) => void patchSettings((x) => ({ ...x, liveModels: v }))} />
        Live&apos;s player models (Luclin-style)
        <span className="faint small">instead of the classic ones</span>
      </label>
      <span className="faint small">
        The game ships Live&apos;s newer player-race models and their animations but never loads them. Switched on, Legends Tracker adds the lines that load them to the game&apos;s
        Resources\GlobalLoad.txt each time the game starts (its launcher puts the file back every time), so keep Legends Tracker running when you start the game. Switching it off
        takes the lines out again. Vah Shir and Half Dark Elf keep their own models.
      </span>
      {status.error && <ErrorText>{status.error}</ErrorText>}
      {s?.error && <span className="small">Could not read GlobalLoad.txt: {s.error}</span>}
      {s && !s.error && (
        <span className="faint small">
          {s.lines
            ? `The game's file loads them now (${s.lines} lines); a game already running shows them after a restart.`
            : on
              ? 'Added the next time the game starts.'
              : 'The game loads the classic models.'}
        </span>
      )}
      {s?.last && !s.last.ok && (
        <span className="small">
          Failed <Ago t={s.last.at} />: {s.last.output}
        </span>
      )}
    </div>
  )
}
