import { timeOfDay } from '../core/format'
import { unreadText } from '../core/unreadLines'
import { diffSpellBooks, spellDiffEmpty, spellDiffSummary, spellDiffText } from '../core/spellDiff'
import type { SpellBook } from '../core/spells'
import { app, globalShortcut, nativeTheme, Notification, session, utilityProcess } from 'electron'
import { HOTKEYS } from '../shared/hotkeys'
import { promises as fs, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { Store } from './store'
import { Engine } from './engine'
import { appEngineEnv } from './engineEnv'
import { SpeechWorker } from './speech'
import { KokoroSpeech } from './kokoroSpeech'
// oxlint-disable-next-line import/default -- electron-vite's ?modulePath import: the build supplies the default export
import kokoroWorkerPath from './kokoroWorker?modulePath'
import { VoiceRouter } from './voiceRouter'
import { IconSource, characterSkin } from './icons'
import { runGameStart } from './skinBuilds'
import { refreshNamesSkins } from './loadoutNames'
import { setLiveModels } from './liveModels'
import { OverlayManager } from './overlays'
import { GameWatcher } from './gameWatcher'
import { overlaysVisible } from '../core/overlayVisibility'
import { Updater } from './updater'
import { yieldPriority } from './priority'
import { AchievementFiles } from './achievements'
import { InventoryFiles } from './inventory'
import { ItemCatalog } from './items'
import { GameTables } from './stats'
import { WikiCatalog } from './wikiCatalog'
import { ToolsCatalog } from './toolsCatalog'
import { CommunityData } from './communityData'
import { SeqoShare } from './seqoShareControl'
import { CastHistory, castCounter, dayConsumer, resistCounter, spellMergeCounter } from './castHistory'
import { meleeCounter } from '../core/meleeTally'
import { RecipeBook } from './recipes'
import { AchievementHistory, completionsConsumer } from './achievementHistory'
import { OfferHistory, PurchaseHistory, offerConsumer, purchaseConsumer } from './purchases'
import { ChatPriceHistory, chatPriceConsumer } from './chatPrices'
import { MobDropHistory, mobDropConsumer } from './mobDrops'
import type { Factions } from '../features/factions/main'
import type { SlayerPlanner } from '../features/slayer/main'
import type { HunterPlanner } from '../features/hunter/main'
import type { SkyTracker } from '../features/sky/main'
import type { ReincarnationTracker } from '../features/reincarnation/main'
import type { EpicTracker } from '../features/epics/main'
import type { CollectionsTracker } from '../features/collections/main'
import type { WorldMap } from '../features/worldmap/main'
import type { CrawlGuide } from '../features/crawl/main'
import { BestDpsStore } from './bestDps'
import { MemorizedSpells, memorizedConsumer } from './memorizedSpells'
import { CONSUMER_MODULES, createFeatures, FEATURE_CONSUMERS } from '../features/main'
import { anyModuleOn, channelRefusal, overlaysAtWork } from '../shared/modules'
import { LogHistory, type HistoryWhere } from './sources/logHistory'
import { TradeFavorites } from './tradeFavorites'
import { LiveAchievements } from './liveAchievements'
import { NpcPages } from './sources/npcPages'
import { GroupHealth } from './groupHealth'
import { LootAlerts } from './lootAlerts'
import { ServerStatus } from './serverStatus'
import { modulesOn, type AppFeature } from './appFeature'
import { SkillHistory, skillConsumer } from './skillHistory'
import { AaHistory, aaConsumer } from './aaHistory'
import { ZoneHistory, zoneConsumer } from './zoneHistory'
import { VoidHistory, voidConsumer } from './voidHistory'
import { PetStore, PetWiki } from './pets'
import { isGameRunning, listLogs, logIsIn } from './game'
import { LogFolders, otherArchiveDir } from './logFolders'
import { Windows, loadPage } from './windows'
import { appIcon, preloadPath, resources } from './bootstrap'
import { log } from './log'
import { sources } from './sources/registry'
import { gateChannels } from './ipc/handle'
import { jobs } from './sources/jobs'
import { settingsSummary } from '../core/diagnosticsText'
import { homedir } from 'node:os'
import type { AppSettings, Trigger, WatchStatus } from '../shared/types'
import type { AudioDevice } from '../shared/ipc'
import { cacheDir } from './paths'
import { perf } from './perf'
import { characterLogFile, logStem } from './storeCore'
import { sweepScreenCaptures } from './ocr'
import { engineOutputs, updateListener } from './contextParts'

/**
 * Everything the main process runs, built once. The IPC handlers, the lifecycle and the start-up all
 * work through this, so none of them keeps state of its own.
 */
export interface AppContext {
  store: Store
  engine: Engine
  windows: Windows
  overlays: OverlayManager
  watcher: GameWatcher
  updater: Updater
  speech: SpeechWorker
  kokoro: KokoroSpeech
  icons: IconSource
  achievementFiles: AchievementFiles
  inventoryFiles: InventoryFiles
  gameTables: GameTables
  wikiCatalog: WikiCatalog
  /** Gear eqlwiki has no page for yet, from eqlegendstools.com. */
  toolsCatalog: ToolsCatalog
  /** What other players' logs saw, from SEQO's community file (the Community data module). */
  community: CommunityData
  /** Sharing the player's logs with SEQO, when they said yes (the Community data module's Share part). */
  seqoShare: SeqoShare
  /** Every consumer's counts over each character's log history, in one cache file (log-history.json). */
  logHistory: LogHistory
  /** Other PCs' Logs folders (Settings › Game and logs), and whether each answers. */
  logFolders: LogFolders
  castHistory: CastHistory
  /** Your spells resisted, per name per day (LT-722). */
  resistHistory: CastHistory
  /** Spell ranks bought with motes, by ranked name per day (LT-756). */
  spellMergeHistory: CastHistory
  /** The character's own melee day by day, read the way casts are: what worn effects and procs are weighed against. */
  meleeHistory: CastHistory
  recipeBook: RecipeBook
  purchases: PurchaseHistory
  /** What merchants last offered the character for each item (LT-725). */
  offers: OfferHistory
  /** What players ask and pay for items in chat, over the logs. */
  chatPrices: ChatPriceHistory
  mobDrops: MobDropHistory
  /** The Factions page's side: faction changes and their causes over the logs, and the wiki pages behind the plan. */
  factions: Factions
  /** The faction plan followed and the Slayer counts, for the achievements overlay. */
  liveAchievements: LiveAchievements
  /** eqlwiki's pages for named mobs, for the Slayer counts and the faction plan (one cache for both). */
  npcPages: NpcPages
  /** Plan › Hunter's side: which Hunter achievements the player has said do not work. */
  hunter: HunterPlanner
  /** Plan › Plane of Sky's side (an optional module): the Sky's items counted over the logs, and each character's wish list. */
  sky: SkyTracker
  /** Goals › Epics' side (an optional module): the epic pieces counted over the logs, and each character's ticks and corrections. */
  epics: EpicTracker
  /** Goals › Collections' side (an optional module): the Collections lines counted over the logs, and each character's slots ticked by hand. */
  collections: CollectionsTracker
  worldmap: WorldMap
  /** The Crawls page's side: the Dungeon Crawl routes, and the run in hand. */
  crawl: CrawlGuide
  /** Goals › Reincarnation's side (an optional module): each character's ranks set by hand and plan of trios. */
  reincarnation: ReincarnationTracker
  /** Plan › Slayer's side: the plan's data, and the player's choices (the overlay makes the plan from them). */
  slayer: SlayerPlanner
  /** The parts that register, and flush, themselves (AppFeature): the two above. */
  features: AppFeature[]
  /** Each skill's last value the log gave, for the skill achievements. */
  skills: SkillHistory
  /** The AAs bought and the ability points the log recorded, for Stats › AAs. */
  aaHistory: AaHistory
  /** The zones each character's log has entered, for the Exploration achievements (LT-732). */
  zoneVisits: ZoneHistory
  /** The Void's weekly rewards each character's log has seen handed over, for Motes › Runs. */
  voidGifts: VoidHistory
  /** Achievements over time: the log's completions and a snapshot of each export (FEAT-032). */
  achievementHistory: AchievementHistory
  tradeFavorites: TradeFavorites
  petStore: PetStore
  /** Damage Meter › Best DPS: each character's best fights by trio (best-dps.json). */
  bestDps: BestDpsStore
  /** The spells each character has memorized in its logs (the trio proof's word on casts). */
  memorized: MemorizedSpells
  petWiki: PetWiki
  /** Characters whose log has been read back for the pet this session; after that the live log keeps it. */
  petScanned: Set<string>
  /** The audio window's output devices, as it last reported them. */
  audioDevices: AudioDevice[]
  /** What the audio window could not do, by kind and words, with how often (LT-618). */
  audioProblems: Map<string, number>

  installDir(): string
  /** The character being played: `Name_server`, or '' with no log chosen. */
  characterKey(): string
  /** A character's log, with its archives: where the log-history pages read from. */
  historyOf(character: string): HistoryWhere
  /** Every character with a log on this PC or in another PC's folder: this PC's first, each newest first. */
  logCharacters(): Promise<string[]>
  /** Stores settings and makes everything follow them: overlays, audio, priority, the engine. */
  saveSettings(next: AppSettings): AppSettings
  /** Stores the trigger list and makes the engine use it. */
  saveTriggers(list: Trigger[]): void
  setArranging(on: boolean): void
  toggleMute(): void
  applyPriority(): void
  refreshOverlayVisibility(): void
  /** Registers the global hotkeys, or removes them, as the setting says. */
  applyHotkeys(): void
  /** Hotkeys another program already holds, from the last registration. */
  hotkeysTaken: string[]
  /** Writes a summary of the settings to the diagnostic log, when it has changed. */
  logSettings(): void
  /** Set by the lifecycle: restarts into a downloaded update after everything is written. */
  /** Restarts into a downloaded update; `unasked` when the player did not press for it. */
  installUpdate(unasked?: boolean): Promise<void>
}

export function createContext(): AppContext {
  const store = new Store(join(resources, 'defaults', 'triggers.json'))
  const dataDir = app.getPath('userData')
  const installDir = () => store.settings.get().installDir
  const speech = new SpeechWorker()
  // The Kokoro voices: natural-sounding, rendered on this PC once their model is downloaded.
  const kokoro = new KokoroSpeech({ fork: () => utilityProcess.fork(kokoroWorkerPath, [], { serviceName: 'Legends Tracker voices' }) })
  // The theme is Windows' own setting for this app's windows, so every page's prefers-color-scheme
  // follows it: System, or Light or Dark whatever Windows says.
  nativeTheme.themeSource = store.settings.get().theme
  const windows = new Windows({
    preload: preloadPath,
    icon: appIcon,
    audioSettings: () => store.settings.get().audio,
    uiScale: () => store.settings.get().uiScale,
    setUiScale: (uiScale) => {
      ctx.saveSettings({ ...store.settings.get(), uiScale })
    }
  })
  const toMain = windows.toMain.bind(windows)
  kokoro.onStatus((s) => {
    toMain('state:kokoro', s)
    if (s.state === 'ready' && !s.error) sources.ok('kokoro', 'Downloaded')
    else if (s.error) sources.fail('kokoro', s.error, 'The Windows voice speaks meanwhile')
  })
  // Item pages the Gear page looked up, kept a week; a catalog download refreshes them in passing.
  const itemCatalog = new ItemCatalog(cacheDir())
  // Casts, the melee tally, purchases and faction changes over each character's log and archives,
  // read in one pass.
  // Each had a cache file of its own before; log-history.json replaces them. faction-wiki.json has
  // not been written since the faction book took its place (LT-422). A file another program holds is
  // left for the next start, not a reason this one fails (LT-436).
  for (const f of [join(dataDir, 'cast-history.json'), join(dataDir, 'melee-history.json'), join(dataDir, 'purchases.json'), join(cacheDir(), 'faction-wiki.json')]) {
    try {
      rmSync(f, { force: true })
    } catch (e) {
      log.warn(`Could not remove the retired ${basename(f)}; trying again next start:`, e)
    }
  }
  // Other PCs' Logs folders: each looked at no more than one look at a time, so one whose PC is off never holds things up.
  const logFolders = new LogFolders(() => store.settings.get().logFolders)
  const logHistory = new LogHistory(
    join(cacheDir(), 'log-history.json'),
    {
      casts: dayConsumer(() => castCounter(() => ctx.engine.quickBuffLandings()), 2),
      // 2: crits counted per skill (LT-739).
      melee: dayConsumer(meleeCounter, 3),
      resists: dayConsumer(resistCounter),
      spellMerges: dayConsumer(spellMergeCounter),
      purchases: purchaseConsumer,
      offers: offerConsumer,
      chatPrices: chatPriceConsumer,
      mobDrops: mobDropConsumer,
      skills: skillConsumer,
      aas: aaConsumer,
      zones: zoneConsumer,
      voids: voidConsumer,
      completions: completionsConsumer,
      memorized: memorizedConsumer,
      ...FEATURE_CONSUMERS
    },
    (folder) => logFolders.reachable(folder),
    // A count only an optional module reads waits while that module is off.
    (key) => !CONSUMER_MODULES[key] || anyModuleOn(CONSUMER_MODULES[key], store.settings.get().modules)
  )

  const features = createFeatures({ logHistory, dir: store.dir })
  const memorized = new MemorizedSpells(logHistory, (character) => ctx.historyOf(character))
  const ctx = {
    store,
    windows,
    speech,
    kokoro,
    installDir,
    icons: new IconSource(installDir),
    achievementFiles: new AchievementFiles(
      dataDir,
      installDir,
      (view) => toMain('state:achievements', view),
      () => windows.mainShown
    ),
    gameTables: new GameTables(installDir),
    wikiCatalog: new WikiCatalog(
      (p) => {
        toMain('state:catalog', p)
        // The download is over: what it brought the item cache is written now, once.
        if (!p.busy) void itemCatalog.flush()
      },
      (pages) => void itemCatalog.refreshFrom(pages)
    ),
    // New pieces read: the Gear tools ask for the catalog again, as after a download.
    toolsCatalog: new ToolsCatalog(() => toMain('state:catalog', { ...ctx.wikiCatalog.progress, busy: false })),
    community: new CommunityData(() => void ctx.community.status().then((s) => toMain('state:community', s))),
    logHistory,
    logFolders,
    castHistory: new CastHistory(logHistory, 'casts'),
    meleeHistory: new CastHistory(logHistory, 'melee'),
    resistHistory: new CastHistory(logHistory, 'resists'),
    spellMergeHistory: new CastHistory(logHistory, 'spellMerges'),
    recipeBook: new RecipeBook((p) => toMain('state:recipes', p)),
    purchases: new PurchaseHistory(logHistory, 'purchases'),
    offers: new OfferHistory(logHistory, 'offers'),
    chatPrices: new ChatPriceHistory(logHistory, 'chatPrices'),
    mobDrops: new MobDropHistory(logHistory, 'mobDrops'),
    npcPages: new NpcPages(),
    factions: features.factions,
    skills: new SkillHistory(logHistory, 'skills'),
    aaHistory: new AaHistory(logHistory, 'aas'),
    zoneVisits: new ZoneHistory(logHistory, 'zones'),
    voidGifts: new VoidHistory(logHistory, 'voids'),
    achievementHistory: new AchievementHistory(store.dir, logHistory, 'completions'),
    tradeFavorites: new TradeFavorites(join(dataDir, 'tradeskills.json')),
    inventoryFiles: new InventoryFiles(
      dataDir,
      installDir,
      itemCatalog,
      (view) => toMain('state:inventory', view),
      () => windows.mainShown
    ),
    petStore: new PetStore(),
    bestDps: new BestDpsStore(dataDir),
    memorized,
    petWiki: new PetWiki(),
    petScanned: new Set<string>(),
    audioDevices: [],
    audioProblems: new Map(),
    installUpdate: async () => undefined
  } as unknown as AppContext
  // The merge planner's item follows the levels the playing character's inventory export lists (LT-740).
  ctx.inventoryFiles.onExport = (character, inv, modified) => {
    if (character !== ctx.characterKey()) return
    const names = [...inv.worn, ...inv.bags, ...inv.bank, ...inv.sharedBank].map((it) => it.name)
    ctx.engine.stock.observed(names, modified, 'export')
  }
  // A worn item the wiki has no page for yet is looked up in what the other site gave.
  ctx.inventoryFiles.extraItems = () => ctx.toolsCatalog.items()
  // Gear looted since the export, from the log being watched for the character played.
  ctx.inventoryFiles.logFile = (character) => characterLogFile(character, ctx.characterKey(), store.settings.get().logFile, installDir())
  // Each new achievements export is kept small, for Achievements › Progress (FEAT-032).
  ctx.achievementFiles.onRead = (character, sections, modified) => ctx.achievementHistory.add(character, sections, modified)

  ctx.overlays = new OverlayManager({
    preload: preloadPath,
    load: loadPage,
    onBoundsChanged: (id, b) => {
      const s = store.settings.get()
      // Through the same floor the saved settings have (40 px), though the window will not go smaller anyway.
      const size = { width: Math.max(40, b.width), height: Math.max(40, b.height) }
      store.settings.set({ ...s, overlays: s.overlays.map((o) => (o.id === id ? { ...o, x: b.x, y: b.y, ...size } : o)) })
      toMain('state:settings', store.settings.get())
    }
  })

  ctx.watcher = new GameWatcher((state, previous) => {
    if (previous.gameRunning && !state.gameRunning) ctx.engine.gameClosed()
    if (!previous.gameRunning && state.gameRunning) {
      ctx.engine.gameStarted()
      // Skins' game-start commands the player switched on (Settings › Game UI): as early as the game is seen,
      // ahead of what it loads once a server is picked.
      // Then Live's player models, if switched on: after the skins' commands, one of which may edit the same file.
      const dir = ctx.installDir()
      void runGameStart(dir, ctx.characterKey(), store.settings.get().skinStartCommands).then(() => {
        if (store.settings.get().liveModels) void setLiveModels(dir, true)
      })
      // Loadout names' skin copies, made again if a game patch changed what they were made from.
      void refreshNamesSkins(dir)
    }
    ctx.refreshOverlayVisibility()
    ctx.overlays.setGameInFront(state.foregroundName === 'eqgame')
    // Another window to the front: the game may have put itself above the overlays as it came back.
    if (state.foregroundPid !== previous.foregroundPid) ctx.overlays.reassertTop()
  })

  ctx.updater = new Updater(
    updateListener({
      toMain,
      pushFeed: (kind, text) => ctx.engine.pushFeed(kind, text),
      announce: announceUpdate,
      showMain: () => windows.showMain(),
      install: (unasked) => void ctx.installUpdate(unasked),
      autoRestart: () => store.settings.get().autoRestartUpdates,
      heldBack: (v) => ctx.updater.heldBack(v),
      play: () => ({
        fighting: ctx.engine.meter.fighting,
        lastLineAt: ctx.engine.status.lastLineAt,
        watching: ctx.engine.status.watching,
        gameInFront: ctx.watcher.state.foregroundName === 'eqgame'
      })
    })
  )

  ctx.engine = new Engine(
    store,
    new VoiceRouter(speech, kokoro),
    engineOutputs({
      toMain,
      mainWatches: (c) => windows.mainWatches(c),
      overlays: () => ctx.overlays,
      toAudio: (cmd) => windows.toAudio(cmd),
      combatToMain: (snap) => windows.combatToMain(snap),
      reportStatus: (st) => reportStatus(st, store.settings.get().logFile),
      characterKey: () => ctx.characterKey(),
      pet: ctx.petStore,
      bestDps: ctx.bestDps,
      record: {
        get: (key) => store.characterByKey(key),
        set: (key, rec) => {
          const st = store.settings.get()
          store.settings.set({ ...st, characters: { ...st.characters, [key]: rec } })
        }
      },
      reconfigure: () => ctx.engine.reconfigure(),
      toast: (title, body) => windows.toast(title, body)
    }),
    appEngineEnv({
      dataDir,
      soundDirs: () => [join(dataDir, 'sounds'), join(installDir(), 'AudioTriggers', 'default'), join(installDir(), 'AudioTriggers', 'shared')],
      // The game watcher looks at the process list every three seconds anyway: its answer, rather than
      // another walk of it every half minute for the archiver (LT-377). Before its first look, a walk.
      isGameRunning: async () => ctx.watcher?.gameRunning ?? isGameRunning(),
      memorized: (character, spell) => memorized.has(character, spell),
      logFolders
    })
  )

  ctx.characterKey = () => ctx.engine.characterKey()
  // The character being played reads the log chosen in Settings, wherever it is; any other its own
  // file in the game's Logs folder. The same character played on another PC: its log there, and that
  // PC's archives if it keeps them.
  ctx.historyOf = (character) => ({
    logPath: characterLogFile(character, ctx.characterKey(), store.settings.get().logFile, installDir()),
    archiveDir: ctx.engine.archives.archiveDir(),
    stem: logStem(character),
    elsewhere: store.settings.get().logFolders.map((folder) => ({ folder, logPath: join(folder, `${logStem(character)}.txt`), archiveDir: otherArchiveDir(folder) }))
  })
  ctx.logCharacters = async () => {
    // A folder out of reach still names the characters it held when it last answered: their history is kept.
    const [here, looks] = await Promise.all([listLogs(installDir()), logFolders.lookAll()])
    const there = looks.flatMap((l) => l.logs).sort((a, b) => b.modified - a.modified)
    return [...new Set([...here, ...there].map((l) => l.character))]
  }
  // It reads the standings and the log as they settle, so its engine feature goes after everything the
  // engine has of its own (registered with the features, below), and after the features whose parts
  // of the track it reads and publishes (LT-623).
  ctx.seqoShare = new SeqoShare(ctx)
  ctx.liveAchievements = new LiveAchievements(ctx)
  ctx.hunter = features.hunter
  ctx.slayer = features.slayer
  ctx.sky = features.sky
  ctx.epics = features.epics
  ctx.reincarnation = features.reincarnation
  ctx.crawl = features.crawl
  ctx.collections = features.collections
  ctx.worldmap = features.worldmap
  ctx.features = [
    ctx.factions,
    ctx.slayer,
    ctx.hunter,
    ctx.sky,
    ctx.epics,
    ctx.reincarnation,
    ctx.crawl,
    ctx.collections,
    ctx.worldmap,
    ctx.liveAchievements,
    new GroupHealth(),
    new LootAlerts(),
    new ServerStatus()
  ]

  ctx.refreshOverlayVisibility = () =>
    ctx.overlays.setShown(
      overlaysVisible({
        onlyWithGame: store.settings.get().overlaysOnlyWithGame,
        arranging: ctx.overlays.isArranging,
        state: ctx.watcher.state,
        ownPid: process.pid
      })
    )

  ctx.setArranging = (on) => {
    ctx.overlays.setArranging(on)
    ctx.refreshOverlayVisibility()
    toMain('state:arranging', on)
    // Arranging them at all, from the tray, a page or the hotkey, is placing them (Live's checklist).
    const s = store.settings.get()
    if (on && !s.setup.arranged) ctx.saveSettings({ ...s, setup: { ...s.setup, arranged: true } })
  }

  ctx.toggleMute = () => {
    const s = store.settings.get()
    ctx.saveSettings({ ...s, audio: { ...s.audio, muted: !s.audio.muted } })
  }

  // Every process of this app at below-normal priority while the setting is on, apart from audio:
  // the audio window and Chromium's audio service stay normal so alerts never stutter.
  ctx.applyPriority = () => {
    const on = store.settings.get().yieldToGame
    // The speech engine is no Electron process: told on its own (LT-614).
    speech.setYield(on)
    kokoro.setYield(on)
    const keep = new Set([windows.audioPid()])
    for (const m of app.getAppMetrics()) {
      if (keep.has(m.pid) || /audio/i.test(m.serviceName ?? '')) continue
      yieldPriority(m.pid, on)
    }
  }

  ctx.saveSettings = (next) => {
    const prev = store.settings.get()
    store.settings.set(next)
    if (next.yieldToGame !== prev.yieldToGame) ctx.applyPriority()
    if (next.uiScale !== prev.uiScale) windows.applyScale()
    if (next.theme !== prev.theme) {
      nativeTheme.themeSource = next.theme
      windows.applyTheme()
    }
    if (next.hotkeys !== prev.hotkeys) ctx.applyHotkeys()
    // A mute, a meter header click or a theme change leaves the overlays as they were: no regrouping. An
    // overlay of a module that is off (the meter, Respawns) is not shown, and comes back with it (FEAT-044).
    const shownNow = overlaysAtWork(next.overlays, next.modules)
    if (JSON.stringify(shownNow) !== JSON.stringify(overlaysAtWork(prev.overlays, prev.modules))) ctx.overlays.apply(shownNow)
    ctx.refreshOverlayVisibility()
    windows.audioConfig()
    ctx.engine.reconfigure()
    // A module switched: the achievements overlay drops its part, or reads it in again.
    if (JSON.stringify(next.modules) !== JSON.stringify(prev.modules)) ctx.liveAchievements.modulesChanged()
    if (next.installDir !== prev.installDir) {
      void ctx.engine.loadSpells()
      // A log from the old folder no longer fits; follow the newest character log in the new one.
      if (!logIsIn(next.logFile, next.installDir)) void followNewestLog(next.installDir)
    }
    if (next.logFile !== prev.logFile && (ctx.engine.status.watching || next.autoStart)) void ctx.engine.startWatching()
    // Another character's log: its record, for the pages that show the character being played.
    if (next.logFile !== prev.logFile) toMain('state:character', store.characterOf(next.logFile))
    if (next.logFile !== prev.logFile || next.installDir !== prev.installDir) void followSkin(ctx)
    if (next.liveModels !== prev.liveModels) void setLiveModels(ctx.installDir(), next.liveModels)
    toMain('state:settings', next)
    ctx.logSettings()
    return next
  }

  let loggedSummary = ''
  ctx.logSettings = () => {
    const summary = settingsSummary(store.settings.get(), store.triggers.get().length, homedir())
    if (summary === loggedSummary) return
    loggedSummary = summary
    log.info(`Settings: ${summary}`)
  }

  async function followNewestLog(dir: string): Promise<void> {
    const newest = (await listLogs(dir))[0]?.path ?? ''
    const s = store.settings.get()
    if (s.installDir === dir && s.logFile !== newest && !logIsIn(s.logFile, dir)) ctx.saveSettings({ ...s, logFile: newest })
  }

  ctx.saveTriggers = (list) => {
    store.triggers.set(list)
    ctx.engine.reconfigure()
    ctx.engine.triggersChanged()
    ctx.logSettings()
  }

  ctx.hotkeysTaken = []
  ctx.applyHotkeys = () => {
    globalShortcut.unregisterAll()
    ctx.hotkeysTaken = []
    if (!store.settings.get().hotkeys) return
    for (const [accel, run] of [
      [HOTKEYS.mute, () => ctx.toggleMute()],
      // A new session is the meter's and the loot list's: it does nothing while both are off (FEAT-044).
      [HOTKEYS.newSession, () => void (anyModuleOn(['meter', 'loot'], store.settings.get().modules) && ctx.engine.combat.newSession())],
      [HOTKEYS.arrange, () => ctx.setArranging(!ctx.overlays.isArranging)]
    ] as const) {
      if (!globalShortcut.register(accel, run)) ctx.hotkeysTaken.push(accel)
    }
    if (ctx.hotkeysTaken.length) log.warn(`Hotkeys another program holds: ${ctx.hotkeysTaken.join(', ')}`)
  }

  registerSources(ctx)
  // A channel of an optional module that is off is refused, so nothing can set that module to work.
  gateChannels((channel) => channelRefusal(channel, store.settings.get().modules))
  // Their channels, rows and engine features; after the app's own rows, so theirs follow on Data Sources.
  for (const f of ctx.features) f.register(ctx)
  return ctx
}

/** The chat log's and the spell data's rows follow the engine's status. */
/** What the chat log's and spell data's rows last said, so a status push that changes neither sends no rows. */
let lastReported = ''

/**
 * The chat log's and spell data's rows on Data Sources, from the watch status. Status goes out every
 * half second while lines come in; the log's row names the last line's minute, so the rows change (and
 * go to the page) at most once a minute.
 */
function reportStatus(s: WatchStatus, chosenLog: string): void {
  const report = JSON.stringify([s.watching, s.logFile, chosenLog, s.lastLineAt ? timeOfDay(s.lastLineAt) : '', s.spellError, s.spellsLoaded, s.logError])
  if (report === lastReported) return
  lastReported = report
  const log = s.logFile || chosenLog
  if (s.watching && s.logError) sources.fail('log', new Error(s.logError), basename(s.logFile))
  else if (s.watching) sources.ok('log', `${basename(s.logFile)}${s.lastLineAt ? `, last line at ${timeOfDay(s.lastLineAt)}` : ''}`)
  else if (log) sources.idle('log', `${basename(log)} is not being watched.`)
  else sources.missing('log', 'No character log chosen (Settings › Game and logs).')
  if (s.spellError) sources.fail('spells', new Error(s.spellError))
  else if (s.spellsLoaded) sources.ok('spells', `${s.spellsLoaded.toLocaleString()} spells`)
}

/** The unread shapes the chat log's row shows (FEAT-025). */
const UNREAD_SHOWN = 40

/** Every source the Data Sources page lists, with what it is and how to refresh it. */
function registerSources(ctx: AppContext): void {
  sources.add('log', {
    label: 'Chat log',
    kind: 'log',
    what: "Your character's eqlog file, read as the game writes it. Timers, the meter, loot, motes and buffs all come from it.",
    refresh: () => ctx.engine.startWatching()
  })
  sources.add('spells', {
    label: 'Spell data',
    kind: 'game file',
    what: "spells_us.txt and its strings file: every spell's duration, category, effects and messages. Read again when the game updates it.",
    refresh: () => reloadGameData(ctx, 'Read again by hand')
  })
  sources.add('tables', {
    label: 'Game tables',
    kind: 'game file',
    what: "The Resources folder's skill caps, AC soft caps and stat values, for the Stats and Gear pages, and its faction modifiers and achievement lists, for the Factions page.",
    refresh: () => ctx.gameTables.refresh()
  })
  sources.add('icons', {
    label: 'Icons',
    kind: 'game file',
    what: "The game's spell and item icon sheets: from the played character's UI skin folder when it has its own, else the game's.",
    refresh: async () => ctx.icons.clear()
  })
  sources.add('exports', {
    label: 'Character exports',
    kind: 'game file',
    what: 'The inventory, achievements and factions files the game writes when you type /outputfile inventory, /outputfile achievements or /outputfile faction. Watched for new ones while their page is open.'
  })
  sources.add('history', {
    label: 'Log history',
    kind: 'log',
    what: 'Casts, melee, purchases, faction changes and the kills and hand-ins behind them, counted over your log and its archives, for the Gear, Spell upgrades, Tradeskills and Factions pages. Only what the log gains is read again.'
  })
  sources.add('logFolders', {
    label: "Other PCs' logs",
    kind: 'log',
    what: "The Logs folders of other PCs you play on (Settings › Game and logs), usually shared over your network. Their logs count toward each character's history; while one is off, what was read from it before still counts.",
    refresh: () => ctx.logFolders.lookAll(true)
  })
  sources.add('motes', {
    label: 'Mote history',
    kind: 'log',
    what: 'Every mote looted and every instance run, from your logs and archives.',
    refresh: () => ctx.engine.rebuildMoteHistory()
  })
  sources.add('items', { label: 'Item lookups', kind: 'wiki', what: 'eqlwiki pages for the items you wear and look at, kept a week.' })
  sources.add('catalog', {
    label: 'Item catalog',
    kind: 'wiki',
    what: 'Every piece of equipment on eqlwiki, for the upgrade finder and optimizer. Due again weekly, and refreshed when you ask, reading only pages edited since.',
    refresh: () => ctx.wikiCatalog.refresh()
  })
  sources.add('toolsCatalog', {
    label: 'New gear (eqlegendstools.com)',
    kind: 'wiki',
    what: "Item pages from eqlegendstools.com for gear eqlwiki has no page for yet (a new zone's drops), added to the item catalog. Read again weekly when a Gear tool opens, and when you ask.",
    refresh: async () => ctx.toolsCatalog.refresh((await ctx.wikiCatalog.stored())?.items ?? [])
  })
  sources.add('community', {
    label: "Other players' drops (SEQO)",
    kind: 'players',
    what: "What other players' logs saw: drops, kills, the gap between kills, faction hits and hand-ins, added up hourly by SEQO from its players who share (github.com/RealMaeel/seqo). Downloaded daily while the Community data module is on; rough numbers, shown with how many kills and players they rest on.",
    refresh: () => ctx.community.refresh()
  })
  sources.add('seqoShare', {
    label: 'Sharing your logs (SEQO)',
    kind: 'players',
    what: "Your logs' kills, drops, faction hits, hand-ins and NPC dialog, made into SEQO's community records by SEQO's own code and sent to its server every ten minutes, only while you have said yes (Settings › Modules › Community data). Refresh reads and sends now.",
    refresh: () => ctx.seqoShare.run()
  })
  sources.add('recipes', {
    label: 'Recipes',
    kind: 'wiki',
    what: "Every player-crafted recipe on eqlwiki, for the Tradeskills page and crafted items' eras. Due again weekly, and refreshed when you ask.",
    refresh: () => ctx.recipeBook.refresh()
  })
  sources.add('petWiki', { label: 'Pet pages', kind: 'wiki', what: "eqlwiki's Pet Guide and each pet's summon page, for the pet gear planner." })
  sources.add('speech', {
    label: 'Windows voices',
    kind: 'app',
    what: "Windows' own speech engine, started when something is to be said and stopped when quiet.",
    refresh: async () => {
      await ctx.speech.warm()
      if (ctx.speech.failed) throw new Error(ctx.speech.failed)
      sources.ok('speech', `${ctx.speech.voices.length} voices`)
    }
  })
  sources.add('kokoro', {
    label: 'Kokoro voices',
    kind: 'app',
    what: 'The natural-sounding voices: a 92 MB model from Hugging Face, downloaded the first time one is chosen, then rendered on this PC.',
    refresh: () => ctx.kokoro.download()
  })
  if (ctx.kokoro.status().state === 'ready') sources.ok('kokoro', 'Downloaded')
  sources.add('updates', { label: 'Updates', kind: 'app', what: "This app's releases on GitHub, checked hourly.", refresh: () => ctx.updater.check() })
  sources.add('screen', {
    label: 'Screen reads',
    kind: 'screen',
    what: "The game's currency and stats windows, read off the screen with Windows OCR when you ask on the Motes and Stats pages."
  })
  sources.onChange((rows) => ctx.windows.toMain('state:sources', rows))
  jobs.onChange((list) => ctx.windows.toMain('state:jobs', list))
  // What can be known without asking anyone: the downloads kept, and whether this copy updates at all.
  void ctx.wikiCatalog.stamp()
  // Other players' drops: the copy kept is reported now; a new one is fetched a little after the start,
  // once a day, while the module is on (its pages ask again when they open).
  void ctx.community.status()
  setTimeout(() => {
    if (modulesOn(ctx, 'community')) void ctx.community.refreshIfDue()
  }, 30_000).unref()
  // Sharing with SEQO: nothing at all until the player switches it on.
  ctx.seqoShare.start()
  // Screen pictures a crash or a shutdown mid-read left behind.
  void sweepScreenCaptures()
  void ctx.recipeBook.stored()
  if (ctx.updater.status.state === 'dev') sources.missing('updates', 'Running from source: only the installed app updates.')

  // The game's data files are read once; a game patch changes them while the app sits in the tray.
  // Looked at every minute: a change reads them again.
  // The character's skin, for the icons, is looked up with them: /loadskin changes it mid-session.
  let seen = 0
  void followSkin(ctx)
  setInterval(() => {
    void followSkin(ctx)
    void fs
      .stat(join(ctx.installDir(), 'spells_us.txt'))
      .then((st) => {
        if (seen && st.mtimeMs !== seen) void reloadGameData(ctx, 'The game updated its spell data')
        seen = st.mtimeMs
      })
      .catch(() => undefined)
  }, 60_000).unref()

  // How the app kept up over the last ten minutes, while a log is watched (FEAT-018).
  setInterval(() => {
    if (!ctx.engine.status.watching) return
    const counts = { tailer: ctx.engine.tailerStats, lineFailures: ctx.engine.failures, unreadLines: ctx.engine.unread.total }
    log.info(['Performance, the last ten minutes:', ...perf.report(counts)].join('\n'))
    perf.restart(counts)
  }, 10 * 60_000).unref()

  // The lines no part read, on the chat log's row (FEAT-025): looked at each minute, sent only when changed.
  setInterval(() => sources.report('log', 'Lines nothing read', unreadText(ctx.engine.unread, UNREAD_SHOWN)), 60_000).unref()
}

/** Icons from the played character's skin folder first (src/core/uiSkin.ts); a new skin forgets the old one's. */
async function followSkin(ctx: AppContext): Promise<void> {
  const skin = await characterSkin(ctx.installDir(), ctx.characterKey())
  if (!ctx.icons.setSkin(skin)) return
  log.info(`Icons: ${skin ? `the ${skin} skin's sheets first` : "the game's own sheets"}`)
  // Pages keep icons a day (eqicon:// answers max-age=86400): the old skin's would stay.
  await session.defaultSession.clearCache().catch((e: unknown) => log.warn('Could not clear the icon cache:', e))
}

/** Reads the spell data, game tables and icons again. */
async function reloadGameData(ctx: AppContext, why: string): Promise<void> {
  ctx.gameTables.clear()
  ctx.icons.clear()
  // Pages keep icons a day (eqicon:// answers max-age=86400): yesterday's would outlive the patch (LT-421).
  await session.defaultSession.clearCache().catch((e: unknown) => log.warn('Could not clear the icon cache:', e))
  const before = ctx.engine.book
  await ctx.engine.loadSpells()
  const after = ctx.engine.book
  // What the patch changed (FEAT-026): the spells you cast or keep a rule for, and the counts.
  let changed = ''
  if (before && after && before !== after) {
    const d = diffSpellBooks(before, after, watchedSpells(ctx, before))
    changed = ` Spell data: ${spellDiffSummary(d)}.`
    if (!spellDiffEmpty(d)) sources.report('spells', 'What the update changed', spellDiffText(d))
  }
  ctx.engine.pushFeed('info', `${why}: spell data, game tables and icons read again.${changed}`)
}

/** The base names of the spells any character has cast, and of those with a rule. */
function watchedSpells(ctx: AppContext, book: SpellBook): Set<string> {
  const out = new Set(Object.keys(ctx.store.rules.get()))
  for (const casts of Object.values(ctx.store.casts.get())) for (const c of Object.values(casts)) out.add(book.resolve(c.rankedName)?.spell.name ?? c.rankedName)
  return out
}

/** Each step of one version is announced once: an hourly check must not nag. */
const announced = new Set<string>()
/**
 * Notifications shown and not yet clicked or closed: held, since one left to the garbage collector
 * loses its click handler, and a click from the Action Center later only starts a second copy (LT-616).
 */
const shownNotes = new Set<Notification>()

/** A Windows notification about an update, said once per key. Clicking it runs `onClick`. */
function announceUpdate(key: string, title: string, body: string, onClick: () => void): void {
  if (announced.has(key)) return
  announced.add(key)
  if (!Notification.isSupported()) return
  try {
    const n = new Notification({ title, body, icon: appIcon })
    shownNotes.add(n)
    const done = () => void shownNotes.delete(n)
    n.on('click', () => {
      done()
      try {
        onClick()
      } catch (e) {
        log.warn("The update notification's action failed:", e)
      }
    })
    n.on('close', done)
    n.on('failed', done)
    n.show()
  } catch (e) {
    log.warn('Could not show the update notification:', e)
  }
}
