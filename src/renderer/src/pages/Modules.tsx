import { useContext } from 'react'
import { useActions, useSettled } from '../state'
import { ConfirmButton, Info, Switch } from '../components/ui'
import { GoContext } from '../nav'
import type { PageId } from '../main'
import type { AppSettings } from '../../../shared/types'
import { MODULES, NAV_GROUPS, dependants, moduleState, withModule, type ModuleDef, type ModuleId, type ModuleState, type NavGroup } from '../../../shared/modules'

// Settings › Modules: every part of the app that can be switched off, by the sidebar group it belongs
// to. One list (src/shared/modules.ts) says what each is, what it is built on and what stops with it;
// this page only draws it. A module's own settings stay on its page: here are its switch, and the
// switches inside it that the settings already keep.

/** What each sidebar group is for, under its name. */
const GROUP_LEAD: Record<NavGroup, string> = {
  Play: 'What runs beside the game.',
  Character: 'What the character is made of.',
  Goals: 'What you are working towards.',
  Cues: 'What the app watches for and says.'
}

/** What is always part of the app, by group: said so the list of switches is not taken for the whole app. */
const CORE: Record<NavGroup, string> = {
  Play: 'Live, Damage Meter, Loot and Respawns',
  Character: 'Stats, Gear and Motes',
  Goals: 'Achievements',
  Cues: 'Spell Timers, Buffs and Triggers'
}

/** Where a module stands, in a chip: on, off, waiting on another module, or on with nothing set up. */
function StateChip({ state, idle }: { state: ModuleState; idle: string | null }) {
  if (state.kind === 'off') return <span className="chip module-state off">Off</span>
  if (state.kind === 'waiting') return <span className="chip warn module-state">Waiting for {state.needs.map((n) => n.label).join(' and ')}</span>
  if (idle) return <span className="chip module-state idle">On, idle</span>
  return <span className="chip ok module-state">On</span>
}

function ModuleCard({ m, settings }: { m: ModuleDef; settings: AppSettings }) {
  const { patchSettings } = useActions()
  const go = useContext(GoContext)
  const id = m.id as ModuleId
  const state = moduleState(id, settings.modules)
  const switched = state.kind !== 'off'
  const on = state.kind === 'on'
  const idle = on ? (m.idle?.(settings) ?? null) : null
  const builtOn = dependants(id)
  return (
    <div className={`card module-card${switched ? '' : ' off'}`}>
      <div className="row">
        <Switch on={switched} label={m.label} onChange={(v) => void patchSettings((x) => ({ ...x, modules: withModule(x.modules, id, v) }))} />
        <h3 className="module-name">{m.label}</h3>
        <StateChip state={state} idle={idle} />
        <Info label={`What stops while ${m.label} is off`} text={`Off: ${m.stops} What it has saved is kept, and is there when you switch it on again.`} />
        <span className="grow" />
        {m.where && <span className="faint small">{m.where}</span>}
        {on && m.page && go && (
          <button className="btn small" onClick={() => go(m.page as PageId)}>
            Open
          </button>
        )}
      </div>
      <p className="muted small module-summary">{m.summary}</p>
      {state.kind === 'waiting' && (
        <div className="notice warn row module-note">
          <span className="grow">It is switched on, and waits for {state.needs.map((n) => n.label).join(' and ')}, which it is built on.</span>
          {state.needs.map((n) => (
            <button key={n.id} className="btn small" onClick={() => void patchSettings((x) => ({ ...x, modules: withModule(x.modules, n.id as ModuleId, true) }))}>
              Turn {n.label} on
            </button>
          ))}
        </div>
      )}
      {idle && <div className="faint small module-note">{idle}</div>}
      {on && builtOn.length > 0 && <div className="faint small module-note">{builtOn.map((d) => d.label).join(' and ')} is built on this, and waits while it is off.</div>}
      {switched && m.parts && (
        <div className="module-parts">
          {m.parts.map((p) => (
            <label key={p.id} className="check" title={on ? undefined : `Waits with ${m.label}`}>
              <Switch on={p.on(settings)} disabled={!on} onChange={(v) => void patchSettings((x) => p.set(x, v))} />
              <span>
                {p.label}
                <span className="faint small module-part-summary">{p.summary}</span>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

export function Modules() {
  const { patchSettings } = useActions()
  const settings = useSettled((s) => s.settings)
  const changed = Object.keys(settings.modules).length > 0
  const off = (MODULES as readonly ModuleDef[]).filter((m) => moduleState(m.id, settings.modules).kind !== 'on').length
  return (
    <>
      <div className="page-head">
        <p>
          The parts of the app you can do without. A module that is off does no work: it reads no log lines, keeps no timers and answers nothing, and its page or tab is gone from
          view. What it saved is kept, and is there when you switch it on again.
        </p>
        <div className="actions">
          <span className="faint small">
            {MODULES.length - off} of {MODULES.length} at work
          </span>
          <ConfirmButton
            className="btn small"
            disabled={!changed}
            title={changed ? 'Every module as it is on a new install' : 'Every module is at its default'}
            question="Put every module back?"
            onConfirm={() => void patchSettings((x) => ({ ...x, modules: {} }))}
          >
            Back to the defaults
          </ConfirmButton>
        </div>
      </div>
      {NAV_GROUPS.map((group) => {
        const own = (MODULES as readonly ModuleDef[]).filter((m) => m.group === group)
        return (
          <section key={group} className="module-group" aria-label={`${group} modules`}>
            <div className="module-group-head">
              <h2>{group}</h2>
              <span className="faint small">{GROUP_LEAD[group]}</span>
              <span className="grow" />
              <span className="faint small">Always on: {CORE[group]}</span>
            </div>
            <div className="stack gap-8">
              {own.map((m) => (
                <ModuleCard key={m.id} m={m} settings={settings} />
              ))}
            </div>
          </section>
        )
      })}
    </>
  )
}
