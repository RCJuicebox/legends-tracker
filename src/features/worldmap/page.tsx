import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { useInvoke, useVisibleInterval } from '../../renderer/src/hooks'
import { Info, Pending, SettingsLink, ToggleChip } from '../../renderer/src/components/ui'
import { useRemembered } from '../../renderer/src/remember'
import { useLive, useSettled } from '../../renderer/src/state'
import { num } from '../../core/format'
import { zoneKey } from '../../core/zones'
import { npcsIn, pathOf, portsIn, type BlockKind, type Continent, type MapBlock, type MapPort, type PortClass, type Translocator, type WorldMapData } from './core'
import type { Point } from './board'
import type { Camp } from './camps'
import { CampForm, CampPanel, CampRows } from './campsView'
import type { PlayerLocation } from '../../shared/tracking'

// Play › World Map (an optional module, Settings › Modules): the world as blocks and lines, as the
// Project 1999 zone connection maps draw it. A block is a zone; a solid line a zone line; a dashed one
// a translocator's hop, each on a path of its own; a badge on a block a port that lands there. The
// wheel zooms, a drag moves, a click chooses a zone and shows where it leads.

const HOW = (
  <>
    <div>
      <b>Zones</b> are the ones the game’s own zone list has in play, and <b>which zone leads to which</b> is read from the zone-line labels in its map files, so a patch that opens
      a zone or a way shows here. Where each block sits is laid out by hand, roughly as the world lies.
    </div>
    <div>
      <b>Ports</b> and where each lands are read from the game’s spell file: every druid and wizard port, and the two port potions. A dot marks one the character you are playing
      has cast, by their log.
    </div>
    <div>
      <b>Translocators</b> are in no file the game ships: their spots and routes come from eqlwiki’s NPC pages, a log that hailed them and the map labels that sit on them. One
      greyed in the list has not been seen under its own name in Legends yet. Hail one to travel: free to level 20, then a fee.
    </div>
    <div>
      <b>One-way portals</b> out of a dungeon (the Hole, Veeshan’s Peak) are not drawn: they are listed on the zone’s card.
    </div>
    <div>
      <b>Your camps</b> (⌂ on a zone) are the spots you marked from your /loc on a zone’s card: one chosen shows under the world on the zone’s own map, with its mobs’ spawn spots
      and, where one was worked out, the way there from the zone-in.
    </div>
  </>
)

type ShowKey = PortClass | 'tl' | 'pins'
type Show = Record<ShowKey, boolean>
const SHOW_ALL: Show = { druid: true, wizard: true, potion: true, tl: true, pins: true }
const CHIPS: readonly { key: ShowKey; label: string; title: string }[] = [
  { key: 'druid', label: 'Druid', title: 'Druid ports: rings, circles, zephyrs and succors' },
  { key: 'wizard', label: 'Wizard', title: 'Wizard ports: gates, portals, translocates and evacuates' },
  { key: 'potion', label: 'Potions', title: 'Potion of the Frost and Potion of the Swamp' },
  { key: 'tl', label: 'Translocators', title: 'The translocators’ routes, dashed' },
  { key: 'pins', label: 'Cities & dungeons', title: 'The cities, dungeons and planes entered from an outdoor zone' }
]
const CLASSES: readonly PortClass[] = ['druid', 'wizard', 'potion']
const CLASS_NAME: Record<PortClass, string> = { druid: 'Druid', wizard: 'Wizard', potion: 'Potion' }
const KIND: Record<BlockKind, string> = { outdoor: 'Outdoor zone', sea: 'Sea crossing', city: 'City', dungeon: 'Dungeon', plane: 'Plane' }
const CONTINENT: Record<Continent, string> = { antonica: 'Antonica', faydwer: 'Faydwer', odus: 'Odus', kunark: 'Kunark', seas: 'the seas' }
const LANDS: readonly Continent[] = ['antonica', 'faydwer', 'odus', 'kunark']

/** A /loc as the game prints it: north-south first, no thousands marks. */
const loc = (p: Point) => `${p[0]}, ${p[1]}`
const isPin = (b: MapBlock | undefined) => !!b && (b.kind === 'city' || b.kind === 'dungeon' || b.kind === 'plane')
const kindLine = (b: MapBlock) => `${KIND[b.kind]}${b.kind === 'sea' ? '' : `, ${CONTINENT[b.cont]}`}`

function PortIcon({ cls }: { cls: PortClass }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      {cls === 'druid' ? (
        <>
          <circle cx="6" cy="6" r="3.6" />
          <path d="M6 .8v1.4M6 9.8v1.4M.8 6h1.4M9.8 6h1.4" />
        </>
      ) : cls === 'wizard' ? (
        <path d="M6 1 3.2 10.6h5.6ZM4.3 7h3.4" />
      ) : (
        <path d="M4.6 1.2h2.8M5 1.4v3L2.6 9.2a1 1 0 0 0 .9 1.6h5a1 1 0 0 0 .9-1.6L7 4.4v-3M3.8 7.6h4.4" />
      )}
    </svg>
  )
}

/** The view the board opens at when the whole world would be too small to read. */
const START_ZOOM = 0.85
/** The whole world is the opening view only if it fits at this scale or better. */
const READABLE = 0.62
const MAX_ZOOM = 2.4

export function WorldMap() {
  const character = useSettled((s) => s.characterKey)
  const q = useInvoke('worldmap:map', character ? [character] : [])
  const zone = useLive((l) => l.status.zone)
  const map = q.data
  const camps = useInvoke('worldmap:camps')
  // Where the player last typed /loc, for marking a camp there.
  const where = useInvoke('game:location')
  useVisibleInterval(where.reload, 15_000)
  const here = useMemo(() => (map && zone ? (map.blocks.find((b) => zoneKey(b.full) === zoneKey(zone))?.id ?? null) : null), [map, zone])
  return (
    <>
      <div className="page-head">
        <div>
          <h1>World Map</h1>
          <div className="lead">
            {map ? `${num(map.blocks.length)} zones in play, ` : 'The zones in play, '}the zone lines between them, the translocators’ routes and where every port lands.{' '}
            <Info label="Where this comes from" text={HOW} />
          </div>
        </div>
      </div>
      {!map ? (
        <Pending error={q.error} retry={q.reload} doing="Reading the game’s maps" />
      ) : !map.blocks.length ? (
        <div className="card empty">
          The game’s zone list has no zone in play. Check the game folder on <SettingsLink tab="logs">Settings › Game and logs</SettingsLink>.
        </div>
      ) : (
        <Atlas map={map} here={here} camps={camps.data ?? []} setCamps={camps.setData} you={where.data} />
      )}
    </>
  )
}

interface Tip {
  x: number
  y: number
  /** What is under the pointer, as one word: the same thing draws the same card. */
  key: string
}

function Atlas({ map, here, camps, setCamps, you }: { map: WorldMapData; here: string | null; camps: Camp[]; setCamps: (c: Camp[]) => void; you: PlayerLocation | null }) {
  const [campSel, setCampSel] = useState<string | null>(null)
  const campZones = useMemo(() => new Set(camps.map((c) => c.zone)), [camps])
  const shownCamp = camps.find((c) => c.id === campSel) ?? null
  const [showKept, setShow] = useRemembered<Partial<Show>>('worldmap.show', SHOW_ALL)
  const show = useMemo<Show>(() => ({ ...SHOW_ALL, ...showKept }), [showKept])
  // The lists beside the map: open on a wide window until the player says otherwise.
  const [listsKept, setLists] = useRemembered<boolean | null>('worldmap.lists', null)
  const lists = listsKept ?? window.innerWidth >= 1500
  const [sel, setSel] = useState<string | null>(null)
  const [hot, setHot] = useState<number | null>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  const byId = useMemo(() => new Map(map.blocks.map((b) => [b.id, b])), [map])
  const nameOf = useCallback((id: string) => byId.get(id)?.full ?? id, [byId])

  const stage = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  // The view is moved without drawing the page again: a drag or a turn of the wheel only sets the board's transform.
  const view = useRef({ k: 0.5, tx: 0, ty: 0, fit: 0.5 })
  const anim = useRef(0)
  const apply = useCallback(() => {
    const el = world.current
    if (!el) return
    const v = view.current
    el.style.transform = `translate(${v.tx}px,${v.ty}px) scale(${v.k})`
    // Lines keep a width that can be seen when the world is small.
    el.style.setProperty('--wm-lw', Math.max(1, 0.8 / v.k).toFixed(3))
  }, [])
  const box = () => stage.current?.getBoundingClientRect() ?? { width: 0, height: 0, left: 0, top: 0 }
  const fit = useCallback(() => {
    const r = box()
    const v = view.current
    v.fit = Math.max(0.05, Math.min(r.width / map.w, r.height / map.h, 1.2))
    v.k = v.fit
    v.tx = (r.width - map.w * v.k) / 2
    v.ty = (r.height - map.h * v.k) / 2
    apply()
  }, [map, apply])
  const zoomAt = useCallback(
    (cx: number, cy: number, by: number) => {
      const v = view.current
      const k = Math.max(v.fit * 0.9, Math.min(MAX_ZOOM, v.k * by))
      v.tx = cx - (cx - v.tx) * (k / v.k)
      v.ty = cy - (cy - v.ty) * (k / v.k)
      v.k = k
      apply()
    },
    [apply]
  )
  const flyTo = useCallback(
    (x: number, y: number, least: number) => {
      const r = box()
      const v = view.current
      const to = { k: Math.max(v.k, least), tx: 0, ty: 0 }
      to.tx = r.width / 2 - x * to.k
      to.ty = r.height / 2 - y * to.k
      const from = { k: v.k, tx: v.tx, ty: v.ty }
      const t0 = performance.now()
      cancelAnimationFrame(anim.current)
      const step = (now: number) => {
        const t = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, (now - t0) / 360)
        const e = 1 - (1 - t) ** 3
        v.k = from.k + (to.k - from.k) * e
        v.tx = from.tx + (to.tx - from.tx) * e
        v.ty = from.ty + (to.ty - from.ty) * e
        apply()
        if (t < 1) anim.current = requestAnimationFrame(step)
      }
      anim.current = requestAnimationFrame(step)
    },
    [apply]
  )
  useEffect(() => () => cancelAnimationFrame(anim.current), [])

  // The opening view: the whole world if its names can be read at that size, else where the player is.
  const hereRef = useRef(here)
  hereRef.current = here
  useLayoutEffect(() => {
    fit()
    const v = view.current
    if (v.fit >= READABLE) return
    const r = box()
    const b = byId.get(hereRef.current ?? '') ?? map.blocks[0]
    v.k = START_ZOOM
    const w = map.w * v.k
    const h = map.h * v.k
    // The world's edge is kept out of the middle of the stage: centred where it fits, flush where it does not.
    v.tx = w <= r.width ? (r.width - w) / 2 : Math.min(0, Math.max(r.width - w, r.width / 2 - (b.x + b.w / 2) * v.k))
    v.ty = h <= r.height ? (r.height - h) / 2 : Math.min(0, Math.max(r.height - h, r.height / 2 - (b.y + b.h / 2) * v.k))
    apply()
  }, [map, byId, fit, apply])

  // The stage changes size (the window, the lists): the limits follow it, the view stays where it is.
  useEffect(() => {
    const el = stage.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const seen = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      const v = view.current
      v.fit = Math.max(0.05, Math.min(r.width / map.w, r.height / map.h, 1.2))
      if (v.k < v.fit * 0.9) fit()
    })
    seen.observe(el)
    return () => seen.disconnect()
  }, [map, fit])

  // The wheel zooms about the pointer. Listened to by hand: React's wheel listener cannot stop the page scrolling.
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest?.('.wm-float')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0016))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const goZone = useCallback(
    (id: string) => {
      const b = byId.get(id)
      if (!b) return
      setSel(id)
      flyTo(b.x + b.w / 2, b.y + b.h / 2, 1)
    },
    [byId, flyTo]
  )

  // A drag moves the board; a press let go where it began is a click on what is under it.
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null)
  const inChrome = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('.wm-zoom, .wm-float, .wm-key')
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || inChrome(e.target)) return
    cancelAnimationFrame(anim.current)
    drag.current = { x: e.clientX, y: e.clientY, tx: view.current.tx, ty: view.current.ty, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.abs(dx) + Math.abs(dy) > 4) {
      d.moved = true
      e.currentTarget.classList.add('drag')
      setTip(null)
    }
    if (d.moved) {
      view.current.tx = d.tx + dx
      view.current.ty = d.ty + dy
      apply()
    }
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.classList.remove('drag')
    const d = drag.current
    drag.current = null
    if (!d || d.moved) return
    const hit = document.elementFromPoint(e.clientX, e.clientY)
    if (!hit || inChrome(hit)) return
    const blk = hit.closest<HTMLElement>('.wm-blk')
    const tag = hit.closest<HTMLElement>('.wm-tag')
    const line = hit.classList.contains('wm-hit') ? map.lines[Number((hit as HTMLElement).dataset['l'])] : null
    if (blk) setSel(blk.dataset['z'] ?? null)
    else if (tag) goZone(map.tags[Number(tag.dataset['tag'])].to)
    else if (line) setSel(sel === line.a ? line.b : line.a)
    else setSel(null)
  }
  const onMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (drag.current?.moved) return
    const t = e.target as HTMLElement
    if (inChrome(t)) {
      setTip(null)
      setHot(null)
      return
    }
    const blk = t.closest<HTMLElement>('.wm-blk')
    const badge = t.closest<HTMLElement>('.wm-bg')
    const tag = t.closest<HTMLElement>('.wm-tag')
    const line = t.classList?.contains('wm-hit') ? Number(t.dataset['l']) : null
    setHot(line)
    const key =
      badge && blk ? `badge:${blk.dataset['z']}:${badge.dataset['cls']}` : blk ? `blk:${blk.dataset['z']}` : tag ? `tag:${tag.dataset['tag']}` : line !== null ? `line:${line}` : ''
    setTip(key ? { x: e.clientX, y: e.clientY, key } : null)
  }
  const onMouseLeave = () => {
    setTip(null)
    setHot(null)
  }

  const mid = (): [number, number] => {
    const r = box()
    return [r.width / 2, r.height / 2]
  }
  const hopCard = (a: string, b: string, unsure: boolean, more?: ReactNode) => {
    const rows = [...npcsIn(map, a).filter((n) => n.to.some((t) => t.id === b)), ...npcsIn(map, b).filter((n) => n.to.some((t) => t.id === a))]
    return (
      <>
        <h4 className="wm-hop">
          {nameOf(a)} ↔ {nameOf(b)}
        </h4>
        <table>
          <tbody>
            {rows.map((n) => (
              <tr key={n.id}>
                <td>{n.name}</td>
                <td className="n">
                  {n.zoneName} /loc {loc(n.loc)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {unsure && <div className="wm-at">Not on Legends’ own map labels: from the old boat dock label and Live’s route.</div>}
        {more}
      </>
    )
  }
  const tipCard = (key: string): ReactNode => {
    const [what, a, b] = key.split(':')
    if (what === 'badge') return <BlockCard title={nameOf(a)} ports={portsIn(map, a, b as PortClass)} npcs={[]} />
    if (what === 'blk') {
      const blk = byId.get(a)
      if (!blk) return null
      return <BlockCard title={blk.full} meta={kindLine(blk)} ports={portsIn(map, a).filter((p) => show[p.cls])} npcs={show.tl ? npcsIn(map, a) : []} />
    }
    if (what === 'tag') {
      const g = map.tags[Number(a)]
      return g ? hopCard(g.zone, g.to, false, <div className="wm-at">Too far to draw as a line: click to go to {nameOf(g.to)}.</div>) : null
    }
    const l = map.lines[Number(a)]
    return l ? hopCard(l.a, l.b, l.unsure) : null
  }

  const classes = ['wm', lists ? '' : 'no-side'].filter(Boolean).join(' ')
  return (
    <>
      <div className="row tight mb-8">
        {CHIPS.map((c) => (
          <ToggleChip key={c.key} on={show[c.key]} title={c.title} className={`wm-c-${c.key}`} onChange={(on) => setShow({ ...show, [c.key]: on })}>
            {c.label}
          </ToggleChip>
        ))}
        {(map.unplaced.length > 0 || map.problems.length > 0) && (
          <span className="faint small">
            {map.unplaced.length > 0 && `In play but not on the map yet: ${map.unplaced.join(', ')}. `}
            {map.problems.length > 0 && `${num(map.problems.length)} line${map.problems.length === 1 ? '' : 's'} could not be drawn cleanly.`}
          </span>
        )}
      </div>
      <div className={classes}>
        <div
          className="wm-stage"
          ref={stage}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onMouseMove={onMouseMove}
          onMouseLeave={onMouseLeave}
        >
          <Board map={map} world={world} here={here} sel={sel} hot={hot} show={show} camps={campZones} onPick={setSel} />
          {sel && byId.has(sel) && (
            <ZoneCard
              map={map}
              block={byId.get(sel)!}
              onGo={goZone}
              onClose={() => setSel(null)}
              camps={camps.filter((c) => c.zone === sel)}
              you={you && zoneKey(you.zone) === zoneKey(byId.get(sel)!.full) ? you : null}
              onOpenCamp={setCampSel}
              onCampsSaved={(c, id) => {
                setCamps(c)
                setCampSel(id)
              }}
            />
          )}
          <div className="wm-zoom">
            <button className="btn" title="Zoom in" aria-label="Zoom in" onClick={() => zoomAt(...mid(), 1.4)}>
              +
            </button>
            <button className="btn" title="Zoom out" aria-label="Zoom out" onClick={() => zoomAt(...mid(), 1 / 1.4)}>
              −
            </button>
            <button className="btn" title="Show the whole world" onClick={fit}>
              Fit
            </button>
            <button
              className="btn"
              title={here ? `Go to ${nameOf(here)}, where you are` : 'The zone you are in is not known yet: it is read from your log'}
              disabled={!here}
              onClick={() => here && goZone(here)}
            >
              You
            </button>
            <button className="btn" title="Show or hide the lists of translocators and ports" aria-pressed={lists} onClick={() => setLists(!lists)}>
              Lists
            </button>
          </div>
          <div className="wm-key">
            <span>
              <i className="bx" />
              Outdoor zone
            </span>
            <span>
              <i className="bx dim" />
              City or dungeon
            </span>
            <span>
              <i className="bx sea" />
              Sea
            </span>
            <span>
              <i className="ln" />
              Zone line
            </span>
            <span>
              <i className="ln d" />
              Translocator
            </span>
            {CLASSES.map((c) => (
              <span key={c}>
                <i className={`dot ${c}`} />
                {CLASS_NAME[c]}
              </span>
            ))}
          </div>
        </div>
        {lists && <Lists map={map} show={show} onGo={goZone} />}
      </div>
      {shownCamp && <CampPanel key={shownCamp.id} camp={shownCamp} zoneName={nameOf(shownCamp.zone)} onClose={() => setCampSel(null)} onChanged={setCamps} />}
      {tip && <TipBox at={tip}>{tipCard(tip.key)}</TipBox>}
    </>
  )
}

/** The board itself: lines under blocks. Drawn again only when what it shows changes, never for a move of the view. */
const Board = memo(function Board({
  map,
  world,
  here,
  sel,
  hot,
  show,
  camps,
  onPick
}: {
  map: WorldMapData
  world: RefObject<HTMLDivElement | null>
  here: string | null
  sel: string | null
  hot: number | null
  show: Show
  /** The zones the player has a camp in. */
  camps: ReadonlySet<string>
  onPick: (id: string) => void
}) {
  const byId = useMemo(() => new Map(map.blocks.map((b) => [b.id, b])), [map])
  const paths = useMemo(() => map.lines.map((l) => pathOf(l.pts)), [map])
  const badges = useMemo(() => new Map(map.blocks.map((b) => [b.id, CLASSES.filter((c) => map.ports.some((p) => p.zone === b.id && p.cls === c))])), [map])
  const targets = useMemo(() => new Set(sel ? map.oneWay.filter((o) => o.a === sel).map((o) => o.b) : []), [map, sel])
  const off = (['druid', 'wizard', 'potion', 'tl', 'pins'] as const).filter((k) => !show[k]).map((k) => `no-${k}`)
  return (
    <div className={['wm-world', ...off].join(' ')} ref={world}>
      <svg className="wm-lines" width={map.w} height={map.h} viewBox={`0 0 ${map.w} ${map.h}`} aria-hidden="true">
        {map.lines.map((l, i) => {
          const on = sel !== null && (l.a === sel || l.b === sel)
          if (l.kind === 'walk') return <path key={i} className={`wm-walk${isPin(byId.get(l.a)) || isPin(byId.get(l.b)) ? ' pin' : ''}${on ? ' on' : ''}`} d={paths[i]} />
          return (
            <g key={i}>
              <path className={`wm-tl${l.unsure ? ' unsure' : ''}${on ? ' on' : ''}${hot === i ? ' hot' : ''}`} d={paths[i]} />
              <path className="wm-hit" data-l={i} d={paths[i]} />
            </g>
          )
        })}
        {map.tags.map((t, i) => (
          <path key={`t${i}`} className={`wm-tl${sel === t.zone ? ' on' : ''}`} d={pathOf(t.pts)} />
        ))}
      </svg>
      {map.names.map((n) => (
        <div key={n.name} className="wm-cn" style={{ left: n.x, top: n.y }}>
          {n.name}
        </div>
      ))}
      {map.blocks.map((b) => (
        <button
          key={b.id}
          type="button"
          className={`wm-blk ${b.kind}${b.id === here ? ' here' : ''}${b.id === sel ? ' sel' : ''}${targets.has(b.id) ? ' target' : ''}`}
          style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
          data-z={b.id}
          aria-label={`${b.full}, ${kindLine(b)}`}
          aria-pressed={b.id === sel}
          // The pointer's click is the stage's (a drag must not choose a zone); this is the keyboard's.
          onClick={(e) => {
            if (e.detail === 0) onPick(b.id)
          }}
        >
          <span>{b.name}</span>
          {camps.has(b.id) && (
            <span className="wm-cp" title="You have a camp here: choose the zone to see it">
              ⌂
            </span>
          )}
          {(badges.get(b.id)?.length ?? 0) > 0 && (
            <span className="wm-bd">
              {badges.get(b.id)!.map((c) => (
                <span key={c} className={`wm-bg ${c}`} data-cls={c}>
                  <PortIcon cls={c} />
                </span>
              ))}
            </span>
          )}
        </button>
      ))}
      {map.tags.map((t, i) => (
        <div key={t.zone} className="wm-tag" style={{ left: t.x + 6, top: t.y + 5, width: t.w - 12, height: t.h - 10 }} data-tag={i}>
          to {t.toName}
        </div>
      ))}
    </div>
  )
})

/** The hover card, kept inside the window. */
function TipBox({ at, children }: { at: Tip; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.left = `${Math.max(4, Math.min(window.innerWidth - el.offsetWidth - 8, at.x + 14))}px`
    el.style.top = `${Math.max(4, Math.min(window.innerHeight - el.offsetHeight - 8, at.y + 16))}px`
  })
  if (!children) return null
  return (
    <div className="wm-tip" ref={ref} role="tooltip">
      {children}
    </div>
  )
}

function PortRows({ ports }: { ports: MapPort[] }) {
  return (
    <>
      {ports.map((p) => (
        <div key={`${p.cls}${loc(p.loc)}`}>
          <h5 className={p.cls}>
            {CLASS_NAME[p.cls]} · lands at /loc {loc(p.loc)}
          </h5>
          <table>
            <tbody>
              {p.spells.map((s) => (
                <tr key={s.spell}>
                  <td>{s.name}</td>
                  <td className="n">{s.level ? `L${s.level}` : 'item'}</td>
                  <td className="n">{s.who}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  )
}

function NpcRows({ npcs }: { npcs: Translocator[] }) {
  return (
    <>
      {npcs.map((n) => (
        <div key={n.id}>
          <h5 className="tl">
            {n.name}
            {n.seen ? '' : ' (name not seen yet)'} · /loc {loc(n.loc)}
          </h5>
          <table>
            <tbody>
              {n.to.map((t) => (
                <tr key={t.id}>
                  <td>
                    → {t.name}
                    {t.unsure ? ' (unconfirmed)' : ''}
                  </td>
                  <td className="n">{t.land ? `lands /loc ${loc(t.land)}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  )
}

/** A zone's hover card: its ports and translocators. */
function BlockCard({ title, meta, ports, npcs }: { title: string; meta?: string; ports: MapPort[]; npcs: Translocator[] }) {
  return (
    <>
      <h4>{title}</h4>
      {meta && <span className="faint">{meta}</span>}
      <PortRows ports={ports} />
      <NpcRows npcs={npcs} />
    </>
  )
}

function Spells({ port, full }: { port: MapPort; full: boolean }) {
  return (
    <>
      {port.spells.map((s) => (
        <span key={s.spell} className={`wm-sp${s.cast ? ' cast' : ''}`} title={`${s.spell}${s.cast ? ': cast by the character you are playing' : ''}`}>
          {full ? s.name : s.short}
          {s.level > 0 && <span className="lv"> {s.level}</span>}
        </span>
      ))}
    </>
  )
}

function ZoneLinks({ zones, onGo }: { zones: { id: string; name: string }[]; onGo: (id: string) => void }) {
  return (
    <div className="wm-links">
      {zones.map((z) => (
        <button key={z.id} type="button" className="wm-link" onClick={() => onGo(z.id)}>
          {z.name}
        </button>
      ))}
    </div>
  )
}

/** The chosen zone, over the map's corner: where it leads, who stands there, what lands there. */
function ZoneCard({
  map,
  block,
  onGo,
  onClose,
  camps,
  you,
  onOpenCamp,
  onCampsSaved
}: {
  map: WorldMapData
  block: MapBlock
  onGo: (id: string) => void
  onClose: () => void
  camps: Camp[]
  you: PlayerLocation | null
  onOpenCamp: (id: string) => void
  onCampsSaved: (camps: Camp[], id: string) => void
}) {
  const exits = map.exits[block.id] ?? []
  const out = map.oneWay.filter((o) => o.a === block.id).map((o) => ({ id: o.b, name: o.name }))
  const npcs = npcsIn(map, block.id)
  const ports = portsIn(map, block.id)
  return (
    <div className="card wm-float">
      <button type="button" className="wm-x" title="Close" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <h3>{block.full}</h3>
      <div className="wm-meta">{kindLine(block)}</div>
      {exits.length > 0 && (
        <>
          <div className="wm-lbl">Leads to</div>
          <ZoneLinks zones={exits} onGo={onGo} />
        </>
      )}
      {out.length > 0 && (
        <>
          <div className="wm-lbl">One-way portals out</div>
          <ZoneLinks zones={out} onGo={onGo} />
        </>
      )}
      {npcs.length > 0 && (
        <>
          <div className="wm-lbl">Translocators here</div>
          {npcs.map((n) => (
            <div key={n.id} className="wm-npc" title={[`Its spot is from ${n.by}.`, n.note].filter(Boolean).join(' ')}>
              {n.name}
              {n.seen ? '' : ' (name not seen yet)'} → <ZoneLinks zones={n.to} onGo={onGo} />
              <span className="wm-at">stands at /loc {loc(n.loc)}</span>
            </div>
          ))}
        </>
      )}
      {(camps.length > 0 || you) && (
        <>
          <div className="wm-lbl">Your camps</div>
          <CampRows camps={camps} onOpen={onOpenCamp} />
          <CampForm zone={block.id} you={you} onSaved={onCampsSaved} />
        </>
      )}
      <div className="wm-lbl">Ports that land here</div>
      {ports.length ? (
        ports.map((p) => (
          <div key={`${p.cls}${loc(p.loc)}`} className={`wm-row ${p.cls}`}>
            <span className="ic">
              <PortIcon cls={p.cls} />
            </span>
            <span>
              <Spells port={p} full />
              <span className="wm-at">lands at /loc {loc(p.loc)}</span>
            </span>
          </div>
        ))
      ) : (
        <div className="faint small">None.</div>
      )}
    </div>
  )
}

/** Beside the map: the translocators, then every port by the zone it lands in. */
function Lists({ map, show, onGo }: { map: WorldMapData; show: Show; onGo: (id: string) => void }) {
  const lands = LANDS.map((c) => {
    const ports = map.ports.filter((p) => p.cont === c && show[p.cls])
    return { c, ports, zones: [...new Set(ports.map((p) => p.zone))] }
  }).filter((l) => l.ports.length)
  return (
    <aside className="wm-side">
      {show.tl && (
        <div className="card">
          <h3>Translocators</h3>
          <div className="wm-meta">Dashed on the map. Hail one to travel: free to level 20, then a fee. Greyed: not seen in Legends yet.</div>
          {map.npcs.map((n) => (
            <button key={n.id} type="button" className={`wm-trow${n.seen ? '' : ' unseen'}`} onClick={() => onGo(n.zone)}>
              <span>
                {n.short ? `${n.short}, ` : ''}
                {n.zoneName}
              </span>
              <i>→</i>
              <span>{n.to.map((t) => t.name).join(', ')}</span>
            </button>
          ))}
        </div>
      )}
      {lands.length ? (
        lands.map(({ c, ports, zones }) => (
          <div key={c}>
            <div className="wm-cont">
              <span>{CONTINENT[c]}</span>
              <span>
                {num(zones.length)} destination{zones.length === 1 ? '' : 's'}
              </span>
            </div>
            {zones.map((z) => {
              const here = ports.filter((p) => p.zone === z)
              return (
                <div key={z} className="wm-dest">
                  <button type="button" className="wm-zn" onClick={() => onGo(z)}>
                    {here[0].zoneName}
                  </button>
                  {here.map((p) => (
                    <button key={`${p.cls}${loc(p.loc)}`} type="button" className={`wm-row ${p.cls}`} onClick={() => onGo(z)}>
                      <span className="ic">
                        <PortIcon cls={p.cls} />
                      </span>
                      <span>
                        <Spells port={p} full={false} />
                      </span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        ))
      ) : (
        <div className="faint small">Every kind of port is switched off.</div>
      )}
    </aside>
  )
}
