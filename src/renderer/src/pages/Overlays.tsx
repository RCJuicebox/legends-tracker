import { useContext } from 'react'
import { useActions, useSettled } from '../state'
import { GoContext } from '../nav'
import { act } from '../toast'
import { useModule } from '../hooks'
import { BUILTIN_OVERLAYS } from '../constants'
import { ConfirmButton, Field, Icon, NumberInput, Switch } from '../components/ui'
import type { MeterOverlayOptions, OverlayConfig } from '../../../shared/types'
import { MODULES, anyModuleOn, overlayModules } from '../../../shared/modules'
import { DEFAULT_ACHIEVEMENT_OPTIONS, DEFAULT_METER_OPTIONS, defaultPlacement, minOpacity, newOverlaySpot, type WorkArea } from '../../../shared/overlays'

/** Where overlays can go on the screen this window is on. */
function thisScreen(): WorkArea {
  const sc = window.screen as Screen & { availLeft?: number; availTop?: number }
  return { x: sc.availLeft ?? 0, y: sc.availTop ?? 0, width: sc.availWidth, height: sc.availHeight }
}

/** The middle of the screen this window is on, sized to fit it. */
function bringOnScreen(o: OverlayConfig): Partial<OverlayConfig> {
  const a = thisScreen()
  const width = Math.min(o.width, a.width - 40)
  const height = Math.min(o.height, a.height - 40)
  return { x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + (a.height - height) / 2), width, height }
}

/** Typed edits to an overlay's place save once typing stops for this long. */
const TYPING_SAVE_MS = 300

/** The opacity slider saves once it stops moving for this long; the overlay follows it at once. */
const SLIDER_SAVE_MS = 150

function MeterOptions({ o, onChange }: { o: OverlayConfig; onChange: (m: Partial<MeterOverlayOptions>) => void }) {
  const m = { ...DEFAULT_METER_OPTIONS, ...o.meter }
  return (
    <>
      <div className="grid two">
        <Field label="Shows">
          <select value={m.mode} onChange={(e) => onChange({ mode: e.target.value as MeterOverlayOptions['mode'] })}>
            <option value="damage">Damage</option>
            <option value="incoming">Incoming</option>
            <option value="healing">Healing</option>
          </select>
        </Field>
        <Field label="Of">
          <select value={m.span} onChange={(e) => onChange({ span: e.target.value as MeterOverlayOptions['span'] })}>
            <option value="fight">Fight</option>
            <option value="session">Session</option>
          </select>
        </Field>
      </div>
      <div className="grid two">
        <Field label="Whose">
          <select value={m.scope} onChange={(e) => onChange({ scope: e.target.value as MeterOverlayOptions['scope'] })}>
            <option value="everyone">Everyone</option>
            <option value="group">Group</option>
            <option value="you">You</option>
          </select>
        </Field>
        <Field label="Rows at most">
          <NumberInput value={m.rows} min={1} max={50} onChange={(v) => onChange({ rows: v ?? 8 })} />
        </Field>
      </div>
      <label className="check">
        <Switch on={m.combinePet} onChange={(v) => onChange({ combinePet: v })} />
        Pets with their owners
        <span className="faint small">this overlay's own; the Damage Meter page has its own</span>
      </label>
      <label className="check">
        <Switch on={m.header} onChange={(v) => onChange({ header: v })} />
        Header with the fight name and controls
      </label>
      <p className="faint small m-0">
        Hover the header over the game for its controls: fight or session, what it lists, whose rows, a new session, and a pin to unlock the rows for clicking.
      </p>
    </>
  )
}

/** The clauses that apply, as one sentence: what the achievements overlay shows follows the modules that are on. */
function sentence(clauses: (string | false)[]): string {
  const said = clauses.filter((c): c is string => !!c)
  const text = said.length > 1 ? `${said.slice(0, -1).join('; ')}; and ${said.at(-1)}` : said[0]
  return `${text[0].toUpperCase()}${text.slice(1)}.`
}

/** Names as one list: "a", "a and b", "a, b and c". */
function andList(names: (string | false)[]): string {
  const said = names.filter((n): n is string => !!n)
  return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : (said[0] ?? '')
}

export function Overlays() {
  const go = useContext(GoContext)
  const { patchSettings } = useActions()
  const arranging = useSettled((s) => s.arranging)
  const achievementCues = useSettled((s) => s.settings.achievementCues)
  // A module's part of the achievements overlay is offered only while the module is at work.
  const epicsOn = useModule('epics')
  const spellQuestsOn = useModule('spellquests')
  const mod = {
    factions: useModule('factions'),
    slayer: useModule('slayer'),
    hunter: useModule('hunter'),
    epics: epicsOn || spellQuestsOn,
    crawl: useModule('crawl')
  }
  const overlays = useSettled((s) => s.settings.overlays)
  const switches = useSettled((s) => s.settings.modules)
  /** The modules an overlay waits for, by name, when every one of them is off (FEAT-044); '' when it may show. */
  const waitsFor = (o: OverlayConfig): string => {
    const mods = overlayModules(o)
    return mods.length && !anyModuleOn(mods, switches) ? andList(mods.map((id) => MODULES.find((m) => m.id === id)?.label ?? id)) : ''
  }
  const overlaysOnlyWithGame = useSettled((s) => s.settings.overlaysOnlyWithGame)
  const update = (id: string, patch: Partial<OverlayConfig>, debounceMs?: number) =>
    patchSettings((s) => ({ ...s, overlays: s.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)) }), { debounceMs })

  return (
    <>
      <div className="page-head">
        <div>
          <p>
            Transparent windows over the game. They let clicks through and never take focus, so they never cost you a keypress mid-fight. The game must run in windowed or
            borderless mode for them to show over it.
          </p>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => void act('overlays:demo')}>
            <Icon name="sparkle" /> Show demo timers
          </button>
          <ConfirmButton
            className="btn"
            question="Put the built-in overlays back where they start, on this screen?"
            title="Where a new install puts them, sized for this screen: the overlays you added stay where they are"
            onConfirm={() => {
              const place = defaultPlacement(thisScreen())
              void patchSettings((s) => ({ ...s, overlays: s.overlays.map((o) => (place[o.id] ? { ...o, ...place[o.id] } : o)) }))
            }}
          >
            Reset layout
          </ConfirmButton>
          <button className={`btn ${arranging ? 'on' : 'primary'}`} aria-pressed={arranging} onClick={() => void act('overlays:arrange', !arranging)}>
            <Icon name="move" /> {arranging ? 'Lock overlays' : 'Arrange overlays'}
          </button>
        </div>
      </div>

      <label className="card row mb-16">
        <Switch on={overlaysOnlyWithGame} label="Only show overlays while the game has focus" onChange={(v) => patchSettings((s) => ({ ...s, overlaysOnlyWithGame: v }))} />
        <div className="grow">
          <div style={{ fontWeight: 600 }}>Only show overlays while the game has focus</div>
          <div className="muted small">
            They hide when you tab to anything else and come back as soon as the game is in front. They also show while this window has focus, so arranging and the demo still work.
            Audio cues play either way.
          </div>
        </div>
      </label>

      {arranging && (
        <div className="notice mb-16">
          Drag each outlined window where you want it and drag its edges to resize. Positions save as you go. Click
          <b> Lock overlays</b> to make them click-through again.
        </div>
      )}

      <div className="grid three">
        {overlays.map((o) => (
          <div className="card" key={o.id}>
            <div className="card-head">
              <h2>
                {o.name}{' '}
                <span className="chip">{o.kind === 'timers' ? 'Timer bars' : o.kind === 'meter' ? 'Damage meter' : o.kind === 'achievements' ? 'Achievements' : 'Alert text'}</span>
              </h2>
              <span className="spacer" />
              <Switch on={o.visible} onChange={(v) => update(o.id, { visible: v })} title="Show this overlay" label={`Show ${o.name}`} />
            </div>
            {waitsFor(o) && (
              <p className="notice small mb-12">
                Not shown while {waitsFor(o)} {overlayModules(o).length > 1 ? 'are' : 'is'} switched off; it comes back when you turn {overlayModules(o).length > 1 ? 'one' : 'it'}{' '}
                on under Settings › Modules.
              </p>
            )}
            <div className="stack gap-12">
              <Field label="Name">
                <input value={o.name} onChange={(e) => update(o.id, { name: e.target.value }, TYPING_SAVE_MS)} />
              </Field>
              <div className="grid two">
                <Field label={o.kind === 'timers' ? 'Bar text size' : 'Text size'}>
                  <NumberInput value={o.fontSize} min={9} max={72} onChange={(v) => update(o.id, { fontSize: v ?? 15 })} />
                </Field>
                <Field label={`${o.kind === 'alerts' ? 'Opacity' : 'Background'} ${Math.round(o.opacity * 100)}%`}>
                  <input
                    type="range"
                    min={minOpacity(o.kind)}
                    max={1}
                    step={0.05}
                    value={o.opacity}
                    title={o.kind === 'alerts' ? 'Fades the alert text' : 'Fades the dark panel behind the text, down to none; the text stays as it is'}
                    onChange={(e) => update(o.id, { opacity: Number(e.target.value) }, SLIDER_SAVE_MS)}
                  />
                </Field>
              </div>
              {o.kind === 'timers' && (
                <label className="check">
                  <Switch on={o.groupByTarget} onChange={(v) => update(o.id, { groupByTarget: v })} />
                  Group bars under each target's name
                </label>
              )}
              {o.kind === 'meter' && <MeterOptions o={o} onChange={(m) => update(o.id, { meter: { ...DEFAULT_METER_OPTIONS, ...o.meter, ...m } })} />}
              {o.kind === 'achievements' && (
                <>
                  {mod.factions && (
                    <label className="row">
                      <Switch
                        on={(o.achievements ?? DEFAULT_ACHIEVEMENT_OPTIONS).factionPlan}
                        onChange={(v) => update(o.id, { achievements: { ...DEFAULT_ACHIEVEMENT_OPTIONS, ...o.achievements, factionPlan: v } })}
                        label="Show the faction plan"
                      />
                      Show the faction plan
                      <span className="faint small">off hides its step here; the plan is still followed, and still spoken if that is on</span>
                    </label>
                  )}
                  {mod.hunter && (
                    <label className="row">
                      <Switch
                        on={(o.achievements ?? DEFAULT_ACHIEVEMENT_OPTIONS).hunter ?? true}
                        onChange={(v) => update(o.id, { achievements: { ...DEFAULT_ACHIEVEMENT_OPTIONS, ...o.achievements, hunter: v } })}
                        label="Show the Hunter named in your zone"
                      />
                      Show the Hunter named in your zone
                      <span className="faint small">the named each Hunter achievement of the zone you are in still wants; the same switch is on the Hunter page</span>
                    </label>
                  )}
                  {(mod.factions || mod.slayer || mod.hunter) && (
                    <label className="row">
                      <Switch
                        on={(o.achievements ?? DEFAULT_ACHIEVEMENT_OPTIONS).alsoHere ?? true}
                        onChange={(v) => update(o.id, { achievements: { ...DEFAULT_ACHIEVEMENT_OPTIONS, ...o.achievements, alsoHere: v } })}
                        label="Show what the planners want in your zone"
                      />
                      Show &ldquo;Also here&rdquo;
                      <span className="faint small">
                        {[mod.factions, mod.slayer, mod.hunter].filter(Boolean).length > 1
                          ? `where ${andList([mod.factions && 'the faction plan', mod.slayer && 'the Slayer plan', mod.hunter && 'the Hunter achievements'])} meet in the zone you are in, one block saying what each wants there`
                          : `what ${andList([mod.factions && 'the faction plan', mod.slayer && 'the Slayer plan', mod.hunter && 'the Hunter achievements'])} wants in the zone you are in, in one block`}
                      </span>
                    </label>
                  )}
                  {mod.epics && (
                    <label className="row">
                      <Switch
                        on={(o.achievements ?? DEFAULT_ACHIEVEMENT_OPTIONS).epics ?? true}
                        onChange={(v) => update(o.id, { achievements: { ...DEFAULT_ACHIEVEMENT_OPTIONS, ...o.achievements, epics: v } })}
                        label="Show the epic pieces wanted in your zone"
                      />
                      Show the epic pieces wanted in your zone
                      <span className="faint small">
                        &ldquo;Wanted here&rdquo;: what your classes’ epics and spell quests still need from the zone you are in, while Goals › Epics or Spell Quests is on; the
                        same switch is on those pages
                      </span>
                    </label>
                  )}
                  {mod.crawl && (
                    <label className="row">
                      <Switch
                        on={(o.achievements ?? DEFAULT_ACHIEVEMENT_OPTIONS).crawl ?? true}
                        onChange={(v) => update(o.id, { achievements: { ...DEFAULT_ACHIEVEMENT_OPTIONS, ...o.achievements, crawl: v } })}
                        label="Show the Dungeon Crawl route’s next stops"
                      />
                      Show the Dungeon Crawl route
                      <span className="faint small">
                        in an instance of a zone that has a route (Motes › Crawl route): the stop to go to next, by its number on the game’s map and its floor, and the rares left
                      </span>
                    </label>
                  )}
                  {mod.slayer && (
                    <div className="row small">
                      <span>The Slayer plan’s step</span>
                      <span className="faint small">is turned on for each character on its own, with On the overlay at the top of</span>
                      {go ? (
                        <button className="link-button inline small" onClick={() => go('slayer')}>
                          the Slayer page
                        </button>
                      ) : (
                        <span className="faint small">the Slayer page</span>
                      )}
                    </div>
                  )}
                  {(mod.factions || mod.slayer) && (
                    <label className="row">
                      <Switch on={achievementCues} onChange={(v) => patchSettings((s) => ({ ...s, achievementCues: v }))} label="Say when a step is done" />
                      Say when a step is done
                      <span className="faint small">
                        {andList([mod.factions && 'the faction plan’s (as on its Now card)', mod.slayer && 'the Slayer plan’s'])}: each achievement finished flashes on the alerts
                        overlay, and the step to go on to is said
                      </span>
                    </label>
                  )}
                  <p className="faint small m-0">
                    {sentence([
                      mod.factions && 'the step of the faction plan you follow (Factions › Plan), counting down as your factions move',
                      mod.slayer && 'the Slayer plan’s step for the zone you are in, or the one to head to (the Slayer page)',
                      mod.hunter && 'the Hunter named left in your zone (the Hunter page)',
                      'the Slayer achievements your last half hour of kills counted toward, on top of your achievements export',
                      'the skills your skill achievements want that went up in the last half hour'
                    ])}{' '}
                    It shows nothing when there is nothing to show.
                  </p>
                </>
              )}
              <div className="overlay-place">
                {(
                  [
                    ['x', 'Left'],
                    ['y', 'Top'],
                    ['width', 'Width'],
                    ['height', 'Height']
                  ] as const
                ).map(([k, label]) => (
                  <Field key={k} label={label}>
                    <NumberInput
                      value={Math.round(o[k])}
                      min={k === 'width' || k === 'height' ? 40 : undefined}
                      onChange={(v) => v !== undefined && update(o.id, { [k]: k === 'width' || k === 'height' ? Math.max(40, v) : v }, TYPING_SAVE_MS)}
                    />
                  </Field>
                ))}
                <button
                  className="btn small ghost"
                  title="Moves it to the middle of the screen this window is on: for an overlay lost off screen after a monitor change"
                  onClick={() => update(o.id, bringOnScreen(o))}
                >
                  Bring on screen
                </button>
              </div>
              {!BUILTIN_OVERLAYS.includes(o.id) && (
                <ConfirmButton question={`Remove ${o.name}?`} onConfirm={() => void patchSettings((s) => ({ ...s, overlays: s.overlays.filter((x) => x.id !== o.id) }))}>
                  Remove overlay
                </ConfirmButton>
              )}
            </div>
          </div>
        ))}
        <div className="card empty" style={{ display: 'grid', placeItems: 'center', gap: 10 }}>
          <div>Another damage meter window: say, one for the fight and one for the whole session, or one for healing.</div>
          <button
            className="btn"
            onClick={() =>
              patchSettings((s) => ({
                ...s,
                overlays: [
                  ...s.overlays,
                  {
                    id: `meter-${Date.now()}`,
                    name: 'Meter',
                    kind: 'meter',
                    ...newOverlaySpot({ x: 440, y: 560 }, s.overlays),
                    width: 380,
                    height: 300,
                    opacity: 1,
                    fontSize: 13,
                    visible: true,
                    groupByTarget: false,
                    meter: { ...DEFAULT_METER_OPTIONS }
                  }
                ]
              }))
            }
          >
            <Icon name="plus" /> Add meter overlay
          </button>
        </div>
        <div className="card empty" style={{ display: 'grid', placeItems: 'center', gap: 10 }}>
          <div>Another bar window, for spells or trigger timers you want kept apart — say, mez timers.</div>
          <button
            className="btn"
            onClick={() =>
              patchSettings((s) => ({
                ...s,
                overlays: [
                  ...s.overlays,
                  {
                    id: `timers-${Date.now()}`,
                    name: 'Extra timers',
                    kind: 'timers',
                    ...newOverlaySpot({ x: 200, y: 200 }, s.overlays),
                    width: 320,
                    height: 300,
                    opacity: 1,
                    fontSize: 15,
                    visible: true,
                    groupByTarget: false
                  }
                ]
              }))
            }
          >
            <Icon name="plus" /> Add timer overlay
          </button>
        </div>
      </div>
    </>
  )
}
