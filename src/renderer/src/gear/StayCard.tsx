import { useMemo, useState } from 'react'
import { useRemembered } from '../remember'
import { FilterBox } from '../components/ui'
import { num } from '../../../core/format'
import { readSweep, stayRows, withChosen, withCollections } from '../../../core/trioSweep'
import type { PieceSource } from '../../../core/gearOptimizer'
import type { GearModel } from './useGearModel'
import { CHOSEN_KEY, SWEEP_KEY, useCollections } from './TrioSweepCard'

// Gear › What stays (2026-12-12, beside What can go): every item the trio check keeps, with how many
// trio-and-role combinations' best sets wear it, read from the same remembered check.

/** Where a copy is, in a word. */
const PLACE: Record<PieceSource, string> = {
  worn: 'Worn',
  bags: 'Bags',
  bank: 'Bank',
  sharedBank: 'Shared bank',
  storage: 'Storage',
  pet: 'Pet',
  looted: 'Looted',
  collection: 'Collections',
  catalog: 'Catalog'
}

export function StayCard({ m }: { m: GearModel }) {
  const character = m.view.character
  const [saved] = useRemembered<unknown>(`${SWEEP_KEY}.${character}`, null)
  const [chosen] = useRemembered<string[]>(`${CHOSEN_KEY}.${character}`, [])
  const checked = useMemo(() => readSweep(saved), [saved])
  const collections = useCollections()
  const sweep = useMemo(() => (checked ? withCollections(withChosen(checked, chosen), collections) : null), [checked, chosen, collections])
  const [text, setText] = useState('')
  // Where each name's copies are: "Worn", "Storage ×2".
  const places = useMemo(() => {
    const by = new Map<string, Map<string, number>>()
    for (const p of m.pieces) {
      const at = by.get(p.item.name) ?? new Map<string, number>()
      at.set(PLACE[p.from], (at.get(PLACE[p.from]) ?? 0) + 1)
      by.set(p.item.name, at)
    }
    return by
  }, [m.pieces])
  const rows = useMemo(
    () =>
      sweep
        ? stayRows(
            sweep,
            m.pieces.map((p) => p.item.name)
          )
        : [],
    [sweep, m.pieces]
  )
  const words = text.trim().toLowerCase()
  const shown = words ? rows.filter((r) => r.name.toLowerCase().includes(words) || r.why.toLowerCase().includes(words)) : rows
  const total = sweep?.combosTotal ?? 0
  const where = (name: string) => [...(places.get(name) ?? [])].map(([place, n]) => (n > 1 ? `${place} ×${n}` : place)).join(', ')

  if (!sweep) return <div className="card empty">Nothing checked yet: run the check on What can go, and every item it keeps is listed here with how many trios wear it.</div>

  return (
    <div className="card stack gap-8">
      <div className="row">
        <h2 className="m-0">What stays</h2>
        <span className="grow" />
        <FilterBox placeholder="Filter items or reasons…" label="Filter what stays" value={text} onChange={setText} width={240} />
      </div>
      <span className="faint small">
        Every item you own that the trio check on What can go keeps, most-worn first. Combinations are trio and role together ({num(total)} of them: every trio under each role),
        counted once whether the set wore the piece as merged now or at +10. An item kept for another reason (a pet, an epic or quest, a focus, a modifier, a ranged weapon, the
        Collections, or your Keep) shows none.
      </span>
      {!sweep.combos && <span className="notice warn">This check ran before combinations were counted: check again on What can go to count them.</span>}
      <span>
        <b>{num(rows.length)}</b> kept ({new Date(sweep.at).toLocaleString()}).
      </span>
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Where</th>
              <th className="num" title="Trio-and-role combinations whose best set wears it">
                Combinations
              </th>
              <th className="num" title="Trios that wear it under any role">
                Trios
              </th>
              <th>Why it stays</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.name}>
                <td style={{ fontWeight: 600 }}>{r.name}</td>
                <td className="small muted">{where(r.name)}</td>
                <td className="num">
                  {r.combos ? (
                    <span title={total ? `${((100 * r.combos) / total).toFixed(1)}% of ${num(total)}` : undefined}>{num(r.combos)}</span>
                  ) : (
                    <span className="faint">–</span>
                  )}
                </td>
                <td className="num">{r.trios ? num(r.trios) : <span className="faint">–</span>}</td>
                <td className="small muted">{r.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
