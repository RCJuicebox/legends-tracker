import { Fragment, useEffect, useMemo, useState } from 'react'
import { api, clock, errorMessage } from '../api'
import { useSettled } from '../state'
import { useInvoke } from '../hooks'
import { useRemembered } from '../remember'
import { act } from '../toast'
import {
  Ago,
  ConfirmButton,
  Countdown,
  Disclosure,
  ErrorText,
  Field,
  FilterBox,
  Info,
  NumberInput,
  PageLink,
  Pending,
  type Sort,
  SortTh,
  Sparkline,
  Switch,
  Tabs,
  ToggleChip
} from '../components/ui'
import {
  mergeRespawns,
  parseClock,
  respawnLength,
  SHARED_SEC,
  SPOT_CONFIRM_MS,
  SPOT_WITHIN,
  spotText,
  type RespawnRow,
  type RespawnTimerSpec,
  type RespawnView,
  type SpawnSpot
} from '../../../core/respawns'
import { parseSpot } from '../../../core/where'
import { NotWatching } from '../components/NotWatching'
import { useCommunityMobs } from '../components/Community'
import { baseZone } from '../../../core/zones'
import type { MobFacts } from '../../../core/community'
import { KillCounts } from './KillCounts'
import { CustomTimers } from './RespawnCustom'

// How long mobs take to come back, measured from the log, and a timer on an overlay for any of them.
// A timer is an ordinary trigger in the Respawns folder, so the Triggers page can change it too.

function useRespawns() {
  const q = useInvoke('respawns:get')
  const setData = q.setData
  // A push may be the rows that changed alone (LT-555).
  useEffect(() => api.on('state:respawns', (v: RespawnView) => setData((had) => mergeRespawns(had, v))), [setData])
  return q
}

const HOW =
  'A kill starts a watch on that mob. The first line that names it again ends the watch: it hits or is hit, casts, ' +
  'speaks, is considered, or is killed again. A mob is only seen once it is back, so each gap is at least its ' +
  'respawn time and the shortest gap is the closest. Leaving the zone ends every watch. A gap under ' +
  `${SHARED_SEC} seconds means two mobs share the name; those names are hidden unless you show them. ` +
  'A spawn point that pops one of several mobs, such as a placeholder and its named, can be made one row: a death of any of them starts its watch and its timer, and any of them seen ends the watch. ' +
  `One spot of a name many mobs share can be pinned to your /loc there: a kill counts for it only when your next /loc, within ${SPOT_CONFIRM_MS / 1000} seconds, is near the spot. ` +
  'Its gaps run from a death there to the start of the fight that ends in the next kill there.'

type SortKey = 'name' | 'kills' | 'respawn' | 'gap' | 'last'

const SORT_VALUE: Record<SortKey, (r: RespawnRow) => string | number | null> = {
  name: (r) => r.name.toLowerCase(),
  kills: (r) => r.kills,
  respawn: (r) => r.estimate,
  gap: (r) => r.gaps[r.gaps.length - 1] ?? null,
  last: (r) => r.lastDeath || null
}

/** Rows in the chosen order; a row with nothing to sort by goes last either way. */
function bySort(sort: Sort<SortKey>) {
  const value = SORT_VALUE[sort.key] ?? SORT_VALUE.last
  return (a: RespawnRow, b: RespawnRow) => {
    const x = value(a)
    const y = value(b)
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    return (x < y ? -1 : x > y ? 1 : 0) * sort.dir
  }
}

type RespawnsTab = 'times' | 'kills' | 'custom'
const TABS: readonly (readonly [RespawnsTab, string])[] = [
  ['times', 'Respawn times'],
  ['kills', 'Kill counts'],
  ['custom', 'Custom timer']
]

export function Respawns() {
  const [tab, setTab] = useRemembered<RespawnsTab>('respawns.tab', 'times')
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Respawns</h1>
          <div className="lead">
            {tab === 'kills' ? (
              'How many times you have killed each mob, zone by zone, counted over your logs and their archives.'
            ) : tab === 'custom' ? (
              'A countdown you set by hand, on an overlay the moment you start it: for a mob with no timer yet, or anything else you want timed.'
            ) : (
              <>
                How long each mob you kill takes to come back, measured from the log. Once you know, add a timer: it starts at every kill of that mob and counts down on an overlay.{' '}
                <Info label="How it is measured" text={HOW} />
              </>
            )}
          </div>
        </div>
      </div>
      <Tabs className="mb-16" label="Respawns view" value={tab} onChange={setTab} tabs={TABS} />
      {/* The panel's own heading, for heading navigation from "Respawns" (LT-707). */}
      <h2 className="sr-only">{TABS.find(([id]) => id === tab)?.[1]}</h2>
      {tab === 'kills' ? <KillCounts /> : tab === 'custom' ? <CustomTimers /> : <RespawnTimes />}
    </>
  )
}

function RespawnTimes() {
  const overlays = useSettled((s) => s.settings.overlays)
  const q = useRespawns()
  const view = q.data
  const [filter, setFilter] = useState('')
  const [hereOnly, setHereOnly] = useRemembered('respawns.hereOnly', true)
  const [showShared, setShowShared] = useRemembered('respawns.shared', false)
  const [sort, setSort] = useRemembered<Sort<SortKey>>('respawns.sort', { key: 'last', dir: -1 })
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const zone = view?.zone ?? ''
  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase()
    return (
      (view?.rows ?? [])
        // This zone's alone: a timed mob of another zone is counted beside the switch, not pinned here (LT-568).
        .filter((r) => !hereOnly || !zone || !r.zone || r.zone === zone)
        .filter((r) => showShared || !r.shared || !!r.timer || !!r.names)
        .filter((r) => !f || [r.name, r.zone, ...(r.names ?? [])].some((x) => x.toLowerCase().includes(f)))
        .sort(bySort(sort))
    )
  }, [view, filter, hereOnly, showShared, zone, sort])
  const hiddenShared = (view?.rows ?? []).filter((r) => r.shared && !r.timer && !r.names).length
  // Other players' gaps between kills of the same mobs (Community data), where the rows are one mob.
  const asked = useMemo(() => rows.filter((r) => !r.names && r.name).map((r) => `${r.name}|${r.zone}`), [rows])
  const players = useCommunityMobs(asked)
  // What the zone switch hides: kills elsewhere, which after zoning is every one on record.
  const elsewhere = hereOnly && zone ? (view?.rows ?? []).filter((r) => r.zone && r.zone !== zone && !r.timer).length : 0
  const timedElsewhere = hereOnly && zone ? (view?.rows ?? []).filter((r) => r.zone && r.zone !== zone && !!r.timer).length : 0

  const saved = (v: RespawnView | undefined) => {
    if (v) q.setData(v)
  }

  return (
    <>
      <NotWatching what="kills and respawn gaps" />

      <div className="card row mb-16">
        <FilterBox placeholder="Filter by mob or zone…" label="Filter mobs" value={filter} onChange={setFilter} width={240} />
        {/* The words beside a switch are part of it: clicking them flips it too (LT-462). */}
        <label className="row tight">
          <Switch on={hereOnly && !!zone} disabled={!zone} onChange={setHereOnly} label={zone ? `Only ${zone}` : 'Only this zone'} />
          <span className="small muted">{zone ? `Only ${zone}` : 'Zone not known: every zone shown'}</span>
          {timedElsewhere > 0 && (
            <button type="button" className="link-button inline small" onClick={() => setHereOnly(false)} title="Mobs with a timer in other zones: show every zone">
              +{timedElsewhere} with timers elsewhere
            </button>
          )}
        </label>
        <label className="row tight">
          <Switch on={showShared} onChange={setShowShared} label="Show names several mobs share" />
          <span className="small muted">Shared names{hiddenShared && !showShared ? ` (${hiddenShared} hidden)` : ''}</span>
        </label>
        <span className="spacer" />
        <button className="btn" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
          Add a timer by name
        </button>
      </div>

      {adding && (
        <div className="card mb-16">
          <TimerEditor
            initialName=""
            initialSeconds={null}
            measured={null}
            timer={null}
            overlays={overlays}
            onDone={(v) => {
              saved(v)
              if (v) setAdding(false)
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}

      {!view ? (
        <Pending error={q.error} retry={q.reload} what="the respawn times" />
      ) : !rows.length ? (
        <div className="card empty stack gap-8" style={{ alignItems: 'center' }}>
          {!view.rows.length ? (
            'No kills yet. Kill something while watching and it appears here; the gap shows once it is back.'
          ) : (
            <>
              <span>
                Nothing here{filter.trim() ? ` matches "${filter.trim()}"` : ''}
                {elsewhere ? `: ${elsewhere} mob${elsewhere === 1 ? ' was' : 's were'} killed in other zones than ${zone}` : ''}
                {hiddenShared && !showShared ? `${elsewhere ? ', and' : ':'} ${hiddenShared} share${hiddenShared === 1 ? 's' : ''} a name with other mobs` : ''}.
              </span>
              <span className="row tight">
                {elsewhere > 0 && (
                  <button className="btn small" onClick={() => setHereOnly(false)}>
                    Show every zone
                  </button>
                )}
                {hiddenShared > 0 && !showShared && (
                  <button className="btn small" onClick={() => setShowShared(true)}>
                    Show shared names
                  </button>
                )}
                {filter.trim() && (
                  <button className="btn small" onClick={() => setFilter('')}>
                    Clear the filter
                  </button>
                )}
              </span>
            </>
          )}
        </div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <SortTh k="name" sort={sort} onSort={setSort}>
                    Mob
                  </SortTh>
                  <SortTh k="kills" sort={sort} onSort={setSort} title="Kills on record">
                    Kills
                  </SortTh>
                  <SortTh k="respawn" sort={sort} onSort={setSort} title="The shortest gap between a death and the mob being seen again: the respawn is this or less">
                    Respawn
                  </SortTh>
                  <SortTh k="gap" sort={sort} onSort={setSort} title="The most recent gap">
                    Last gap
                  </SortTh>
                  <SortTh k="last" sort={sort} onSort={setSort}>
                    Last killed
                  </SortTh>
                  <th title="The timer's length, or the shortest gap, from the last kill">Back in</th>
                  <th>Timer</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Fragment key={r.key}>
                    <Row
                      r={r}
                      zone={zone}
                      players={players?.get(`${r.name}|${r.zone}`)}
                      open={open === r.key}
                      toggle={() => setOpen(open === r.key ? null : r.key)}
                      overlays={overlays}
                      onSaved={saved}
                    />
                    {open === r.key && (
                      <tr>
                        <td colSpan={8} style={{ background: 'var(--bg-2)' }}>
                          <TimerEditor
                            initialName={r.name}
                            initialSeconds={respawnLength(r) ?? r.gaps[r.gaps.length - 1] ?? null}
                            measured={r.estimate ?? r.gaps[r.gaps.length - 1] ?? null}
                            timer={r.timer}
                            names={r.names}
                            spot={r.spot}
                            overlays={overlays}
                            onDone={(v) => {
                              saved(v)
                              if (v) setOpen(null)
                            }}
                            onCancel={() => setOpen(null)}
                          />
                          {r.zone && (
                            <SpawnEditor
                              key={r.key}
                              r={r}
                              zoneMobs={(view?.rows ?? []).filter((x) => x.zone === r.zone && !x.names && x.key !== r.key).map((x) => x.name)}
                              onDone={(v) => {
                                saved(v)
                                if (v) setOpen(null)
                              }}
                            />
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}

function Row({
  r,
  zone,
  players,
  open,
  toggle,
  overlays,
  onSaved
}: {
  r: RespawnRow
  zone: string
  /** What other players saw of the mob (Community data). */
  players?: MobFacts
  open: boolean
  toggle: () => void
  overlays: { id: string; name: string }[]
  onSaved: (v: RespawnView | undefined) => void
}) {
  const last = r.gaps[r.gaps.length - 1]
  const length = respawnLength(r)
  // Other players' usual gap between their kills of it: a respawn in an open zone, but in an instance
  // only how fast they clear, so there it is said and never stands in for a timer.
  const theirs = players?.respawnSec ? players : undefined
  const instanced = !!r.zone && baseZone(r.zone) !== r.zone
  const others = [
    r.tables ? `the tables say ${clock(r.tables.seconds)} for it${r.tables.from === 'classic' ? ' (classic’s timer)' : ''}` : '',
    r.zoneTimer ? `the zone’s timers run ${clock(r.zoneTimer)} in the middle` : '',
    theirs
      ? `other players' kills of it come ${clock(theirs.respawnSec!)} apart in the middle (${theirs.respawnGaps} gaps, SEQO)${instanced ? ', in instances, where that is how fast they clear' : ''}`
      : ''
  ].filter(Boolean)
  const backAt = r.pendingSince && length ? r.pendingSince + length * 1000 : null
  const overlayName = r.timer ? (overlays.find((o) => o.id === r.timer!.overlay)?.name ?? r.timer.overlay) : ''
  return (
    <tr className={`clickable${open ? ' selected' : ''}`} onClick={toggle}>
      <td>
        <Disclosure open={open} onToggle={toggle} stop>
          {r.name}
        </Disclosure>
        {r.names && (
          <span
            className="chip"
            title={
              r.spot ? `Kills of these mobs count here when your /loc after one is within ${r.spot.within} of ${spotText(r.spot)}` : 'One spawn point that pops any of these mobs'
            }
          >
            {r.spot ? `spot ${spotText(r.spot)}` : 'spawn'}
          </span>
        )}
        {r.names && <div className="faint small">{r.names.join(' · ')}</div>}
        {r.zone && r.zone !== zone && <div className="faint small">{r.zone}</div>}
        {r.shared && (
          <span className="chip warn" title={`A gap under ${SHARED_SEC} seconds: more than one mob has this name, so its gaps may be any of them.`}>
            shared name
          </span>
        )}
      </td>
      <td className="mono">{r.kills || '—'}</td>
      <td
        className="mono nowrap"
        title={[
          r.gaps.length ? `Gaps seen: ${r.gaps.map(clock).join(', ')}` : 'Not seen back yet',
          r.dropped ? `${r.dropped} gap${r.dropped === 1 ? '' : 's'} under half the rest left out: another of the name passing by, not a respawn` : '',
          others.length ? `Besides: ${others.join('; ')}` : ''
        ]
          .filter(Boolean)
          .join('. ')}
      >
        {r.estimate !== null ? (
          `≤ ${clock(r.estimate)}`
        ) : r.tables || r.zoneTimer ? (
          <span className="faint">~{clock((r.tables?.seconds ?? r.zoneTimer)!)} by the tables</span>
        ) : theirs && !instanced ? (
          <span className="faint">~{clock(theirs.respawnSec!)} by other players 🌐</span>
        ) : (
          <span className="faint">{r.pendingSince ? 'watching…' : '—'}</span>
        )}
        {r.gaps.length > 1 && <span className="faint small"> ({r.gaps.length})</span>}
        {r.estimate !== null && r.zoneTimer ? <span className="faint small"> · zone {clock(r.zoneTimer)}</span> : null}
      </td>
      <td className="mono nowrap">
        {last !== undefined ? clock(last) : '—'}
        {r.gaps.length > 1 && <Sparkline values={r.gaps} title={`Every gap seen, oldest first: ${r.gaps.map(clock).join(', ')}`} />}
      </td>
      <td className="faint small nowrap">
        <Ago t={r.lastDeath} never="—" />
      </td>
      <td className="mono nowrap">{backAt === null ? <span className="faint">—</span> : <Countdown until={backAt} done={<span className="chip ok">up</span>} />}</td>
      <td onClick={(e) => e.stopPropagation()}>
        {r.timer ? (
          <button className="chip ok" onClick={toggle} title={`On the ${overlayName} overlay. Click to change it.`}>
            {clock(r.timer.seconds)} on {overlayName}
          </button>
        ) : (
          <button className="btn small" onClick={toggle}>
            Add timer
          </button>
        )}
      </td>
      <td onClick={(e) => e.stopPropagation()}>
        {r.lastDeath > 0 && (
          <ConfirmButton
            className="btn small ghost"
            question="Forget it?"
            label={`Forget ${r.name}`}
            title={r.names ? "Forget the spawn's kills and gaps (its mobs and timer stay)" : "Forget this mob's kills and gaps (a timer stays)"}
            onConfirm={() => void forget(r.key).then(onSaved)}
          >
            ×
          </ConfirmButton>
        )}
      </td>
    </tr>
  )
}

const forget = (key: string) => act('respawns:forget', key)

function TimerEditor({
  initialName,
  initialSeconds,
  measured,
  timer,
  names,
  spot,
  overlays,
  onDone,
  onCancel
}: {
  initialName: string
  initialSeconds: number | null
  /** The shortest gap seen (or the only one, when two mobs share the name). */
  measured: number | null
  timer: RespawnRow['timer']
  /** A spawn point's mobs. */
  names?: string[]
  /** A pinned spawn's spot. */
  spot?: SpawnSpot
  overlays: { id: string; name: string; kind: string }[]
  onDone: (v: RespawnView | undefined) => void
  onCancel: () => void
}) {
  const timerOverlays = overlays.filter((o) => o.kind === 'timers')
  const [name, setName] = useState(initialName)
  const [length, setLength] = useState(initialSeconds ? clock(initialSeconds) : '')
  const [overlay, setOverlay] = useState(timer?.overlay ?? (timerOverlays.some((o) => o.id === 'respawns') ? 'respawns' : (timerOverlays[0]?.id ?? 'targets')))
  const [warnSec, setWarnSec] = useState(timer?.warnSec ?? 30)
  const [announce, setAnnounce] = useState(timer?.announce ?? true)
  const [error, setError] = useState('')
  // Each field says what is wrong with it, under it (LT-484).
  const [nameError, setNameError] = useState('')
  const [lengthError, setLengthError] = useState('')
  const seconds = parseClock(length)

  const save = async () => {
    setError('')
    setNameError(name.trim() ? '' : 'Give the mob’s name as the log prints it.')
    setLengthError(seconds ? '' : 'Give the length as minutes:seconds, e.g. 18:30.')
    if (!name.trim() || !seconds) return
    const spec: RespawnTimerSpec = { name: name.trim(), seconds, overlay, warnSec, announce }
    try {
      onDone(await api.invoke('respawns:setTimer', spec))
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const remove = async () => {
    try {
      onDone(await api.invoke('respawns:removeTimer', name))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    // Enter saves, Escape cancels, as in the other editors (LT-483).
    <form
      className="stack gap-12"
      style={{ padding: '8px 4px' }}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        onCancel()
      }}
    >
      <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {!initialName && (
          <Field label="Mob" hint="As the log prints it, e.g. Coercer T`vala or a shiverback.">
            <input value={name} onChange={(e) => setName(e.target.value)} style={{ width: 240 }} autoFocus aria-invalid={!!nameError} />
            {nameError && <ErrorText block>{nameError}</ErrorText>}
          </Field>
        )}
        <Field label="Respawn" hint={measured ? `Measured: ${clock(measured)}` : 'minutes:seconds'}>
          <input
            className="mono"
            value={length}
            onChange={(e) => setLength(e.target.value)}
            placeholder="18:30"
            style={{ width: 100 }}
            aria-invalid={!!lengthError || (!!length && !seconds)}
          />
          {lengthError && <ErrorText block>{lengthError}</ErrorText>}
        </Field>
        <Field label="Overlay">
          <select value={overlay} onChange={(e) => setOverlay(e.target.value)}>
            {timerOverlays.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Warn" hint="Seconds before; 0 = none">
          <NumberInput value={warnSec} min={0} max={3600} onChange={(v) => setWarnSec(v ?? 0)} width={80} />
        </Field>
        <Field label="Say when it’s up">
          <Switch on={announce} onChange={setAnnounce} label="Say when it is up" />
        </Field>
      </div>
      {error && <div className="notice bad">{error}</div>}
      <div className="row">
        <button type="submit" className="btn primary">
          {timer ? 'Save timer' : 'Add timer'}
        </button>
        {timer && (
          <ConfirmButton className="btn" question="Remove this timer? Its trigger on the Triggers page goes too." onConfirm={() => void remove()}>
            Remove timer
          </ConfirmButton>
        )}
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
        <span className="faint small">
          {spot
            ? `It starts at a kill of ${names?.join(' or ') ?? 'its mob'} when your /loc within ${SPOT_CONFIRM_MS / 1000} s after is within ${spot.within} of ${spotText(spot)}, timed from the death,`
            : `It starts at each kill of ${names ? `any of ${names.join(', ')}` : name.trim() || 'the mob'}, anywhere,`}{' '}
          and can be edited further on the <PageLink page="triggers">Triggers page</PageLink> (Respawns folder).
        </span>
      </div>
    </form>
  )
}

/** "Boog Mudtoe's spawn": named after the first of its mobs without "a", "an" or "the", else the first. */
function spawnName(names: string[]): string {
  const named = names.find((n) => !/^(?:a|an|the) /i.test(n)) ?? names[0] ?? ''
  return named ? `${named}'s spawn` : ''
}

/** Which mobs pop at one spawn point: picked from the zone's mobs on record, or typed. */
function SpawnEditor({ r, zoneMobs, onDone }: { r: RespawnRow; zoneMobs: string[]; onDone: (v: RespawnView | undefined) => void }) {
  const isSpawn = !!r.names
  const [editing, setEditing] = useState(isSpawn)
  const [names, setNames] = useState<string[]>(r.names ?? [r.name])
  const [label, setLabel] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [spotTyped, setSpotTyped] = useState(r.spot ? r.spot.at.join(', ') : '')
  const [within, setWithin] = useState(r.spot?.within ?? SPOT_WITHIN)
  const [error, setError] = useState('')
  const has = (n: string) => names.some((x) => x.toLowerCase() === n.toLowerCase())
  const choices = [...new Map([...names, ...zoneMobs].map((n) => [n.toLowerCase(), n])).values()]
  const at = spotTyped.trim() ? parseSpot(spotTyped) : null
  const shownLabel = isSpawn ? r.name : (label ?? (at && names[0] ? `${names[0]} at ${at[0]}, ${at[1]}` : spawnName(names)))

  if (!editing) {
    return (
      <div className="row" style={{ padding: '0 4px 8px' }}>
        <button className="btn small" onClick={() => setEditing(true)}>
          Make a spawn point…
        </button>
        <span className="faint small">
          One spot of a name many mobs share, pinned to your /loc there; or a placeholder and the named it pops. Either way, one row and one timer for the spot.
        </span>
      </div>
    )
  }

  const toggle = (n: string, on: boolean) => setNames(on ? [...names, n] : names.filter((x) => x.toLowerCase() !== n.toLowerCase()))
  const add = () => {
    const n = typed.trim()
    if (n && !has(n)) setNames([...names, n])
    setTyped('')
  }
  const save = async () => {
    setError('')
    if (spotTyped.trim() && !at) return setError('Give the spot as /loc prints it, e.g. 288.63, -374.69, 4.69.')
    if (!at && names.length < 2) return setError('Pick at least two mobs that pop there, or give the spot’s /loc.')
    if (!names.length) return setError('Pick the mob that pops there.')
    if (!shownLabel.trim()) return setError('Give the spawn point a name.')
    const spot: SpawnSpot | undefined = at ? { at, within } : undefined
    try {
      onDone(await api.invoke('respawns:link', { zone: r.zone, name: shownLabel.trim(), names, ...(spot ? { spot } : {}) }))
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const unlink = async () => {
    try {
      onDone(await api.invoke('respawns:unlink', r.key))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="stack gap-12" style={{ padding: '8px 4px', borderTop: '1px solid var(--line)' }}>
      <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {!isSpawn && (
          <Field label="Spawn point" hint="What the row, the timer and the voice call it">
            <input value={shownLabel} onChange={(e) => setLabel(e.target.value)} style={{ width: 240 }} />
          </Field>
        )}
        <Field label="Mobs that pop there" hint={`Killed in ${r.zone}, or add one by name as the log prints it`}>
          <div className="row tight wrap">
            {choices.map((n) => (
              <ToggleChip key={n} on={has(n)} onChange={(on) => toggle(n, on)}>
                {n}
              </ToggleChip>
            ))}
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
              placeholder="a mob's name"
              aria-label="Add a mob by name"
              style={{ width: 180 }}
            />
            <button className="btn small" onClick={add} disabled={!typed.trim()}>
              Add
            </button>
          </div>
        </Field>
      </div>
      <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <Field label="Spot (/loc)" hint="For a name other mobs in the zone share: stand at the spawn and /loc. Empty for anywhere.">
          <input
            className="mono"
            value={spotTyped}
            onChange={(e) => setSpotTyped(e.target.value)}
            placeholder="288.63, -374.69, 4.69"
            aria-invalid={!!spotTyped.trim() && !at}
            style={{ width: 240 }}
          />
        </Field>
        {at && (
          <Field label="Within" hint="How near your /loc must be">
            <NumberInput value={within} min={1} max={5000} onChange={(v) => setWithin(v ?? SPOT_WITHIN)} width={80} />
          </Field>
        )}
      </div>
      {error && <div className="notice bad">{error}</div>}
      <div className="row">
        <button className="btn primary" onClick={() => void save()}>
          {isSpawn ? 'Save' : at ? 'Pin to the spot' : 'Make one spawn'}
        </button>
        {isSpawn ? (
          <ConfirmButton className="btn" question="Split it up? Each mob starts afresh, and the spawn's timer goes too." onConfirm={() => void unlink()}>
            Split up
          </ConfirmButton>
        ) : (
          <button className="btn ghost" onClick={() => setEditing(false)}>
            Cancel
          </button>
        )}
        <span className="faint small">
          {at
            ? `A kill counts here when you /loc within ${SPOT_CONFIRM_MS / 1000} seconds of it, within ${within} of the spot: put /loc on a hotkey. The names keep their own rows for every other kill.`
            : isSpawn
              ? 'A death of any of them starts the watch and the timer.'
              : 'Their kills go into the spawn. Their gaps do not: each measured one name, not the spot, so the spawn measures afresh.'}
        </span>
      </div>
    </div>
  )
}
