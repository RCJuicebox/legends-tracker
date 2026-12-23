# Legends Tracker

Spell timers and recast cues, overlays, triggers, mote and dungeon-crawl tracking, and log management
for **EverQuest Legends**, driven by the game's chat log and its own data files. Electron + TypeScript
+ React.

(Called EQL Audio Triggers until 2026-09-24; its settings carry over on first start.)

Read the log, play sound, draw overlays. No process memory reads, no injection, no input sent
to the game.

Windows only, like the game: it uses Windows' speech, OCR and window APIs.

## Installing

Run **`Legends-Tracker-Setup-<version>.exe`** from the GitHub Releases page. It installs in one step,
with no questions, for the current user (no admin prompt) into `%LOCALAPPDATA%\Programs\legends-tracker`, with Start menu and desktop
shortcuts and an uninstaller. The app lives in the tray; closing the window keeps the overlays and audio
running, and **Quit** is on the tray menu.

The installer is not code-signed, so Windows SmartScreen shows "Windows protected your PC" the first
time: **More info → Run anyway**.

### Updates

The installed app checks GitHub Releases shortly after it starts and every hour after that (and
whenever **Check for updates** is pressed in Settings), downloads a newer version in the background,
and offers to restart into it: **Update ready: restart** in the title bar, **Restart to update to
<version>** on the tray menu, **Restart and update** in Settings. A Windows notification
says when a new version has been found and again, to click on, when it is ready to install; each is
said once per version. The update installs silently, with no installer window, and the app starts again
by itself; if you just quit instead, it installs on the way out. Settings live in `%APPDATA%\Legends Tracker`, outside the install folder, so
they survive updates and uninstalls.

**Restart into updates by itself** in Settings (off unless you turn it on) skips the asking: once an
update has downloaded, the app restarts into it at the next lull, never mid-fight: out of combat with
the log quiet a minute or the game not in front, and two hours on at the latest. The overlays blink and come
back. The main window comes back too if you were using it (open and in front); otherwise the app
restarts in the tray, so the game keeps the screen, and a Windows notification says it updated.

### Releasing a new version

1. Bump `version` in `package.json` (e.g. 1.0.0 → 1.1.0) and commit. The updater only offers a higher
   version.
2. Run:

   ```bash
   npm run release
   ```

   It pushes the commit and its version tag. GitHub Actions (`.github/workflows/release.yml`) then builds
   the installer from that commit on a clean Windows machine, runs the type-check, lint and tests,
   creates the release as a draft, uploads the installer with `latest.yml` and its blockmap, checks
   all three arrived, and publishes. Every installed copy picks it up on its next check.
   `gh run watch` follows the build. GitHub now and then starts two runs for one tag: the second waits
   for the first, finds the version published and builds nothing.

Running the Release workflow by hand (Actions → Release → Run workflow) is a dry run: it builds the
installer and attaches it to the run, publishing nothing. Every push to `main` also runs
`npm run check`, which is the type-check, lint and tests, then a smoke test of the built app and
of a packaged copy (`ci.yml`).

`npm run dist` builds the installer into `dist\` without publishing anything.

## Running from source

Double-click **`scripts\Start Legends Tracker.cmd`** (after `npm install` and `npm run build`); a
shortcut to it works from anywhere. A running copy keeps the code it started with, so after a rebuild
use **`scripts\Restart Legends Tracker.cmd`**: it asks the
running copy to quit (`electron . --quit`, which the copy answers by writing its settings and closing
its overlays), waits for it to go, and starts a fresh one.

```bash
npm install
```

```bash
npm run build
```

```bash
npm test
```

`npm run check` runs the type-check, lint, format check, knip (unused exports, files and packages)
and tests together, as CI does. `npm run coverage`
runs the tests with coverage and fails when a folder falls below its floor in `vitest.config.mts`
(CI runs it too); `npm run bench` prints what each part of the engine costs a line. After
`npm run build`, `npm run smoke` starts the app on a throwaway profile with a tiny game folder, checks
its window answers and its mote worker reads a log, and quits it; `node scripts/smoke.mjs <path to the
exe>` does the same for a packaged copy. `npm run dev` runs with hot reload. Settings live in `%APPDATA%\Legends Tracker`; [Your data](#your-data) lists every file.
Setting `EQL_USER_DATA` to another folder runs against a separate profile.

The game formulas the app relies on, each with the reading that settled it, are in
[`docs/formulas.md`](docs/formulas.md); what changed in each version is in [`CHANGELOG.md`](CHANGELOG.md),
whose Unreleased section becomes the next release's notes.

### Measuring

Check memory and CPU with the game running and a fight or two on the meter, since an idle app
tells you little.

- **Settings › Copy diagnostics** lists every process with its memory (working set, as Task
  Manager counts it) and CPU: the main process, each window and overlay by name, and the GPU
  process. It also gives the main process's JavaScript heap.
- **The log** (`main.log` in the log folder) records the spell data's load on each start, for
  example `Spell data: 41472 spells in 250 ms; the heap grew 40 MB reading it`. That is the
  largest thing the app reads; about 23 MB of it stays once the garbage is collected (the spells
  no class gets by level 50 are left out; abilities granted outside the spell book, Harm Touch
  among them, stay).
- **Task Manager**, Details tab, with the *Command line* column added: each `electron.exe` or
  `Legends Tracker.exe` is one of the processes above. Its `--type=renderer` processes are the
  windows.
- **Resource Monitor**, Disk tab, filtered to the app: shows the log being read and what is
  written. The history files (casts, motes, respawns, buffs) are written at most every 15
  seconds, not on every line.
- **A trace**: run from source with `--remote-debugging-port=9222`, open `chrome://inspect` in
  Chrome, and record a Performance profile of a window (the main one, or an overlay), or take a
  heap snapshot. For the main process, add `--inspect` and use the same page's Node target.
- **`npm run bench`** prints what each part of the engine costs a line, over the twenty minutes of
  real play in `tests/fixtures/golden-session.txt` (about 3 µs a line in all on 2026-09-30, two
  thirds of it the damage meter).
- **`npm run replay`** reads the end of your own log (the one Settings follows; `LT_REPLAY_LOG`
  for another, `LT_REPLAY_MB` for how much, 0 for all) through the spell timers, buff watch, damage
  meter and respawn log as the app runs them, and writes a report to `replay/`: each spell's fades
  against its estimate, timers that ran out with no fade line, fade lines with no timer, combat lines
  nothing parsed, and the shapes of the lines no part reads. Read only, and never in CI.
- **The log** also records, every five minutes of fighting, the damage meter's push, what goes to
  the windows twice a second (`Meter push: 13 KB, 40 in the session, 10 fights kept`: the fight in
  hand and every fight's and session's totals; the open session goes whole only to a page showing
  it), and any read or save of the log history cache that takes over a quarter of a second, with
  its size. A source run's Plan tab logs each faction
  plan's time to the window's console.

## Live

The first page. The sidebar's groups (Play, Character, Goals, Cues) fold at a click on their
names, and Settings sits at the sidebar's foot, over who is being watched. **Start watching** and **Stop watching** follow the character log
chosen on Settings › Game and logs; **Arrange overlays** and **Mute** sit beside them. Below:

- **Getting set up**, a checklist shown until every step is done or it is hidden: the game folder
  (so spells can be timed), the character log, your classes and levels (Stats), where sound plays
  (Settings › Audio) and where the overlays sit (Settings › Overlays). The last two can be marked fine as they are.
- A warning when the game is running but the watched log has had nothing new for five minutes:
  logging may be off (`/log on`), or another character is being played. When another character's
  log is being written while this one is quiet, a button follows that log instead.
- Status, character and zone, motes today (or in the instance run under way, with motes per hour)
  and the log's size, each a click from its page.
- **Fighting** (or **Last fight**) and **This session**: the fight's name, length, kills and DPS,
  yours among it; the session's fights, kills, deaths, coin and kills per hour. Both open the
  damage meter.
- Every buff, DoT and timer running, as the overlays show them, and **Activity**: timers started
  and faded, triggers fired, fights, loot, archives, notes and warnings, newest first.
- **Try a log line** (in the DoTs & timers card) opens the Triggers page's Test card, the one place to
  run pasted lines through the live tracker and triggers; **Show demo timers** beside it puts made-up
  timers on the overlays.

## Damage meter

Its own page under Play, and a floating overlay of its own. Every combat line the game prints is
read into it: your melee, spells, DoT ticks and damage shields, your pet's, your group's, strangers
fighting near you, and everything hitting your side.

- **Fights and sessions.** A fight opens on the first blow between your side and an enemy and
  closes when the last enemy it engaged dies, or after ten seconds without a blow (**Fights and sessions**, under the meter). The log
  names two of a kind alike, so a blow from or to another of that name in the next four seconds takes
  the fight up again: two haunted chests fought at once are one fight with two kills. It is
  named after the mob that took the most ("a fetid fiend +2"). A session is everything since you
  entered the zone, or pressed **New session**; the Session figures read from it. Both are picked
  from the same list, newest first, and the meter keeps showing the last fight until the next
  begins.
- **Damage, Incoming, Healing.** Damage lists who dealt what, with DPS over the fight, share, and
  active DPS (damage over the time actually spent striking: the swings and the spells cast, gaps
  between them capped at 3 s; a DoT ticking or a damage shield burning adds no time). Click a
  row for its skills and spells: hits, crit rate, landed rate, resists, average and best hit, and
  the pet's lane when pets are folded into their owners. Incoming lists who hit your side, with
  **Your defence** (hit, miss, dodge, parry, block, riposte, absorb rates over the swings aimed at
  you) and damage taken per person. Healing lists healers with overheal, a click down to their
  spells and targets, runes and what enemies healed themselves for.
- **Damage by mob** shows where the damage went; click a mob to see who did what to it. **DPS over
  time** draws you, your pet, the rest of your side and incoming damage on a 6-second rolling
  average, for fights.
- **Procs** lists every effect that fired without being cast: a spell damage or direct heal line of
  yours (or your pet's, or a group-mate's) with no `You begin casting` line of theirs in the twenty
  seconds before it. Each row has its firings, their damage and healing (a lifetap's damage line and
  heal line are one firing), and firings per minute of that source's active combat time, withheld
  under ten seconds of it. Abilities you press print the same way (Reaving Strike, Harm Touch) and
  are marked as such; swings the game annotates `(Finishing Blow)` count as the AA, with the damage
  of the swings that procced. The same note sits on the skill rows in a drilldown.
- **Everyone, Group, You.** Whose rows are listed. Group members are learned from the log's
  join and leave lines; under Group the roster shows them, to add anyone by name, take one off or
  **Reset group** (the same roster Buffs' Your group edits); a group-mate's pet joins them once it says
  `/pet who leader`. A single capitalised name is a stranger or a named mob until it hits or heals
  someone whose side is known, and is then remembered.
- **Pets.** Your own pet is yours from the first `<pet> told you, 'Attacking … Master.'`, and what
  it did before that line is re-attributed. A mob's pet is "<mob> pet".
- **Copy** puts the list on the clipboard as text, for chat.
- **On start**, the last hour of the log (**Fights and sessions**) is read into the meter before live lines, so the
  fights before the app opened are there; **Read the log again** rebuilds from scratch.

The meter overlay is a compact copy of the same list over the game, click-through like the others.
Hover its header for the controls: fight or session, what it lists, whose rows, a flag that starts a
new session, and a pin that unlocks the rows so a click opens their breakdown. Settings › Overlays
sets what each meter window shows; there can be several, say one for the fight and one for the
session.

The line shapes, the fight rules and the sums are pinned in `tests/core/combat.test.ts` with lines
copied from the log.

## Buffs

What your group can buff you with, what is on you now, and what to ask for. Classes come from `/who`
lines: Legends characters play three classes and change them, so each name keeps its newest. Type
`/who <name>` for a group-mate the tracker does not know yet (the feed says so, once each) and
`/who <your name>` for yourself; failing that, your own classes come from the Stats page. What each
class can cast, and at what level, comes from `spells_us.txt`, up to the level cap of 50.

**Your group** lists the members as the damage meter knows them (the log's join and leave lines),
each with their classes and the buffs you want that they could cast; add anyone by name, take one
off, or **Reset group**: it is the meter's roster, edited in either place.

A buff counts as on you from its "you feel…" line, matched to the cast just before it, until its
fade line or your death. Someone else's buff is timed at their `/who` level without their focus, so
its real end can come later; the fade line is what counts. With **Buffs from my group on the overlays** on
(here or on Spell Timers), it gets a bar on the buffs overlay and a spoken "… is fading, ask
<caster>" a minute before its earliest end. Songs and buffs under five minutes are left out.

**Buffs you want** lists every class's buffs, the group's classes first, to pick from; by default
every HP and AC, haste, spell haste, mana regen, stat, proc and permanent utility buff worth
something. **Best combination** is the set of your picks worth the most that can all be on at once,
by the game's stacking rules worked out at the caster's level, and says when the order they land in
matters: **With your group** (what they and you can cast, and what is on you) or **With anyone**
(every class at level 50, to plan with). A buff is worth its HP, plus 2 a point of AC, 1.5 of STA
and 1 of other stats; CHA counts nothing, and buffs worth under 20 are not asked for. What is
missing from it is shown over the game when it changes and again every ten minutes while it holds,
never mid-fight and never spoken; a self-only buff your classes can cast reads "Cast …". The picks
are kept per character.

## Loot

Everything looted, newest first, grouped by the damage meter's sessions (a zone, or a New session
press), with the coin picked up from corpses and taken in sales per session. Auto-loot says what
became of each item and the page shows it: kept, merged into an item you own, sold (and for what),
stored in the tradeskill depot, or stored as currency (motes; hidden by default, the Motes page
counts them). A group-mate's loot line (`--Aldric has looted …--`) is listed under their name.

Each row says what the item is, from its eqlwiki page: equipment gets its slot, first stats and
classes; anything else gets the page's notes, the quests and recipes it is used in, and what
merchants pay. The name links to eqlwiki, and a second link searches Allakhazam. The lookup is the
Gear page's (cached a week, fetched only for items on screen); a page found under a different
spelling is missed and says so.

**By mob** lists each mob killed, with what dropped from its corpses and how often a kill, over
**Recent fights** (the fights the meter keeps, its last 300) or **All time** (the character's whole
log and its archives, and its logs on your other PCs), or lists **Community**: what SEQO's players
shared, zone by zone, on its own and never added to your counts (if you share your logs, your kills
are in there already). Recent fights also says how fast each died:
the average and the fastest, first blow to last, over the fights it had to itself, by difficulty
tier in the hover. **Chat prices** lists what players
offered to sell (WTS) and buy (WTB) items for in General, /auction, /shout and /ooc, over your log
and its archives: the middle price in platinum, the range and how many offers, one player's repeats
within six hours counted once. A loot row carries the price chat asks for its item. The reading of
chat is SEQO's (MIT).

## Respawns

How long each mob you kill takes to come back, measured from the log. A kill opens a watch on that
name in that zone; the first line that names it again closes it: it hits or is hit, casts, speaks,
is considered, or is killed again. A mob can only be seen once it is back, so every gap is at least
its respawn time, and the shortest gap is the estimate. Leaving the zone ends every watch, since
what happened while you were away is unknown. A gap under 30 seconds means two mobs share the name;
those names are hidden unless **Shared names** is on. Each mob keeps its last 20 gaps, and the 400
mobs killed most recently are kept.

Once the time is known, **Add timer** on its row (or **Add a timer by name** for one not killed yet)
makes a trigger in the `Respawns` folder of the Triggers page. It starts on any of the log's three
death lines for that name (`You have slain X!`, `X has been slain by …!`, `X died.`), counts down
on the overlay you choose, and can say "X in N seconds" and "X is up". Anything else added to that
trigger on the Triggers page is kept when the timer is changed here.

**A spawn point with several mobs.** Where a spot pops one of a few mobs, such as a placeholder and
the named it gives way to, open any of their rows and choose **Same spawn as other mobs…**: tick the
others killed in that zone (or add one by name, as the log prints it) and **Make one spawn**. The
log never says where a mob is, so this is yours to say. The spawn gets one row, named after its named
mob ("Boog Mudtoe's spawn") unless you call it something else: a death of any of its mobs opens its
watch, and any of them seen again closes it. Its timer starts on a death of any of them. The mobs'
kills go into the spawn; their gaps do not, since each measured one name rather than the spot. A
placeholder's name that other mobs in the zone share (a seafury cyclops) counts there too, so its
gaps are only as good as how well you keep to the one spot. **Split up** undoes it, and takes its
timer with it.

**Kill counts.** The page's second tab says how many times the character has killed each mob, zone by
zone, with every instance of a zone counted as the zone (Nektropos Castle 4 (Refined) as Nektropos
Castle). The counts come from the same log history as the Slayer plan: the live log, its archives,
and the character's log on your other PCs. A kill is one by you or by any killer with a one-word
name (your pet, your group, another player nearby), as the Slayer plan counts them. Filter by mob or
zone, sort by any column, and pick another character at the right.

## Crawls

A page for Dungeon Crawls, with a tab for each crawl that has a route (Kedge Keep so far; more as
they are worked out) and one for the experience every run brought. Crawls are their own module
(Dungeon crawls, under Settings › Modules).

**A crawl's tab** is the shortest way past every rare of the zone: the stops in order from the
zone-in, each with what pops there and its `/waypoint`, along the zone's real tunnels and shafts (worked
out from the game's own zone files, so no leg crosses a wall). The map is the game's own, cut by depth:
every floor at once, one floor at a time, or the whole zone from the side. The rares are the game's
Hunter list for the zone, those a /con called "a rare creature" in your log, and the zone's other
named; named a crawl does not ask for (Kedge's seahorses, Priestess Auraia, Auraline) are left out. In
an instance of the zone the run is followed from your log: the stops done are ticked, the next is
marked, **Say the next stop** says it aloud ("Move to fierce impaler.") as each is done, and **On the
overlay** puts it on the achievements overlay. **Draw it on the game's map** puts the route and its
numbered stops on layer 2 of the LegendsTracker map set (a copy of the game's maps, so its own stay as
they are).

**Runs and XP** lists every run in an instance from the experience lines of your log: each kill's
share of a level added up, and the crawl's completion reward worked out (a fifth of what the run's
kills gave; the game never logs it). Difficulty adds a tenth per tier. With **Read the AA bar** on, the
Player window's AA bar is read off the screen, and each run shows the AA it brought. **What a kill is
worth** gives each mob level's experience at your level, from the kills you /con'd.

## World Map

An optional module, on until you turn it off under Settings › Modules: **World Map** in Play in the
sidebar. Every zone in play is a block, laid out roughly as the world lies, with a plain line
for each zone line between two of them and a dotted line for each translocator's hop. Nothing in it
is a drawing of the zone: it is the kind of map that says what leads where.

- **Zones and zone lines** come from the game's own files each time the page opens: the zones are
  the ones its zone list (`Resources\ZoneNames.txt`) has in play, and which leads to which is read
  from the `to_<zone>` labels of its map files, so a zone or a way a patch opens shows without an
  update. No line runs over a block: one that cannot go straight steps round. A zone in play that the
  board has no place for yet is named under the map.
- **Ports** are the druid and wizard teleports of the game's spell file, each on the zone it lands in
  with its level, whether it takes a group, and the `/loc` it lands at; a port the log of the
  character you are playing shows them casting is marked. The **Potion of Frost** and **Potion of the
  Swamp** are there with them. Badges on a block say what it has: druid ports, wizard ports, a
  potion, a translocator.
- **Translocators** are the NPCs who send you over the sea, each with the `/loc` it stands at and
  where it sends you. They are in no file the game ships: their spots and routes come from eqlwiki's
  NPC pages, a log that hailed them, and the map labels that sit on them. One whose name has not been
  seen in Legends yet (Timorous Deep's, the Field of Bone's, the Overthere's, and the second ones of
  Butcherblock and the Oasis) says so, and the Overthere's route is marked unconfirmed.
- **One-way portals** (The Hole's two, and Veeshan's Peak's way out) are listed on their zone's card
  and not drawn; South Qeynos and East Freeport, a whole map apart, have a translocator route that
  shows as a tag on each instead of a line across the world.

Click a block for its card: the zones it leads to (click one to go on), its ports, its translocators
and its one-way portals, with its lines lit on the map. Drag to move, wheel to zoom, **Fit** for the
whole world and **You** for the zone your log has you in, which is outlined. The chips hide druid
ports, wizard ports, potions, the translocators or the cities and dungeons, and **Lists** opens every
port and translocator as a list beside the map.

## Tradeskills

For the consumables you keep making. **Download the recipes** reads every page in eqlwiki's Player
Crafted category (some seven minutes, two thousand pages at the wiki's pace; kept a week on this PC): each gives its recipe and how many a
combine makes, and the Alchemy table adds the potions whose own pages give none. Find a recipe and
star it; each starred recipe gets a card with its ingredients, how many of each you have, how many
combines that makes, where to buy the rest and what the batch costs.

Counts are from your last `/outputfile inventory` export: bags, bank, shared bank and tradeskill
depot. A price you type in wins; then what the log shows you paying last (`You purchased 100 Small
Vial from … for 1 platinum.`), from the log and its archives; then the wiki's merchant value for
something a vendor sells, which is what a vendor asks at best. Where to buy is the merchant you
last bought from, else the vendors on the ingredient's eqlwiki page; an ingredient no vendor sells
says which tradeskill makes it. Each ingredient links to eqlwiki and to EQ Traders Corner.

**Bag layout.** For a UI skin that draws each bag as a block of cells (JuiceboxUI does), the Bag
layout tab sets how many cells go on a line, bag by bag, for your bags, bank and shared bank, from
your inventory export's bag sizes. The bag's own slot is the first cell; its contents fill the rest of
the line, and every later line starts under the first of them, so the lines line up. **Save and rebuild** writes the layout to `uifiles\<skin>\bag-layout.json`
and runs the skin's rebuild, so the game draws the bags that way at its next `/loadskin`.

A skin that is built by a script can ask for a **Rebuild** button; it is on Settings › Game UI (see
[Settings](#settings)).

## Spell timers

Every spell you cast is tracked automatically. No trigger needed. The page has three tabs: **Your
spells** (your duration focus effects and every spell you have cast, each with its own tracking and
cues), **Defaults and cues** (what is tracked and said for every spell unless a spell says otherwise)
and **Durations** (what the durations rest on).

1. `You begin casting X.` opens a pending cast.
2. The spell's own landing text, from the client's `spells_us_str.txt`, names the target and starts
   the timer. Only spells *you* are casting are considered, which tells your landing apart from
   anyone else's identical message. Legends' Quick Buff prints `You activate Quick Buff.` and then
   only the landings: for fifteen seconds after it, a landing of a buff you cast (the newest rank the
   app has seen you cast) is your own cast, timed and counted.
3. A DoT's first tick line (`… has taken N damage from your X.`) pins its end exactly: it wears off
   on its target's tick, `ticks` ticks (the Spell window's count) after the first. Until then the bar
   shows `~`.
4. The fade line (`Your X spell has worn off of T.`, or the spell's own fade text on you), the target
   dying, or a zone change (DoTs only) ends it.

**Anyone's casts.** A spell's settings can time other players' casts of it too (Harm Touch: a mob
carries one at a time, so nobody should cast over another's). Their `Name begins casting X.` and the
landing text, or their ticks (`… has taken N damage from X by Name.`), start the same bar as yours
would, with their name on it, and the app says who cast it and how long to hold ("Fenwick cast Harm
Touch on a forsaken revenant, do not cast for 36 seconds"; the words are a setting). Its end is
exact once it ticks, and the usual fade announcement says when it is clear. No "Recast" is said of
someone else's cast unless the spell has its own warning words. A caster is taken to be a player
when the log names them in one word and the damage meter does not know them as a pet; a spell no
class casts (a mob's own Harm Touch) is a mob's whatever its name, and a cast that lands on you is
never another player's. Neither is timed.

**Recast cues.** By default the app says "Recast {spell}" 12 seconds before a DoT or a buff on you
ends, and "Recast {spell} on {target}" before a mez or a charm; the times and wording are settings,
and any spell can override them. A DoT's cue is exact to the
second once it has ticked. A buff on you shows no ticks, so its end is only known to within its last
6-second tick. Its bar aims at the earliest it could end, so it never runs longer than the buff and the
12-second cue is a floor, never fewer; at zero it shows "fading…" until the game's fade line arrives.
A mez or charm that ends a tick or more before its time has broken: "{spell} broke on {target}" is
said at once, ahead of every phrase waiting, and is never the one dropped when the queue is full
(a group member's low health is said the same way). An invisibility ends when you act, so its bar
shows "until you act" in place of a clock, cues no recast, and ends on the game's own "You feel
yourself starting to appear." (the shipped "Invis dropping" trigger speaks there).

### The duration model

How each part was measured, and when, is in [`docs/formulas.md`](docs/formulas.md#spell-durations).

```
ticks = round(floor(formula ticks × (1 + focus%)) × (1 + tier% × rank))
```

That is the bracketed number in the in-game Spell window. The effect then runs on into the partial
tick it landed in, so it wears off between `ticks × 6` and `(ticks + 1) × 6` seconds after landing.

- **Formula ticks**: the client's duration formula (field 11 of `spells_us.txt`) at your level,
  capped by field 12.
- **Rank**: the roman numeral in the cast line is the tier count. An unranked spell has none; rank X
  has ten. Per-tier bonuses by category come from the EQL spell upgrade (mote) guide: DoT +5%,
  buff/debuff/mez/charm +10%. Heal over time is 7%, fitted: the guide's "+5% (?)" does not match
  Slugs Healing V (Spell window 0:24 (0:48) with only the AA; 9 ticks in the log with the ring too).
- **Focus**: a list of duration focus effects per character (Spell Timers page). Item focus effects are
  read from their focus spell in `spells_us.txt`: SPA 128 is the bonus, 134 the level cap and the
  decay (percent *of the focus* lost per spell level over the cap), 138 beneficial or detrimental,
  140 a minimum duration, 137 excluded effect types. Only the best item focus applies; AAs such as
  Spell Casting Reinforcement add on top. Each spell's breakdown lists what applied.
- **Rounding**: focus first, its fraction dropped; the rank bonus last, to the nearest tick. Dexterity IV
  (tooltip 2026-11-10) settles the order: one rounding of 630 × 1.4 × 1.62 = 1428.84 would read 1429, the
  tooltip reads 1428. Slugs Healing V with the ring on is the one disagreement left: the model says 8 ticks
  (4 × 1.65 = 6.6 → 6, × 1.35 → 8), the log's fades 55–58 s on say 9.

Checked against a level-50 Shaman's in-game Spell windows (2026-09-23):

| Spell | Base | Calculation | Spell window |
|---|---|---|---|
| Envenomed Bolt X | 6 ticks | 6 × 1.5 = 9 | 0:36 (0:54) |
| Odium X | 5 | 5 × 1.5 = 7.5 → 8 | 0:30 (0:48) |
| Plague X | 13 | 13 × 1.5 = 19.5 → 20 | 1:18 (2:00) |
| Spirit of the Puma X | 10 | 10 × (1 + 0.50 + 0.105) = 16.05 → 16, × 2.0 = 32 | 1:00 (3:12) |
| Dexterity IV (SHM 48) | 630 | 630 × 1.62 = 1020.6 → 1020, × 1.4 = 1428 | 1:03:00 (2:22:48) |
| Stamina IV (SHM 43) | 630 | 630 × 1.65 = 1039.5 → 1039, × 1.4 = 1454.6 → 1455 | 1:03:00 (2:25:30) |

…and against the landing-to-fade times of every rank of those spells in the log (`tests/core/durations.test.ts`).
Puma's focus is Spell Casting Reinforcement (AA, 50%) plus Extended Enhancement II (the Engineer's
Ring's exaltation, +15%, cap 44) decayed six levels to 10.5%. Puma X really does last 3:12 in play
(the log's fades land 192–198s after it lands).

Confirmed in game on 2026-09-24: Puma X faded 194s after landing with the ring on (32 ticks) and 184s
with it off (30 ticks: 10 × 2.0 × 1.5). The decayed focus applies even though the ring never prints
its "sparkles" message on a Puma cast, so the absence of a focus message is no evidence either way.

The Spell window's bracket includes item focus: with the ring off, Puma X reads 1:00 (3:00).

**Check against your log** on the Spell Timers page replays recent history through the same tracker
and flags any spell whose real duration disagrees with the calculation, with the focus that would
fix it. It is a diagnostic; the timers themselves never learn from the log.

### Spell file layout

`spells_us.txt` is caret-delimited: 0 id, 1 name, 4 range, 5 area range, 8 cast ms, 10 recast ms,
11 duration formula, 12 duration cap (ticks), 14 mana, 28 beneficial, 29 resist type (0 none, 1 magic,
2 fire, 3 cold, 4 poison, 5 disease, 6 chromatic, 7 prismatic, 8 physical, 9 corruption), 36–51 class
levels (255 = cannot cast), 75 icon, 172 effects (`slot|spa|base|…` joined by `$`). `spells_us_str.txt`:
id, caster-me, caster-other, cast-on-you, cast-on-other, spell-gone. Icons are cut from
`uifiles\default\SpellsNN.tga`: 40×40, 36 per sheet.

Two other client files were looked at and are not read, since no page needs them yet.
`dbstr_us.txt` is `id^type^text^flag`: type 1 is AA names, 4 AA descriptions (at the rank held,
as the `/alternateadv list` dump prints them), 40 spell-stacking group names, and much of the rest
is mercenary, overseer and event text. `eqstr_us.txt` holds the client's message templates by
number (`469 Your faction standing with %B1(45) could not possibly get any worse.`), which is the
place to confirm a log line's exact wording.

## Triggers

Custom alerts for any log line: plain text (anywhere in the line, ignoring case) or a regular
expression, with snippets `{C}` (your character), `{S1}` (any text), `{N1}` (a number) and
`${Name}` (a named capture). Actions: speak, play a sound, show text, start a timer (with a warning,
ended speech and end-early phrases). The **Test** card at the foot of the page is the one place to try
log lines: the last line is matched against the selected trigger (the phrase, the captures and exactly
what it would do, without running it), and **Run for real** runs every line through Spell Timers and
every trigger as if just logged, their times moved to now. **Try a log line** on Live and Spell Timers
opens it.

The sound library is the game's own `AudioTriggers\default` and `shared` folders plus the app's
`sounds` folder.

The page has three tabs: **Triggers** (the list, the editor and the Test card), **Health and mana**
(the cues read off the screen, below; an optional module, so the tab is there only while **Health and
mana cues** is on under Settings › Modules) and **Import and export** (your triggers as a file, and
GINA packages).

**Group health** (on Triggers › Health and mana, off until you turn it on) says a word when a group member's
health falls to a line you set (25% unless you change it). The log never prints anyone's health, so
the app watches the health bars of JuiceboxUI's Group window on the screen while the game runs and is
in front: the window has to be in view, and the stock window's textured bars do not read. Each member
is said once as they fall to the line, two samples in a row, and again only after they are back ten
points over it; one at 0 (dead, or in another zone) is never said. The members' names are read off the
window once its rows are found. What it costs is small and is logged (Settings › Data and support shows what
it watches).

It reads JuiceboxUI's flat bars by their colours and shape. Another skin whose bars are flat colour in
a 1-pixel outline can say how it draws them in a `groupHealth` section of its `legends-tracker.json`
(colours as `[r, g, b]` or `"#rrggbb"`, the health bar's inside height, the bars under it, the Player
window's bar height and spacing; whatever it leaves out is JuiceboxUI's). Pick the skin the game shows
on the card; **Calibrate from the screen** samples the colours off the Group window instead (press it,
then show the game with a member or two in the group) and keeps them for that skin.

**Your own mana** (the same card, off until you turn it on) says when your mana falls to a line (20%
unless you change it), read off the Player window's mana bar, solo or grouped. A cast bar drawn over
the mana bar hides it until the cast ends.

**Your own endurance** (the same card, off until you turn it on) works the same way off the Player
window's endurance bar: said when it falls to a line (25% unless you change it), and again once it has
been 10% back over.

## Audio

A tab of Settings. Speech is rendered by Windows' own speech engine (a PowerShell process driving WinRT and
`System.Speech`, started when first needed and stopped after five quiet minutes) to WAV, then mixed
with alert sounds in one audio context on the device you
choose. Speech follows that device instead of the system default. Phrases are cached. Speech plays
one phrase at a time, and the backlog is capped so warnings about a finished fight get dropped.

**Kokoro voices.** Below the Windows voices the Voice list has sixteen English voices from
[Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), an open voice model that sounds close to
Microsoft's natural voices and runs on your own PC, offline. The first time you pick one, its model
downloads once (92 MB, from Hugging Face, checked against its SHA-256; the job strip shows it, with
Cancel), and each voice's own file (half a megabyte) the first time it speaks. Phrases are made in a
process of their own, started when needed and stopped after five quiet minutes: about a second a new
phrase, after which it is kept on disk, and a timer's cue phrases are made as the timer starts, so a
cue never waits. Until the model is here, if a phrase takes over two and a half seconds, or if Kokoro
fails (it is then left alone for a minute), the Windows default voice says it instead.

## Overlays

A tab of Settings. Transparent windows that let clicks through, never take focus (EverQuest drops keyboard input the
moment it loses focus), stay out of Alt-Tab, and re-assert always-on-top every two seconds while the
game is in front. The game must be windowed or borderless. **Arrange overlays** lifts all of that so
they can be dragged and resized (never below 120×48); **Lock overlays**, on any of them or in the app,
puts them back. Each overlay's place can also be typed on Settings › Overlays, and **Reset layout** puts
the built-in ones back where a new install has them, sized for the screen (a new install starts them a
quarter or a half larger on a 1440p or 4K screen). An overlay's **Background** slider fades the dark
panel behind its text and bars, down to none, and the text's shadow deepens as it goes; the alerts,
text alone, fade as a whole, and the same alert again shows once with "×N". A timers overlay too small
for its bars says how many are cut off.
Timer bars sort soonest-first and can group under each target's name. A meter overlay is the damage
meter's list. While the pointer is over a meter (looked at ten times a second), Windows forwards the
pointer's moves to it though it still lets clicks through, so hovering its header hands it the
mouse for its controls and moving off hands it back; away from a meter nothing is forwarded, so no
mouse hook runs. Timer bars step with their clock and glide only over their last twelve seconds.

By default the overlays show only while the game (or this app's own window) has focus, and hide when
you tab to anything else; audio cues play regardless. The app asks Windows (through koffi, no helper
process) for the foreground window's process four times a second, and watches for `eqgame.exe`: when the
game closes, every timer is cleared. Overlays hidden with the game are sent nothing and slowed until they
show again.

The **Achievements** overlay (hidden until you switch it on, here, on Factions › Plan or on the
Achievements page) shows the achievements you track (the star on the Achievements page), then the step of the faction plan you follow, counting down as your factions move (what it still wants,
about how long, and the next step), the Slayer achievements your kills of the last half hour
counted toward, and the skills your skill achievements want that went up in that time. A step done is said aloud with the next, and each achievement it finishes flashes on
the alerts overlay (**Say when a faction plan step is done**). With nothing to show, it says so in
one faint line. **Show the faction plan**, on its card here, hides the plan's step from it; the plan is still
followed, and still spoken if that is on.

## Motes

One page for motes coming and going, in tabs. **Runs** is the count: every mote you loot is counted from its loot line (`You looted 4 Mote of Major Potential from Reward Chest
and stored it in your currency`), per day and per rank, with each rank's item-XP value from the mote
guide (Infinitesimal 1 … Infinite 10). Fragments of Potential are counted the same way, beside the
motes, and every value on the page (today, the crawl average, by place, each run) adds them in at
what they give a spell.

Instance runs are timed for motes per hour. A run starts when you enter a tiered instance zone
(`The Plane of Hate 4 (Refined)`, `Najena - Solo 4 (Refined)`, tiers Refined/Awakened/Adaptive/Fused).
The Instance window's Normal / Dungeon Crawl choice never reaches the log, and nothing crawl-specific is
logged during one, so a run becomes a **dungeon crawl** only when the game prints `You have completed
the Dungeon Crawl and earned reward loot!` (the reward chest, logged in the same second, counts). A run
also ends when you enter a different instance, when the game closes, or after 30 minutes away; stepping
out to bank and back into the same instance keeps it going. A run that ends without the completion and
reward chest was a normal instance, not a crawl; it is listed as "normal", and kept only if it produced
motes. Manual Start/Stop covers anything else.

On first launch, history is rebuilt from the character's log and its zipped archives.

### Where they go

The page's other three tabs spend the same stock:

- **Best merge**: the next +1 of each item you wear, best stat boost per mote first, by the Gear
  page's stat weights. A step your stock covers costs what the Merge planner would spend on it,
  fragments included. What you wear is the inventory export; if you have looted or merged gear
  since it was written, the tab says so. **Only what your motes cover** hides the rest, and **Plan**
  sets an item up in the planner.
- **Merge planner**: put in an item's level, the xp in its bar and the level you want, and it works
  out which motes and fragments it takes, how many, and what to combine from your stock. A mote or
  Fragment of Potential works on any item below its rank (a Superior on +0 to +6), and xp past a
  level carries on into the next. Each level takes motes first, the one whose xp is cheapest counted
  in what it would give a spell instead: the lowest rank that works, combined up from the ranks below
  when you have none. Only when no mote can pay does it take a fragment, and never one whose xp would
  go past the level planned to. Two motes combine into one of the next rank; fragments do not. Fragments
  give an item 2, 3, 4, 6, 8, 12, 16, 24 and 32 xp by rank (Greater, Grand and Ascendant are
  guesses until seen in game), and **Use fragments on items** keeps them for spells instead. The
  stock can be typed in, read off the game's currency window with Windows OCR (**Read motes from
  screen**, motes only), and with **Add looted motes automatically** grows as motes and fragments
  drop. **Done** takes what was used off the stock and sets the item to its new level and xp.
- **Spell upgrades**: below.

### Spell upgrades

The **Spell upgrades** tab says which of the spells and songs you cast to put motes
into next. It counts your casts (`You begin casting …` / `You begin singing …`) over the last 7, 14
or 30 days of play, or all your logs, and scores the next rank of each spell with the community's
EQL spell upgrade (mote) guide:

- A spell at rank N needs 2^N xp for rank N+1, and on a spell a mote's xp doubles with each rank,
  whatever the spell's rank: Infinitesimal 1, Minor 2, Lesser 4, Potential 8, Major 16, Greater 32,
  Superior 64, Grand 128, Ascendant 256, Infinite 512 (its combine value; checked in the game's
  upgrade previews). That is far more than a mote gives an item, and there is no tier limit as on
  items. "Pay with" spends the lowest ranks first; xp past a rank carries on into the next.
- What a rank gives depends on the category, from the guide's per-tier table: nukes and lifetaps
  −2% cast, −2% mana, +6% damage; DoTs −4% cast, −2% mana, +5% duration, +3% per tick (unconfirmed);
  heals −4% cast, −2% mana, about +3% healing; heals over time the same with +5% duration; debuffs,
  charms, mezzes and buffs −4% cast, −4% mana, +10% duration, with charm and mez raising the highest
  level they work on and buffs gaining no stats (damage shields confirmed not to). Every spell also
  gets −2% recovery, −2% reuse and −15 resist modifier per rank; pet summons +1 pet level. Duration
  bonuses use the spell timers' per-rank table, so heals over time get the fitted 7%. Instant and
  permanent spells get no duration bonus; zero-mana spells nothing on mana.
- The spell file marks a gate or a cure beneficial with no duration, the same as a heal, so the
  sections go by effects too: anything that moves you (gate, teleport, succor, translocate) is
  **Transport**; bind affinity and a "heal" that heals nothing (cures, summoned items, resurrection)
  are **Misc**; a pet summon is **Pet summons**. Neither of the first two is in the guide's table;
  they get the −4% cast and −2% mana cuts other spells get and nothing else.
- **Ignore** on a row hides a spell you will never put motes into; "Show ignored" lists them faint
  with a Restore button. The list is kept per character on this machine.
- **Your trio** keeps only spells one of your current classes (what `/who` last said, else the
  character sheet) has at its level now, never over the level cap of 50: a spell a Necromancer gets at
  39 is not the Shadow Knight's until 49. **Every class you have cast as** shows everything in the
  window.
- A point is one cast made one percent better, with weights you can change (damage and healing 1,
  duration 1, mana ½, cast time ½, recovery and reuse ¼, a level 5). A rank's worth is casts × points
  per cast; worth per xp is the default order. Spells at rank X are listed last, with nothing to plan.
  Potions, clickies and abilities granted outside the spell book (Harm Touch, Life Burn) are left
  out: motes go into spell-book spells.

The rank a spell is at is the highest numeral the log has seen you cast it with, so a spell you
upgraded but have not cast since shows its old rank until you cast it.

The **Spell plan** tab lists the spells from 51 to 60 to rank up in place of older ones, for your trio
or any classes you pick, each with the rank where it can be cast at 55 and is no weaker than the old
one. Shaman and Shadow Knight are checked by hand (`src/core/spellPlan.ts`, best first); the other
classes pair spells that do the same job by rule from the spell file, only those eqlwiki puts in the
Classic or Kunark era (`src/core/spellPairs.ts`, cheapest first), and their targets follow the rank your
old spell is at. Warriors, monks, rogues and berserkers have disciplines, which are left out. It reads
your ranks from every cast and mote upgrade in your logs, marks a spell at its rank done, and totals
what the rest take in Major motes or Major fragments. Ranks 9 and 10 can be paid with Void-Touched
Potential, one a rank, or with motes.

## Achievements

Read from the export the game writes into its folder when you type `/outputfile achievements`
(`<name>_<server>-Achievements.txt`). The page watches the file and picks up a new one within a few
seconds. It counts achievements, required objectives and sections complete, by category and
section, with a search across every section and **Remaining only**. Optional objectives never count
toward completion, as the game scores them.

An objective the export does not show as done yet can be ticked by hand. Ticks are kept by name in
the app's data, so a new export keeps them, and a tick lands everywhere the same objective appears
(the same kill named in another achievement, say). An objective that names another achievement
follows that one, and a click jumps there. An open Slayer race achievement suggests zones to hunt
that race in, with their level ranges, from eqlwiki's NPC pages; their race fields are entered by
hand, so treat them as leads.

The star on an achievement **tracks** it: it stays on the achievements overlay with its progress,
whatever moved lately, until you click the star again (or ✕ in **Tracked** at the top of the page).
A Slayer achievement shows its count, a skill achievement each skill against its cap, a faction
achievement the standing toward 2000, and anything else its objectives still to do: for a Hunter or
Conqueror achievement the named left, each ticked off the moment your log shows it killed. What you
track is kept per character with your ticks.

Slayer counts go on as you play: the export gives each open Slayer achievement's count when it was
written, and every kill since that the log shows (yours, your pet's and your group's) is added to the
achievements that list its race. The log names the mob, never its race, so each mob is given one race
in the game's own words, the race names in the client's `dbstr_us.txt`: the race eqlwiki's page for it
gives (looked up in the background and kept), its older names brought to the client's (`Giant Bat` is
the client's Bat; `Qeynos Citizen` is Human), or, where the wiki has none, the race its name ends on
(`a fire giant warrior` is a Giant, `a giant bat` a Bat, `a dark elf guard` a Dark Elf). It counts
toward an achievement whose list names that race, and no other: a race is never a word found inside
another name. A count with kills placed only by a name shows `+~N`, and its tooltip says how many. A
mob that dies of your damage over time with no killer named (`A bixie died.`) counts too. Live's
Slayer card gives each count's pace over your last stretch of killing, its kills no more than 10
minutes apart (short breaks for a pet's health are in it), and about how long the rest takes at it;
a stretch of under 10 kills or 5 minutes gives none.

Each new export then checks the kills: between two exports, every achievement's count rose by the
kills that counted toward it. Ten giant bats killed and Giants not moved: bats are not Giants. What
the numbers force is kept (`slayer-facts.json`), shared by your characters, and outranks the wiki and
the name from then on; the app's log says each thing an export settled. An export after a stretch of
one kind of mob settles that mob. One the game says is completed shows done.

A skill objective (General › Skills: "Reach the maximum skill in Divination at level 50.") shows
the skill as the log last gave it (`You have become better at Divination! (190)`) against the cap
to reach, from the game's `skillcaps.txt`: the best of your classes at that level, as the Skills
window shows it, or the achievement's own class's when your classes are not known (type `/who`).
A Tradeskill objective ("Reach 150 skill in Baking") names its number, and shows the skill against
it the same way; its Smithing and Jewelcrafting are the log's Blacksmithing and Jewelry Making.
The log never prints a skill raised at a guildmaster, so one it has never seen go up says so, and a
value can be higher than the log last said.

An Exploration objective ("Visit Befallen") still open is ticked the moment the log shows you
entering that zone after the export was written (an instance counts as its zone), on the page and
on a tracked Traveler achievement on the overlay, until the next export records it.

## Factions

Where the character picked (the same pick as Achievements, Stats and Gear) stands with each
faction, and the faction changes its log and archives recorded. Type `/outputfile faction` (or `factions`) in game
and the game writes `Name_server-CLS-Factions.txt` (the class is in the name) into its folder: a
line per faction with its ID, name, standing (-2000 to 2000) and points to max. The page reads the
newest one for the character, shows each standing with what NPCs con you at (Ally, Warmly, Kindly,
Amiably, Indifferent, Apprehensive, Dubious, Threatening, Scowling) and the points to the next con
up, and adds on every change the log recorded after the export was written, so the standing keeps up
as you play. The standing is the raw one the achievements count; NPCs con you on it with your race's,
your deity's and the best of your three classes' modifiers added, from the game's own table
(`Resources\Faction\FactionAssociations.txt`): the race, classes and deity from the Stats page (/who
keeps the first two). The best class counts whichever it is: a Monk/Bard/Enchanter cons the bards'
Song Weavers at 0 as Amiable (Bard +50), and Neriak's Dreadguard Inner at 2000 as an Ally, where the
Monk's -300 alone would be Warmly. Without classes on the record, the class the export is named for
counts. Hover a standing for the sum. Without a race the con is the standing alone, and no deity set
counts as Agnostic, which has no modifiers. The con bands are
EQEmu's (Ally from 1100, Warmly 750, Kindly 500, Amiably 100, Indifferent 0, Apprehensive -100,
Dubious -500, Threatening -750), and cons seen in play land on them to the point: Tunare's Scouts at
0 conned -950 Scowling for an Iksar of Cazic Thule, -750 Threatening for an Agnostic Iksar, -100
Apprehensive for a Wood Elf of Cazic Thule and 100 Amiably for an Agnostic Wood Elf. A faction keeps only its last 20 changes, so after more than that since the export the
standing is marked `≈`: type the command again to refresh it. Factions the game has no name for
(`Faction723`) are hidden behind the **Unnamed** chip.

83 factions have an achievement under EverQuest › Progression, done at the maximum standing: the
raw 2000 of the export, not the standing with race, class and deity added. **Achievements to
Do** lists the open ones, with an **Achievement** column: done, or the
points still to go. The link is the client's own list (`Resources\Achievements\AchievementsClient.txt`,
where each is numbered 80000 + the faction's id, so New Sebilis Expedition still finds New
Sebilisian Expedition). The achievements export lists only the achievements still open, so one it
leaves out counts as done, even when the standing has dropped since; without that export, a standing
of 2000 is done. Rows start closed; open one for what raises the faction, from its eqlwiki page
(`{{Factionpage}}`, or `<name> (Faction)` where a zone or NPC has the name): the mobs to kill,
grouped by zone, the quests and the zones. It is fetched when a row is first opened and kept a week.

The log never prints a standing, only each change (``Your faction standing with King Ak`Anon has
been adjusted by -1.``) and, once a faction can move no further, that it `could not possibly get any
better` (or `worse`). So **Net change** is the sum of the changes the log saw, with how many there
were and when the last was: what happened before your oldest log, or with logging off, is not in it.
Without an export that is all the page has. A faction is marked **maxed** or **bottomed** when the
game says so (until a change the other way) or its standing is at 2000 or -2000. Click a row for how
its standing was reached and its last 20 changes, what moved it in your logs (each mob or NPC, how
often and by how much, yours and your other characters'), and the quickest ways to take it to 2000
as the Plan tab reckons them. The log is read with casts, melee and purchases, in the same one
pass, and read on, with the export looked at again, every ten seconds while the page is open.

**What does a mob or NPC do?** looks a name up: every mob or NPC in your logs (any of your
characters') whose name holds what you type, with what each did to every faction, and the mobs
eqlwiki's faction pages list, with the way each moves a faction (their amounts are your logs' usual
ones). Each faction is coloured by what it means to you: green helps an achievement still to do,
amber sets one back, red takes a faction further below zero.

Wherever the app asks you to type an `/outputfile` command, the copy icon beside it puts it on the
clipboard, to paste into the game's chat box.

### Plan: the achievements still to do

The **Plan** tab plans every faction achievement still open for the character picked, whoever
it is and however many it has done: the steps, each a zone and what to kill or hand in there, how
many and about how long, in the order that finishes them all soonest. What is still to do, and where
each faction stands, is the Standings tab's own view, read every ten seconds, so the plan follows
play: the counts go down as you kill and hand in, and the order is kept while only the standings
move, so nothing is reshuffled mid-grind. An achievement done, a change of locks or assumptions, or a
change of con (a race or class change, a race unlocked) plans the order afresh; so does **Plan
afresh**. The plan counts everyone as **Agnostic**, the
deity with no faction modifiers: renouncing your faith is the first step for anyone planning
factions (eqlwiki's Renouncing Your Faith: level 46 and up, the Emissary of Zebuxoruk in the Oasis of
Marr, then Cazic Thule in the Plane of Fear and Innoruuk in the Plane of Hate; then pick Agnostic in
Loadouts). A character with another deity on the Stats page, or none, is told so at the top, with
whether its achievements export has Agnostic unlocked.

**Quests that want a con.** Many quests' NPCs take a hand-in only at some con (Allakhazam lists
them): Amiable, say, where a faked con reaches only Indifferent. The plan checks each as it goes, on
the standing it will have by then, so a quest opens once earlier steps raise that faction far
enough. And it may add a step for just that: raise a faction to where a quicker quest's NPC takes it,
then do the quest. Such a step says **opens a way** and what it opens ("Miners Guild 628 to 60 →
opens Miners Pick"), and the Now card and the overlay count it down to that standing. The catalog
also finds ways to raise a faction a quest wants more of than you con, where that quest raises an
achievement, so the step can be planned when the faction is no achievement of its own.

**Race swaps.** A quest whose NPC will not take the hand-in at your race's con, where another race
you have unlocked (the achievements export's Race Unlock achievements; every race without one), or
one the plan unlocks first, would be at the con it wants, as an Agnostic, can be planned with a race
swap: swap in Loadouts, do the step, swap back. The plan uses one only where it beats the other ways,
counting the swap as 5 minutes (**Assumptions**, where swaps can be switched off). Such a step, and
the **Now** card while you are on it, says which race and why ("Swap to Dwarf in Loadouts for this
step, then back: as a Wood Elf you would con Indifferent (0) with Miners Guild 628 by then, and Jeet
wants Amiable"); it names the race the NPC likes best, or the one you are swapped to already for the
step before ("Still a Dwarf"). The summary says what the swaps save against the same plan without
them.

A swap can be of a class, too: a con takes the best of your three classes' modifiers, so where a
class the NPC likes would open the quest, the plan may put it in your classes in place of one the NPC
likes no better ("Put Bard in your classes in Loadouts for this step": Sylia Windlehands wants
Amiable with Song Weavers, which a Wood Elf Monk, Shadow Knight and Shaman con Indifferent, and a Bard
adds 50). And it may swap both at once, a race you have unlocked with a class, where only the pair
opens the quest ("Swap to Dwarf and put Rogue in your classes in Loadouts for this step": Jeet wants
Amiable with Miners Guild 628, and a Dwarf and a Rogue add 50 each).

**Race unlocks.** Each race unlock (Loadouts' "Race Unlock - Barbarian" and the rest) wants three of
the race's factions maxed, as the game's own achievement files list them; the achievements export
says which you have done, faction by faction, and a faction done for one stays done if it falls back.
Half Elf's comes with Human's or Wood Elf's; Kerran's is a task, so it is not planned. The plan counts
the race unlocks still to do as achievements too, lists them with the step that does each, and from
that step on may swap to the race. Switch on **Race unlocks first** (at the top of the tab) to do them
before the rest: each unlock done sooner counts as time saved, so the plan still does what is quick
to do on the way. Raltur's notes for Dismal Rage between Sir Lucan's for Human's Freeport unlock, for
one: the milk and \*Duggin Scumber are the same, and only where the note goes differs. Without that
character's factions export every
standing counts from 0, and without its achievements export an achievement counts as done only
while it is at 2000; the tab says so.
An achievement is done the moment the raw standing reaches 2000 and stays done whatever happens to
the standing after, so the order is what matters: work that lowers an achievement still to do comes
after that achievement is done, where it costs nothing. When two orders take as long, the one that
finishes achievements sooner wins, so stopping part way leaves the most done.

Three goals, switched at the top of the tab: the **Achievements plan**'s two, and the **Cities
plan**. **Fastest** takes every achievement in the least time. **Most factions positive** takes every
achievement too, and also counts every faction that ends at 0 or above (of those whose standing the
factions export gives), each worth the hours set in **Assumptions** (3 by default): it may take a
slower way that keeps a faction up, and add **restore** steps at the end that bring factions back
from below zero, including ones below zero now, when that is worth the time. Either way a faction is
judged by where it ends: points an early step takes and a later step gives back cost nothing. The tab
shows how many factions are below zero now and at the end of the plan, and the points left off
factions that were at 2000.

**Welcome in every city** (the Cities plan) leaves the achievements alone: it gets every starting
city's guards to con you Indifferent or better, so you can walk into any of them, in the least time.
A guard cons on its faction's standing with your race's and best class's modifiers added (as an
Agnostic), so each city wants its own standing of you: a Troll from nothing has a long way to go in
Qeynos and none in Grobb. The guards' factions are Guards of Qeynos, The Freeport Militia, Dreadguard
Outer (Neriak's Foreign Quarter) and Dreadguard Inner (its Commons and Third Gate), Da Bashers
(Grobb), Oggok Guards, Storm Guard (Kaladim), Gem Choppers (Ak'Anon), Emerald Warriors (Kelethin
and Felwithe), High Guard of Erudin, Heretics (Paineel), Wolves of the North (Halas), Guardians of
the Vale (Rivervale), Protectors of Gukta, Kerra Isle and the New Sebilisian Expedition: the faction
that drops most when that city's guards die, on eqlwiki's and Allakhazam's kill lists. The plan
keeps them there to the end, so a step that takes one city's guards below is made up after, or
another way is taken. A city no standing will do for as your race is **out of reach**: swap race in
Loadouts for it. The **Cities** table shows how each city's guards con you now and the step that wins
them over; open one for every way to raise its guards' faction. With **Race unlocks first**, the
race unlocks come first, then the cities; without it, the Cities plan does only the cities. Without a
race on record, the guards' factions are aimed at 0 before any modifiers, and the tab says so.

What raises a faction comes from two places. Your log first: every faction change is put down to
the kill or hand-in around it (the faction lines of a kill come just before `You have slain …!`,
those of a hand-in just after `You offered N item to NPC.` and what the NPC says; Legends takes a
whole stack at once, one completion per item), so each kill camp and hand-in has the amounts Legends
really gives and the pace you got through them. A hand-in seen fewer than three times is taken to
be a quest's one-time reward, done. Then eqlwiki, read a week at a time: every faction page's mobs
and quests, each quest page's hand-ins and faction lines (where a page says only `got better`, your
log's usual amount stands in), and each hand-in item's page (a merchant, a drop, a recipe). Mobs are
grouped into camps: the common mobs of a zone that move the same factions, a kill doing the mean of
theirs; a named mob is a camp of its own, with its own amounts. A camp of common mobs goes at
your kill pace (from the log where you have killed there, else the median of your runs), a named
mob at one per respawn, so a camp of one or two named mobs loses to a quest. Camps and quests in
zones the game does not have (live EverQuest's Kunark, the revamps) are left out: the game's zones
are the ones its Exploration achievements visit, Legends' own, and every zone your logs have killed
in; "Mobs left out" under the plan lists what went. A quest step counts as
repeatable when it wants one kind of item that can be had and that nobody in the walkthrough hands
you; chain steps, rewards of 50 points or more and hand-ins the walkthrough does not make plain are
listed, not planned. Hand-ins take the stack at once, so what counts is getting the items: coin and
bought items are quick, gathered ones take the time set, and what you hold (bags, bank, shared bank
and depot, at your last `/outputfile inventory`) goes first. What a kill or hand-in does to a
faction is the game's, whoever does it, so your other characters' logs count too: an alt's plan
starts from what your main has measured (their kill pace stays their own).

The plan is found by building it greedily (at each point, whatever does the most for the
achievements still open per hour, points it takes off another open one counted as work to do again),
several times with a little noise, then moving steps (a quest together with the step that opens it)
and trying other ways for each achievement, and keeping whatever saves time. The same choices always
give the same plan. Open an achievement for
every way to raise it, quickest first: **Lock in** one and the plan finishes that achievement with it
and is built around it (a lock also tells the planner a one-time quest repeats); **Rule out** one
and the plan leaves it alone; or type your own kills or hand-ins an hour. **Assumptions** holds the
rest: getting to a new zone, kills an hour, a named mob's respawn, a hand-in, gathering one item, and
what a faction kept at 0 or above is worth to Most factions positive. Locks are kept per character.

Steps and ways carry what could make them slower or rougher than planned: **city NPCs** (a camp of
a city's guards, merchants or guildmasters, where the guards may join in), **amounts guessed** (the
wiki's word only), **item source unknown**, **named only** (one kill per respawn). **No city NPC
kills** leaves every city camp out of the plan, unless locked in.

The plan shown is the one followed while you play that character: **Now** at the top of the tab
(and the achievements overlay) says which step you are on (the one your kills and hand-ins go the
way of, or the first left in your zone), what it still wants and about how long, with the next. It
moves on by itself as achievements are done, and follows the order the tab showed last, open or not.

## Slayer

The **Slayer** page (under Goals in the sidebar) plans the Slayer achievements still open: where to kill for them quickest, step by
step. Counts are the achievements export (`/outputfile achievements`) plus the kills the log has shown
since, as on the Achievements page.

A camp is a zone and what dies there an hour toward each achievement. Its pace comes from your own
logs first: every kill over your log, its archives and your other characters' logs, put to the zone
it was in, and the time spent killing there (kills within ten minutes of the one before). A kill
counts toward every open achievement that lists its race, so a zone of giants feeds Might They Be
Giants? and A Giant Problem at once. Where you have not hunted a race, what play has settled stands
in (`src/shared/game/slayerCamps.ts`, dated: the EQL Discord's Slayer talk, and what you have told
the app), then TAKP's classic spawn tables (`src/shared/game/takpSpawns.json`, read from
[TAKP's AllaClone](https://www.takproject.net/allaclone/) by `scripts/takp-spawns.mjs`): every zone
Legends has, its spawn spots, the mobs each rolls and how often, and their timers. A camp from the
tables is a place to stand with a pet: the spot whose reach (150 units, on one floor) takes in the
most of what an achievement wants, its pace what pops there, killing each mob as it pops, at no more
than your usual kills an hour (the middle of the zones you have hunted an hour or more); each step
says which holds it back. A zone with good places for different achievements is a camp for each, the
second on named by its /waypoint. These camps leave out mobs more than five levels over your
character, which a pet left alone loses to. Where your log measured a zone for an achievement, the
log's pace stands, unless a place to stand there gives clearly more (your log's pace under 70% of
it): then both are offered. **Pet kills only** plans for a pet farming alone: each camp keeps only the
mobs that con green or lower to you (the classic server's con table, `greenConMax` in
`src/shared/game/levels.ts`: level 32 and under at 50, which your own /con lines bear out), raid
lockouts drop out, and a camp is paced by what is left. A mob's level is the spawn tables', else the
highest your /con lines have shown (the log is read for them, "(Lvl: 56)"); one neither knows stays in. Legends' respawns are not classic's: a zone's spawns come back on one timer of its own,
quicker than classic in every zone timed so far (Blackburrow's gnoll brewer, eighteen minutes classic,
and its Splitpaw sharpshooter both 3:40; Ak'Anon's clockworks 4:50 against twenty minutes). So a zone
runs on the respawn your Respawns page has timed there, from a spawn the tables give one spot, and a
zone you have timed nothing in keeps classic's timers. A mob timed on its own is one spot on its own
timer (the lesser blade fiend is a 3% roll in TAKP, a spawn of its own in Legends). The tables leave
out named NPCs (one of each, and their timers Legends' own), raid zones' timers of over an hour, and
cities. Zones TAKP lacks fall back on eqlwiki's count of the race's NPCs in a zone, marked a guess.
Beside each mob a step says what its spawns allow ("12 spots · 6:24"), and "spawn-bound" where your
own pace there is up against it. **Assumptions** folds the plan's inputs, their values in its summary
line: the minutes between camps where your log knows no way, the kills an hour where nothing gives a
number, your usual pace, **Avoid my faction plan's factions**, and the zone respawns your Respawns page
has timed, each beside classic's.

**Travel** between steps is the way your log has seen you go: from a camp's last kill to the next
zone, then across each zone between as long as crossing it took you (gates and ports are trips like
any other; a death's way home is not). Where your log knows no way, your minutes between camps stand
in. **Map** under a step draws the zone from the game's own map files (`maps\`) with a dot at every
spot its mobs pop at, and **Mark on the game's map** puts those dots (and the Hunter named left,
gold) on the in-game map, in a map set of its own: the game's maps copied into
`maps\LegendsTracker`, then each marked zone's label layer written as the game's plus the marks.
Pick LegendsTracker in the map window to see them, the default set to go back. The game's own files
are only read; **Clear marks** puts the copies back as the game has them.

The plan works through Banestrike's tiers in turn: Progressive's achievements first (Banestrike rank
2), then Highly Decorated's (rank 3), A Force of Nature's (rank 4) and what Megadeath names besides,
each tier done before the next is begun. Within a tier it takes the achievement that can be finished
soonest, travel counted, then the next; every kill still counts toward whatever else its race feeds,
a later tier's too. Staying on at one camp is one step. Raid lockouts
(Phinigel Autropos, the only kedge; Lady Vox and Lord Nagafen for the true dragons) give a kill a
difficulty a day, so they are listed beside the plan with the days they take, the lockouts that feed
one achievement together, and how many of today's kills are done ("2 of 5 today", since midnight).
Each step says what it is there for: each achievement of its tier it moves, its count so far with a
thin bar, how many the step adds and the mobs to kill for it ("Cubic 93 / 100 +7 done · gelatinous
cube ×7"), and ×N, the kills you make there, each once however many achievements it counts toward
(what the same kills do for a later tier is in a tooltip). It says where the pace came from, and
what an hour there did to your factions (from the faction lines after kills there; players say a
kill your pet lands while you feign death costs none). A faction the faction plan you follow
(Factions › Plan) is raising is marked red there, and **Avoid my faction plan's factions** rules such
camps out, listed under Ruled out with the reason. **Rule out** leaves a camp out. The steps in the
zone you are in are marked, with "You are here: step N" at the top to jump to them; the Achievements
page shows each open Slayer achievement's step the same way, a click opening the plan at it, and
eqlwiki's census of a race's zones only where the plan has no step. With "Say when a step is done"
on (Settings › Overlays), an achievement finished flashes on the alerts overlay and the step to go on
to is said, as the faction plan's steps are.
**Achievements in the plan** turns achievements off, or the optional ones on: those the Slayer metas
hold only as optional are out of era, and Banestrike does not need them. Kills no race was found for
are listed at the foot. Your choices are kept per character.

## Hunter

The **Hunter** page (under Goals in the sidebar) lists each Hunter achievement not done ("Hunter of Befallen"), and each Conqueror
achievement under Raids ("Conqueror of The Plane of Fear"), with the named it still
wants: the achievements export, less the named your log has shown you killing since. Beside each
named, what TAKP's spawn tables say of it: its spots, how often it is up against its placeholders,
its timer (the zone's respawn as your log timed it, as on the Slayer page), and the wait, how long
its spots are cleared on average before it pops (its timer over how often it is up; one always up
waits nothing: "up now, then every 10:00", the next kill a timer away). Then what your Respawns
records say of it: "died 6 min ago; back in ~2 min as you timed it" while it is down, "down 11 min,
due" past its time, "died 40 min ago, seen since" once the log saw it again, or that the log has not
seen it die. A zone's named pop side by side, so a zone takes as long as its longest wait, and the
quickest zones come first; those with a named the tables lack come after. **Map** shows where the named left spawn, and **Mark
on the game's map** puts them on the in-game map with the Slayer plan's marks (each page's are kept
apart). Legends has changed some spawns, so the odds are a lead. Some Hunter achievements do not
work in Legends (Hunter of Crushbone): **Doesn't work** leaves one out of the page, the Slayer plan's
steps and the overlay, for every character, until **Works again** under Not working. The achievements
overlay shows the Hunter named left in the zone you are in, each with what the Respawns records say
of it, under a switch of its own (Overlays).

## Plane of Sky

An optional module: off until you turn it on under Settings › Modules, when **Plane of Sky** joins
Goals in the sidebar. It reads every class's Test quests from the eqlwiki's Plane of Sky page
(`scripts/sky-quests.mjs` builds `src/shared/game/skyQuests.json` from it), and has seven tabs:

- **Tests**: each Test with its class, reward, giver and what to say, the mobs to kill, and a chip
  for each thing it takes (its Wind Rune, from any Plane of Sky mob, and the island items) with how
  many you hold of how many it needs. A row says whether it was handed in (and how often), how many
  of its items are missing, and which of them other Tests take too (🔗); ☆ stars it. Opened, it shows
  each item's count from your log and from the inventory export, what eqlwiki says each item and the
  reward is, the hand-ins (with **+1 hand-in** and **−1** to put the count right) and **Ignore this
  Test**, which takes it out of every list. Filters: class (your classes first), island, mob, words,
  and boxes to hide the Tests you hold everything for, hide or show only those handed in, show only
  the starred, and **Show ignored**, which draws the ignored Tests faint among the rest, each with
  **Show it again**. Sorted nearest to done (the Tests you can hand in now first), most recently
  looted, by class or by island.
- **Ready**: the Tests you hold everything for, with a box for those never handed in.
- **Wish list**: **☆ Want it** on a Test puts its reward here, and + wants it more than once (two
  Wu's Fists of Mastery to merge is the Monk Test of Fists twice). It counts the hand-ins your log
  sees from when you added the wish (and any you add by hand), and **What they still take** adds up
  every wish's items: how many you hold, how many they need, and where each drops.
- **Targets**: where to hunt, mob by mob and island by island, for what the Tests shown (or every
  Test never handed in, or the wish list) are missing.
- **Items**: every item the Tests take, with your log's count and the export's: type what you hold
  where the log's is wrong, and the log goes on counting from your number.
- **Cleanup**: what you hold that every Test taking it has been handed in for and no wish wants. A
  Test can be done again and two rewards merge into a +1, so a row you hold a whole set for says Keep.
- **Classes**: each class's Tests handed in, and whether it is unlocked as a Primary Class.

What you hold is counted from your log, from your inventory export (`/outputfile inventory`: bags,
bank, depot, worn and Storage, but not the currency tab or the Dragon Hoard, where the Wind Runes
are), or the higher of the two for each item (the default). The log counts every copy you looted
(kept, or stored in the depot, the currency tab or the Dragon Hoard), less what a completed trade
took and what you merged away (two become one); one sold as it dropped was never held. A Test is
handed in when a trade with its giver completes with its items in it, when you add a hand-in, when
its reward is in your inventory export, or when the achievements export (`/outputfile
achievements`) says you obtained its reward. That export's Primary Class Unlocks say which classes
are unlocked; an export made with completed achievements hidden leaves out the classes that are,
and a class unlocked by confirming it or by a token marks every reward obtained, so its rewards say
nothing of its Tests.

## Epics

An optional module: off until you turn it on under Settings › Modules, when **Epics** joins Goals in
the sidebar. It reads what to keep for each class's epic quest, pre-Kunark, from the eqlwiki's
["Epic Items To Keep" checklist by Manlaan](https://eqlwiki.com/User:Manlaan/Epic_Items_To_Keep)
(`scripts/epic-items.mjs` builds `src/shared/game/epicItems.json` from it; [SEQO](https://github.com/RealMaeel/seqo)
reads the same page, and gave the finished epics' names and the Shadow Knight's two hand-in recipes
the page leaves out), and has three tabs:

- **Checklist**: each class picked (yours first, or every class, or one), its epic, how many of its
  pieces are done, and its steps as a tree. A piece says how and where it comes ("Kill Lady Vox
  (raid) · Permafrost"), how many you hold of how many are wanted, and ⚠ where the wiki has not
  verified it. A step with steps under it is a quest or a craft: its reward in hand covers what makes
  it (the Darkforge Breastplate covers its Decayed pieces and bars), a chain works (the Corrupted
  Ghoulbane covers the Decrepit Sheath and what makes that), and the finished epic in hand covers the
  whole class. An item two classes shown take, or two steps take, is wanted by both: one Shining
  Metallic Robes reads 1/2 shared for an Enchanter and a Rogue. The box on every row **ticks a step
  off** yourself, for what no file can see: a piece handed in, a reward quested on another PC. Words
  find a step by its item, mob, zone or quest, and **Hide what is done** leaves what is left to gather.
- **Targets**: where to hunt, zone by zone, for the pieces the classes shown are still missing, with
  every class that wants each; what the wiki gives no zone for (bought, crafted, from mobs of many
  zones) is under Anywhere.
- **Items**: every item the steps take, with your log's count and the export's: type what you hold
  where the log's is wrong, and the log goes on counting from your number.

What you hold is counted as [Plane of Sky](#plane-of-sky) counts it: from your log (every copy you
looted, kept or stored, less what a completed trade took and what you merged away), from your inventory
export (`/outputfile inventory`: bags, bank, depot, worn and Storage), or the higher of the two for
each item (the default).

While the module is on, a piece you loot that a class on your record still wants, or a named that
drops one dying, is said on the Live page's feed and the alert overlay, with the class and what the
piece is for ("Ghoulbane dropped: Shadow Knight epic, for the Corrupted Ghoulbane"); a piece you
already hold enough of, or whose reward or finished epic you hold, says nothing.

## Reincarnation

An optional module: off until you turn it on under Settings › Modules, when **Reincarnation** joins
Goals in the sidebar. Reincarnating (the 2026-11-10 patch) takes a Token of Reincarnation and a
three-class loadout at level 50; it sets the race and the three classes back to level 1 and gives a
rank in each one's Reincarnation AA. Every class and every playable race has one, three ranks each;
a class's third rank adds an activated ability, and Completionist goes up a rank each time every
class AA reaches the next one. Two tabs:

- **Progress**: a bar of three parts for each class and race: done, planned, not yet. A rank is read
  from your log as the game gives it (the same AA lines Stats › AAs reads); click a bar's parts to set
  one by hand, and a rank your log sees later wins over yours. Each class shows whether it has
  Evasive or Defensive stance (eqlwiki's Stances & Invocations) and whether its mana comes from WIS
  or INT; each line says what its AA does at rank 1, in the game's words shortened.
- **Planner**: build a trio and a race from what is left to place, each class and race three times
  less its ranks and the plans already made; one comes off the list once all three of its ranks are
  planned or done. The trio says which of its classes have the two stances and which stat each
  caster's mana comes from, and warns when it mixes WIS and INT. The plan keeps its order (▲▼);
  **Copy** plans a trio again just under it (each trio can be done three times), keeping the race
  while it has a rank left to plan. A trio comes off the plan when your log shows it reincarnated, or
  when you press **Reincarnated**.

The page also counts the Tokens of Reincarnation in your inventory export, and says whether the
loadout on your record is at level 50 in all three classes.

## Collections

An optional module, on until you turn it off under Settings › Modules: **Collections** in Goals in
the sidebar. The game's Collections (the 2026-12-01 patch) are books of chapters of pages,
each page a set of items you right-click to add; each chapter done is an achievement. The page reads
the books from the game's own files (`Resources\CollectionBooks.txt` and the four beside it) and shows
every piece as one of three:

- **Collected**: your log said so ("You have completed the collection page …", its chapter or its
  book, or "You have already finished collecting …"), or the chapter's achievement is done in your
  achievements export, or you ticked it. No file the game writes lists the pieces you have added, so
  a piece added before your log began needs a tick, or its page, chapter or achievement done. Your
  tick wins either way; **Undo tick** goes back to what the files say. A page title two chapters
  share (Monk, in The Plane of Sky and in Class Epic Weapons) is placed when the log can tell which;
  otherwise the page asks you to tick the right one.
- **In hand**, ready to add: in your bags, bank, depot, worn or Storage by your inventory export, or
  looted since it. A copy fills one slot: the Beastlord's page takes two Claws of the Savage Spirit.
- **Still to find.**

Show all, **Ready to add** or **Still to find**, and search by piece, page or chapter. While the
module is on, looting a piece a page still wants is said on the Live feed and the alert overlay
("Collections: Apothic Crown goes on The Planes of Hate and Fear › Apothic Armor."). Gear › What
can go keeps every collection piece, module on or off.

## Stats

Your character's record: up to three classes, the level of each, race (one of the sixteen playable
races: the AC sums tell Iksar apart, and faction cons add the race's modifiers) and deity (Agnostic
or one of the sixteen gods, as Loadouts names them; faction cons add its modifiers). A /who of
yourself while the tracker runs keeps the classes and race up to date, changes included. /who shows
one level, the lowest of the three: a class already on the record keeps its level unless it is below
that, a new class comes in at it, and at the level cap every class is at the cap. Classes that stay
keep your order (the first is your main class); /who lists them in class-number order, which says
nothing about that. /who does not show your deity, so set it here. Every page uses the record: spell
durations, AC and melee, gear and the upgrade finder, spell upgrades, buffs and faction cons. It is
kept per character in `settings.json`. Four tabs:

- **Stats window** reads the game's Inventory window, on its Stats tab, off the screen with Windows OCR
  (**Read from screen**; this window steps aside for a moment while it looks), and shows each figure
  with the calculators' prediction beside it.
- **AC** works out mitigation, the soft cap and avoidance the way the server does: worn AC from the
  inventory export, the soft cap and the multiplier past it from the game's
  `Resources\ACMitigation.txt`, the rest typed in. It follows "What is your 'Real AC'?" by Dzarn, an
  EverQuest developer; avoidance follows EQEmu's GetTotalDefense.
- **Combat** works out attack, chance to hit, crit and swings a round with EQEmu's formulas, and
  skill caps from `Resources\skillcaps.txt`, the best of your classes for each skill. The attack,
  hit and swing sums are confirmed against the stats window and parses; the crit model is not.
- **AAs** lists every ability the character's log and its archives saw bought ("You have gained the
  ability …", "You have improved … 3 at a cost of 6 ability points"): the rank it last reached, the
  points it cost and when. Open one for each rank, and any refund where it gave the points back.
  Abilities whose every rank cost nothing (a class's own come that way) are behind **Granted**. Above
  it: the points left to spend (the last "You now have N ability points" less what was bought since),
  the points spent, and a warning while the game says the pool of points is full. Nothing from before
  the oldest log, or with logging off, is known, so a rank can be higher and points spent more than
  shown; abilities the `/alternateadv list` holds that the log never saw bought are listed as _list
  only_.

The AA figures the sums use come from the newest `/alternateadv list` in the picked character's own
log: type it in game after buying, and the page reads it on a character's first visit and whenever
the log holds a newer list than the one kept (**Read the log again** on the AAs tab reads it now).
The ones that change a sum fill it in. Anything filled in from a file, a game table or the AAs can be
typed over. The page's inputs are kept per character in `characters\<name>_<server>.json`.

## Gear

What your character is wearing, from the game's inventory export: type `/outputfile inventory` in
game after a change and the page follows `<name>_<server>-Inventory.txt` in the game folder. The
export says where every item is and nothing about what it does, so each item's stats come from its
eqlwiki page (its in-game stats block), scaled for its +N merge level the way the wiki's own item
level slider scales them. Pages are kept a week; **Refresh item stats** fetches the worn ones again.

- **Character sheet**: every worn slot with its item, the worn totals, AC typed in for an item the
  wiki gets wrong, whether the secondary counts as a shield, and **Where everything is**: every item
  worn, in bags, in the bank or in Storage, with a search.
- **Upgrade finder**: for each slot, the items your classes, race and level can wear there, scored
  with stat weights (a preset per role, or your own) against what you wear. **Compare** takes
  candidates as they drop or merged to your level. **Judge** takes them **In the round** (everything
  you own rearranged around the candidate, so an item it pushes out may go to an Any slot and keep
  its focus) or **This slot only**. The era buttons hide what is out of era on Legends (Velious,
  Luclin and the revamps); **Live eras only** sets them back to that. Kunark has been live since
  8 December 2026 and has a button of its own; Chardok and the epics count with it, and so does what
  drops in Veksar, though the zone came with the Legacy of Ykesha.
- **Effects**, one kind at a time. **Focus items**: each focus effect on gear, worth what it does to the spells your log shows you
  casting, spell by spell; only the best of a kind works on a spell, as in game. What a focus does
  comes from `spells_us.txt`, which items carry it from eqlwiki. Where an item's page names no focus
  (most gear of eras Legends has not opened: the wiki's pages for it are pre-Legends copies), the
  focus is the one [TAKP's AllaClone](https://allaclone.takproject.net/) lists for it
  (`src/shared/game/takpFoci.json`, read by `scripts/takp-foci.mjs`), shown as **TAKP, unconfirmed**:
  on the gear in play both sources know, TAKP's focus is the wiki's every time, but Legends is not
  bound to keep it.
  **Worn effects** and **Procs**: worth damage a minute against your own melee in the log; the stats
  a worn effect gives are priced by your weights.
- **Gear optimiser**: the best way to wear what you own (worn, carried, banked, in Storage ›
  Equipment or on your pet), each piece tried in every slot it fits, both Any slots included, and
  the exaltations in Storage tried in pieces of their own kind. It moves one piece at a time into
  the slot where it adds most until no move adds anything. **All gear** adds the best pieces you
  could get.
- **Pet**: the best of what you own for your pet to wear, against what it wears now (the log's
  `/pet inventory check` list), with the pet's classes from its summon page on eqlwiki.

The finder, the focus items and the optimiser need the wiki's item catalog: **Download the item
catalog** reads every piece of equipment on eqlwiki (a few minutes the first time), and later refreshes, at most
weekly, read only the pages edited since. Best merge is on the Motes page.

## Log files

Settings › Game and logs, under the game folder. **Follow** on a character log's row picks the log the app watches: the timers, the meter, the overlays
and the character pages are for that character. A switch under the list starts watching it as the
app opens.

A character log past the size limit (off by default; one switch on this tab) is archived:
moved aside, zipped as `eqlog_<char>_<first date>_to_<last date>.zip`, read back and checked by CRC
and length, and only then deleted. **Archive now** does the same on demand.

Moving a log the game is writing to is only safe if the game reopens it by name. The archiver doesn't
assume either way; it watches what happens:

- the rename fails → the file is locked → nothing moved; archive after the game exits
- the game creates a fresh log at the old path → handoff confirmed → zip the moved file
- the moved file keeps growing → the game writes through its old handle → put it straight back,
  archive after the game exits
- the game exits → zip the moved file

No path loses a line. An archive interrupted by the app closing is finished on the next start.

## Data sources

Settings › Data and support. Every place the app's information comes from reports how its last read went, so
nothing fails quietly. The tab groups them: your logs (the chat log, log history, mote history), the game's files
(spell data, game tables, icons, the character exports), eqlwiki.com (item lookups, the item
catalog, recipes, pet pages) and eqlegendstools.com (gear eqlwiki has no page for yet), other players' logs (SEQO's community file), the screen (OCR reads) and the app itself (Windows voices, the Kokoro voices' download, updates).
Each row says what the source is for, its state (OK, due a refresh, failed, not there, reading, not
read yet), what was read, the last error and when it last read well, with **Refresh** where reading
it again makes sense. If a page is empty or out of date, the answer is usually here. Below the
sources on the same tab are **Share my setup** and **If something is wrong** (see [Settings](#settings)).

## Settings

Seven tabs, each a subject: **General** (the app itself, below), **Modules** (which optional parts of
the app are at work, below), **Game and logs** (the game folder and [Log files](#log-files)),
[Overlays](#overlays), [Audio](#audio), **Game UI** (the skins the app builds, and what runs when the
game starts) and **Data and support** ([Data sources](#data-sources), sharing your setup, and what a
bug report needs). What one page alone uses is set on that page: the damage meter's fights and
sessions under the meter, and what Spell Timers tracks and says by default on Spell Timers.

### Modules

The parts of the app you can do without, each with a switch, listed under the sidebar group it belongs
to: **Damage Meter**, **Loot**, **Respawns**, [Dungeon crawls](#crawls), [World Map](#world-map), **Loot phone alert** and
**Community data** (Play); **Tradeskills** (Character); **Factions**, **Slayer**, **Hunter**, [Plane of
Sky](#plane-of-sky), [Epics](#epics), **Spell Quests**, [Reincarnation](#reincarnation) and
[Collections](#collections) (Goals); **Health and mana cues** (Cues). Live, Stats, Gear, Motes,
Achievements, Spell Timers, Buffs and Triggers are the app itself and are always on.

The Damage Meter, Loot and Respawns share one reading of the fights, which goes on whatever their
switches say: Live's session card, Motes › Next and Gear's worn-effect values go by the fights. With
the Damage Meter off, its page and overlays, Best DPS and the fight and death lines on the Live feed
stop. With Loot off, no loot list is kept and Live's session card shows no coin; an item looted
straight into a merge still reaches the merge planner, and Loot phone alert waits for it. With
Respawns off, it learns no respawn times from your kills and the respawn timers made on its page do
not start (those running end); the times learned so far stay for Slayer and Hunter, and the Respawns
overlay stays while Hunter is on, since Hunter's timers draw there. An overlay whose module is off says
so on Settings › Overlays. Everything the app did before it had switches is on until you turn it off; Plane of
Sky, Epics, Spell Quests and Reincarnation are off until you turn them on.

A module that is off does no work, and is not merely hidden: its page leaves the sidebar (or its tab
leaves the page it is on: Loot › Phone alert, Triggers › Health and mana), it is given no log lines and no laps of the clock, it counts nothing over your logs, it has no
part of the achievements overlay, the screen is not read for it, and the app refuses calls to it.
What it saved is kept, and is there when you switch it on again; one that counts over your logs (Plane
of Sky, Epics, Collections, the crawl runs) reads what it missed then. Each card says where the module stands:
**On**; **Off**; **Waiting for** another module it is built on (Hunter is built on Slayer's spawns and
map: switched on, it still waits while Slayer is off, and comes back with it); or **On, idle**, when
it is on with nothing set up inside it yet. The ⓘ beside the name says exactly what stops. A module's
own inner switches (the loot alert's Send, the AA bar read, the plan-step cues, the named-down
notices, the group health cue) are on its card too, the same settings as on its page. **Back to the
defaults** puts every switch back. A few things stay on whatever the switches say, because pages that
are always there read them: faction changes and kills are still counted (Achievements, the
achievements tracked on its overlay, Respawns › Kill counts) with Factions and Slayer off, and
Tradeskills, which does no background work, is only hidden. Hunter's respawn timers end when it goes
off; a crawl run in hand is kept, without the rares killed meanwhile. With pages switched off, **More pages** at the foot of the sidebar's list says how many and
opens this tab; a link to a page that is off leads here too.

### General

**Appearance** is System, Light or Dark (System follows Windows); the overlays keep the dark set
over the game either way. Every colour is a token in `styles.css`, with the light set beside the
dark one.

- **Version and updates**: the version, **Check for updates** (or **Restart and update**) and
  **Restart into updates by itself** (see [Updates](#updates)).
- **This window**: Appearance, and **UI size**, which scales this window from 90% to 200% (`Ctrl` `+`,
  `Ctrl` `-` and `Ctrl` `0` as in a browser); overlays have their own text sizes, on the Overlays tab.
- **Beside the game**: **Yield CPU to EverQuest** (the app runs below normal priority, so the game wins
  every tie; sound stays normal) and **Hotkeys**, which work with the game in front: `Ctrl+Shift+F9`
  mutes or unmutes, `Ctrl+Shift+F10` starts a new damage meter session, and `Ctrl+Shift+F11` arranges
  or locks the overlays. A key another program already holds is flagged.

The game folder is at the head of **Game and logs**, over the character logs. **Game UI** has a
**Rebuild** button for each UI skin in the game folder that asks for one (a `legends-tracker.json` in
the skin's folder names the command: a program by its full path, and its arguments; it runs for the
character the character pages show, and the first time a skin's button would run a program the whole
command is shown and nothing runs until you agree: a skin from anywhere could name any program).
**Data and support** ends with **If something is wrong**: **Open log folder**, **Copy diagnostics**
(the version, your PC, the settings that matter, each process's memory and CPU (see
[Measuring](#measuring)) and the end of the app's log, ready to paste into a bug report, with no keys
and no Windows user name) and **Save bug report**.

Closing the window leaves the app running in the tray, and a notification says so the first time.
The tray menu has **Open**, **Arrange overlays** (or **Lock overlays**), **Mute**, the update when
one is ready, and **Quit**.

## Your data

Everything the app keeps is in two folders. Setting `EQL_USER_DATA` moves both (see Running from
source).

**A second player on one PC.** Start the app with `--profile <name>` (a shortcut's Target:
`"…\Legends Tracker.exe" --profile Second`) and it keeps its own settings, timers, triggers and log in
`%APPDATA%\Legends Tracker\profiles\<name>`, and runs beside the first player's copy. The cache folder
is shared. The character a copy follows is in the title bar, which switches between the game folder's logs.

The settings folder, `%APPDATA%\Legends Tracker` (or the `EQL_USER_DATA` folder):

| File | What it holds |
|---|---|
| `settings.json` | Everything set on the pages: game folder, character log, other PCs' Logs folders, tracking, audio, overlays, damage meter and archive settings, the faction plan's Assumptions, the Live page's setup checklist, and per character the classes, levels, race and duration focus sources and the faction plan's locks, rule-outs and paces |
| `settings.bak.json`, `triggers.bak.json` | The two files you make by hand, as each run found them, copied before the run first saves over them |
| `skin-commands.json` | The UI skin rebuild commands you have agreed to run (Settings › Game UI) |
| `loadout-names.json` | Your names for the rows of the Loadouts tab (Settings › UI), one set for every character, and the skin they were last written to |
| `triggers.json` | Your triggers, respawn timers included; the first run copies them from `defaults/triggers.json` |
| `spell-rules.json` | Per-spell settings from the Spell Timers page: tracking, cues, speech, colour, overlay, a fixed duration |
| `casts.json` | Each ranked spell you have cast, when last and how often, for the Spell Timers page's list |
| `motes.json` | Mote history: instance runs, motes per day, runs whose kind you set by hand, and the time of the last line read |
| `mote-stock.json` | Motes on hand, the item in the Merge planner, and whether looted motes are added |
| `respawns.json` | Each mob's kills and death-to-sighting gaps, by zone, and the spawn points you made with the mobs they pop |
| `buffs.json` | Who is who from `/who`, the buffs each character wants, and the buffs on each character now |
| `schema.json` | The schema version of each file here (the settings folder's), the features' own files too; a file from an older build is backed up as `<file>.pre-<N>.json` before it is brought forward, and one a newer build wrote is read but not written |
| `window.json` | Where the main window was, whether it was maximised, and whether the tray notice was shown |
| `best-dps-past.json` | Per character, when its logs were last read for past fights (Best DPS), and the fights you removed with ✕ |
| `best-dps.json` | Per character and class trio, your best fights of 20 seconds or longer whose trio the log proved, for Damage Meter › Best DPS |
| `pets.json` | Per character, the newest pet gear list (`/pet inventory check`) and summoning cast the log showed, and how far back it was read |
| `tradeskills.json` | Starred recipes, the combines planned of each, and prices typed in |
| `slayer-plan.json` | Per character, what you chose on the Slayer page: achievements left out or taken in, camps and mobs ruled out, minutes between camps and the pace assumed where nothing gives one |
| `hunter-broken.json` | The Hunter achievements you said do not work in Legends, left out of the plans and the overlay, and whether a wanted named that dies starts its respawn timer by itself (Time each kill) |
| `slayer-races.json` | The races you said mobs are (Count as… on the Slayer page), for every character, over what eqlwiki says |
| `sky.json` | Per character, the Plane of Sky wish list (each reward wanted, how many times, since when, and hand-ins you added), the Tests starred and ignored, hand-ins you added or took away, and what you said you hold where the log's count was wrong |
| `epics.json` | Per character, the epic steps you ticked off by hand, and what you said you hold of an epic piece where the log's count was wrong |
| `reincarnation.json` | Per character, the Reincarnation AA ranks you set by hand, your plan of trios and races, and the reincarnations you said you made |
| `camps.json` | The camps you marked on the World Map: each one's zone, name, /loc and mobs, the way there where one was worked out, and whether it is drawn on the game's map |
| `crawl.json` | The dungeon crawl you are on: its instance, when it began, what you killed and what was seen up since; and whether its spoken cues are on |
| `collections.json` | Per character, the Collections pieces you ticked collected, or not, by hand |
| `achievements-history.json` | Each achievements export kept small, for Achievements › Progress over time: how many achievements were done, by section, and each Slayer achievement's count, one entry an export |
| `hunter-spots.json` | The spots you found Hunter named at in play (Found it here on the Hunter page), drawn on its maps and marked on the game's map with the built-in ones |
| `map-marks.json` | What the Slayer and Hunter pages last marked on the game's map (`maps\LegendsTracker`), each page's apart |
| `faction-follow.json` | Per character, the faction plan the achievements overlay follows: its steps, the step you are on, and what is done |
| `slayer-facts.json` | Which mobs your achievements exports showed do, or do not, count toward which Slayer achievements, with the kills and the rise that settled it |
| `app-icon.ico` | Running from source only: the icon for the "Legends Tracker (source)" Start menu shortcut |
| `catchup.json` | How far into which log mote tracking had read when the app closed, so the next start carries on from there |
| `mote-others.json` | For each character log on another PC (Settings › Game and logs): how far mote tracking has read it, the run it is in, and the motes it held per day |
| `sounds\` | Sound files of your own for triggers, beside the game's `AudioTriggers` folders |
| `characters\` | One file per character: the Stats page's inputs, AC typed in per item and the shield choice from the Gear page |
| `achievements\` | One file per character: your ticks on the Achievements page |
| `logs\` | The app's own log, `main.log`, rolled over to `main.old.log` past 2 MB |

`casts.json`, `motes.json`, `respawns.json` and `buffs.json` change with nearly every line, so they
are written at most every 15 seconds; `mote-stock.json` waits 3 seconds. A file that will not parse
is moved aside as `<file>.corrupt-<time>.json` and started afresh. Every file is written whole or not
at all (to a `.tmp` file, then renamed over it), and tried again for a few seconds while another
program, a virus scanner or a backup tool, holds it.

The cache folder, `%LOCALAPPDATA%\Legends Tracker` (or `<EQL_USER_DATA>\local`), kept out of the
roaming profile:

| File | What it holds |
|---|---|
| `item-catalog.json` | Every piece of equipment on eqlwiki, for the upgrade finder, focus items and optimiser; refreshed at most weekly |
| `tools-items.json` | eqlegendstools.com's pages for gear eqlwiki has no page for yet (a new zone's drops, such as Nektropos Castle's), added to the item catalog; read one every second and a half, again weekly when a Gear tool opens |
| `community.json` | SEQO's community file (github.com/RealMaeel/seqo): what its players who share saw in their logs (each mob's kills, drops, gap between kills, /con level and faction hits; the hand-ins to quest NPCs), less the NPCs' words; downloaded daily while the Community data module is on |
| `item-cache.json` | eqlwiki pages for the items you wear and look at (Gear, Loot, Tradeskills), kept a week |
| `tradeskill-recipes.json` | Every player-crafted recipe on eqlwiki, with the era of each product and ingredient; refreshed at most weekly |
| `pet-wiki.json` | eqlwiki's pet summon pages and Pet Guide, for the Pet tab |
| `npc-races.json` | The race each mob's eqlwiki page gives, for the Slayer counts; kept, and a name with no page asked again after a day |
| `faction-book.json` | Every eqlwiki faction page and the quest pages they name, read into ways to raise each faction, for the Plan tab; kept a week |
| `faction-alla.json` | Allakhazam's faction pages (the cons quests want, kill amounts), read one every 20 seconds; kept a month |
| `faction-npcs.json` | eqlwiki's page for each named mob the faction plan's kill camps would hold: whether Legends has it, its health, respawn and kill amounts; kept a month, a name with no page asked again after a week |
| `faction-since.json`, `slayer-since.json` | What the live log, and the character's log on another PC, has shown since the factions and achievements exports (standings moved, achievements completed, Slayer kills), and how far each was read, so a start reads on from there rather than from the export's line |
| `kokoro\` | The Kokoro voices: the model (`model-<hash>.onnx`, 92 MB), each voice used (`voices\`) and the phrases they made (`phrases\`, the 4,000 heard most recently) |
| `log-history.json` | Casts, melee, purchases, chat prices, drops by mob, AAs bought and zones entered counted over each character's log and archives, for Gear, Spell upgrades, Tradeskills, Stats › AAs and the Exploration achievements; only what a log gains is read again |

It also holds `ocr.ps1`, the OCR script, written each run; the screen captures an OCR read takes are
deleted as soon as it is done. Everything here can be fetched or counted again, so the folder can be
deleted safely: the wiki downloads come back from their pages (or **Refresh** on Settings › Data and support), log
history is counted again from your logs and archives.

The app reads what the game writes and changes none of it, with three exceptions you ask for: the
archiver on Settings › Game and logs moves logs into `Logs\archive` or a folder you choose; Tradeskills ›
Bag layout writes `uifiles\<skin>\bag-layout.json` into the UI skin's own folder; and a skin's
**Rebuild** runs the command that skin's `legends-tracker.json` names, once you have agreed to it.
It reads the chat logs in `Logs` (`eqlog_<name>_<server>.txt`), the `/outputfile inventory`,
`/outputfile achievements` and `/outputfile faction` exports in the game folder, `spells_us.txt`,
`spells_us_str.txt` and `dbstr_us.txt`, the game tables in `Resources` (`basedata.txt`,
`skillcaps.txt`, `ACMitigation.txt`, `Faction\FactionAssociations.txt`, `Achievements\*.txt`), the
icon sheets in `uifiles\default`, each skin's `legends-tracker.json`, and the sounds in
`AudioTriggers`. The group health alert, when you turn it on, also reads the screen: the health bars
of the skin's Group window (and the Player window's mana and endurance bars for your own mana and endurance cues), while the game runs.

## Layout

| Path | What |
|---|---|
| `src/core` | Log parsing and tailing, spell book, duration model, spell tracker, triggers, archiver, log check, the damage meter (`combatLines` reads the lines, `combatRoster` knows who is on which side, `combatMeter` keeps the fights, `combatTimeline` their seconds for the chart, `combatView` sums them for display), the loot ledger (`loot`), motes (`motes` counts them, `moteCalc` plans item upgrades, `mergeValue` picks the best merge, `spellMotes` the best spell to upgrade). Plain TypeScript with no Electron dependency, so it is unit-tested directly |
| `src/features` | Feature modules, one folder each (factions, slayer, hunter, sky, epics, reincarnation, collections, crawl, worldmap): the feature's logic (`core.ts`; for worldmap also `board.ts`, where each zone's block sits and how the lines are led round them; for factions also `attribution.ts`, what caused each change, `questPages.ts`, eqlwiki's quest pages, and the achievement plan: `catalog.ts`, what can raise each faction, `names.ts`, `ways.ts`, one faction's ways to 2000, and `planner.ts` with its `model.ts`, `search.ts` and `steps.ts`; `cities.ts`, the Cities plan's guards), its main-process side (`main.ts`: the log-history consumers and what the page asks for; for slayer also `liveSource.ts`, the kills counted since the achievements export as the game is played, and for factions `followSource.ts`, the plan followed on the achievements overlay) and its pages (`page.tsx`, `planPage.tsx`, with the Plan tab's parts in `plan/`). `index.ts` lists their pages for the sidebar; which of them are optional modules, and what each stops when it is off, is `src/shared/modules.ts` |
| `src/shared` | What both processes use: the IPC contract (`ipc.ts`), the optional modules (`modules.ts`: the one list the sidebar, Settings › Modules and the main process's gates all read), settings and view types, the game's tables and what is known of the game beyond them (`game/`: classes, spell effect numbers, guide bonuses; `factions.ts`, the faction planner's lore from play and Allakhazam; `hunt.ts`, where to hunt each Slayer race; `skyQuests.json`, the Plane of Sky Tests, built by `scripts/sky-quests.mjs`; `epicItems.json`, the epic checklist, built by `scripts/epic-items.mjs`), the default overlays and hotkeys |
| `src/main` | Electron main process: windows, tray, overlays, speech, icons, persistence, the engine that joins it all (`engine/`, with the contract its parts keep in `feature.ts`), the data sources and long jobs (`sources/`), IPC handlers by family (`ipc/`) |
| `src/preload` | The IPC bridge, which lets a page use only the channels in the contract |
| `src/renderer` | The React UI (`index.html`), the overlays of one monitor (`overlays.html`), one overlay alone while it is arranged (`overlay.html`), the hidden audio mixer (`audio.html`) |
| `tests` | Vitest, in folders that mirror `src` (`core/`, `shared/`, `main/`, `features/factions/`, `features/slayer/`, `features/hunter/`, `features/sky/`, `features/reincarnation/`, `renderer/`), each test named for the module it covers where it covers one; `helpers.ts` and `fixtures/` are shared. `renderer/pages.test.tsx` draws every page in jsdom with a stub bridge, before the main process answers and with every call failing, and opens the tabs it can reach. Fixtures are real rows from the client's spell files and real lines from the test character's log. `*.bench.ts` are timing runs (`npm run bench`), not part of `npm test` |
| `docs/formulas.md` | The game formulas, how each was measured or confirmed, and where the app implements it |
| `scripts` | The release push, the release notes from the changelog, the smoke test, the icon renderer |
| `defaults/triggers.json` | Triggers installed on first run |

The lint (`npm run lint`; `npm run check` runs it with the type-check and tests) holds the layers
apart. Core imports neither
Electron nor another layer. Shared imports only types from core. The renderer imports no Node
module, Electron, the main process or the preload. Main never imports the renderer. Type-only
imports may cross, since they vanish at build. The type-check holds the globals apart the same way:
`tsconfig.renderer.json` checks the pages without Node's types, so `process` or `Buffer` there is an
error, and `tsconfig.node.json` checks the main process, the preload and core without the DOM's, so
`window` or `document` there is one.

A feature module keeps one feature whole instead of spreading it over the layers: its files each
follow their own layer's rules by name (every `.tsx` the renderer's, `main.ts` and any `*Source.ts`
main's, every other `.ts` core's), so a page still cannot reach the main process. Its `main.ts`
exports a class that is an `AppFeature` (`src/main/appFeature.ts`): `register(ctx)` adds its
channels, its Data Sources rows and its engine feature, `flush()` writes what it keeps, and a static
`consumers` names what it counts over the logs. The context builds it and lists it in `ctx.features`,
registers each once as the app starts and flushes each at quit, so neither `src/main/index.ts` nor
the lifecycle knows what it does. The live achievements (`src/main/liveAchievements.ts`) are one
too: they say when to read, and put the overlay's track together from each feature's `track()`. A
feature's page's entry in `src/features/index.ts` (id, group, label, icon and the page it follows) is
where the sidebar puts it. Inside the engine the same idea runs the live log:
each part (the spell tracker, triggers, pet, motes, the combat feed, buffs, the status line and the
views that go out) is an `EngineFeature` with optional `line`, `tick`, `reset`, `linesRead`,
`watching`, `spellsLoaded` and `reconfigure` hooks, and the engine hands every line, tick and change
of character, spell book and settings down one ordered list. The engine's own parts (the mote
history, the combat feed, buffs) are listed as themselves; the core parts, which may not import the
engine's contract, are listed through small entries. The order is behaviour (the tracker sees a line
before the triggers; the meter files a fight before the loot ledger looks for its session), so a new
part goes in where it must run. A part that only the windows listen to pushes its view itself
through `EngineOutputs.push`, on its own channel (buffs on `state:buffs`). Views pushed to the
windows go through one `Throttled` (`engine/throttle.ts`): sent when changed, at most so often, with
an optional heartbeat for work that must run on a beat anyway.

## Licence and credits

MIT (see `LICENSE`). Legends Tracker is a fan-made tool, not affiliated with or endorsed by Daybreak
Game Company. EverQuest and EverQuest Legends are trademarks of Daybreak Game Company LLC. The app
reads spell data and icons from your own game installation at runtime and ships none of the game's
files, apart from a few spell-file rows used as test fixtures. Per-rank duration bonuses are from the
community's EQL spell upgrade (mote) guide.

The Kokoro voices use the Kokoro-82M model and its voices (Apache-2.0, by hexgrad; the ONNX copy
from onnx-community), downloaded when first chosen, not shipped. Their text-to-phoneme steps are ported
from [kokoro-js](https://github.com/hexgrad/kokoro) (Apache-2.0). The app ships
[ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT) to run the model and the
[phonemizer](https://www.npmjs.com/package/phonemizer) package (Apache-2.0), which includes
[eSpeak NG](https://github.com/espeak-ng/espeak-ng) compiled to WebAssembly; eSpeak NG is GPL-3.0, and
its source is at that link.
