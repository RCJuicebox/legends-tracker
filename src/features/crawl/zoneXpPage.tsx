import { useInvoke, useVisibleInterval } from '../../renderer/src/hooks'
import { useCharacterChoice } from '../../renderer/src/character'
import { CharacterPicker } from '../../renderer/src/components/CharacterPicker'
import { Info, Pending, Segmented, ToggleChip } from '../../renderer/src/components/ui'
import { useRemembered } from '../../renderer/src/remember'
import { who } from '../../core/format'
import { ZONE_XP_ANCHORS, label, type ZoneXpAnchor, type ZoneXpData, type ZoneXpRow } from './zoneXp'

// Crawls › Zone XP: each zone's experience modifier, worked out from the log's /con'd kills (zoneXp.ts).

const HOW = (
  <>
    <div>
      <b>How:</b> a kill’s share of a level depends on your level, the mob’s level, your reincarnations, the difficulty and the zone. So two kills of the same mob level at the same
      level of yours, in two zones, differ only by the zones (difficulty is taken out: +10% a step). Every such pair measures one zone against the other. Only kills you /con’d in
      the minute before count (the con gives the mob’s level), and only your own: a party’s share is split.
    </div>
    <div>
      <b>The scale:</b> the log can only ever give ratios between zones; something has to be taken as 1.00. By default that is the Classic zones that were 1.00 in classic EverQuest
      (PQDI’s table), since the 10 December patch changed Kunark zones only. “Every open zone” also takes Kunark’s open zones as 1.00: your assumption that the open world has no
      modifier. A zone whose dungeons come out at about 1.20 on the Classic scale backs both up.
    </div>
    <div>
      <b>Before the patch:</b> kills in Kunark zones (and zones Legends added) before 10 December are a zone of their own, so you can see what changed. Classic zones count on both
      sides and tie the two together.
    </div>
    <div>
      <b>Your trio:</b> the game prints nothing when you switch trio, and each trio has its own level and reincarnation penalty, so kills only compare within one trio at one level,
      and the trio is the one your last /who showed. When the next /who shows another trio (or another level than the levels gained since), the kills between are left out: the
      switch came somewhere in there. /who after every switch.
    </div>
    <div>
      <b>Instances</b> (Solo, Group, crawl instances) are their own rows: whether they pay as the open zone does is one of the things this shows.
    </div>
  </>
)

const KIND_HINT: Record<ZoneXpRow['kind'], string> = { open: 'Open world', solo: 'Solo instance', group: 'Group instance', instance: 'Instance' }

const pctSpread = (s: number | null) => (s === null ? '' : `±${s < 0.1 ? (s * 100).toFixed(1) : Math.round(s * 100)}%`)

function Value({ r }: { r: ZoneXpRow }) {
  if (r.zem !== null) return <span className="mono">{r.zem.toFixed(2)}</span>
  if (r.rel)
    return (
      <span className="mono faint" title={`Not tied to the 1.00 zones yet: ×${r.rel.x.toFixed(2)} of ${r.rel.to}`}>
        ×{r.rel.x.toFixed(2)} of {r.rel.to}
      </span>
    )
  if (r.used)
    return (
      <span className="faint" title="Not tied to the 1.00 zones yet: the zones measured against it show as ×N of it">
        the others in its group are set against it
      </span>
    )
  return <span className="faint">–</span>
}

function Needs({ r, d }: { r: ZoneXpRow; d: ZoneXpData }) {
  if (r.zem !== null || r.anchor || !r.latest) return null
  const mobs = r.latest.mobs.join(', ')
  const now = r.latest.level === d.level && r.latest.trio === d.trio
  return (
    <span className="faint small" title="Kill mobs of these levels, /con’d, in a zone already on the 1.00 scale, playing as this">
      {now ? 'Now' : `${r.latest.trio} at ${r.latest.level}`}: mob level{r.latest.mobs.length > 1 ? 's' : ''} {mobs}
    </span>
  )
}

function ZoneTable({ d, showBefore }: { d: ZoneXpData; showBefore: boolean }) {
  const rows = d.rows.filter((r) => showBefore || !r.before)
  if (!rows.length) return <div className="card empty">No /con’d kills of yours yet{showBefore ? '' : ' since the patch'}: /con a mob, then kill it.</div>
  return (
    <div className="table-scroll">
      <table className="table small">
        <thead>
          <tr>
            <th>Zone</th>
            <th title="Worked out from your kills, on the scale of the zones taken as 1.00">Modifier</th>
            <th title="About two standard errors">±</th>
            <th title="Kills that share your level and the mob’s level with another zone’s kills, of all your /con’d kills there">Kills used</th>
            <th title="Classic EverQuest’s modifier (PQDI): what it was before Legends">Classic</th>
            <th>To tie it in</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.before ? 'faint' : ''}>
              <td title={KIND_HINT[r.kind]}>
                {label(r)}
                {r.anchor && (
                  <span className="chip" title="Taken as 1.00">
                    1.00 by choice
                  </span>
                )}
              </td>
              <td>
                <Value r={r} />
              </td>
              <td className="mono faint">{r.used ? pctSpread(r.spread) : ''}</td>
              <td className="mono">
                {r.used} / {r.kills}
              </td>
              <td className="mono faint">{r.ref ? r.ref.zem.toFixed(2) : '–'}</td>
              <td>
                <Needs r={r} d={d} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ZoneXpPage() {
  const chars = useCharacterChoice('inventory', { withLogs: true })
  const character = chars.character
  const [anchor, setAnchor] = useRemembered<ZoneXpAnchor>('crawl.zoneXp.anchor', 'classic')
  const [showBefore, setShowBefore] = useRemembered<boolean>('crawl.zoneXp.before', true)
  const q = useInvoke(character ? 'crawl:zoneXp' : null, [character, anchor], [character, anchor])
  // Kills come in as you play.
  useVisibleInterval(q.reload, 20_000)
  const d = q.data
  return (
    <>
      <div className="page-head">
        <p>
          What each zone multiplies a kill’s experience by, worked out from your log as you play: /con a mob, then kill it. <Info label="How it is worked out" text={HOW} />
        </p>
        <div className="actions">
          <Segmented
            label="Taken as 1.00"
            title="Which zones are taken as 1.00: the log only gives ratios between zones"
            value={anchor}
            onChange={setAnchor}
            options={[
              ['classic', ZONE_XP_ANCHORS.classic],
              ['open', ZONE_XP_ANCHORS.open]
            ]}
          />
          <ToggleChip on={showBefore} onChange={setShowBefore} title="Kunark zones’ kills before the patch, as rows of their own">
            Before the patch
          </ToggleChip>
          <CharacterPicker character={character} available={chars.available} onPick={chars.setCharacter} />
        </div>
      </div>
      {!chars.ready ? (
        <Pending error={chars.error} retry={chars.reload} what="your characters" />
      ) : !character ? (
        <div className="card empty">No character yet: play with logging on (/log on).</div>
      ) : !d ? (
        <Pending error={q.error} retry={q.reload} doing={`Reading ${who(character)}’s log`} />
      ) : (
        <>
          <div className="card mb-16">
            {!d.trio || d.level === null ? (
              <>
                <b>/who yourself</b> to start: the game prints nothing when you switch trio, and each trio has its own level and penalty, so kills count from a /who on.
              </>
            ) : d.bridges.length ? (
              <>
                As {d.trio} at {d.level}, mobs of level <b>{d.bridges.join(', ')}</b> are measured on the 1.00 scale. /con and kill one of those levels in any zone and that zone is
                measured.
              </>
            ) : (
              <>
                As {d.trio} at {d.level}, no zone on the 1.00 scale has a /con’d kill yet. /con and kill a few mobs in one of them ({ZONE_XP_ANCHORS[anchor].toLowerCase()}), then
                the same mob levels in the zones you want measured.
              </>
            )}
            <div className="faint small mt-8">
              {d.open ? `${d.open} kill${d.open === 1 ? '' : 's'} since your last /who count for now: /who again after a trio switch, or they are left out. ` : ''}
              {d.left ? `${d.left} /con’d kill${d.left === 1 ? '' : 's'} left out: no /who had said your trio yet, or the next /who showed you had switched.` : ''}
            </div>
          </div>
          <ZoneTable d={d} showBefore={showBefore} />
        </>
      )}
    </>
  )
}
