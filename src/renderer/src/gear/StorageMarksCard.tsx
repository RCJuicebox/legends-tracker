import { useState } from 'react'
import { act } from '../toast'
import { useInvoke } from '../hooks'
import { storageMarksOf } from '../../../core/storageMarks'
import type { Plan } from '../../../core/gearOptimizer'
import type { Inventory } from '../../../core/inventory'
import { SkinBuildOutcome, useSkinBuild } from '../components/SkinBuild'

// Gear › Optimize: the best set's picks from Storage, sent to a skin that draws them beside the Storage
// window's Equipment and Exaltations lists (src/core/storageMarks.ts). Only skins whose legends-tracker.json
// says storageMarks get the card.

export function StorageMarksCard({ plan, character, inventory, all }: { plan: Plan; character: string; inventory: Inventory | null; all: boolean }) {
  const builds = useInvoke('skins:builds')
  const rebuild = useSkinBuild(character)
  const [saving, setSaving] = useState(false)
  const skins = (builds.data ?? []).filter((b) => b.storageMarks)
  if (!skins.length) return null
  const keyRing = inventory?.keyRing ?? []
  // The name alone, not the server: the skin's text is plain ASCII.
  const marks = storageMarksOf(plan, character.split('_')[0], {
    equipment: keyRing.filter((k) => k.kind === 'Equipment').length,
    exaltations: keyRing.filter((k) => k.kind === 'Augmentation').length
  })
  const send = async (skin: string) => {
    setSaving(true)
    // act() says what went wrong itself; marks that were not written are not rebuilt.
    if (await act('skins:saveStorageMarks', skin, marks)) await rebuild.run(skin)
    setSaving(false)
  }
  return (
    <div className="card stack gap-8">
      <h2 style={{ margin: 0 }}>Best in slot in the Storage window</h2>
      <span className="faint small">
        This set takes {marks.equipment.length} of your {marks.totals.equipment} pieces in Storage › Equipment and {marks.exaltations.length} of your {marks.totals.exaltations}{' '}
        exaltations. Your skin lists them, with the slot each goes in, in a panel beside each of those two tabs&apos; lists; whatever the panel leaves out the set does not use. The
        panel shows the set as it was when you pressed the button: after a new inventory export or a change here, press it again and type the /loadskin line.
      </span>
      {all && <span className="notice warn">All gear is on: the set includes pieces you do not own yet. Switch to Gear you own for marks that mean best of what you have.</span>}
      <div className="row">
        {skins.map((b) => (
          <button key={b.skin} className="btn primary" disabled={saving || !!rebuild.busy || all} onClick={() => void send(b.skin)}>
            {saving && rebuild.busy === b.skin ? 'Rebuilding…' : `Mark in ${b.skin}`}
          </button>
        ))}
      </div>
      <SkinBuildOutcome build={rebuild} character={character} />
    </div>
  )
}
