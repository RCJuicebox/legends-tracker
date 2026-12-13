import { useMemo, useState } from 'react'
import { CharacterPicker } from '../../renderer/src/components/CharacterPicker'
import { api } from '../../renderer/src/api'
import { useInvoke, useVisibleInterval } from '../../renderer/src/hooks'
import { Ago, FilterBox, GameCommand, Info, Pending, Segmented, SettingsLink, Tip } from '../../renderer/src/components/ui'
import { useRemembered } from '../../renderer/src/remember'
import { showToast } from '../../renderer/src/toast'
import { day, num, who, wikiUrl } from '../../core/format'
import { baseName } from '../../core/inventory'
import { useCharacterChoice } from '../../renderer/src/character'
import { DropsFrom, useCommunityDrops } from '../../renderer/src/components/Community'
import type { DropSource } from '../../core/community'
import {
  collectionViews,
  filterViews,
  MAX_COLLECTION_LEVEL,
  type ChapterView,
  type CollectedBy,
  type CollectionShow,
  type CollectionState,
  type LevelBy,
  type PieceView
} from './core'

// Goals › Collections (an optional module, Settings › Modules): the game's Collections, book by book,
// each page's pieces collected, in hand ready to add, or still to find; a slot ticked by hand where the
// log and the exports cannot tell.

const HOW = (
  <>
    <div>
      <b>The books</b> are the game’s own, read from its Resources folder (the Collections window: <i>EverQuest</i> and <i>Rulers of Kunark</i>). Each page, chapter and book done
      is an achievement.
    </div>
    <div>
      <b>Collected</b> comes from your log (“You have completed the collection page …”, its chapter or book, and “You have already finished collecting …”), from the Collections
      achievements in your achievements export, and from your own ticks, which win over both. No file the game writes lists the pieces you have added, so a piece added before your
      log began needs a tick, or its page, chapter or book done in your log or your achievements export.
    </div>
    <div>
      <b>Ready to add</b> is a piece in your bags, bank, depot or worn by your inventory export (<code>/outputfile inventory</code>), or looted since it. Right-click it in game to
      add it. A copy fills one slot: a page that takes two needs two.
    </div>
    <div>
      <b>Storage</b>: a piece in Storage › Equipment by your inventory export counts as collected, and stays gear where it is. Adding pieces prints no names in your log, so one
      that a later export no longer has in Storage (and that has not turned up in your bags, bank or worn instead) counts as added, at the +N it had. Untick a piece you took out of
      your collections.
    </div>
    <div>
      <b>In your collections</b>, a piece is still gear: the game lets you take it out again. Since the 8 December patch auto-loot puts pieces straight in (“… and stored it in your
      collections”) and merges them there (“… merged it in your collections to create … +1”), and your log’s line gives the +N. A piece added any other way shows +0 until you set
      its +N beside it. Gear’s optimiser and upgrade finder count every piece collected as yours, at that +N.
    </div>
  </>
)

/** Where other players saw each piece drop (the Community data module), or null. */
type Drops = Record<string, DropSource[]> | null

const BY: Record<CollectedBy, string> = {
  hand: 'ticked by you',
  item: 'your log said it was collected',
  stored: 'your log saw auto-loot put it in your collections',
  page: 'your log said its page was completed',
  chapter: 'your log said its chapter was completed',
  book: 'your log said its book was completed',
  achievement: 'its achievement is done in your achievements export',
  storage: 'your inventory export had it in Storage'
}

/** The same, in a word or two beside the piece. */
const SHORT: Record<CollectedBy, string> = {
  hand: 'ticked',
  item: 'log',
  stored: 'looted in',
  page: 'page done',
  chapter: 'chapter done',
  book: 'book done',
  achievement: 'achievement',
  storage: 'Storage'
}

/** What the +N beside a piece collected is from. */
const LEVEL_BY: Record<LevelBy, string> = {
  log: 'the +N your log last gave the copy in your collections',
  hand: 'the +N you set',
  storage: 'the +N it had in Storage by your inventory export',
  assumed: 'no line in your log gives its +N, so it counts as +0: set it if the copy in your collections is merged'
}

const SHOW: readonly { value: CollectionShow; label: string; title: string }[] = [
  { value: 'all', label: 'All', title: 'Every piece' },
  { value: 'ready', label: 'Ready to add', title: 'Pieces you hold that a page still wants: right-click them in game' },
  { value: 'missing', label: 'Still to find', title: 'Pieces neither collected nor in hand' }
]

export function Collections() {
  const chars = useCharacterChoice('inventory', { withLogs: true })
  const character = chars.character
  const q = useInvoke(character ? 'collections:state' : null, [character])
  useVisibleInterval(q.reload, 60_000)
  const [show, setShow] = useRemembered<CollectionShow>('collections.show', 'all')
  const [text, setText] = useState('')
  const s = q.data
  const views = useMemo(() => (s ? collectionViews(s) : null), [s])
  const shown = useMemo(() => (views ? filterViews(views.books, show, text) : []), [views, show, text])
  // Where other players saw each piece still to find drop.
  const missing = useMemo(
    () =>
      (views?.books ?? []).flatMap((b) =>
        b.chapters.flatMap((c) => c.pages.flatMap((p) => p.pieces.filter((x) => x.status === 'missing' && !x.held).map((x) => baseName(x.name))))
      ),
    [views]
  )
  const drops = useCommunityDrops(missing)

  const mark = async (key: string, on: boolean | null) => {
    try {
      q.setData(await api.invoke('collections:mark', character, key, on))
    } catch (e) {
      showToast(`Could not save that: ${e instanceof Error ? e.message : String(e)}`, { tone: 'bad' })
    }
  }
  const setLevel = async (key: string, plus: number | null) => {
    try {
      q.setData(await api.invoke('collections:level', character, key, plus))
    } catch (e) {
      showToast(`Could not save that: ${e instanceof Error ? e.message : String(e)}`, { tone: 'bad' })
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Collections</h1>
          <div className="lead">
            Every page of the game’s Collections: what you have added, what you hold ready to add, and what is still to find. <Info label="How it is worked out" text={HOW} />
          </div>
        </div>
        <div className="actions">
          <CharacterPicker character={character} available={chars.available} onPick={chars.setCharacter} />
        </div>
      </div>

      {!chars.ready ? (
        <Pending error={chars.error} retry={chars.reload} what="your characters" />
      ) : !character ? (
        <div className="card empty">
          No character yet. Choose the game folder on <SettingsLink tab="logs">Settings › Game and logs</SettingsLink>, then play with logging on (/log on).
        </div>
      ) : !s || !views ? (
        <Pending error={q.error} retry={q.reload} doing={`Reading ${who(character)}’s log`} />
      ) : !s.books.length ? (
        <div className="card empty">
          No Collections in the game folder. They came with the 1 December 2026 patch (Resources\CollectionBooks.txt and the four beside it): check the game folder on{' '}
          <SettingsLink tab="logs">Settings › Game and logs</SettingsLink>.
        </div>
      ) : (
        <>
          <div className="card row mb-16" style={{ gap: 24, flexWrap: 'wrap' }}>
            <Total label="Collected" n={views.collected} of={views.total} />
            <Total label="Ready to add" n={views.ready} hint="In your bags, bank or Storage, and wanted by a page: right-click each in game" />
            <Total label="Still to find" n={views.total - views.collected - views.ready} />
          </div>
          <Sources s={s} />
          {views.unplaced.map((u) => (
            <div key={u.title} className="notice warn small mb-16">
              Your log says a page called <b>{u.title}</b> was completed on {day(u.at)}, and {u.chapters.length} chapters have one ({u.chapters.join(', ')}): tick its pieces
              collected on the right one.
            </div>
          ))}
          <div className="row mb-16">
            <Segmented label="Pieces shown" value={show} options={SHOW} onChange={setShow} />
            <FilterBox placeholder="Find a piece, page or chapter…" label="Find a piece, page or chapter" value={text} onChange={setText} width={260} />
          </div>
          {!shown.length ? (
            <div className="card empty">{show === 'ready' ? 'Nothing in hand that a page still wants.' : show === 'missing' ? 'Nothing left to find.' : 'Nothing matches.'}</div>
          ) : (
            shown.map((b) => (
              <section key={b.id} className="mb-16">
                <h2 className="row">
                  {b.title}
                  <span className="muted small">
                    {num(b.collected)} of {num(b.total)} collected
                  </span>
                  {b.achievementDone && (
                    <Tip className="chip ok" text={`${b.achievement} is done in your achievements export`}>
                      Achievement done
                    </Tip>
                  )}
                </h2>
                <div className="stack">
                  {b.chapters.map((c) => (
                    <Chapter key={c.id} c={c} total={views.books.find((x) => x.id === b.id)?.chapters.find((x) => x.id === c.id)} drops={drops} onMark={mark} onLevel={setLevel} />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}
    </>
  )
}

function Total({ label, n, of, hint }: { label: string; n: number; of?: number; hint?: string }) {
  return (
    <div title={hint}>
      <div className="muted small">{label}</div>
      <div className="mono" style={{ fontSize: 20 }}>
        {num(n)}
        {of !== undefined && <span className="muted small"> / {num(of)}</span>}
      </div>
    </div>
  )
}

/** Where the counts come from, and how old each export is. */
function Sources({ s }: { s: CollectionState }) {
  return (
    <div className="stack gap-4 small faint mb-16">
      <span>
        {s.exported ? (
          <>
            In hand: {s.exported.file}, written <Ago t={s.exported.modified} />, and what your log saw looted since. <GameCommand cmd="/outputfile inventory" /> writes it again.
          </>
        ) : (
          <>
            No inventory export, so nothing shows as in hand: <GameCommand cmd="/outputfile inventory" /> in game.
          </>
        )}
      </span>
      <span>
        {s.achievements ? (
          <>
            Achievements: {s.achievements.file}, written <Ago t={s.achievements.modified} />.
          </>
        ) : (
          <>
            No achievements export: <GameCommand cmd="/outputfile achievements" /> marks each page, chapter and book whose achievement is done.
          </>
        )}
      </span>
    </div>
  )
}

/** A chapter: its achievement, how far along it is, and its pages. `total` is the chapter unfiltered, for its count. */
type OnLevel = (key: string, plus: number | null) => void

function Chapter({ c, total, drops, onMark, onLevel }: { c: ChapterView; total?: ChapterView; drops: Drops; onMark: (key: string, on: boolean | null) => void; onLevel: OnLevel }) {
  const all = total ?? c
  const pct = all.total ? Math.round((all.collected / all.total) * 100) : 0
  return (
    <div className="card epic-class">
      <h2>
        <span>{c.title}</span>
        {all.achievementDone && (
          <Tip className="chip ok" text={`${all.achievement} is done in your achievements export`}>
            Achievement done
          </Tip>
        )}
        <span className="spacer" />
        <span className="epic-bar-wrap" title={`${all.collected} of ${all.total} pieces collected; ${all.ready} more in hand`}>
          <span className="small mono">
            {num(all.collected)}/{num(all.total)}
          </span>
          <span className="epic-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.title}: ${pct}% collected`}>
            <span style={{ width: `${pct}%` }} />
          </span>
        </span>
      </h2>
      <div className="coll-pages">
        {c.pages.map((p) => {
          const page = all.pages.find((x) => x.id === p.id) ?? p
          return (
            <div key={p.id} className="coll-page">
              <div className="row tight">
                <b>{p.title}</b>
                <span className="muted small mono">
                  {num(page.collected)}/{num(page.pieces.length)}
                </span>
                {page.achievementDone ? (
                  <Tip className="chip ok" text={`${page.achievement} is done in your achievements export`}>
                    Done
                  </Tip>
                ) : (
                  page.collected === page.pieces.length && <span className="chip ok">Done</span>
                )}
              </div>
              <ul className="coll-pieces">
                {p.pieces.map((x) => (
                  <Piece key={x.key} x={x} drops={drops} onMark={onMark} onLevel={onLevel} />
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Piece({ x, drops, onMark, onLevel }: { x: PieceView; drops: Drops; onMark: (key: string, on: boolean | null) => void; onLevel: OnLevel }) {
  const how =
    x.by === 'achievement' && x.achievement
      ? `${x.achievement} is done in your achievements export`
      : x.by === 'storage' && !x.inStorage
        ? 'your inventory export had it in Storage, and a later one no longer does, so it counts as added'
        : x.by
          ? BY[x.by]
          : ''
  const said = x.by ? `${how}${x.at ? `, ${day(x.at)}` : ''}` : ''
  return (
    <li className={`coll-piece ${x.status}`}>
      <input
        type="checkbox"
        checked={x.status === 'collected'}
        aria-label={`${x.name} collected`}
        title={x.status === 'collected' ? `Collected: ${said}. Untick if it is not.` : 'Tick it if you have added it in game'}
        onChange={(e) => onMark(x.key, e.target.checked)}
      />
      <a href={wikiUrl(baseName(x.name))}>{x.name}</a>
      {x.worn && <span className="faint small">{x.worn}</span>}
      <span className="spacer" />
      {x.status === 'ready' ? (
        <Tip className="chip gold" text={`In hand: ${x.where.join('; ')}. Right-click it in game to add it.`}>
          In hand
        </Tip>
      ) : x.status === 'collected' ? (
        <>
          <Tip className="faint small" text={said}>
            {x.by === 'storage' && !x.inStorage ? 'from Storage' : x.by ? SHORT[x.by] : ''}
          </Tip>
          <select
            className={`coll-plus${x.plusBy === 'assumed' ? ' faint' : ''}`}
            value={x.plus ?? 0}
            aria-label={`${x.name}: its +N in your collections`}
            title={`In your collections at +${x.plus ?? 0}: ${LEVEL_BY[x.plusBy ?? 'assumed']}. Gear counts it as yours at this +N.`}
            onChange={(e) => onLevel(x.key, Number(e.target.value))}
          >
            {Array.from({ length: MAX_COLLECTION_LEVEL + 1 }, (_, n) => (
              <option key={n} value={n}>
                +{n}
              </option>
            ))}
          </select>
          {x.plusBy === 'hand' && (
            <button className="btn ghost small" title="Go back to the +N your log gives, or +0" onClick={() => onLevel(x.key, null)}>
              Undo +N
            </button>
          )}
        </>
      ) : x.held > 0 ? (
        <Tip className="chip" text={`You hold ${x.held} (${x.where.join('; ')}), and each is wanted by a slot before this one.`}>
          Held for another slot
        </Tip>
      ) : null}
      {x.marked && (
        <button className="btn ghost small" title="Go back to what your log and exports say" onClick={() => onMark(x.key, null)}>
          Undo tick
        </button>
      )}
      {x.status === 'missing' && !x.held && drops?.[baseName(x.name)] && (
        <div className="community-line">
          <DropsFrom sources={drops[baseName(x.name)]} />
        </div>
      )}
    </li>
  )
}
