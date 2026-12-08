// What the faction planner (features/factions: names.ts and catalog.ts) knows that neither the game's
// tables nor the wikis tell it: names the wikis and the log write differently, and what players have
// found in play and on Allakhazam (everquest.allakhazam.com) where eqlwiki misleads for Legends or says
// nothing. Pure data; each entry says where it comes from, and when, where that is known. A line
// here is a finding: one that play turns out wrong is fixed here, and the planner follows.

/** How an item handed in is come by. */
export type HandInHow = 'coin' | 'bought' | 'vendor' | 'crafted' | 'drop' | 'unknown'

/** How a hand-in item is come by where play knows better than the wikis. */
export interface ItemInPlay {
  how: HandInHow
  /** A merchant (and zone), or where it drops. */
  where: string
  /** Dropped only by named mobs: how many different ones. */
  named?: number
  /** Seconds to come by one. */
  sec?: number
  /** What the character holds by that name is another item (another quest's), so none of it counts. */
  notHeld?: boolean
}

/** A con a quest wants: of which faction, the band's word, and the lowest and highest con allowed. */
export interface Need {
  faction: string
  band: string
  min?: number
  max?: number
  /** Seen to hold below Indifferent too: the NPC eats the hand-in under it, so faking a con does not help. */
  real?: boolean
}

// ---------- names ----------

/** Wiki names that reduce to something else than the game's. */
export const FACTION_ALIASES: Record<string, string> = {
  halloftheebonmask: 'ebonmask',
  qrgprotectedanimals: 'surefallprotectedanimals',
  eruditecitizen: 'erudincitizens',
  qeynoscitizen: 'qeynoscitizens',
  citizensofqeynos: 'qeynoscitizens',
  templeofsolro: 'templeofsolusekro',
  shralockorcs: 'shralokorcs',
  neriaktrolls: 'neriaktroll',
  fairie: 'faerie',
  kingaythoxthex: 'kingnaythoxthex',
  newsebilisexpedition: 'newsebilisianexpedition',
  merchantsofogguk: 'merchantsofoggok',
  oggukresidents: 'oggokresident'
}

/** Zones the log and the wiki name differently. */
export const ZONE_ALIASES: Record<string, string> = {
  northernplainsofkarana: 'northkarana',
  southernplainsofkarana: 'southkarana',
  westernplainsofkarana: 'westkarana',
  easternplainsofkarana: 'eastkarana',
  qeynosaqueductsystem: 'qeynosaqueducts',
  kerraisland: 'kerraisle',
  castlemistmoore: 'castleofmistmoore',
  mistmoorecastle: 'castleofmistmoore',
  crushbone: 'clancrushbone',
  clanrunnyeye: 'liberatedcitadelofrunnyeye',
  mountainsofrathe: 'rathemountains',
  northro: 'northerndesertofro',
  southro: 'southerndesertofro',
  northdesertofro: 'northerndesertofro',
  southdesertofro: 'southerndesertofro',
  commonlands: 'westcommonlands',
  eastcommons: 'eastcommonlands',
  westcommons: 'westcommonlands',
  thehole: 'ruinsofoldpaineel',
  // The game's zone table calls it a keep; the zone line, the caverns.
  permafrostkeep: 'permafrostcaverns',
  // eqlwiki's and Allakhazam's names for the Guks, Splitpaw, the Gorge, Runnyeye, the Solusek zones, the catacombs and Cazic-Thule.
  lowerguk: 'ruinsofoldguk',
  upperguk: 'cityofguk',
  splitpaw: 'lairofthesplitpaw',
  splitpawlair: 'lairofthesplitpaw',
  beholdersmaze: 'gorgeofkingxorbb',
  gorgeofkingxorbbbeholdersmaze: 'gorgeofkingxorbb',
  runnyeyecitadel: 'liberatedcitadelofrunnyeye',
  solusekseyesoluseka: 'solusekseye',
  nagafenslairsolusekb: 'nagafenslair',
  qeynoscatacombs: 'qeynosaqueducts',
  cazicthule: 'templeofcazicthule',
  cazicthulezone: 'templeofcazicthule',
  steamfont: 'steamfontmountains',
  oldcommonlands: 'westcommonlands',
  // The epic checklist's short names (Goals › Epics' "Wanted here").
  permafrost: 'permafrostcaverns',
  everfrost: 'everfrostpeaks',
  lakerathe: 'lakerathetear',
  oasis: 'oasisofmarr',
  mistmoore: 'castleofmistmoore',
  southernkarana: 'southkarana',
  sola: 'solusekseye',
  planeofair: 'planeofsky',
  // A page naming the city without its half: the half the game's zone list has first.
  felwithe: 'northernfelwithe',
  freeport: 'westfreeport',
  kaladim: 'northkaladim',
  qeynos: 'northqeynos'
}

/**
 * Zones Legends has that the client's Exploration achievements leave out (the game's zone list is read
 * from them: "Visit Befallen"): the player's logs have entered each of these.
 */
export const LEGENDS_ZONES = ['New Sebilis Expedition', 'North Freeport', 'East Commonlands', 'Kerra Isle']

// ---------- places ----------

/** The cities, where killing the people brings the guards down on you. */
export const CITY_ZONES = [
  'South Qeynos',
  'North Qeynos',
  'Surefall Glade',
  'West Freeport',
  'North Freeport',
  'East Freeport',
  'Neriak - Foreign Quarter',
  'Neriak - Commons',
  'Neriak - Third Gate',
  'Grobb',
  'Oggok',
  'North Kaladim',
  'South Kaladim',
  "Ak'Anon",
  'Kelethin',
  'Northern Felwithe',
  'Southern Felwithe',
  'North Felwithe',
  'South Felwithe',
  'Erudin',
  'Erudin Palace',
  'Paineel',
  'Halas',
  'Rivervale',
  'Highpass Hold',
  'East Cabilis',
  'West Cabilis',
  'Cabilis East',
  'Cabilis West',
  'Thurgadin',
  'Shar Vahl'
]

/**
 * The starting cities, and the faction each one's guards fight for: the Plan tab's Cities plan gets them
 * all to con the character Indifferent or better, so it can walk into any of them. The faction is the one
 * that drops most when that city's guards die, on eqlwiki's and Allakhazam's kill lists (2026-10-11); most
 * are among the factions the city's race unlock wants maxed. Both wikis have Kelethin's guards and
 * Felwithe's on Emerald Warriors. The races Legends adds to the classic twelve start at home too: Iksars
 * at the New Sebilis Expedition (its troopers), Frogloks at Gukta (Rathe Mountains), Kerrans on Kerra Isle.
 */
export const CITY_GUARDS: readonly { city: string; faction: string }[] = [
  { city: 'Qeynos', faction: 'Guards of Qeynos' },
  { city: 'Freeport', faction: 'The Freeport Militia' },
  { city: 'Neriak, Foreign Quarter', faction: 'Dreadguard Outer' },
  { city: 'Neriak, Commons and Third Gate', faction: 'Dreadguard Inner' },
  { city: 'Grobb', faction: 'Da Bashers' },
  { city: 'Oggok', faction: 'Oggok Guards' },
  { city: 'Kaladim', faction: 'Storm Guard' },
  { city: "Ak'Anon", faction: 'Gem Choppers' },
  { city: 'Kelethin', faction: 'Emerald Warriors' },
  { city: 'Felwithe', faction: 'Emerald Warriors' },
  { city: 'Erudin', faction: 'High Guard of Erudin' },
  { city: 'Paineel', faction: 'Heretics' },
  { city: 'Halas', faction: 'Wolves of the North' },
  { city: 'Rivervale', faction: 'Guardians of the Vale' },
  { city: 'Gukta', faction: 'Protectors of Gukta' },
  { city: 'Kerra Isle', faction: 'Kerra Isle' },
  { city: 'New Sebilis Expedition', faction: 'New Sebilisian Expedition' }
]

/** A city's people rather than its vermin: named, or by what they are. */
export const CITY_PEOPLE =
  /\b(?:guards?|guardsman|citizens?|merchant|guildmaster|banker|captain|sentry|sentinel|watchman|lieutenant|sergeant|priest(?:ess)?|paladin|knight|warden)\b/i

// ---------- found in play, or on Allakhazam ----------

// Where the wikis mislead for Legends, as players have found it in play; and what Allakhazam's faction
// pages (everquest.allakhazam.com/db/faction.html) add: the con a quest's NPC wants before taking it,
// amounts eqlwiki leaves out, and mobs it does not list. Dated as found.

/** Quests that cannot be done over and over, by page (lower-cased), and why: planned at most once unless locked in. */
export const ONCE_IN_PLAY: Record<string, string> = {
  // From play (2026-09-29).
  'illegible cantrip quest': 'cannot be done over and over'
}

/** Quests whose NPC takes the hand-in only at or above a con, by page (lower-cased). A con can be faked as far as Indifferent, not past it (from play). */
export const NEEDS: Record<string, Need> = {
  // Allakhazam (2026-09-29).
  'tunare scouts dagger': { faction: "Tunare's Scouts", band: 'Amiable', min: 100 },
  // Sylia Windlehands took nothing from a Wood Elf Monk/Shadowknight/Shaman at Indifferent (55: "You need to
  // prove your dedication"), and took the silk from the same Wood Elf as a Monk/Enchanter/Bard at Amiable
  // (105), five minutes later (2026-09-29).
  'spiderling silks': { faction: 'Song Weavers', band: 'Amiable', min: 100 }
}

/** Amounts a quest page leaves out, by page (lower-cased), then faction. */
export const AMOUNTS: Record<string, Record<string, number>> = {
  // Allakhazam's +1, which play makes +5 (138 hand-ins to Tylfon, 2026-09-29).
  'tunare scouts dagger': { "Tunare's Scouts": 5 }
}

/**
 * Quests known from play as one repeatable time round, where the walkthroughs split them into steps that
 * look one-time: each unit is the whole round, its amounts the log's, and the site's where the log never
 * saw a step; its time a round the log's pace.
 */
export interface Cycle {
  page: string
  /** Told apart from another round on the same page: its id's end. */
  key?: string
  zone: string
  npc: string
  hits: Record<string, number>
  guessed: string[]
  /** What goes in each round: bought or held as the log and inventory say, or come by as given (`sec` a round). */
  items: { name: string; count: number; how?: HandInHow; where?: string; sec?: number; to?: string }[]
  /** Where the log saw it done: how many rounds, and seconds a round. */
  log?: { seen: number; sec: number }
  /** Where the facts come from otherwise. */
  site?: string
  needs?: Need
  /**
   * What the log sees of a round as kills and hand-ins of their own (the mob that takes the note and
   * dies, the note handed in): the round's, so not ways of their own. A hand-in only as far as it is of
   * `item`.
   */
  parts?: { name: string; item?: string }[]
  /** The page's own walkthrough reads wrong, so its steps are left out for this round. */
  replaces?: boolean
  line: string
}

export const CYCLES: Cycle[] = [
  {
    // Message Intercept the evil way (Allakhazam quest 587). From the log (Aug 31, the good way: 115
    // milks, 112 notes, one to Sir Lucan D`Lere at a time, some 20 s a round): a Bottle of Milk to Mojax
    // Hikspin in the Commonlands gives Knights of Truth +5, Priests of Marr +5, Steel Warriors +5, Dismal
    // Rage -1 and The Freeport Militia -1; *Duggin Scumber takes the note and dies to one blow, Knights of
    // Truth +5, Priests of Marr +5, The Freeport Militia -2, Coalition of Tradefolk Underground -1. The note
    // to Raltur Caliskon in East Freeport the log never saw: Allakhazam's Dismal Rage +20, Knights of Truth
    // -3 and Opal Darkbriar +4, which play makes +5 as it does every small gain (+1 and +3 came as +5).
    page: 'Message Intercept',
    zone: 'West Commonlands',
    npc: 'Raltur Caliskon',
    hits: {
      'Dismal Rage': 19,
      'Opal Darkbriar': 5,
      'Knights of Truth': 7,
      'Priests of Marr': 10,
      'Steel Warriors': 5,
      'The Freeport Militia': -3,
      'Coalition of Tradefolk Underground': -1
    },
    guessed: ['Opal Darkbriar'],
    items: [{ name: 'Bottle of Milk', count: 1, to: 'Mojax Hikspin' }],
    log: { seen: 112, sec: 20 },
    needs: { faction: 'Dismal Rage', band: 'Amiable', min: 100 },
    parts: [{ name: 'Duggin Scumber' }],
    line: 'A Bottle of Milk to Mojax Hikspin (Commonlands), kill *Duggin Scumber for the Note, and hand the Note to Raltur Caliskon in East Freeport.'
  },
  {
    // Message Intercept the good way, all from the log (Aug 31): the same milk and *Duggin, then the
    // note to Sir Lucan D`Lere in West Freeport, The Freeport Militia +25, Coalition of Tradefolk
    // Underground +5, Knights of Truth -2 and Priests of Marr -2 (96 notes, one at a time). The note goes
    // one way or the other, so a round here or Raltur's is the player's choice each time: Freeport
    // Militia and Knights of Truth this way (two of Human's Freeport race unlock), Dismal Rage that way.
    page: 'Message Intercept',
    key: 'lucan',
    zone: 'West Commonlands',
    npc: 'Sir Lucan D`Lere',
    hits: {
      'The Freeport Militia': 22,
      'Knights of Truth': 8,
      'Priests of Marr': 8,
      'Steel Warriors': 5,
      'Coalition of Tradefolk Underground': 4,
      'Dismal Rage': -1
    },
    guessed: [],
    items: [{ name: 'Bottle of Milk', count: 1, to: 'Mojax Hikspin' }],
    log: { seen: 96, sec: 20 },
    parts: [{ name: 'Duggin Scumber' }, { name: 'Sir Lucan D`Lere', item: 'Note' }],
    line: 'A Bottle of Milk to Mojax Hikspin (Commonlands), kill *Duggin Scumber for the Note, and hand the Note to Sir Lucan D`Lere in West Freeport.'
  },
  {
    // The hail-and-deliver step of Innoruuk Disciple, for The Spurned (a comment on Allakhazam, taken up
    // 2026-09-29): /say "I will assist you" to Wallin Slyfoot in West Commonlands (the north-west, between
    // the lake and the Kithicor zone line) for a note, and hand it to Draxiz N`Ryt in Neriak Commons; The
    // Spurned +10, The Dead -1. The note is lore and no drop, so one a round trip, some 3 minutes (a guess;
    // set your own pace on it). Draxiz is The Spurned's own: eqlwiki has him taking it at Dubious and
    // eating it at Threatening, so that holds whatever faking a con does. Allakhazam has the whole quest
    // wanting Amiable with Priests of Innoruuk, which the hail-and-deliver step does not.
    page: 'Innoruuk Disciple',
    zone: 'West Commonlands',
    npc: 'Draxiz N`Ryt',
    hits: { 'The Spurned': 10, 'The Dead': -1 },
    guessed: [],
    items: [{ name: 'Note', count: 1, how: 'drop', where: 'Wallin Slyfoot (West Commonlands), for /say I will assist you; lore, one a trip', sec: 180 }],
    site: 'Allakhazam',
    needs: { faction: 'The Spurned', band: 'Dubious', min: -500, real: true },
    line: 'Say "I will assist you" to Wallin Slyfoot in West Commonlands for a note, and hand it to Draxiz N`Ryt in Neriak Commons, who eats it below Dubious with The Spurned; the note is lore, so one a trip.'
  },
  {
    // The first step of Innoruuk Recommendation, over and over (eqlwiki's walkthrough, taken up
    // 2026-09-29): /say "I am devoted to Innoruuk" to Saxarivza Zaxun in the tunnels under East Freeport
    // (at any con, even from above ground over her at -93, -175) or to Savarixsa Zexus in Grobb's shaman
    // guild (at Dubious) for a note to her brother Perrir Zexus in Neriak Third Gate: Priests of Innoruuk
    // +200, and Primordial Malice -800. Perrir takes it only above Threatening, which a faked con does
    // (sneak or invisibility for the trade). She gives a note for each /say, one held or not (found in
    // play, 2026-09-30), so a trip takes them all: a few seconds a note, the trip to Neriak the step's.
    page: 'Innoruuk Recommendation',
    zone: 'East Freeport',
    npc: 'Perrir Zexus',
    hits: {
      'Priests of Innoruuk': 200,
      'King Naythox Thex': 30,
      'Priests of Marr': -70,
      'Clerics of Tunare': -50,
      'Priests of Life': -30,
      'Primordial Malice': -800
    },
    guessed: [],
    items: [{ name: 'Note', count: 1, how: 'drop', where: 'Saxarivza Zaxun (East Freeport tunnels), for /say I am devoted to Innoruuk, one a /say', sec: 5 }],
    needs: { faction: 'Priests of Innoruuk', band: 'Dubious', min: -500 },
    line: 'Say "I am devoted to Innoruuk" to Saxarivza Zaxun in the tunnels under East Freeport (from above ground over her at -93, -175, at any con) for a note, once for every note needed, and hand them all to Perrir Zexus in Neriak Third Gate at 408, -781: he wants better than Threatening, so sneak or be invisible for the trade, or be a race he likes.'
  },
  {
    // Track, Stalk, Hunt with Bone Chips (eqlwiki's walkthrough, taken up 2026-09-30): four Bone Chips to
    // Vexia D`Ynth in Neriak Commons, each four its own task: Indigo Brotherhood, Dread Slayers, Dreadguard
    // Outer and Dreadguard Inner +5, Guardians of the Vale and Wolves of the North -1. She wants
    // Indifferent, which a faked con does. The page reads as one Giant Bat Fur handed to Guardians of the Vale, so its steps are left out.
    page: 'Track, Stalk, Hunt',
    key: 'bone chips',
    zone: 'Neriak Commons',
    npc: 'Vexia D`Ynth',
    hits: {
      'Indigo Brotherhood': 5,
      'Dread Slayers': 5,
      'Dreadguard Outer': 5,
      'Dreadguard Inner': 5,
      'Guardians of the Vale': -1,
      'Wolves of the North': -1
    },
    guessed: [],
    items: [{ name: 'Bone Chips', count: 4 }],
    replaces: true,
    line: 'Hand Bone Chips to Vexia D`Ynth in Neriak Commons, four a task (try a whole stack in one trade); she wants Indifferent, so sneak or be invisible for the trade if you con worse.'
  },
  {
    // Messages For Neriak over and over (eqlwiki's walkthrough; pointed out as a good one for The Dead,
    // 2026-10-03): ask Kizdean Gix in West Commonlands (by the toll booth at -162, 262; one of his two
    // spawns has a message) "Do you have any messages for Neriak?" for a Sealed Letter, and hand it to
    // Loveal S`Nez on the second floor of the Lodge of the Dead in Neriak Third Gate: The Dead +10, Queen
    // Cristanos Thex +5, Primordial Malice -20, King Naythox Thex, Keepers of the Art and Eldritch
    // Collective -1. The quest wants Amiable with The Dead (eqlwiki and Allakhazam), and Kizdean, The
    // Dead's own, attacks one it scowls at. The letter is taken to be lore, so one a round trip (a
    // guess, as Innoruuk Disciple's: set your own pace on it).
    page: 'Messages For Neriak',
    zone: 'West Commonlands',
    npc: 'Loveal S`Nez',
    hits: {
      'The Dead': 10,
      'Queen Cristanos Thex': 5,
      'King Naythox Thex': -1,
      'Keepers of the Art': -1,
      'Eldritch Collective': -1,
      'Primordial Malice': -20
    },
    guessed: [],
    items: [{ name: 'Sealed Letter', count: 1, how: 'drop', where: 'Kizdean Gix (West Commonlands), for "Do you have any messages for Neriak?"; lore, one a trip', sec: 240 }],
    needs: { faction: 'The Dead', band: 'Amiable', min: 100 },
    replaces: true,
    line: 'Ask Kizdean Gix in West Commonlands (by the toll booth at -162, 262) "Do you have any messages for Neriak?" for a Sealed Letter, and hand it to Loveal S`Nez on the second floor of the Lodge of the Dead in Neriak Third Gate. The quest wants Amiable with The Dead, and Kizdean attacks anyone The Dead hates.'
  },
  {
    // Blackburrow Stout Shipment over and over (eqlwiki's walkthrough with Allakhazam's amounts, taken up
    // 2026-10-06): McNeal Jocub in Fish's Ale, South Qeynos, gives a tattered note for each ask (in play,
    // 2026-10-06: one a second); Gnasher Furgutt in Qeynos Hills, up only at night, takes it for a Case of
    // Blackburrow Stout (no trade): Circle of Unseen Hands +5, Corrupt Qeynos Guards and Kane Bayle +1,
    // Merchants of Qeynos and Guards of Qeynos -1. The case back to McNeal: Karana Residents +30, Knights of
    // Thunder +9, Guards of Qeynos +7, Priests of Life +4. Play makes the +1s and +4 +5, as every small
    // gain. eqlwiki leaves Gnasher's amounts out and its walkthrough reads as a chain, so its steps are left out.
    page: 'Blackburrow Stout Shipment',
    zone: 'South Qeynos',
    npc: 'McNeal Jocub',
    hits: {
      'Circle of Unseen Hands': 5,
      'Corrupt Qeynos Guards': 5,
      'Kane Bayle': 5,
      'Merchants of Qeynos': -1,
      'Guards of Qeynos': 6,
      'Karana Residents': 30,
      'Knights of Thunder': 9,
      'Priests of Life': 5
    },
    guessed: [],
    items: [{ name: 'Tattered Note', count: 1, how: 'drop', where: 'McNeal Jocub (South Qeynos), one an ask', sec: 5, to: 'Gnasher Furgutt' }],
    site: 'Allakhazam',
    replaces: true,
    line: "Ask McNeal Jocub in Fish's Ale (South Qeynos) what he is running low on and agree to pick up the shipment, once for every note needed; give the notes to Gnasher Furgutt in Qeynos Hills, who is up only at night, for Cases of Blackburrow Stout, and bring the cases back to McNeal."
  },
  {
    // Ruthless Armor's Lizard Tail step over and over (Allakhazam's walkthrough, a Luclin beastlord quest
    // that Legends has; taken up 2026-10-08, its tails found taken in play): Grapok, behind the shaman guild
    // in Oggok (/waypoint +430, +1140), takes four Lizard Tail for Shamen of War +10. eqlwiki has no page for it.
    page: 'Ruthless Armor',
    key: 'lizard tail',
    zone: 'Oggok',
    npc: 'Grapok',
    hits: { 'Shamen of War': 10 },
    guessed: [],
    items: [{ name: 'Lizard Tail', count: 4 }],
    site: 'Allakhazam',
    line: 'Hand Lizard Tails to Grapok behind the shaman guild in Oggok (/waypoint +430, +1140), four a hand-in (try a whole stack in one trade). Lizardmen in The Feerrott drop them.'
  },
  {
    // The same quest's Lizard Meat step: four Lizard Meat to Grapok, Allakhazam's Shamen of War +1, which
    // play makes +5 as every small gain. That it repeats as the tails do is taken, not seen.
    page: 'Ruthless Armor',
    key: 'lizard meat',
    zone: 'Oggok',
    npc: 'Grapok',
    hits: { 'Shamen of War': 5 },
    guessed: [],
    items: [{ name: 'Lizard Meat', count: 4 }],
    site: 'Allakhazam',
    line: 'Hand Lizard Meat to Grapok behind the shaman guild in Oggok (/waypoint +430, +1140), four a hand-in (try a whole stack in one trade). Lizardmen in The Feerrott drop it.'
  },
  {
    // Moss Snakes over and over (eqlwiki's walkthrough, taken up 2026-10-06): Hekzin G`Zule in the rogue
    // guild of Neriak Third Gate gives an Empty Bag (not lore) for three Snake Scales and three Snake
    // Fangs, combined in it into a Bag of Snake Parts and handed back: Ebon Mask +10, Guards of Qeynos -1,
    // Wolves of the North -2, Guardians of the Vale -1, Carson McCabe -2. eqlwiki has it done at
    // Apprehensive, which a faked con passes (Allakhazam says Amiable). The page reads as three hand-ins of
    // different things, so its steps are left out.
    page: 'Moss Snakes',
    zone: 'Neriak Third Gate',
    npc: 'Hekzin G`Zule',
    hits: { 'Ebon Mask': 10, 'Guards of Qeynos': -1, 'Wolves of the North': -2, 'Guardians of the Vale': -1, 'Carson McCabe': -2 },
    guessed: [],
    items: [
      { name: 'Snake Scales', count: 3 },
      { name: 'Snake Fang', count: 3 }
    ],
    needs: { faction: 'Ebon Mask', band: 'Apprehensive', min: -100 },
    replaces: true,
    line: 'Get an Empty Bag from Hekzin G`Zule in the rogue guild of Neriak Third Gate, combine three Snake Scales and three Snake Fangs in it, and hand him the Bag of Snake Parts; then the next bag. Moss snakes in Nektulos Forest drop both, and merchants sell the scales (Pardor the Blessed in East Commonlands, Hrak in Oggok).'
  },
  {
    // Merchants of Erudin without Peace Keepers (a comment on Allakhazam's Peacekeeper Staff, taken up
    // 2026-09-29): Small Lanterns to Jyle Windshot in West Freeport (the Hogcallers' Inn, upstairs;
    // Faydarks Champions, who gives only at Indifferent or better) give Wooden Shards back (Allakhazam's
    // Treant Wood), a Wooden Heart now and then (4 in 35 lanterns in play); Wooden Shards to Emil
    // Parsini, in the hut just outside Erudin in Toxxulia Forest, raise Merchants of Erudin +5 and High
    // Council of Erudin +5 a shard, and High Guard of Erudin (the log, 2026-09-29: 16 shards, a stack of 12
    // taken in one trade, a Treant Resin given back for each; High Guard was at its cap, so its amount is
    // eqlwiki's). Jyle takes the lanterns four to a trade. No merchant in West Freeport sells them: the
    // nearest is Innkeep Palola in North Freeport, just past the zone line by the inn. Jyle's amounts are
    // still guesses (the log saw only caps): eqlwiki's +1s, which play makes +5 as it does every small gain.
    page: 'Peacekeeper Staff Quest',
    zone: 'Toxxulia Forest',
    npc: 'Emil Parsini',
    hits: {
      'Merchants of Erudin': 5,
      'High Council of Erudin': 5,
      'High Guard of Erudin': 5,
      'Faydarks Champions': 5,
      'King Tearis Thex': 5,
      'Clerics of Tunare': 5,
      'Soldiers of Tunare': 5,
      'Crushbone Orcs': -1
    },
    guessed: ['High Guard of Erudin', 'Faydarks Champions', 'King Tearis Thex', 'Clerics of Tunare', 'Soldiers of Tunare', 'Crushbone Orcs'],
    items: [{ name: 'Small Lantern', count: 1, to: 'Jyle Windshot' }],
    site: 'Allakhazam',
    needs: { faction: 'Faydarks Champions', band: 'Indifferent', min: 0, real: true },
    parts: [{ name: 'Emil Parsini', item: 'Wooden Shards' }],
    line: "Give Small Lanterns (nearest: Innkeep Palola, North Freeport) to Jyle Windshot in West Freeport's Hogcallers' Inn, four to a trade, for Wooden Shards (a Wooden Heart now and then), and hand the shards to Emil Parsini in the hut outside Erudin, a whole stack at once."
  },
  // ---- Race unlock rounds from Alanna's Race Unlock Guide on eqlwiki (by way of SEQO's unlocks.js),
  // with the amounts and paces of the log that did each (2026-08 and 09; taken up 2026-12-07). The wiki's
  // own pages for them read as once-only, or have no hand-in, so without these a log that never did
  // them had no repeatable way for these factions but kills.
  {
    // Froglok: 400 trades of 2 Phosphorous Powder to Zok Zribb in The Rathe Mountains, each +5 to the
    // Guktan factions. 960 powder came from ghouls in The Ruins of Old Guk at some 27 s a powder.
    page: 'Phosphorous Powder for Zok Zribb',
    zone: 'The Rathe Mountains',
    npc: 'Zok Zribb',
    hits: { 'Guktan Elders': 5, 'Guktan Suppliers': 5, 'Protectors of Gukta': 5, 'High Council of Gukta': 5, 'Lorekeepers of Gukta': 5 },
    guessed: [],
    items: [{ name: 'Phosphorous Powder', count: 2, how: 'drop', where: 'ghouls in The Ruins of Old Guk', sec: 27 }],
    log: { seen: 400, sec: 1 },
    parts: [{ name: 'Zok Zribb', item: 'Phosphorous Powder' }],
    replaces: true,
    line: 'Hand Phosphorous Powder to Zok Zribb in The Rathe Mountains, two a trade. Ghouls in The Ruins of Old Guk drop it, often two at a time.'
  },
  {
    // Dwarf: 403 trades of 2 Tumpy Tonics to Trantor Everhot in North Kaladim. The tonics were brewed
    // from Kiola Nuts and Water Flasks bought from Cleonae Kalen in The Ocean of Tears, a combine some
    // 3 s apart, about one in five failing at the skill the log had.
    page: 'Tumpy Tonics',
    zone: 'North Kaladim',
    npc: 'Trantor Everhot',
    hits: { 'Storm Guard': 5, 'Kazon Stormhammer': 5, 'Merchants of Kaladim': 5, 'Miners Guild 249': 5, 'Craknek Warriors': -1 },
    guessed: [],
    items: [{ name: 'Tumpy Tonic', count: 2, how: 'crafted', where: 'brewed from Kiola Nuts and Water Flasks (Cleonae Kalen, The Ocean of Tears, sells both)', sec: 5 }],
    log: { seen: 403, sec: 1 },
    parts: [{ name: 'Trantor Everhot', item: 'Tumpy Tonic' }],
    replaces: true,
    line: 'Brew Tumpy Tonics from Kiola Nuts and Water Flasks (Cleonae Kalen in The Ocean of Tears sells both) and hand them to Trantor Everhot in North Kaladim, two a trade.'
  },
  {
    // Barbarian: /say "delivery" to Einhorst McMannus in The Western Plains of Karana gives a Lion Meat
    // Shipment for each say (419 in the log); Teria O`Danos in Halas takes each for Merchants of Halas
    // +10, Wolves of the North +7, Shamen of Justice +7, Rogues of the White Rose +5 and gives a Lion
    // Delight, which Iceberg in Everfrost Peaks takes for Wolves of the North, Shamen of Justice, Rogues of
    // the White Rose and Steel Warriors +5 (207 rounds). Einhorst attacks one the Wolves of the North
    // dislike, after handing the shipment over.
    page: 'Lion Meat Shipment Quest',
    zone: 'Halas',
    npc: 'Teria O`Danos',
    hits: { 'Merchants of Halas': 10, 'Wolves of the North': 12, 'Shamen of Justice': 12, 'Rogues of the White Rose': 10, 'Steel Warriors': 5 },
    guessed: [],
    items: [{ name: 'Lion Meat Shipment', count: 1, how: 'drop', where: 'Einhorst McMannus (The Western Plains of Karana), one for each /say delivery', sec: 1 }],
    log: { seen: 207, sec: 3 },
    parts: [
      { name: 'Teria O`Danos', item: 'Lion Meat Shipment' },
      { name: 'Iceberg', item: 'Lion Delight' }
    ],
    replaces: true,
    line: 'Say "delivery" to Einhorst McMannus in The Western Plains of Karana, once for every shipment needed (he attacks you afterwards if the Wolves of the North dislike you); hand the Lion Meat Shipments to Teria O`Danos in Halas, and the Lion Delights she gives back to Iceberg in Everfrost Peaks.'
  },
  {
    // Gnome: say "new warrior" to Manik Compolten in Ak'Anon for a Shiny Card, one at a time, and hand it
    // to Clockwork XIIC nearby: Eldritch Collective +5 (King Ak'Anon and Gem Choppers were at the top in
    // the log; eqlwiki has +5 for each), Dark Reflection and Meldrath -1. 401 rounds, some 2 s each.
    page: 'Series C Black Boxes',
    zone: "Ak'Anon",
    npc: 'Clockwork XIIC',
    hits: { "King Ak'Anon": 5, 'Gem Choppers': 5, 'Eldritch Collective': 5, 'Dark Reflection': -1, Meldrath: -1 },
    guessed: [],
    items: [{ name: 'Shiny Card', count: 1, how: 'drop', where: "Manik Compolten (Ak'Anon), for /say new warrior; one at a time", sec: 0.5 }],
    log: { seen: 401, sec: 2 },
    parts: [{ name: 'Clockwork XIIC', item: 'Shiny Card' }],
    replaces: true,
    line: 'Hail Manik Compolten in Ak\'Anon and say "new warrior" for a Shiny Card, and hand it to Clockwork XIIC; he gives one card at a time, so ask again each round.'
  },
  {
    // Erudite: 76 Kobold Molars to Tiam Khonsir in Erudin, one a trade: Deepwater Knights +7, High
    // Council of Erudin +5, Heretics and Kerra Isle -1. Kobolds in The Warrens dropped 141 in about an
    // hour (some 25 s a molar).
    page: 'Kobold Molars (Good)',
    zone: 'Erudin',
    npc: 'Tiam Khonsir',
    hits: { 'Deepwater Knights': 7, 'High Council of Erudin': 5, Heretics: -1, 'Kerra Isle': -1 },
    guessed: [],
    items: [{ name: 'Kobold Molar', count: 1, how: 'drop', where: 'kobolds in The Warrens', sec: 25 }],
    log: { seen: 76, sec: 2 },
    parts: [{ name: 'Tiam Khonsir', item: 'Kobold Molar' }],
    replaces: true,
    line: 'Hand Kobold Molars to Tiam Khonsir in Erudin, one a trade (try a whole stack). Kobolds in The Warrens drop them.'
  },
  {
    // Troll: /say "grub locker" to The Gobbler in Neriak Foreign Quarter for a Grub Locker (no trade, one
    // a say, as many as asked for: 602 in the log), and hand each to Nerbilik in The Ocean of Tears:
    // DaBashers +10, Grobb Merchants +5, Broken Skull Clan -1, and a little platinum (425 rounds, some 1 s each).
    page: 'Grub Locker',
    zone: 'The Ocean of Tears',
    npc: 'Nerbilik',
    hits: { DaBashers: 10, 'Grobb Merchants': 5, 'Broken Skull Clan': -1 },
    guessed: [],
    items: [{ name: 'Grub Locker', count: 1, how: 'drop', where: 'The Gobbler (Neriak Foreign Quarter), one for each /say grub locker', sec: 1 }],
    log: { seen: 425, sec: 1 },
    parts: [{ name: 'Nerbilik', item: 'Grub Locker' }],
    line: 'Say "grub locker" to The Gobbler in Neriak Foreign Quarter, once for every locker needed, and hand the lockers to Nerbilik in The Ocean of Tears, one a trade.'
  },
  {
    // Ogre: /say "bake muffins" to Gretta Mottle in South Kaladim for a Muffin Crate, fill it with Muffins
    // you baked (eqlwiki: ten, unstacked) into a Full Muffin Crate, and hand it to Innkeep Morpa in The
    // Feerrott: Merchants of Oggok, Clurg and Oggok Guards +5 (403 crates). A crate came some 17 s after
    // the one before, and baking took about 5 s a crate more; the Fruit, Flour and Milk are not counted.
    page: 'Fresh Baked Muffins',
    key: 'morpa',
    zone: 'The Feerrott',
    npc: 'Innkeep Morpa',
    hits: { 'Merchants of Oggok': 5, Clurg: 5, 'Oggok Guards': 5 },
    guessed: [],
    items: [
      {
        name: 'Full Muffin Crate',
        count: 1,
        how: 'crafted',
        where: 'a Muffin Crate from Gretta Mottle (South Kaladim, /say bake muffins) filled with ten Muffins you baked',
        sec: 25
      }
    ],
    log: { seen: 403, sec: 3 },
    line: 'Say "bake muffins" to Gretta Mottle in South Kaladim for a Muffin Crate, once for every crate needed; bake Muffins, fill each crate with ten (unstacked) and combine it into a Full Muffin Crate, and hand them to Innkeep Morpa in The Feerrott.'
  },
  {
    // Qeynos: Brandy to Captain Rohand in South Qeynos. The log saw one trade of 400 (bought from Ania
    // Klephia in North Qeynos): Coalition of Tradefolk and Antonius Bayle +2,000, Circle of Unseen Hands
    // -2,000, Merchants of Qeynos +1,460 and Guards of Qeynos +1,407, so +5 a Brandy, and those two a
    // little under on average. One trade, so the log alone counts it as done once.
    page: "Rohand's Brandy",
    zone: 'South Qeynos',
    npc: 'Captain Rohand',
    hits: { 'Coalition of Tradefolk': 5, 'Antonius Bayle': 5, 'Merchants of Qeynos': 3.7, 'Guards of Qeynos': 3.5, 'Circle of Unseen Hands': -5 },
    guessed: [],
    items: [{ name: 'Brandy', count: 1 }],
    log: { seen: 400, sec: 0.5 },
    parts: [{ name: 'Captain Rohand', item: 'Brandy' }],
    line: 'Buy Brandy (Ania Klephia in North Qeynos sells it) and hand it to Captain Rohand in South Qeynos: a whole stack in one trade counts each bottle.'
  }
]

/** Kill camps eqlwiki does not list: the faction's own amount as given, the others' guessed. */
export const CAMPS: { zone: string; mobs: string[]; hits: Record<string, number>; guessed: string[] }[] = [
  {
    // 2026-09-29.
    zone: 'Greater Faydark',
    mobs: ['a mature arborean', 'an arborean sapling'],
    hits: { "Tunare's Scouts": 1, 'Emerald Warriors': 1, 'Soldiers of Tunare': 1, 'Faydarks Champions': 1, 'Arboreans of the Faydark': -1 },
    guessed: ['Emerald Warriors', 'Soldiers of Tunare', 'Faydarks Champions', 'Arboreans of the Faydark']
  }
]

/** Hand-in items that come from elsewhere than the wikis say, by lower-cased name. */
export const ITEMS_IN_PLAY: Record<string, ItemInPlay> = {
  // The walkthrough says goblins in several zones (2026-09-29).
  'small piece of high quality ore': { how: 'drop', where: 'the Goblin Janitor (Runnyeye)', named: 1 },
  // For Rephas's Rat Ear Pie Quest, the one way to raise Arcane Scientists that repeats: five came
  // from eighteen rats in Misty Thicket in about twenty minutes (2026-09-29).
  'rat ears': { how: 'drop', where: 'rats, such as in Misty Thicket', sec: 240 },
  // For Xelha's Cyclops Eye: they do drop in classic after all, two from nine seafury cyclopes in Ocean of
  // Tears in about seventeen minutes there (2026-10-02).
  'cyclops eye': { how: 'drop', where: 'seafury cyclopes (Ocean of Tears)', sec: 510 },
  // Easy to come by (2026-10-03): nearly every skeleton drops them, a couple at a time, and 69 came in
  // under six minutes of skeletons in play (2026-10-01); eqlwiki lists them only as a drop.
  'bone chips': { how: 'drop', where: 'skeletons, in most zones', sec: 5 },
  // 879 from 988 moss snakes in Nektulos Forest, at some 81 kills an hour (2026-10-04).
  'snake fang': { how: 'drop', where: 'moss snakes, such as in Nektulos Forest', sec: 50 },
  // 1,048 tails and 580 meat from 2,249 lizardmen in The Feerrott, at some 200 kills an hour (2026-10-05 and 06).
  'lizard tail': { how: 'drop', where: 'lizardmen (The Feerrott)', sec: 39 },
  'lizard meat': { how: 'drop', where: 'lizardmen (The Feerrott)', sec: 71 }
}

/** A quest's hand-in item that is another than the one the wikis' item page is about, by quest page (lower-cased), then item. */
export const QUEST_ITEMS_IN_PLAY: Record<string, Record<string, ItemInPlay>> = {
  // Jeet's is the Scrap Metal Cleaner VII drops in North Kaladim, lore and no drop, so one a kill of
  // him; eqlwiki's item page puts it together with others, rogue clockworks' among them (2026-09-29).
  "miner's cap": { 'scrap metal': { how: 'drop', where: 'Cleaner VII (North Kaladim), lore: one at a time', named: 1 } },
  // Three quests want an "Ogre Head", each its own: Boog Mudtoe's for Miners Pick are not Pungla's for
  // Clurg's Revenge (2026-10-05), nor Corflunk's and Zarchoomi's for Byzar Bloodforge, so Ogre Heads held
  // count only for Miners Pick.
  "clurg's revenge": { 'ogre head': { how: 'drop', where: 'Pungla', named: 1, notHeld: true } },
  'ogre heads': { 'ogre head': { how: 'drop', where: 'Corflunk and Zarchoomi', named: 2, notHeld: true } },
  // Lyda Nasin's own head (the walkthrough), lore and no drop, so one at a time; she comes up once a game
  // day (72 minutes: /time moves an hour every 3 minutes in the log), in a spawn she shares with Lunce
  // Nasin (eqlwiki) (2026-10-06). eqlwiki's item page adds other named mobs' heads. The share is taken
  // as even, so one head every two game days: a guess until play times her (LT-546).
  'death of lyda nasin': {
    'human head': { how: 'drop', where: 'Lyda Nasin (East Freeport), lore: she shares her spawn with Lunce Nasin, so about one every two game days', named: 1, sec: 8640 }
  }
}

/** Who takes a quest's hand-in where the walkthrough's line names someone else, by quest page (lower-cased). */
export const QUEST_NPCS: Record<string, string> = {
  // eqlwiki's walkthrough says to hand the tails to Soonog, copied from Lizard Meat No 2; its own lead and
  // quest giver say Grevak (2026-10-05).
  'lizard tails no 2': 'Grevak'
}

/** Coin a quest's hand-in wants with its item, where the walkthrough says it in words the quest reader passes over, by quest page (lower-cased). */
export const QUEST_COIN: Record<string, { name: string; count: number }> = {
  // "hand him the Ogre Head and 300 Gold" (eqlwiki's walkthrough, 2026-09-29)
  'miners pick': { name: 'Gold', count: 300 },
  // Two Rusty Daggers and two Gold a hand-in to Tylfon, in play (2026-09-30).
  'tunare scouts dagger': { name: 'Gold', count: 2 }
}

/** Respawns found in play where eqlwiki gives none, in seconds, by the named NPC's lower-cased name. */
export const RESPAWNS_IN_PLAY: Record<string, number> = {
  // Estate of Unrest, Deep Muses +5 a kill (2026-10-09).
  'khrix fritchoff': 7 * 60 + 25
}

/**
 * Allakhazam's zones found not to be in Legends, by the name it gives them, and why: no kill camp is planned
 * there. Its mobs of many alike ("an onyx skywing") have no eqlwiki page to tell by.
 */
export const ZONES_NOT_IN_PLAY: Record<string, string> = {
  // The plan sent a restore to onyx skywings there, for Mayong Mistmoore (2026-10-12).
  "Veeshan's Peak 1.0": 'not in the game'
}

/** Named NPCs found not to be in Legends though eqlwiki has a page for them, by lower-cased name, and why: no kill camp holds them. */
export const NOT_IN_PLAY: Record<string, string> = {
  // Steamfont's Berinsan, eqlwiki's Deep Muses +10 a kill, is of Luclin's Steamfont and not in the game (2026-10-09).
  berinsan: 'Luclin, not in the game'
}

/**
 * Mobs with "a" or "an" before the name that are only a few spawns in their zone, as found in play, and how
 * many, by the name without the article or what the wikis add after it ("an elven slave (male)" → "elven slave"):
 * a camp of them goes at their respawn, not at a camp's pace.
 */
export const FEW_IN_PLAY = new Map([
  // Crushbone has three elven slaves (2026-09-30): Indigo Brotherhood +5 a kill. Its elven priest gave
  // no Indigo Brotherhood in play, only Clerics of Tunare and King Tearis Thex -10
  // (how many there are is a guess).
  ['elven slave', 3],
  ['elven priest', 1]
])
