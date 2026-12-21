import { useState } from 'react'
import { api } from '../../renderer/src/api'
import { showToast } from '../../renderer/src/toast'
import { num } from '../../core/format'
import { SpawnMap } from '../../renderer/src/components/SpawnMap'
import type { PlayerLocation } from '../../shared/tracking'
import { routeLength, routeWaypoints, type Camp } from './camps'

// The player's camps on Play › World Map: listed on a zone's card, marked from their last /loc there,
// and the one chosen drawn under the world on the zone's own map, with its mobs' spawn spots, the camp
// ringed and the way from the zone-in where one was worked out.

const loc3 = (l: readonly number[]) => l.map((v) => Math.round(v)).join(', ')
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** A zone card's camps: each opens its map under the world. */
export function CampRows({ camps, onOpen }: { camps: Camp[]; onOpen: (id: string) => void }) {
  return (
    <>
      {camps.map((c) => (
        <button key={c.id} type="button" className="wm-camp-row" title="Show this camp on the zone’s map, under the world" onClick={() => onOpen(c.id)}>
          <span className="wm-camp-ic" aria-hidden="true">
            ⌂
          </span>
          <span>
            {c.name}
            <span className="wm-at">/loc {loc3(c.loc)}</span>
          </span>
        </button>
      ))}
    </>
  )
}

/** "Mark a camp here": the player's last /loc in this zone, with a name and the mobs that come to it. */
export function CampForm({ zone, you, onSaved }: { zone: string; you: PlayerLocation | null; onSaved: (camps: Camp[], id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [mobs, setMobs] = useState('')
  if (!you) return <div className="faint small">Type /loc in game here to mark a camp at the spot.</div>
  if (!open)
    return (
      <button type="button" className="btn small" onClick={() => setOpen(true)}>
        Mark a camp at my /loc ({loc3([you.y, you.x, you.z])})
      </button>
    )
  const save = async () => {
    try {
      const camps = await api.invoke('worldmap:camp-save', {
        zone,
        name: name.trim() || 'My camp',
        loc: [you.y, you.x, you.z],
        mobs: mobs
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean),
        note: ''
      })
      setOpen(false)
      setName('')
      setMobs('')
      onSaved(camps, camps[camps.length - 1]?.id ?? '')
    } catch (e) {
      showToast(`Could not keep the camp: ${errText(e)}`, { tone: 'bad' })
    }
  }
  return (
    <div className="wm-camp-form">
      <input placeholder="Name (Enslaved miners)" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      <input placeholder="Mobs that come to it, by commas" value={mobs} onChange={(e) => setMobs(e.target.value)} />
      <div className="row tight">
        <button type="button" className="btn small primary" onClick={() => void save()}>
          Keep it
        </button>
        <button type="button" className="btn small ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/** The camp chosen, under the world: what is kept with it, the way there and the zone's map. */
export function CampPanel({ camp, zoneName, onClose, onChanged }: { camp: Camp; zoneName: string; onClose: () => void; onChanged: (camps: Camp[]) => void }) {
  const [steps, setSteps] = useState(false)
  const remove = async () => {
    if (!window.confirm(`Take the camp “${camp.name}” off the map?`)) return
    try {
      onChanged(await api.invoke('worldmap:camp-remove', camp.id))
      onClose()
    } catch (e) {
      showToast(`Could not take the camp off: ${errText(e)}`, { tone: 'bad' })
    }
  }
  const way = camp.route ? routeWaypoints(camp.route.pts) : []
  const mark = async (on: boolean) => {
    try {
      const r = await api.invoke('worldmap:camp-mark', camp.id, on)
      onChanged(r.camps)
      showToast(
        on
          ? `Drew ${camp.name} on ${zoneName}’s map, ${num(r.lines)} lines and labels: pick the LegendsTracker map set in the game’s map window (layer 3 holds your camps).`
          : `Took ${camp.name} off ${zoneName}’s map in the LegendsTracker map set.`
      )
    } catch (e) {
      showToast(`Could not write the game’s map: ${errText(e)}`, { tone: 'bad' })
    }
  }
  return (
    <div className="card wm-camp">
      <div className="row tight">
        <h3>
          {camp.name} <span className="faint small">· {zoneName}</span>
        </h3>
        <span className="spacer" />
        <button
          type="button"
          className="btn small"
          title="The LegendsTracker map set in the game’s map window, layer 3: the camp, and the way there where one was worked out"
          onClick={() => void mark(!camp.onMap)}
        >
          {camp.onMap ? 'Take it off the game’s map' : 'Draw it on the game’s map'}
        </button>
        <button type="button" className="btn small ghost" onClick={() => void remove()}>
          Take it off
        </button>
        <button type="button" className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="small">
        <span className="mono">/waypoint {loc3(camp.loc.slice(0, 2))}</span> · /loc {loc3(camp.loc)}
        {camp.mobs.length > 0 && ` · ${camp.mobs.join(', ')}`}
      </div>
      {camp.note && <div className="small wm-camp-note">{camp.note}</div>}
      {camp.route && (
        <div className="small">
          The way here from {camp.route.from || 'the zone-in'}: about {num(routeLength(camp.route.pts))} units, the dashed line.{' '}
          <button type="button" className="btn small ghost" aria-expanded={steps} onClick={() => setSteps(!steps)}>
            {steps ? 'Hide the turns' : `The ${way.length} turns as /waypoints`}
          </button>
          {steps && (
            <ol className="wm-camp-steps mono">
              {way.map((w, i) => (
                <li key={i}>
                  /waypoint {w.y}, {w.x} <span className="faint">(height {w.z})</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      <SpawnMap zone={zoneName} mobs={camp.mobs} stand={{ at: [Math.round(camp.loc[0]), Math.round(camp.loc[1])], label: camp.name }} route={camp.route?.pts} />
    </div>
  )
}
