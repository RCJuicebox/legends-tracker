import { useMemo, type ReactNode } from 'react'
import { CharacterPicker } from '../../renderer/src/components/CharacterPicker'
import { useInvoke, useModule, useVisibleInterval } from '../../renderer/src/hooks'
import { Ago, GameCommand, Info, Pending, SettingsLink, ToggleChip, Tip } from '../../renderer/src/components/ui'
import { useLive, useSettled } from '../../renderer/src/state'
import { useRemembered } from '../../renderer/src/remember'
import { useCharacterChoice } from '../../renderer/src/character'
import { who } from '../../core/format'
import {
  ARTE_NAMES,
  ARTE_SCRIBE,
  arteRoute,
  KUNARK_PORTS,
  KUNARK_ZONES,
  onKunarkWays,
  ROUTE_FROM,
  withTypedZones,
  type ArteName,
  type ArteStepView,
  type ArteView,
  type ArteZones
} from './artes'

// Goals › Quests › Artes: the three Arte tasks, each a run of named kills done in order, with what the
// character's logs show done, and one route over the zones the Artes chosen still need (artes.ts). A step
// the app does not know yet is learned from the log once done; meanwhile the zone the task window shows
// for it can be typed in, kept per character, and the route takes it.

const HOW = (
  <>
    <div>
      <b>The Artes</b> are begun by reading a Treatise bought from {ARTE_SCRIBE.npc} in {ARTE_SCRIBE.zone} ({ARTE_SCRIBE.loc}). Each is six named kills in order, and the task
      window shows only the next one, so no one list has them all: Unyielding’s six are from a player’s log, Summoner’s first two from eqlwiki and the other four from a player’s
      walkthrough video, Triumvirate’s first two from a player’s log and the rest from their task window.
    </div>
    <div>
      <b>Done</b> is read from your logs: each “Your task ‘Arte of the …’ has been updated.” is a step, and the kill said just after it names the mob. A step not known here takes
      the zone and the mob your log saw. For your current step the task window shows its zone: type it in and the route goes there too.
    </div>
    <div>
      <b>The route</b> is the least running that finishes every Arte ticked, each in its own order: the fewest zone lines crossed, as the game’s own maps join Kunark’s zones, and
      of those the fewest stops. With wizard and druid ports on, a port to The Dreadlands, The Emerald Jungle or The Skyfire Mountains counts as one zone line, taken where it is
      quicker. Where two Artes’ next steps share a zone, one stop does both. It begins where you stand when the character is the one followed and is in Kunark, in{' '}
      {ARTE_SCRIBE.zone} otherwise. It stops in an Arte at a step whose zone is not known.
    </div>
    <div>
      <b>Waypoints</b> follow a mob that spawns at one spot alone in its zone, from the Slayer module’s spawn tables (while it is on): copy one into the game’s chat box.
    </div>
  </>
)

const SOURCE: Record<ArteStepView['source'], string> = {
  wiki: 'eqlwiki',
  video: 'a walkthrough video',
  log: 'a player’s log',
  window: 'a player’s task window',
  yours: 'your log'
}

export function Artes({ tabs }: { tabs: ReactNode }) {
  const chars = useCharacterChoice('inventory', { withLogs: true })
  const character = chars.character
  const q = useInvoke(character ? 'epics:artes' : null, [character])
  useVisibleInterval(q.reload, 30_000)
  const [typedAll, setTypedAll] = useRemembered<Record<string, ArteZones>>('quests.arteZones', {})
  const [skipped, setSkipped] = useRemembered<ArteName[]>('quests.arteRouteOff', [])
  // Wizard and druid ports, each one hop (Dan: on by default).
  const [ports, setPorts] = useRemembered<boolean>('quests.artePorts', true)
  const typed = useMemo<ArteZones>(() => (character && typedAll[character]) || {}, [character, typedAll])
  const views = useMemo(() => (q.data ? withTypedZones(q.data, typed) : []), [q.data, typed])
  const which = ARTE_NAMES.filter((n) => !skipped.includes(n))
  // The route begins where the character stands, when it is the one followed and is in Kunark; in the
  // scribe's city otherwise.
  const followed = useSettled((x) => x.characterKey)
  const watching = useLive((l) => l.status.watching)
  const here = useLive((l) => l.status.zone)
  const from = watching && followed === character && here && onKunarkWays(here) ? here : ROUTE_FROM
  const route = useMemo(
    () =>
      arteRoute(
        views,
        ARTE_NAMES.filter((n) => !skipped.includes(n)),
        from,
        ports
      ),
    [views, skipped, from, ports]
  )
  // Each mob with one spawn spot in its zone gets that spot's /waypoint: the Slayer module's spawn tables,
  // so only while it is on.
  const spawnsOn = useModule('slayer')
  const asks = useMemo(() => {
    const all = views.flatMap((v) => v.steps.flatMap((s) => (s.mob && s.zone ? [{ zone: s.zone, mob: s.mob }] : [])))
    return [...new Map(all.map((a) => [`${a.zone}|${a.mob}`, a])).values()]
  }, [views])
  const waypoints = useInvoke(spawnsOn && asks.length ? 'slayer:waypoints' : null, [asks]).data ?? {}

  const type = (arte: ArteName, n: number, zone: string) => {
    if (!character) return
    const mine = { ...typedAll[character] }
    const steps = { ...mine[arte] }
    if (zone.trim()) steps[n] = zone
    else delete steps[n]
    mine[arte] = steps
    setTypedAll({ ...typedAll, [character]: mine })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Quests</h1>
          <div className="lead">
            The three Arte tasks of Kunark: who to slay, in order, what your log shows done, and one route through them all. <Info label="How it is worked out" text={HOW} />
          </div>
        </div>
        <div className="actions">
          <CharacterPicker character={character} available={chars.available} onPick={chars.setCharacter} />
        </div>
      </div>
      {tabs}
      {!chars.ready ? (
        <Pending error={chars.error} retry={chars.reload} what="your characters" />
      ) : !character ? (
        <div className="card empty">
          No character yet. Choose the game folder on <SettingsLink tab="logs">Settings › Game and logs</SettingsLink>, then play with logging on (/log on).
        </div>
      ) : !q.data ? (
        <Pending error={q.error} retry={q.reload} doing={`Reading ${who(character)}’s log`} />
      ) : (
        <>
          <datalist id="arte-zones">
            {KUNARK_ZONES.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
          <RouteCard
            views={views}
            route={route}
            which={which}
            waypoints={waypoints}
            ports={ports}
            onPorts={setPorts}
            onWhich={(n, on) => setSkipped(on ? skipped.filter((x) => x !== n) : [...skipped, n])}
          />
          <div className="stack mb-16">
            {views.map((v) => (
              <ArteCard key={v.name} v={v} waypoints={waypoints} onType={(n, z) => type(v.name, n, z)} />
            ))}
          </div>
          <div className="muted small">
            Summoner from eqlwiki’s Summoner Arte Quest and ezumin’s video “Everquest Legends Artes quest”; mob names checked against SEQO’s community kills.
          </div>
        </>
      )}
    </>
  )
}

/** A mob's /waypoint to copy, after its name, where its spawn tables give it one spot in the zone. */
function Waypoint({ waypoints, zone, mob }: { waypoints: Record<string, string>; zone?: string; mob?: string }) {
  const at = zone && mob ? waypoints[`${zone}|${mob}`] : undefined
  return at ? (
    <>
      {' '}
      <GameCommand cmd={at} />
    </>
  ) : null
}

function RouteCard({
  views,
  route,
  which,
  waypoints,
  ports,
  onPorts,
  onWhich
}: {
  views: readonly ArteView[]
  route: ReturnType<typeof arteRoute>
  which: readonly ArteName[]
  waypoints: Record<string, string>
  ports: boolean
  onPorts: (on: boolean) => void
  onWhich: (n: ArteName, on: boolean) => void
}) {
  const open = views.filter((v) => v.status !== 'learned')
  const portsTaken = route.stops.filter((s) => s.port).length
  const lines = route.lines - portsTaken
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  return (
    <div className="card stack gap-12 mb-16">
      <h2>
        <span>Route</span>
        <span className="muted small">
          {route.stops.length
            ? `${plural(
                route.stops.reduce((n, s) => n + s.steps.length, 0),
                'kill'
              )}, ${plural(route.stops.length, 'stop')}, ${plural(lines, 'zone line')}${portsTaken ? ` and ${plural(portsTaken, 'port')}` : ''} from ${route.from}`
            : ''}
        </span>
      </h2>
      <div className="row wrap gap-8">
        {ARTE_NAMES.map((n) => {
          const v = views.find((x) => x.name === n)
          const learned = v?.status === 'learned'
          return (
            <ToggleChip key={n} on={!learned && which.includes(n)} title={learned ? `${n}: learned` : `Take ${n} into the route`} onChange={(on) => !learned && onWhich(n, on)}>
              {n}
              {learned ? ' ✓' : ''}
            </ToggleChip>
          )
        })}
        <ToggleChip
          on={ports}
          title={`Take a wizard's or druid's port where it is quicker, as one zone line: ${KUNARK_PORTS.map((p) => `${p.zone} (${p.druid}; ${p.wizard})`).join(', ')}`}
          onChange={onPorts}
        >
          Wizard and druid ports
        </ToggleChip>
      </div>
      {!open.length ? (
        <div className="muted">Every Arte is learned.</div>
      ) : !route.stops.length && !route.blocked.length ? (
        <div className="muted">No Arte ticked.</div>
      ) : (
        <ol className="stack gap-8" style={{ margin: 0, paddingLeft: 22 }}>
          {route.stops.map((s, i) => (
            <li key={i}>
              <b>{s.zone}</b>
              {s.steps.length > 1 && new Set(s.steps.map((x) => x.arte)).size > 1 && (
                <span className="chip ok small" style={{ marginLeft: 8 }}>
                  shared
                </span>
              )}
              <span className="faint small" style={{ marginLeft: 8 }}>
                {s.lines === 0
                  ? 'where you are'
                  : s.port
                    ? `port to ${s.port}${s.lines > 1 ? `, then ${plural(s.lines - 1, 'zone line')}${s.through.length ? ` through ${s.through.join(', ')}` : ''}` : ''}`
                    : `${plural(s.lines, 'zone line')}${s.through.length ? `, through ${s.through.join(', ')}` : ''}`}
              </span>
              <div className="muted small">
                {s.steps.map((x, j) => (
                  <span key={j}>
                    {j > 0 && ' · '}
                    {x.arte} {x.n}: {x.mob ?? 'mob not known'}
                    <Waypoint waypoints={waypoints} zone={s.zone} mob={x.mob} />
                    {x.note ? ` (${x.note})` : ''}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
      {route.blocked.map((b) => (
        <div key={b.arte} className="muted small">
          {b.arte} stops at step {b.n}: its zone is not known yet. Type the zone your task window shows for it below, and the route takes it.
        </div>
      ))}
    </div>
  )
}

function ArteCard({ v, waypoints, onType }: { v: ArteView; waypoints: Record<string, string>; onType: (n: number, zone: string) => void }) {
  return (
    <div className="card epic-class">
      <h2>
        <span>Arte of the {v.name}</span>
        <span className="muted small">{v.classes}</span>
        {v.status === 'learned' ? (
          <Tip className="chip ok" text={v.learned ? 'Your log shows it learned' : ''}>
            Learned
          </Tip>
        ) : (
          <span className="chip">{v.status === 'not started' ? 'not started' : `${v.done} of ${v.total}${v.countKnown ? '' : '?'}`}</span>
        )}
      </h2>
      <div className="muted small mb-8">{v.does}</div>
      <table className="table small">
        <thead>
          <tr>
            <th>#</th>
            <th>Slay</th>
            <th>Zone</th>
            <th>From</th>
            <th>Done</th>
          </tr>
        </thead>
        <tbody>
          {v.steps.map((s) => {
            const next = !s.done && s.n === v.done + 1 && v.status !== 'learned'
            return (
              <tr key={s.n} className={s.done ? 'muted' : ''}>
                <td>{s.n}</td>
                <td>
                  {s.mob ? (
                    <>
                      {s.mob}
                      {!s.done && <Waypoint waypoints={waypoints} zone={s.zone} mob={s.mob} />}
                    </>
                  ) : next ? (
                    <span className="muted">the task window shows it</span>
                  ) : (
                    <span className="muted">not known yet</span>
                  )}
                </td>
                <td>
                  {s.zone && !s.typed ? (
                    <>
                      {s.zone}
                      {s.note && <span className="muted"> · {s.note}</span>}
                    </>
                  ) : !s.done ? (
                    <input
                      className="input small"
                      list="arte-zones"
                      placeholder="zone, from the task window"
                      aria-label={`${v.name} step ${s.n} zone`}
                      defaultValue={s.zone ?? ''}
                      onBlur={(e) => onType(s.n, e.currentTarget.value)}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    />
                  ) : (
                    <span className="muted">not known</span>
                  )}
                </td>
                <td className="muted">{s.mob ? SOURCE[s.source] : s.typed ? 'typed by you' : ''}</td>
                <td>{s.done ? s.at ? <Ago t={s.at} /> : '✓' : next ? 'next' : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
