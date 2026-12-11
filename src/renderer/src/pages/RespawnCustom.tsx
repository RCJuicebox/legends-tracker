import { useMemo, useState } from 'react'
import { clock } from '../api'
import { useLive, useSettled } from '../state'
import { useRemembered } from '../remember'
import { act } from '../toast'
import { Countdown, ErrorText, Field, NumberInput, PageLink, SettingsLink, Switch } from '../components/ui'
import { parseClock, type RespawnTimerSpec } from '../../../core/respawns'

// Respawns › Custom timer: a countdown set by hand that goes on its overlay the moment it is started,
// for a mob with no timer yet, or a spawn being timed by eye. With a restart phrase it is also a trigger
// (Custom timers folder), so a macro that says the phrase starts it again, even after the app restarts.

/** The timers started here lately, newest first, for one click to start again. */
const RECENT_MAX = 8

type CustomSpec = RespawnTimerSpec & { phrase?: string }
type Form = { name: string; length: string; overlay: string; warnSec: number; announce: boolean; phrase: string }

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export function CustomTimers() {
  const overlays = useSettled((s) => s.settings.overlays)
  const timers = useLive((l) => l.timers)
  const timerOverlays = overlays.filter((o) => o.kind === 'timers')
  const fallbackOverlay = timerOverlays.some((o) => o.id === 'respawns') ? 'respawns' : (timerOverlays[0]?.id ?? 'targets')
  const [saved, setSaved] = useRemembered<Form>('respawns.custom.form', { name: '', length: '', overlay: fallbackOverlay, warnSec: 0, announce: true, phrase: '' })
  const [recent, setRecent] = useRemembered<CustomSpec[]>('respawns.custom.recent', [])
  const [form, setForm] = useState<Form>({ ...saved, phrase: saved.phrase ?? '' })
  const [lengthError, setLengthError] = useState('')
  const overlay = timerOverlays.some((o) => o.id === form.overlay) ? form.overlay : fallbackOverlay
  const chosen = overlays.find((o) => o.id === overlay)
  const running = useMemo(() => timers.filter((t) => t.custom), [timers])
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))

  const start = async (spec: CustomSpec) => {
    await act('respawns:startCustom', spec)
    setRecent([spec, ...recent.filter((r) => !sameName(r.name, spec.name))].slice(0, RECENT_MAX))
  }

  const submit = () => {
    const seconds = parseClock(form.length)
    setLengthError(seconds ? '' : 'Give the length as minutes:seconds, e.g. 3:26, or plain seconds.')
    if (!seconds) return
    const name = form.name.trim() || 'Timer'
    const phrase = form.phrase.trim()
    setSaved({ ...form, overlay, phrase })
    void start({ name, seconds, overlay, warnSec: form.warnSec, announce: form.announce, ...(phrase ? { phrase } : {}) })
  }

  const forget = (r: CustomSpec) => {
    setRecent(recent.filter((x) => x !== r))
    if (r.phrase) void act('respawns:forgetCustom', r.name)
  }

  const overlayName = (id: string) => overlays.find((o) => o.id === id)?.name ?? id

  return (
    <div className="stack gap-16">
      <div className="card">
        <h2>Start a timer</h2>
        <form
          className="stack gap-12"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <Field label="Name" hint="What the bar and the voice call it">
              <input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Hasten Bootstrutter" style={{ width: 220 }} autoFocus />
            </Field>
            <Field label="Length" hint="minutes:seconds">
              <input
                className="mono"
                value={form.length}
                onChange={(e) => set({ length: e.target.value })}
                placeholder="3:26"
                style={{ width: 100 }}
                aria-invalid={!!lengthError || (!!form.length && !parseClock(form.length))}
              />
              {lengthError && <ErrorText block>{lengthError}</ErrorText>}
            </Field>
            <Field label="Restart phrase" hint="Say it in game (a macro) to start it again">
              <input value={form.phrase} onChange={(e) => set({ phrase: e.target.value })} placeholder="Reset Timer" style={{ width: 160 }} />
            </Field>
            <Field label="Overlay">
              <select value={overlay} onChange={(e) => set({ overlay: e.target.value })}>
                {timerOverlays.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Warn" hint="Seconds before; 0 = none">
              <NumberInput value={form.warnSec} min={0} max={3600} onChange={(v) => set({ warnSec: v ?? 0 })} width={80} />
            </Field>
            <Field label="Say when it’s up">
              <Switch on={form.announce} onChange={(on) => set({ announce: on })} label="Say when it is up" />
            </Field>
          </div>
          <div className="row">
            <button type="submit" className="btn primary">
              Start timer
            </button>
            <span className="faint small">
              On the overlay at once. Starting one of the same name again starts it afresh; another name runs beside it.
              {form.phrase.trim() ? (
                <>
                  {' '}
                  Saying “{form.phrase.trim()}” (You say, or to group, guild or a channel; only you) starts it again from then, even after the app restarts. It is kept on the{' '}
                  <PageLink page="triggers">Triggers page</PageLink> (Custom timers folder).
                </>
              ) : null}
            </span>
          </div>
          {chosen && !chosen.visible && (
            <div className="notice warn">
              The {chosen.name} overlay is hidden, so the timer will not show over the game. Show it on <SettingsLink tab="overlays">Settings › Overlays</SettingsLink>.
            </div>
          )}
        </form>
      </div>

      {running.length > 0 && (
        <div className="card">
          <h2>Running</h2>
          <table className="table">
            <tbody>
              {running.map((t) => {
                const seconds = Math.round((t.endsAt - t.startedAt) / 1000)
                const again = recent.find((r) => sameName(r.name, t.label)) ?? { name: t.label, seconds, overlay: t.overlay, warnSec: t.warnSec, announce: true }
                return (
                  <tr key={t.id}>
                    <td>{t.label}</td>
                    <td className="mono num">
                      <Countdown until={t.endsAt} done="up" />
                    </td>
                    <td className="faint small">
                      {clock(seconds)} on {overlayName(t.overlay)}
                      {again.phrase ? ` · “${again.phrase}” restarts it` : ''}
                    </td>
                    <td className="num">
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="btn small" onClick={() => void start({ ...again, seconds })}>
                          Restart
                        </button>
                        <button
                          type="button"
                          className="btn small ghost"
                          title={again.phrase ? `Take it off the overlay; “${again.phrase}” still starts it again` : 'Take it off the overlay'}
                          onClick={() => void act('respawns:stopCustom', t.custom!)}
                        >
                          Stop
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {recent.length > 0 && (
        <div className="card">
          <h2>Start again</h2>
          <table className="table">
            <tbody>
              {recent.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td className="mono num">{clock(r.seconds)}</td>
                  <td className="faint small">
                    on {overlayName(r.overlay)}
                    {r.phrase ? ` · “${r.phrase}” restarts it` : ''}
                    {r.warnSec ? ` · warn ${r.warnSec} s` : ''}
                    {r.announce ? ' · says when up' : ''}
                  </td>
                  <td className="num">
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      <button type="button" className="btn small primary" onClick={() => void start(r)}>
                        Start
                      </button>
                      <button
                        type="button"
                        className="btn small ghost"
                        title="Fill the form with it to change it"
                        onClick={() => setForm({ name: r.name, length: clock(r.seconds), overlay: r.overlay, warnSec: r.warnSec, announce: r.announce, phrase: r.phrase ?? '' })}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn small ghost"
                        title={r.phrase ? `Take it off this list; “${r.phrase}” stops starting it` : 'Take it off this list'}
                        aria-label={`Forget ${r.name}`}
                        onClick={() => forget(r)}
                      >
                        ×
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
