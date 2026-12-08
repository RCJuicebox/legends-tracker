// The main process. bootstrap.ts runs first: it sets up the log and settings folder and decides
// whether this copy runs at all; a second copy stops there, having built nothing.
import { appIcon, onFatalSave, primaryInstance } from './bootstrap'
import { app, dialog, protocol, screen, session } from 'electron'
import { basename, join } from 'node:path'
import { createContext, type AppContext } from './context'
import { registerLifecycle } from './lifecycle'
import { registerAppIpc } from './ipc/app'
import { registerTriggerIpc } from './ipc/triggers'
import { registerSpellIpc } from './ipc/spells'
import { registerLogIpc } from './ipc/logs'
import { registerPlayIpc } from './ipc/play'
import { registerCommunityIpc } from './ipc/community'
import { registerAudioIpc } from './ipc/audio'
import { registerCharacterIpc } from './ipc/character'
import { registerDemoIpc } from './demo'
import { appUserModelId, ensureSourceShortcut } from './appIdentity'
import { isOwnPage } from './push'
import { log, logDir } from './log'
import { defaultPlacement, overlayScale } from '../shared/overlays'
import { filesSetAside } from './storeCore'
import { overlaysAtWork } from '../shared/modules'
import { fillSeenVersion } from './whatsNew'

if (primaryInstance) {
  // Building the context reads every settings file; a throw there must end this copy, not leave a
  // process with no window holding the single-instance lock. showErrorBox is safe before ready.
  let ctx: AppContext | undefined
  try {
    ctx = createContext()
    const saved = ctx
    onFatalSave(() => saved.store.flushAll())
    registerLifecycle(ctx)
  } catch (e) {
    cannotStart(e)
    app.exit(1)
  }
  if (ctx) {
    const built = ctx
    void app.whenReady().then(async () => {
      try {
        await start(built)
      } catch (e) {
        cannotStart(e)
        app.quit()
      }
    })
  }
}

function cannotStart(e: unknown): void {
  log.error('Start failed:', e)
  dialog.showErrorBox(
    'Legends Tracker could not start',
    `${e instanceof Error ? e.message : String(e)}\n\nThe details are in ${join(logDir(), 'main.log')}. Legends Tracker will close now.`
  )
}

async function start(ctx: AppContext): Promise<void> {
  const { store, engine, windows } = ctx
  app.setAppUserModelId(appUserModelId())
  ensureSourceShortcut(appIcon)
  // Output-device names are only visible to pages granted 'media', and navigator.clipboard.writeText
  // (the Copy buttons) needs 'clipboard-sanitized-write'; both go to our own pages only.
  const granted = new Set(['media', 'clipboard-sanitized-write'])
  session.defaultSession.setPermissionCheckHandler((wc, permission) => granted.has(permission) && !!wc && isOwnPage(wc.getURL()))
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(granted.has(permission) && isOwnPage(wc.getURL())))
  protocol.handle('eqicon', async (req) => {
    const url = new URL(req.url)
    const n = Number(url.pathname.replace(/\//g, ''))
    const png = !Number.isFinite(n) ? null : url.hostname === 'item' ? await ctx.icons.itemPng(n) : await ctx.icons.png(n)
    return png ? new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=86400' } }) : new Response(null, { status: 404 })
  })
  for (const register of [
    registerAppIpc,
    registerTriggerIpc,
    registerSpellIpc,
    registerLogIpc,
    registerPlayIpc,
    registerCommunityIpc,
    registerAudioIpc,
    registerCharacterIpc,
    registerDemoIpc
  ]) {
    register(ctx)
  }
  // The tray comes first: closing the window hides it, so without a tray icon a failed start below
  // would leave a process nobody can reach.
  windows.createTray({
    arranging: () => ctx.overlays.isArranging,
    setArranging: ctx.setArranging,
    muted: () => store.settings.get().audio.muted,
    toggleMute: ctx.toggleMute,
    updateReady: () => (ctx.updater.status.state === 'ready' ? ctx.updater.status.version : ''),
    installUpdate: () => void ctx.installUpdate()
  })
  fillSeenVersion(store)
  windows.createAudio()
  windows.createMain()
  await engine.init()
  ctx.logSettings()
  // Every file set aside at start, the features' own as well as the Store's (LT-612).
  if (filesSetAside().length) {
    const names = filesSetAside()
      .map((f) => basename(f))
      .join(', ')
    engine.pushFeed('warn', `Some saved settings could not be read and were set aside (${names}, in the app's data folder); defaults are in use for them.`)
  }
  if (store.unreadable.length) {
    engine.pushFeed(
      'warn',
      `${store.unreadable.join(', ')} could not be opened (another program may be holding ${store.unreadable.length === 1 ? 'it' : 'them'}); defaults are in use and changes are not saved to ${store.unreadable.length === 1 ? 'it' : 'them'} this run. Restart Legends Tracker to read ${store.unreadable.length === 1 ? 'it' : 'them'} again.`
    )
  }
  if (store.newer.length) {
    engine.pushFeed(
      'warn',
      `${store.newer.join(', ')} ${store.newer.length === 1 ? 'was' : 'were'} saved by a newer version of Legends Tracker. They are read, but changes made in this version are not saved to them; update to keep changes.`
    )
  }
  if (store.settingsFresh) placeOverlaysForNewInstall(ctx)
  // An overlay of a module that is off (the meter, Respawns) is not shown (FEAT-044).
  ctx.overlays.apply(overlaysAtWork(store.settings.get().overlays, store.settings.get().modules))
  ctx.overlays.followDisplays()
  ctx.watcher.start()
  ctx.updater.start()
  ctx.applyHotkeys()
  // New windows (overlays, the main window reopened) start at normal priority; catch them up.
  ctx.applyPriority()
  // Renderers start a moment after their windows; look again once they have.
  for (const ms of [3000, 10_000]) setTimeout(ctx.applyPriority, ms).unref()
  app.on('browser-window-created', () => setTimeout(ctx.applyPriority, 1500))
  setInterval(ctx.applyPriority, 60_000).unref()
}

/**
 * A first install gets its overlays laid out on the primary monitor, not wherever the defaults point,
 * and sized, text too, for its height.
 */
function placeOverlaysForNewInstall(ctx: AppContext): void {
  const a = screen.getPrimaryDisplay().workArea
  const s = ctx.store.settings.get()
  const scale = overlayScale(a)
  const place = defaultPlacement(a, scale)
  ctx.store.settings.set({ ...s, overlays: s.overlays.map((o) => (place[o.id] ? { ...o, ...place[o.id], fontSize: Math.round(o.fontSize * scale) } : o)) })
}
