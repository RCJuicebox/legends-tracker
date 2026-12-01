import { useEffect, useMemo, useState } from 'react'
import { clock, day, num, timeOfDay, when } from '../../../core/format'
import { PROOF_MS } from '../../../core/trioProof'
import { fightDps, MIN_FIGHT_SEC, MIN_FIGHTS, RANKED, trioStandings, type BestDpsView, type BestFight, type TrioBest } from '../../../core/bestDps'
import { api } from '../api'
import { useInvoke } from '../hooks'
import { useLive } from '../state'
import { useRemembered } from '../remember'
import { useCombat } from '../combat'
import { Disclosure, Info, LoadError, Pending, Switch } from './ui'

// Damage Meter › Best DPS: your all-time high DPS by class trio, each trio's figure the average of its
// ten best fights of 20 seconds or longer.

const PROOF_MIN = PROOF_MS / 60_000

const HOW = `Every fight of yours that lasts ${MIN_FIGHT_SEC} seconds or longer counts only when your log proves which classes you were playing: the game prints nothing when you switch loadouts, so the proof is in what you do. Each spell you memorize or cast (one you have memorized at some time: an item's click says nothing), each ability you activate, Mend, Backstab, Reave, Cleave, Smite and the stances fit only some classes; a trio is proven when it is the only trio of three that everything fits, and /who proves one outright. The ${PROOF_MIN} minutes before a fight, with the fight, must prove one trio, the fight with the ${PROOF_MIN} minutes after it must prove the same one, and nothing in between may fit no trio at all; so a fight is judged ${PROOF_MIN} minutes after it ends. A trio's figure is the average of its ${RANKED} best fights (from ${MIN_FIGHTS} on). DPS is over the whole fight, first blow to last, as the meter's fight list counts it.`

/** A fight kept, as a row: its rank, rate and what it was. */
function FightRow({ f, rank, withPets, onRemove }: { f: BestFight; rank: number; withPets: boolean; onRemove: () => void }) {
  return (
    <tr>
      <td className="num">{rank}</td>
      <td className="num">
        <b>{num(fightDps(f, withPets))}</b>
      </td>
      <td>
        {f.name}
        {f.zone && <span className="faint"> · {f.zone}</span>}
      </td>
      <td className="num">{clock(f.sec)}</td>
      <td className="num" title="Your own damage, and your pets'">
        {num(f.you)}
        {f.pets > 0 && <span className="faint"> + {num(f.pets)}</span>}
      </td>
      <td className="num">{f.level || ''}</td>
      <td>{f.race}</td>
      <td>
        {day(f.at)}, {timeOfDay(f.at)}
      </td>
      <td>
        <button
          className="btn small ghost"
          onClick={onRemove}
          title="Leave this fight out for good: kept under the wrong trio, or not a fair fight"
          aria-label={`Leave out the fight against ${f.name}`}
        >
          ✕
        </button>
      </td>
    </tr>
  )
}

function TrioCard({
  t,
  playing,
  open,
  toggle,
  withPets,
  remove
}: {
  t: TrioBest
  playing: boolean
  open: boolean
  toggle: () => void
  withPets: boolean
  remove: (at: number) => void
}) {
  return (
    <div className="stack gap-8">
      <div className="dm-headline m-0">
        <div className="dm-title">
          <Disclosure open={open} onToggle={toggle} label={`${t.trio}: ${open ? 'hide' : 'show'} its best fights`}>
            <b>{t.trio}</b>
          </Disclosure>
          {playing && <span className="chip ok">playing</span>}
        </div>
        <div className="dm-figures">
          {t.figure === null ? (
            <span className="dm-kv" title={`The figure needs ${MIN_FIGHTS} fights of ${MIN_FIGHT_SEC} s or longer`}>
              needs {MIN_FIGHTS - t.fights} more fight{MIN_FIGHTS - t.fights === 1 ? '' : 's'}
            </span>
          ) : (
            <span className="dm-big" style={{ color: 'var(--accent-2)' }} title={`The average of your ${t.counted} best fights`}>
              {num(t.figure)} <small>DPS</small>
            </span>
          )}
          <span className="dm-kv" title="The best single fight">
            <b>{num(t.peak)}</b> peak
          </span>
          <span className="dm-kv">
            <b>{t.figure === null ? t.fights : t.counted}</b> {t.figure === null ? (t.fights === 1 ? 'fight' : 'fights') : `fight${t.counted === 1 ? '' : 's'} averaged`}
          </span>
          <span className="dm-kv faint">last {day(t.lastAt)}</span>
        </div>
      </div>
      {open && (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th className="num">#</th>
                <th className="num">DPS</th>
                <th>Fight</th>
                <th className="num">Length</th>
                <th className="num">Damage</th>
                <th className="num">Level</th>
                <th>Race</th>
                <th>When</th>
                <th>
                  <span className="sr-only">Leave out</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {t.top.map((f, i) => (
                <FightRow key={f.at} f={f} rank={i + 1} withPets={withPets} onRemove={() => remove(f.at)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** What the log proves is being played now, and how the fights so far were judged. */
function Proof({ view }: { view: BestDpsView }) {
  const p = view.playing
  const v = view.verdicts
  const judged = v.confirmed + v.unproven + v.contradicted
  return (
    <div className="stack gap-4">
      <p className="m-0">
        {p.trio ? (
          <>
            Your log proves you are playing <b>{p.trio}</b>
            <span className="faint"> (the last {PROOF_MIN} minutes of what you did)</span>.
          </>
        ) : !p.lastSignAt ? (
          <>Nothing in the last {PROOF_MIN} minutes of your log shows which classes you are playing.</>
        ) : p.fitting === 0 ? (
          <>The last {PROOF_MIN} minutes of your log fit no single trio: a loadout switch in them, most likely.</>
        ) : (
          <>
            Not proven yet: {p.fitting} trios fit the last {PROOF_MIN} minutes
            {p.sure ? (
              <>
                , all with <b>{p.sure}</b>
              </>
            ) : null}
            .
          </>
        )}{' '}
        <span className="faint">Typing /who proves it at once.</span>
      </p>
      {(judged > 0 || v.waiting > 0) && (
        <p className="m-0 small faint">
          Since the meter started: {v.confirmed} fight{v.confirmed === 1 ? '' : 's'} counted
          {v.unproven ? `, ${v.unproven} left out with the trio not proven` : ''}
          {v.contradicted ? `, ${v.contradicted} left out near a loadout switch` : ''}
          {v.waiting ? `; ${v.waiting} waiting for the ${PROOF_MIN} minutes after ${v.waiting === 1 ? 'it' : 'them'}` : ''}.
        </p>
      )}
      <p className="m-0 small faint">
        {view.past.reading
          ? 'Reading your logs for past fights (archives and other PCs’ logs too): they appear here as each log is done.'
          : view.past.readAt
            ? `Past fights read from your logs ${when(view.past.readAt)}; since then, each fight is added as it ends.`
            : 'Your logs have not been read for past fights yet.'}
      </p>
    </div>
  )
}

export function BestDps() {
  const character = useLive((l) => l.status.character)
  const snap = useCombat()
  const newest = snap?.fights[0]?.id ?? ''
  const q = useInvoke('bestDps:get', [], [character])
  const { reload, setData } = q
  const [withPets, setWithPets] = useRemembered<boolean>('meter.best.pets', true)
  const [opened, setOpened] = useState<string | null>(null)

  // A fight is judged PROOF_MS after it ends, and what is proven now moves with each sign: asked again every half minute
  // (every few seconds while the logs are read for past fights), and as a fight ends.
  const reading = !!q.data?.past.reading
  useEffect(() => {
    const t = setInterval(reload, reading ? 3000 : 30_000)
    return () => clearInterval(t)
  }, [reload, reading])
  useEffect(() => {
    if (newest) reload()
  }, [newest, reload])

  const view = q.data
  const standings = useMemo(() => (view ? trioStandings(view.trios, withPets) : []), [view, withPets])
  const playing = view?.playing.trio ?? ''
  const shown = opened ?? (standings.some((t) => t.trio === playing) ? playing : (standings[0]?.trio ?? ''))
  const remove = (trio: string, at: number) => void api.invoke('bestDps:remove', trio, at).then(setData)

  return (
    <div className="card stack gap-16">
      <div className="dm-head">
        <h2 className="m-0">
          Best DPS by trio <Info label="How the figure is worked out" text={HOW} />
        </h2>
        <span className="spacer" />
        <button
          className="btn small"
          disabled={!view || view.past.reading}
          onClick={() => void api.invoke('bestDps:readPast').then(setData)}
          title="Read every log of this character again (archives and other PCs’ logs too) for fights of 20 s or more whose trio it proves"
        >
          Read your logs again
        </button>
        <label className="check small" title="Count your pets' damage (charmed ones too) as yours">
          <Switch on={withPets} onChange={setWithPets} />
          Count your pets
        </label>
      </div>
      {view && <Proof view={view} />}
      {q.error ? (
        <LoadError what="your best fights" error={q.error} retry={reload} />
      ) : !view ? (
        <Pending />
      ) : standings.length === 0 ? (
        <div className="empty">
          No fights kept yet. Each fight of yours that lasts {MIN_FIGHT_SEC} seconds or longer lands here {PROOF_MIN} minutes after it ends, once the log has proven its trio.
        </div>
      ) : (
        standings.map((t) => (
          <TrioCard
            key={t.trio}
            t={t}
            playing={t.trio === playing}
            open={shown === t.trio}
            toggle={() => setOpened(shown === t.trio ? '' : t.trio)}
            withPets={withPets}
            remove={(at) => remove(t.trio, at)}
          />
        ))
      )}
    </div>
  )
}
