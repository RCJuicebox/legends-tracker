import { useState } from 'react'
import { markUnsaved } from '../unsaved'
import { useInvoke } from '../hooks'
import { act } from '../toast'
import { Ago, ErrorText, GameCommand, Pending } from '../components/ui'
import { SkinBuildOutcome, useSkinBuild } from '../components/SkinBuild'
import { BAG_KINDS, MIN_COLUMNS, bagCells, bagGrid, type BagKind, type BagLayoutView, type BagSlot, type SkinBuild } from '../../../core/skinBuild'

// Tradeskills › Bag layout: for a UI skin that draws each bag as a block of cells (src/core/skinBuild.ts),
// how many cells go on a line, bag by bag, saved in the skin's folder and put in game by its rebuild
// (the rebuild buttons themselves are on Settings › Game UI, components/SkinBuild.tsx).

const KIND_TITLES: Record<BagKind, string> = { General: 'Bags', Bank: 'Bank', SharedBank: 'Shared bank' }
const KIND_SHORT: Record<BagKind, string> = { General: 'Bag', Bank: 'Bank', SharedBank: 'Shared' }

/** A bag's cells in their lines: the bag's own slot, its contents beside it, an empty cell under the bag's slot on every later line. */
function BagPreview({ cells, columns }: { cells: number; columns: number }) {
  const { lines, across } = bagGrid(cells, columns)
  const perLine = across - 1
  const contents = cells - 1
  return (
    <div className="bag-preview" style={{ gridTemplateColumns: `repeat(${across}, 7px)` }} aria-hidden>
      {Array.from({ length: lines }, (_, line) => [
        <i key={`b${line}`} className={line === 0 ? 'bag' : 'gap'} />,
        ...Array.from({ length: Math.min(perLine, contents - line * perLine) }, (_, i) => <i key={`${line}.${i}`} />),
      ])}
    </div>
  )
}

/**
 * Bag layout changes not saved yet, by skin and character: kept across a tab switch (the tab's state
 * goes with it), and marked on the sidebar (LT-587).
 */
const draftEdits = new Map<string, Record<string, number | null>>()

export function BagLayout({ build, character }: { build: SkinBuild; character: string }) {
  const layout = useInvoke('skins:layout', [build.skin, character])
  const rebuild = useSkinBuild(character)
  const draftKey = `${build.skin}|${character}`
  /** Changes not saved yet: a number, or null for back to the skin's default. */
  const [edits, setEditsState] = useState<Record<string, number | null>>(() => draftEdits.get(draftKey) ?? {})
  const setEdits = (next: Record<string, number | null>) => {
    if (Object.keys(next).length) draftEdits.set(draftKey, next)
    else draftEdits.delete(draftKey)
    markUnsaved('tradeskills', draftEdits.size > 0)
    setEditsState(next)
  }
  const [saving, setSaving] = useState(false)
  const view = layout.data
  if (!view) return <Pending what="the bag layout" error={layout.error} retry={layout.reload} />

  const saved = (b: BagSlot) => view.columns[b.location] ?? null
  const columnsOf = (b: BagSlot) => {
    const e = edits[b.location]
    return e === undefined ? (saved(b) ?? view.spec.defaults[b.kind]) : (e ?? view.spec.defaults[b.kind])
  }
  const changed = Object.keys(edits).length > 0
  const set = (b: BagSlot, n: number | null) => {
    const next = { ...edits }
    const target = n === null || n === view.spec.defaults[b.kind] ? null : Math.max(MIN_COLUMNS, Math.min(view.spec.maxColumns, n))
    if (target === saved(b)) delete next[b.location]
    else next[b.location] = target
    setEdits(next)
  }

  const saveAndRebuild = async () => {
    setSaving(true)
    const columns: Record<string, number> = { ...view.columns }
    for (const [loc, n] of Object.entries(edits)) {
      if (n === null) delete columns[loc]
      else columns[loc] = n
    }
    // act() says what went wrong itself; a layout that was not saved is not rebuilt.
    const kept = await act('skins:saveLayout', view.skin, columns)
    if (kept) {
      setEdits({})
      layout.reload()
      await rebuild.run(view.skin)
    }
    setSaving(false)
  }

  return (
    <div className="stack gap-12">
      <div className="card stack gap-8">
        <div className="row">
          <span>
            How the <b>{view.skin}</b> skin lays out each bag: its own slot, then its contents, so many to a line. A bag keeps room for at least {view.spec.minSlots} slots.
          </span>
          <span className="spacer" />
          <ExportAge view={view} />
        </div>
        <div className="row">
          <button className="btn primary" disabled={!changed || saving || !!rebuild.busy} onClick={() => void saveAndRebuild()}>
            {saving || rebuild.busy ? 'Rebuilding…' : 'Save and rebuild'}
          </button>
          <button className="btn ghost" disabled={!changed || saving} onClick={() => setEdits({})}>
            Undo changes
          </button>
          <SkinBuildOutcome build={rebuild} character={character} />
        </div>
      </div>
      {BAG_KINDS.filter((k) => view.spec.slots[k] > 0).map((kind) => (
        <div key={kind} className="card">
          <h3 className="mt-0">{KIND_TITLES[kind]}</h3>
          <table className="table bag-layout">
            <thead>
              <tr>
                <th>Slot</th>
                <th>Bag</th>
                <th className="num">Slots</th>
                <th>Per line</th>
                <th>Layout</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {view.bags
                .filter((b) => b.kind === kind)
                .map((b) => {
                  const cols = columnsOf(b)
                  const cells = bagCells(b.slots, view.spec)
                  const { lines, across } = bagGrid(cells, cols)
                  const isDefault = cols === view.spec.defaults[b.kind]
                  return (
                    <tr key={b.location} className={edits[b.location] !== undefined ? 'changed' : undefined}>
                      <td>
                        {KIND_SHORT[b.kind]} {b.location.replace(/^\D+/, '')}
                      </td>
                      <td className={b.name ? undefined : 'muted'}>{b.name || 'empty'}</td>
                      <td className="num">{b.slots || '—'}</td>
                      <td>
                        <span className="row tight">
                          <button className="btn small ghost" aria-label={`Fewer per line in ${b.location}`} disabled={cols <= MIN_COLUMNS} onClick={() => set(b, cols - 1)}>
                            −
                          </button>
                          <input
                            className="bag-cols"
                            type="number"
                            min={MIN_COLUMNS}
                            max={view.spec.maxColumns}
                            value={cols}
                            aria-label={`Cells per line in ${b.location}`}
                            onChange={(e) => set(b, Math.floor(Number(e.target.value)) || MIN_COLUMNS)}
                          />
                          <button
                            className="btn small ghost"
                            aria-label={`More per line in ${b.location}`}
                            disabled={cols >= view.spec.maxColumns}
                            onClick={() => set(b, cols + 1)}
                          >
                            +
                          </button>
                        </span>
                      </td>
                      <td>
                        <span className="row tight">
                          <span className="mono">
                            {lines} × {across}
                          </span>
                          <BagPreview cells={cells} columns={cols} />
                        </span>
                      </td>
                      <td>
                        {!isDefault && (
                          <button className="btn small ghost" onClick={() => set(b, null)} title={`Back to the skin's ${view.spec.defaults[b.kind]} per line`}>
                            Default
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}

function ExportAge({ view }: { view: BagLayoutView }) {
  if (view.error === 'missing')
    return (
      <span className="small muted">
        No inventory export yet: <GameCommand cmd="/outputfile inventory" />
      </span>
    )
  if (view.error) return <ErrorText>{view.error}</ErrorText>
  return (
    <span className="small faint">
      Bags from the inventory export, <Ago t={view.exportedAt} />
    </span>
  )
}
