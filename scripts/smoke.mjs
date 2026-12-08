// Starts the app on a throwaway profile, checks that its window came up with a state, and asks it
// to quit, as a player's second copy would. For CI after a build:
//
//   node scripts/smoke.mjs                      the built source (out/) under node_modules' Electron
//   node scripts/smoke.mjs dist/win-unpacked/Legends Tracker.exe   a packaged copy
//
// Exits 0 when the app started, answered app:state, had its audio window and its workers up, saved a
// switch and a trigger changed by clicking the pages, and quit by itself; 1 otherwise.

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const root = resolve(import.meta.dirname, '..')
// The electron package's own path, which fetches the program first when it is missing: Electron 44.7
// and later do so on first use rather than at npm install.
const exe = process.argv[2] ? resolve(process.argv[2]) : String(createRequire(import.meta.url)('electron'))
const appArgs = process.argv[2] ? [] : [root]
const port = 9400 + Math.floor(Math.random() * 400)
const profile = mkdtempSync(join(tmpdir(), 'lt-smoke-'))
const env = { ...process.env, EQL_USER_DATA: profile }

// A tiny game folder beside the profile: the test spell files and one character log with a mote in
// it. A first start with no mote history reads it on the mote worker thread, which only a packaged
// build lays out the way an installed copy does.
const game = join(profile, 'game')
mkdirSync(join(game, 'Logs'), { recursive: true })
for (const f of ['spells_us.txt', 'spells_us_str.txt']) copyFileSync(join(root, 'tests', 'fixtures', f), join(game, f))
writeFileSync(
  join(game, 'Logs', 'eqlog_Smoke_test.txt'),
  '[Thu Sep 24 16:00:00 2026] You have entered The Plane of Fear 4 (Refined).\r\n' +
    '[Thu Sep 24 16:23:16 2026] You looted 4 Mote of Major Potential from Reward Chest and stored it in your currency.\r\n'
)
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ installDir: game, logFile: '', autoStart: false, hotkeys: false, audio: { muted: true } }))

function fail(message) {
  console.error(`smoke: ${message}`)
  process.exitCode = 1
}

/** Waits for `test` to return something, trying every 250 ms for `ms`. */
async function until(what, ms, test) {
  const end = Date.now() + ms
  for (;;) {
    try {
      const v = await test()
      if (v) return v
    } catch {
      // not up yet
    }
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`)
    await sleep(250)
  }
}

/** Evaluates `expression` in the page, awaiting a promise. */
async function evaluate(wsUrl, expression) {
  const ws = new WebSocket(wsUrl)
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)))
  const reply = new Promise((ok) => (ws.onmessage = (ev) => ok(JSON.parse(ev.data))))
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
  const m = await reply
  ws.close()
  if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? 'page error')
  return m.result?.result?.value
}

/**
 * The pages the app's DevTools port lists.
 * @returns {Promise<{ type: string; url: string; webSocketDebuggerUrl: string }[]>}
 */
async function debugTargets() {
  return /** @type {Promise<{ type: string; url: string; webSocketDebuggerUrl: string }[]>} */ ((await fetch(`http://127.0.0.1:${port}/json`)).json())
}

const app = spawn(exe, [...appArgs, `--remote-debugging-port=${port}`], { env, stdio: 'ignore' })
/** @type {number | null} */
let exited = null
app.on('exit', (code) => (exited = code ?? 0))

try {
  const page = await until('the main window', 45_000, async () => {
    const targets = await debugTargets()
    return targets.find((t) => t.type === 'page' && /index\.html/.test(t.url))
  })
  const state = await until('app:state', 20_000, () =>
    evaluate(page.webSocketDebuggerUrl, "window.eql.invoke('app:state').then((s) => ({ keys: Object.keys(s), overlays: s.settings.overlays.length }))")
  )
  for (const key of ['settings', 'status', 'timers', 'feed', 'character']) if (!state.keys.includes(key)) fail(`app:state has no ${key}`)
  if (!state.overlays) fail('app:state has no overlays')
  console.log(`smoke: the window came up; app:state has ${state.keys.length} fields and ${state.overlays} overlays`)

  // The mote worker read the fake log: its mote is in the history.
  const motes = await until('the mote history', 30_000, () =>
    evaluate(page.webSocketDebuggerUrl, "window.eql.invoke('motes:get').then((m) => (m.scanning ? null : m.daily['2026-09-24'] ?? { none: true }))")
  )
  if (motes.major !== 4) fail(`the mote history did not come from the worker: ${JSON.stringify(motes)}`)
  else console.log('smoke: the mote worker read the log (4 Major on 2026-09-24)')

  // The Windows calls (koffi) load: without them the app takes the game for always running, and
  // nothing else would fail (1.2.0 shipped so, LT-319; LT-431).
  const diag = await until('the diagnostics', 10_000, () => evaluate(page.webSocketDebuggerUrl, "window.eql.invoke('app:diagnostics')"))
  if (!/Windows calls \(koffi\): available/.test(diag)) fail(`the Windows calls did not load: ${/Windows calls \(koffi\): [^\n]*/.exec(diag)?.[0] ?? 'no line'}`)
  else if (/Windows API unavailable/.test(diag)) fail('main.log says the Windows API is unavailable')
  else console.log('smoke: the Windows calls (koffi) loaded')

  // The audio window (the hidden mixer, whose CSP the build tightens) is up beside the main one (LT-630).
  const targets = await debugTargets()
  if (!targets.some((t) => /audio\.html/.test(t.url))) fail(`the audio window is not up (targets: ${targets.map((t) => t.url).join(', ')})`)
  else console.log('smoke: the audio window is up')

  // The page's two Web Workers answer: the gear optimiser and the faction planner.
  const workers = await until('the page workers', 20_000, () => evaluate(page.webSocketDebuggerUrl, 'window.ltSmoke.pingWorkers()'))
  if (!workers.gear || !workers.plan) fail(`a page worker did not answer: ${JSON.stringify(workers)}`)
  else console.log('smoke: the gear and plan workers answer')

  // The group-health worker starts, and loads koffi inside the worker (from app.asar.unpacked in a packaged build).
  // Its channel is refused while Health and mana cues is off (Settings › Modules), so a profile with the
  // module off skips the check rather than waiting the full 20 s for an answer that cannot come (LT-763).
  const cuesOff = await evaluate(page.webSocketDebuggerUrl, "window.eql.invoke('app:state').then((s) => s.settings.modules?.screencues === false)")
  const health = cuesOff
    ? { skipped: true }
    : await until('the group health worker', 20_000, () => evaluate(page.webSocketDebuggerUrl, "window.eql.invoke('groupHealth:selfTest')"))
  if (health.skipped) console.log('smoke: the group health worker was not asked (Health and mana cues is switched off)')
  else if (!health.pong) fail(`the group health worker did not answer: ${health.error ?? ''}`)
  else if (!health.koffi) fail(`the group health worker could not load the Windows calls: ${health.error ?? ''}`)
  else console.log('smoke: the group health worker answers, with the Windows calls loaded')

  // Two real save paths, clicked as a player would (LT-755): a page that draws but whose save is broken
  // is what nothing else here would catch. Settings › General's "Yield CPU to EverQuest" switch turned
  // off, and a new trigger added on Triggers and saved; both files are read once the app has quit. The
  // What's new window, closed first, is the third: its version is kept in settings.json.
  // Once, not retried: a second try would turn the switch back on.
  const clicked = await evaluate(
    page.webSocketDebuggerUrl,
    `(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms))
        const find = async (what, test) => {
          for (let i = 0; i < 40; i++) {
            const el = test()
            if (el) return el
            await wait(100)
          }
          throw new Error('no ' + what)
        }
        const go = (label) => [...document.querySelectorAll('button.nav-item')].find((b) => b.title === label).click()
        // What's new: the profile was not a fresh install, so the version before this one was seen and
        // this one's notes show, read from the changelog built into the app. Got it closes it for good.
        const dialog = await find("the What's new window", () => document.querySelector('dialog.whats-new[open]'))
        if (!dialog.querySelector('.whats-new-notes p')) throw new Error("the What's new window had no notes")
        ;[...dialog.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it').click()
        await find("the What's new window to close", () => !document.querySelector('dialog.whats-new'))
        go('Settings')
        const row = await find('the Yield CPU switch', () => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Yield CPU to EverQuest')))
        const sw = row.querySelector('[role=switch]')
        if (sw.getAttribute('aria-checked') !== 'true') throw new Error('the switch was not on to start with')
        sw.click()
        await find('the switch to turn off', () => sw.getAttribute('aria-checked') === 'false')
        go('Triggers')
        const add = await find('New trigger', () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'New trigger'))
        add.click()
        const save = await find('Save changes', () => [...document.querySelectorAll('button.primary')].find((b) => b.textContent.trim() === 'Save changes' && !b.disabled))
        save.click()
        await find('the trigger to save', () => [...document.querySelectorAll('button.primary')].find((b) => b.textContent.trim() === 'Saved'))
        return true
      })()`
  )
  if (clicked) console.log('smoke: clicked a switch on Settings and saved a new trigger on Triggers')

  // A second copy with --quit asks the first to save and close, and exits itself.
  const quitter = spawn(exe, [...appArgs, '--quit'], { env, stdio: 'ignore' })
  await until('the app to quit', 20_000, () => exited !== null)
  quitter.kill()
  console.log(`smoke: the app quit when asked (exit ${exited})`)
  if (exited !== 0) fail(`the app exited with ${exited}`)

  // What the clicks saved, from the files themselves.
  const saved = JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8'))
  if (saved.yieldToGame !== false) fail(`settings.json did not keep the switch turned off (yieldToGame ${saved.yieldToGame})`)
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  if (saved.seenVersion !== version) fail(`settings.json did not keep What's new as seen (seenVersion ${saved.seenVersion}, running ${version})`)
  const triggers = JSON.parse(readFileSync(join(profile, 'triggers.json'), 'utf8'))
  const list = Array.isArray(triggers) ? triggers : (triggers.triggers ?? [])
  if (!list.some((t) => t.name === 'New trigger')) fail('triggers.json does not have the trigger saved on Triggers')
  else console.log('smoke: settings.json and triggers.json kept what was clicked')
} catch (e) {
  fail(e instanceof Error ? e.message : String(e))
} finally {
  if (exited === null) app.kill()
  await sleep(500)
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
}
