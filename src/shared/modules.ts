import type { AppSettings, OverlayConfig } from './settings'

// The app's optional modules, in one list both processes read. The sidebar and Settings › Modules are
// drawn from it, and the main process asks it before a module is given a log line, a lap of the clock,
// a channel call, a count over the logs or a part of the achievements overlay: a module that is off
// does none of them. What a module keeps on disk is never touched by its switch, so it comes back as
// it was left. It is data and pure functions only.

/**
 * The sidebar's groups, in order, by the question each answers: Play, what runs beside the game;
 * Character, what the character is made of and where the motes go; Goals, what is being worked
 * towards (the achievements and their planners); Cues, what the app watches for and says. Settings is
 * in none: it sits at the sidebar's foot.
 */
export const NAV_GROUPS = ['Play', 'Character', 'Goals', 'Cues'] as const
export type NavGroup = (typeof NAV_GROUPS)[number]

/** A switch inside a module that the settings already keep: shown with it on Settings › Modules, set in one place. */
export interface ModulePart {
  readonly id: string
  readonly label: string
  readonly summary: string
  on(s: AppSettings): boolean
  set(s: AppSettings, on: boolean): AppSettings
}

export interface ModuleDef {
  readonly id: string
  readonly label: string
  readonly group: NavGroup
  /** What it does, as Settings › Modules says it. */
  readonly summary: string
  /** Whether it is on until the player says otherwise: what the app did before it could be switched stays on. */
  readonly defaultOn: boolean
  /** Modules it is built on: switched on, it still waits while one of them is off. */
  readonly requires?: readonly string[]
  /** The sidebar page that is its own; it leaves the sidebar while the module is off. */
  readonly page?: string
  /** Where it shows when it is not a page of its own ("Loot › Phone alert"). */
  readonly where?: string
  /** The channel families that are its own (`sky:`): refused while every module that lists one is off. */
  readonly channels?: readonly string[]
  /** What stops while it is off, in a few words, for Settings › Modules. */
  readonly stops: string
  readonly parts?: readonly ModulePart[]
  /** Why it is on and yet doing nothing, from the settings alone; null when it is at work or that cannot be told from them. */
  idle?(s: AppSettings): string | null
}

export const MODULES = [
  {
    id: 'meter',
    label: 'Damage Meter',
    group: 'Play',
    page: 'meter',
    defaultOn: true,
    channels: ['bestDps:'],
    summary: 'Every fight’s damage, healing and DPS by who did it, your sessions, Best DPS for each trio, and the meter overlay.',
    stops:
      'Its page and overlay, Best DPS, and the fight and death lines on the Live feed. The fights are still read, because Live’s session card, Motes › Next and Gear’s worn-effect values go by them.'
  },
  {
    id: 'loot',
    label: 'Loot',
    group: 'Play',
    page: 'loot',
    defaultOn: true,
    channels: ['loot:'],
    summary: 'What dropped and who took it, session by session, with coin, drop rates by mob and the prices chat asks.',
    stops:
      'Its page, the loot lines on the Live feed and the coin on Live’s session card: the loot list is no longer kept. An item looted straight into a merge still reaches the merge planner.'
  },
  {
    id: 'respawns',
    label: 'Respawns',
    group: 'Play',
    page: 'respawns',
    defaultOn: true,
    channels: ['respawns:'],
    summary: 'How long each mob takes to come back, from your kills, with a timer on the Respawns overlay when one you chose dies.',
    stops:
      'Its page, learning respawn times from your kills, and the respawn timers you set: those running end at once. The times learned so far stay, and Slayer and Hunter still read them; the overlay stays while Hunter is on.'
  },
  {
    id: 'lootalerts',
    label: 'Loot phone alert',
    group: 'Play',
    where: 'Loot › Phone alert',
    defaultOn: true,
    // Its settings are a tab of the Loot page.
    requires: ['loot'],
    channels: ['lootAlerts:'],
    summary:
      'A message to your phone, through a Discord webhook, when you loot an item you named. For drops you wait hours for and do not want to miss while away from the keyboard.',
    stops: 'The loot lines are no longer checked against your list, and nothing is sent.',
    parts: [
      {
        id: 'send',
        label: 'Send the alerts',
        summary: 'The alert itself, once a webhook and at least one item are set on Loot › Phone alert.',
        on: (s) => s.lootAlerts.enabled,
        set: (s, on) => ({ ...s, lootAlerts: { ...s.lootAlerts, enabled: on } })
      }
    ],
    idle: (s) =>
      !s.lootAlerts.enabled
        ? 'Not sending: switch it on below.'
        : !s.lootAlerts.discordWebhook || !s.lootAlerts.items.length
          ? 'Needs a webhook and an item, on Loot › Phone alert.'
          : null
  },
  {
    id: 'serverstatus',
    label: 'Server status',
    group: 'Play',
    where: 'Live › Servers',
    defaultOn: true,
    channels: ['servers:'],
    summary:
      'Tells you the moment your server comes up after a patch: a Windows notification, a spoken cue and a Discord message to your phone. From Daybreak’s own status feed, which each server reports to about once a minute; Live shows the servers while yours is down or locked.',
    stops: 'Asking Daybreak’s status feed, the Servers card on Live, and the alerts.',
    parts: [
      {
        id: 'toast',
        label: 'Windows notification',
        summary: 'When your server comes up.',
        on: (s) => s.serverAlerts.toast,
        set: (s, on) => ({ ...s, serverAlerts: { ...s.serverAlerts, toast: on } })
      },
      {
        id: 'say',
        label: 'Say it',
        summary: 'Spoken, and flashed on the alert overlay.',
        on: (s) => s.serverAlerts.say,
        set: (s, on) => ({ ...s, serverAlerts: { ...s.serverAlerts, say: on } })
      },
      {
        id: 'discord',
        label: 'Discord message to your phone',
        summary: 'To the webhook set on Loot › Phone alert.',
        on: (s) => s.serverAlerts.discord,
        set: (s, on) => ({ ...s, serverAlerts: { ...s.serverAlerts, discord: on } })
      }
    ],
    idle: (s) => (!s.serverAlerts.toast && !s.serverAlerts.say && !s.serverAlerts.discord ? 'Every alert is switched off below: Live still shows the servers.' : null)
  },
  {
    id: 'community',
    label: 'Community data',
    group: 'Play',
    where: 'Loot, Respawns, Epics, Quests, Collections, Gear and Factions',
    defaultOn: true,
    channels: ['community:'],
    summary:
      'What other players’ logs saw, beside your own: where an item drops and how often, the gap between kills of a mob, its level and faction hits. From SEQO’s community file, which its players who share add to every hour; rough numbers, shown with the kills and players behind them.',
    stops: 'The daily download, sharing your logs if you said yes, and the other players’ figures on those pages. The copy already downloaded stays.',
    parts: [
      {
        id: 'seqoShare',
        label: 'Share my logs with SEQO',
        summary:
          'Off until you switch it on. Adds what your logs saw to the community file, made by SEQO’s own code the way SEQO makes it: kills, drops, faction hits, quest hand-ins and rewards, tasks, finished crawls, and what NPCs said with players’ names taken out. Your old logs and other PCs’ go too, then every ten minutes what is new. Nothing about you is sent: no character, account or Windows names, no chat, no file paths; just a random ID (Legends Tracker’s, not SEQO’s), which the server keeps without your IP address.',
        on: (s) => s.seqoShare,
        set: (s, on) => ({ ...s, seqoShare: on })
      }
    ]
  },
  {
    id: 'tradeskills',
    label: 'Tradeskills',
    group: 'Character',
    page: 'tradeskills',
    defaultOn: true,
    summary: 'Recipes from the eqlwiki with what each takes, your favourites, what you still need to buy, and the bag layout the skin builds for them.',
    stops: 'Its page leaves the sidebar. It does no work in the background either way; the recipe book it shares with Gear and Loot stays.'
  },
  {
    id: 'crawl',
    label: 'Dungeon crawls',
    group: 'Play',
    page: 'crawl',
    defaultOn: true,
    channels: ['crawl:'],
    summary: 'A route through each crawl dungeon with every rare on it, spoken stops, the route on the overlay and the game’s map, and the experience each run brought.',
    stops:
      'The log is no longer followed for crawl progress or counted for run experience, the spoken stops stop, and the Crawls page leaves the sidebar. A run in hand is kept as it was, without the rares killed meanwhile.',
    parts: [
      {
        id: 'aa',
        label: 'Read the AA bar off the screen',
        summary: 'The Player window’s AA bar, read while the game runs, for the AA each run brought (Crawls › Runs and XP).',
        on: (s) => s.groupHealth.readAa,
        set: (s, on) => ({ ...s, groupHealth: { ...s.groupHealth, readAa: on } })
      }
    ]
  },
  {
    id: 'worldmap',
    label: 'World Map',
    group: 'Play',
    page: 'worldmap',
    defaultOn: true,
    channels: ['worldmap:'],
    summary:
      'Every zone in play as a block, with the zone lines between them, the translocators’ routes, and every druid and wizard port and port potion on the zone it lands in. Which zone leads to which and where each port lands are read from the game’s own map and spell files.',
    stops: 'Its page. It does no work in the background either way.'
  },
  {
    id: 'factions',
    label: 'Factions',
    group: 'Goals',
    page: 'factions',
    defaultOn: true,
    channels: ['factions:'],
    summary: 'Every faction’s standing as your log has it, and a planner that finds the quickest order of kills and hand-ins for the faction achievements you have left.',
    stops:
      'Its page, the plan’s step on the achievements overlay and its spoken cues. The faction changes themselves keep being counted: Achievements and Slayer read them too, and a faction achievement you track still shows its standing.',
    parts: [
      {
        id: 'cues',
        label: 'Say plan steps as they finish',
        summary: 'Says when a step of the plan you follow is done, and flashes each achievement it finishes.',
        on: (s) => s.achievementCues,
        set: (s, on) => ({ ...s, achievementCues: on })
      }
    ]
  },
  {
    id: 'slayer',
    label: 'Slayer',
    group: 'Goals',
    page: 'slayer',
    defaultOn: true,
    channels: ['slayer:'],
    summary: 'A step-by-step plan for the Slayer achievements: where each race is killed fastest, at your pace, with the counts moving as you kill.',
    stops:
      'Its page, the plan’s step on the achievements overlay, and keeping the marks on the game’s map up to date. Kills are still counted: Achievements, its overlay and Respawns › Kill counts read them.'
  },
  {
    id: 'hunter',
    label: 'Hunter',
    group: 'Goals',
    page: 'hunter',
    defaultOn: true,
    requires: ['slayer'],
    channels: ['hunter:'],
    summary: 'The named each Hunter achievement still wants, zone by zone, with where they spawn, a timer when one dies and a notice when one you need goes down.',
    stops: 'Its page, the named-down notices, its part of the achievements overlay, and its respawn timers: those running end at once.',
    parts: [
      {
        id: 'toasts',
        label: 'Notify me when a named dies',
        summary: 'A Windows notification when a named a Hunter achievement still wants dies.',
        on: (s) => s.hunterToasts,
        set: (s, on) => ({ ...s, hunterToasts: on })
      }
    ]
  },
  {
    id: 'sky',
    label: 'Plane of Sky',
    group: 'Goals',
    page: 'sky',
    defaultOn: false,
    channels: ['sky:'],
    summary:
      'Every class’s Test quests, with what each takes and how many of each you have, counted from your log. A wish list keeps the rewards you want, and how many of each (two Wu’s Fists to merge), and adds up what they still take.',
    stops: 'Its page, and the count of Sky pieces over your log: turned on again, it reads what it missed.'
  },
  {
    id: 'epics',
    label: 'Epics',
    group: 'Goals',
    page: 'epics',
    defaultOn: false,
    channels: ['epics:'],
    summary:
      'What to keep for each class’s epic quest, as the eqlwiki’s Epic Items To Keep checklist lists it, with how many of each you hold from your log and inventory export; a quest reward in hand covers what makes it. Targets says where to hunt for the rest.',
    stops: 'Its page, the drop and zone cues, and “Wanted here” on the achievements overlay. The pieces stop being counted once Quests is off too.'
  },
  {
    // Spell Quests until 2026-12-10, when gear quests joined it: the id stays, so the switch carries over.
    id: 'spellquests',
    label: 'Quests',
    group: 'Goals',
    page: 'spellquests',
    defaultOn: false,
    channels: ['epics:'],
    summary:
      'Quests, a tab for each kind: Spell Quests, the five class spells a quest gives (Tashania, Ice Comet, Divine Might, Life Leech, Call of Flame), every class’s by default; Gear Quests, the quest chains that give gear any class may wear (none in game yet). Every step of each with how many of each piece you hold from your log and inventory export; Targets says where to hunt for the rest.',
    stops: 'Its page, the drop and zone cues, and “Wanted here” on the achievements overlay. The pieces stop being counted once Epics is off too.'
  },
  {
    id: 'reincarnation',
    label: 'Reincarnation',
    group: 'Goals',
    page: 'reincarnation',
    defaultOn: false,
    channels: ['reincarnation:'],
    summary:
      'Every class and race Reincarnation AA with its three ranks, read from your log as the game gives them, and a planner: build the trios and races you mean to reincarnate as, and each class and race comes off the list once all three of its ranks are planned or done.',
    stops: 'Its page. It does no work in the background either way.'
  },
  {
    id: 'collections',
    label: 'Collections',
    group: 'Goals',
    page: 'collections',
    defaultOn: true,
    channels: ['collections:'],
    summary:
      'The game’s Collections, book by book and page by page: which pieces are collected, which are in your bags or bank ready to add, and which are still to find. Looting a piece a page still wants is said on the Live feed and the alert overlay.',
    stops:
      'Its page, the loot cue, and the count of Collections lines over your log: turned on again, it reads what it missed. Gear › What can go keeps collection pieces either way.'
  },
  {
    id: 'screencues',
    label: 'Health and mana cues',
    group: 'Cues',
    where: 'Triggers › Health and mana',
    defaultOn: true,
    channels: ['groupHealth:'],
    summary:
      'Says when a group member’s health is low, or your own mana or endurance, by reading the bars off the screen while the game runs. It needs a skin with flat bars (JBUI); the stock skin’s gauges cannot be read.',
    stops: 'The screen is no longer read for health, mana or endurance, and the tab leaves Triggers.',
    parts: [
      {
        id: 'group',
        label: 'Say when a group member’s health is low',
        summary: 'The Group window’s health bars. Your own mana and endurance are set on Triggers › Health and mana.',
        on: (s) => s.groupHealth.enabled,
        set: (s, on) => ({ ...s, groupHealth: { ...s.groupHealth, enabled: on } })
      }
    ],
    idle: (s) => (s.groupHealth.enabled || s.groupHealth.myManaPct > 0 || s.groupHealth.myEndPct > 0 ? null : 'Nothing is switched on inside it yet.')
  }
] as const satisfies readonly ModuleDef[]

export type ModuleId = (typeof MODULES)[number]['id']

/**
 * The switches as the settings keep them: a module id to on or off; one not named is at its default,
 * and so is every one where there are no switches at all (settings from before there were any).
 */
export type ModuleSwitches = Readonly<Record<string, boolean>> | undefined

const BY_ID: ReadonlyMap<string, ModuleDef> = new Map(MODULES.map((m) => [m.id, m]))

/** The player's own switch for a module, or its default where they never touched it. What is no module is always on. */
export function switchedOn(id: string, switches: ModuleSwitches): boolean {
  const m = BY_ID.get(id)
  return !m || (switches?.[id] ?? m.defaultOn)
}

/** Whether a module is at work: switched on, and so is everything it is built on. */
export function moduleOn(id: ModuleId | (string & {}), switches: ModuleSwitches): boolean {
  const m = BY_ID.get(id)
  if (!m) return true
  return switchedOn(id, switches) && (m.requires ?? []).every((r) => moduleOn(r, switches))
}

/** Whether any of these modules is at work: for what two of them share (the epic pieces Epics and Spell Quests both count). */
export const anyModuleOn = (ids: readonly ModuleId[], switches: ModuleSwitches): boolean => ids.some((id) => moduleOn(id, switches))

/**
 * Where a module stands: on; off, by the player's switch; or waiting, switched on while a module it is
 * built on is off (those are named). The three are told apart wherever a module is listed.
 */
export type ModuleState = { kind: 'on' } | { kind: 'off' } | { kind: 'waiting'; needs: readonly ModuleDef[] }

export function moduleState(id: string, switches: ModuleSwitches): ModuleState {
  const m = BY_ID.get(id)
  if (!m) return { kind: 'on' }
  if (!switchedOn(id, switches)) return { kind: 'off' }
  const needs = (m.requires ?? []).filter((r) => !moduleOn(r, switches)).flatMap((r) => BY_ID.get(r) ?? [])
  return needs.length ? { kind: 'waiting', needs } : { kind: 'on' }
}

/** The modules built on this one, which wait while it is off. */
export const dependants = (id: string): readonly ModuleDef[] => MODULES.filter((m) => (m as ModuleDef).requires?.includes(id))

/** Whether a page is in the sidebar: every page, but a module's own only while the module is at work. */
export function pageShown(page: string, switches: ModuleSwitches): boolean {
  const m = MODULES.find((x) => (x as ModuleDef).page === page)
  return !m || moduleOn(m.id, switches)
}

/** The pages that are off or waiting, for the sidebar's "More pages" row. */
export const pagesOff = (switches: ModuleSwitches): readonly ModuleDef[] => MODULES.filter((m) => (m as ModuleDef).page && !moduleOn(m.id, switches))

/** Channels in a module's family that other pages call too: answered whatever the switches say. */
const SHARED_CHANNELS: ReadonlySet<string> = new Set([
  // Respawns › Kill counts reads the same kills Slayer counts.
  'slayer:kills',
  // The World Map draws a camp on the same zone map as a Slayer step's (SpawnMap).
  'slayer:map',
  // Achievements › Slayer says what race a kill was: the counts are the achievements' own.
  'slayer:said',
  'slayer:sayRace'
])

/**
 * The module a channel belongs to when it may not be called now: every module that lists its family
 * is off. Null for a channel of the app's own, a shared one, or one whose module is at work.
 */
export function channelOff(channel: string, switches: ModuleSwitches): ModuleDef | null {
  if (SHARED_CHANNELS.has(channel)) return null
  const owners = (MODULES as readonly ModuleDef[]).filter((m) => m.channels?.some((family) => channel.startsWith(family)))
  return owners.length && owners.every((m) => !moduleOn(m.id, switches)) ? owners[0] : null
}

/**
 * Why a channel is not answered now, in words for the page that called it: its module is off, or waits
 * on one that is. Null when it is answered.
 */
export function channelRefusal(channel: string, switches: ModuleSwitches): string | null {
  const off = channelOff(channel, switches)
  if (!off) return null
  const state = moduleState(off.id, switches)
  if (state.kind !== 'waiting') return `${off.label} is switched off. Turn it on under Settings › Modules.`
  const needs = state.needs.map((n) => n.label).join(' and ')
  return `${off.label} waits for ${needs}. Turn ${needs} on under Settings › Modules.`
}

/** The switches with one module set. Its dependants keep their own switches: they wait, and come back with it. */
export const withModule = (switches: ModuleSwitches, id: ModuleId, on: boolean): Record<string, boolean> => ({ ...switches, [id]: on })

/**
 * The module an overlay belongs to, while every one of them is off it is not shown: a meter overlay is
 * the Damage Meter's, and the Respawns overlay its own module's and Hunter's, whose respawn timers it draws.
 */
export function overlayModules(c: Pick<OverlayConfig, 'id' | 'kind'>): readonly ModuleId[] {
  if (c.kind === 'meter') return ['meter']
  if (c.id === 'respawns') return ['respawns', 'hunter']
  return []
}

/** The overlays as they are shown: one whose modules are all off is not, whatever its own switch says. */
export function overlaysAtWork<T extends Pick<OverlayConfig, 'id' | 'kind' | 'visible'>>(configs: readonly T[], switches: ModuleSwitches): T[] {
  return configs.map((c) => {
    const mods = overlayModules(c)
    return c.visible && mods.length && !anyModuleOn(mods, switches) ? { ...c, visible: false } : c
  })
}
