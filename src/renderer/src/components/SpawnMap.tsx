import { useMemo, useState } from 'react'
import { useInvoke, useVisibleInterval } from '../hooks'
import { Pending } from './ui'
import { duration } from '../../../core/format'
import { waypoint, type PetCamp, type SlayerMap } from '../../../features/slayer/spawns'
import { useMapView, type View } from './mapView'
import { zoneKey } from '../../../core/zones'
import type { PlayerLocation } from '../../../shared/tracking'

// Shared by the Slayer and Hunter steps and the World Map's camps.
//
// A step's zone as the game's own map files draw it, with a dot at every spot its mobs pop at (TAKP's
// spawn tables, and Legends' own spawns the player found). The game's maps put x to the right and y
// down, as drawn here. The wheel zooms where the pointer is and a drag moves the map; a spot hovered or
// focused says what pops there and its /waypoint under the map (LT-675). A Slayer step's map also rings
// where to stand still with a pet (most Slayer kills are farmed so, AFK): the most spawns within reach.

const PAD = 0.04
/** The map's tallest, in CSS pixels: its width follows from the zone's shape. */
const MAX_H = 420
/** The map's extent: its lines and its spots, a little room around. */
function box(map: SlayerMap): [number, number, number, number] {
  const xs: number[] = map.spots.map((s) => s.x)
  const ys: number[] = map.spots.map((s) => s.y)
  for (let i = 0; i + 3 < map.lines.length; i += 4) {
    xs.push(map.lines[i], map.lines[i + 2])
    ys.push(map.lines[i + 1], map.lines[i + 3])
  }
  if (!xs.length) return [0, 0, 100, 100]
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const pad = Math.max(x1 - x0, y1 - y0, 100) * PAD
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad]
}

/** Where players say to stand, as /waypoint takes it (y, x), and what they say of it. */
interface Stand {
  at: [number, number]
  label: string
}

/** "You, at /loc 661, -301, 4 min ago". */
const youText = (l: PlayerLocation, now: number) => {
  const mins = Math.max(0, Math.round((now - l.at) / 60_000))
  return `you at /loc ${Math.round(l.y)}, ${Math.round(l.x)}, ${mins ? `${mins} min ago` : 'just now'}`
}

/** "AFK pet spot: /waypoint 147, 13 · 28 spawns within 150, about 170 an hour on classic timers". */
const campText = (c: PetCamp, best: boolean) =>
  `${best ? 'AFK pet spot' : 'Next best'}: ${waypoint(c)} · ${c.spots} spawn${c.spots === 1 ? '' : 's'} within ${c.radius}, about ${Math.round(c.perHour)} an hour on classic timers`

/** What pops at a spot, its timer and its /waypoint, as one line. */
const spotText = (s: SlayerMap['spots'][number]) =>
  `${s.mobs.map((m) => `${m.name}${m.chance < 100 ? ` ${m.chance}%` : ''}`).join(' or ')} · ${s.timer ? `${duration(s.timer)} classic` : (s.where ?? 'Legends')} · ${waypoint(s)}`

function SpawnMapView({ map, stand, you, camps = [], route }: { map: SlayerMap; stand?: Stand; you?: PlayerLocation | null; camps?: PetCamp[]; route?: number[] }) {
  const whole = useMemo<View>(() => box(stand ? { ...map, spots: [...map.spots, { x: -stand.at[1], y: -stand.at[0], z: 0, mobs: [], timer: 0 }] } : map), [map, stand])
  // A route's points are map points with their heights: x, y, z flattened.
  const way = useMemo(() => {
    if (!route || route.length < 6) return ''
    let d = ''
    for (let i = 0; i + 2 < route.length; i += 3) d += `${i ? 'L' : 'M'}${route[i]} ${route[i + 1]}`
    return d
  }, [route])
  const { view, svg, zoomed, reset, on } = useMapView(whole)
  const [x, y, w, h] = view
  const [hot, setHot] = useState<number | null>(null)
  const path = useMemo(() => {
    const out: string[] = []
    for (let i = 0; i + 3 < map.lines.length; i += 4) out.push(`M${map.lines[i]} ${map.lines[i + 1]}L${map.lines[i + 2]} ${map.lines[i + 3]}`)
    return out.join('')
  }, [map])
  // Spots and labels keep their size on screen as the map zooms.
  const r = Math.max(w, h) / 140
  const font = Math.max(w, h) / 70
  return (
    <>
      <svg
        ref={svg}
        className={`sl-map${zoomed ? ' zoomed' : ''}`}
        style={{ maxWidth: `${Math.round((MAX_H * whole[2]) / whole[3])}px` }}
        viewBox={`${x} ${y} ${w} ${h}`}
        role="img"
        aria-label={`Map of ${map.zone} with ${map.spots.length} spawn spots: the wheel zooms, a drag moves it`}
        {...on}
      >
        <path d={path} className="sl-map-line" vectorEffect="non-scaling-stroke" />
        {map.labels
          .filter((l) => /^to /i.test(l.text))
          .map((l, i) => (
            <text key={i} x={l.x} y={l.y} fontSize={font} className="sl-map-label">
              {l.text}
            </text>
          ))}
        {way && (
          <g className="sl-map-route">
            <path d={way} vectorEffect="non-scaling-stroke" />
            <circle cx={route![0]} cy={route![1]} r={r * 1.3}>
              <title>The zone-in: the route starts here</title>
            </circle>
          </g>
        )}
        {/* Under the spots, so each still says what pops there. */}
        {camps.map((c, i) => (
          <g key={`camp${i}`} className={`sl-map-camp${i ? ' next' : ''}`}>
            <circle cx={c.x} cy={c.y} r={c.radius} className="sl-map-reach" vectorEffect="non-scaling-stroke">
              <title>{campText(c, !i)}</title>
            </circle>
            <rect x={c.x - r * 1.6} y={c.y - r * 1.6} width={r * 3.2} height={r * 3.2} className="sl-map-camp-mark" vectorEffect="non-scaling-stroke">
              <title>{campText(c, !i)}</title>
            </rect>
          </g>
        ))}
        {map.spots.map((s, i) => (
          <circle
            key={i}
            cx={s.x}
            cy={s.y}
            r={r}
            className={`sl-map-spot${hot === i ? ' hot' : ''}`}
            tabIndex={0}
            aria-label={spotText(s)}
            onPointerEnter={() => setHot(i)}
            onFocus={() => setHot(i)}
          >
            <title>{spotText(s)}</title>
          </circle>
        ))}
        {stand && (
          <circle cx={-stand.at[1]} cy={-stand.at[0]} r={r * 2.2} className="sl-map-stand">
            <title>{stand.label}</title>
          </circle>
        )}
        {/* Where the player last typed /loc in this zone (FEAT-023). */}
        {you && (
          <g className="sl-map-you">
            <circle cx={-you.x} cy={-you.y} r={r * 1.4}>
              <title>{youText(you, Date.now())}</title>
            </circle>
            <text x={-you.x + r * 2} y={-you.y + r * 0.6} fontSize={font}>
              you
            </text>
          </g>
        )}
      </svg>
      <div className="row tight small sl-map-hot" aria-live="polite">
        <span className="mono">{hot !== null && map.spots[hot] ? spotText(map.spots[hot]) : 'Point at a spot for what pops there and its /waypoint'}</span>
        <span className="spacer" />
        {zoomed && (
          <button className="btn small ghost" onClick={reset}>
            Whole zone
          </button>
        )}
      </div>
    </>
  )
}

/** A step's map, asked of main when shown; `pet` rings where to stand with a pet (a Slayer step's, not a Hunter named's); `route` draws a way there (map points, x, y, z flattened). */
export function SpawnMap({ zone, mobs, stand, pet = false, route }: { zone: string; mobs: string[]; stand?: Stand; pet?: boolean; route?: number[] }) {
  const q = useInvoke('slayer:map', [zone, mobs], [zone, mobs.join('|')])
  // Where the player last typed /loc, asked again every half minute while the map shows (FEAT-023).
  const where = useInvoke('game:location')
  useVisibleInterval(where.reload, 30_000)
  const you = where.data && zoneKey(where.data.zone) === zoneKey(zone) ? where.data : null
  if (!q.data) return <Pending error={q.error} retry={q.reload} what="the map" />
  const map = q.data
  if (!map.short) return <div className="faint small">TAKP’s spawn tables do not have {zone}.</div>
  const camps = pet ? map.camps : []
  return (
    <div className="sl-map-wrap">
      <SpawnMapView map={map} stand={stand} you={you} camps={camps} route={route} />
      {camps.length > 0 && (
        <div className="small sl-map-camps">
          {camps.map((c, i) => (
            <div key={i} className={i ? 'faint' : undefined}>
              <span className="mono">{campText(c, !i)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="faint small">
        {map.spots.length
          ? `${map.spots.length} spot${map.spots.length === 1 ? '' : 's'} (${map.spots.some((s) => !s.timer) ? 'TAKP’s classic tables, and Legends’ own as found' : 'classic, from TAKP'})`
          : 'No spot of these mobs in TAKP’s tables'}
        {stand && ` · the ring: where to stand, /waypoint ${stand.at[0]}, ${stand.at[1]}`}
        {you ? ` · ${youText(you, Date.now())}` : ' · type /loc in game to see where you are on it'}
        {!map.lines.length && ' · the game’s map for this zone was not found'}
      </div>
    </div>
  )
}
