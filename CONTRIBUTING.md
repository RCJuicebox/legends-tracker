# Contributing

How the code is laid out and the habits that keep it that way. The README's [Layout](README.md#layout)
says what each folder holds; this says how to work in them.

## Before a commit

```bash
npm run check
```

That is the type-check (the scripts too, as checked JavaScript), the lint (oxlint, with the layer
rules below and the accessibility rules that hold), the format check (Prettier: no semicolons, single
quotes, 180 columns, LF line ends), knip (no export, file or package that nothing uses; the entry
points are in `knip.json`), knip again leaving the tests out (an export only a test uses is dead
code: tag it `@public` if it is there for the tests on purpose) and the tests. `npm run format` fixes the
formatting. `npm run coverage` runs the tests with coverage and fails when a folder falls below its
floor in `vitest.config.mts`; raise a floor when you add tests, never lower one to get a change in.
After `npm run build`, `npm run smoke` starts the built app on a throwaway profile. CI runs all of it.

A change a player would notice gets a line in `CHANGELOG.md` under **Unreleased**: a bold lead
saying what changed, then a sentence or two. That section becomes the release notes and the in-app
update notice. `npm run release` (after bumping `package.json`) pushes the commit and its tag; the
Release workflow does the rest.

## The layers

| Layer | May import | Must not import |
|---|---|---|
| `src/core` | `src/shared` | Electron, `main`, `renderer`, `preload` |
| `src/shared` | types from `core` | anything else from another layer |
| `src/main`, `src/preload` | `core`, `shared` | the renderer |
| `src/renderer` | `core`, `shared`, types from `main` | Node modules, Electron, `main`, `preload` |

A feature module (`src/features/<name>/`) keeps one feature whole; its files follow their layer's
rules by name: every `.tsx`, the page's hooks (`use*.ts`) and its Web Workers and their clients
(`*Worker.ts`, `*Runner.ts`) the renderer's, `main.ts` and any `*Source.ts` main's, every other `.ts` core's. One feature imports
no other: what two share goes in core, or in `src/renderer/src/components` when it is drawn
(`SpawnMap.tsx`); Hunter, built on Slayer's spawns, is the one exception. `tests/layers.test.ts`
checks every import against this table, whatever folder it is in; the lint (`.oxlintrc.json`) catches
the usual slips as you type. Core code runs in tests and workers, so it takes what it needs as
arguments rather than reaching for Electron or the disk.

A new feature module, and every file outside its folder it touches (LT-632):

1. Its logic in `core.ts` (and more core files as it grows), tested directly.
2. Its main side in `main.ts`: a class implementing `AppFeature` (`src/main/appFeature.ts`), with
   `register(ctx)` for its channels, Data Sources rows and engine feature, `flush()` for what it keeps
   a static `consumers` for its log-history counts and a static `create(deps: FeatureDeps)`. A line in
   each of `src/features/main.ts`'s `FEATURE_CONSUMERS` and `createFeatures`, and in
   `src/main/context.ts` its field on `AppContext` and its place in `ctx.features`.
   Anything it keeps is listed in the README's "Your data" and in `SCHEMAS` (`src/main/schema.ts`).
3. Its page in `page.tsx`: listed in `src/features/index.ts` (id, group, label, icon) and drawn from
   `src/features/pages.tsx`. A new icon is one line of `src/shared/icons.ts`.
4. Its channels in `src/shared/ipc.ts`, each with its argument and result types and a line in the
   channel table; a handler checks every argument it stores or builds a path from
   (`src/core/validate.ts` has the helpers: `isCharacterKey`, `isRecordKey`, `textArg`, `intArg`,
   `stringsArg`). A new channel answers the main window only unless `handle.ts` lists another page
   for it.
5. If it shows on the achievements overlay, its part of the track in `src/main/liveAchievements.ts`.
6. In the tests: its page in `PAGE_NAMES` (`tests/renderer/pages.test.tsx`). `tests/main/ipcHandlers.test.ts`
   builds it from `createFeatures` and calls its channels with what a page should never send.

An optional module (one the player can switch off under Settings › Modules) is one entry in `MODULES`
(`src/shared/modules.ts`): its id, label, sidebar group, what it does, what stops while it is off,
whether it is on by default (on, for anything the app already did), the modules it is built on
(`requires`), its page or where it shows, and its channel families. Nothing else lists modules: the
sidebar, Settings › Modules and the main process all read that list. Off has to mean it does no work,
so each of these asks the list first:

- **Its page** is hidden by the shell (`pageShown`). A tab or card of a page that is always there asks
  `useModule(id)` (`src/renderer/src/hooks.ts`).
- **Its channels** are refused in `handle` (`src/main/ipc/handle.ts`) by family (`channels: ['sky:']`).
  A channel a page that is always there also calls goes in `SHARED_CHANNELS`, and a page that is
  always there must not call a refused one: `tests/shared/modules.test.ts` reads every caller.
- **Its part in following the log** is registered with its switch: `ctx.engine.use(feature, () =>
  modulesOn(ctx, 'sky'))`. Off, the engine gives it no line, lap or read. A third argument is told
  when it goes off or comes back: there it ends what it left running (Hunter's respawn timers,
  `engine.endTimers('hunter:')`) and looks again at what it missed (the crawl guide reads the zone
  again). What it keeps is not cleared for it.
- **Its counts over the logs** (`static consumers`) are listed with its module in `CONSUMER_MODULES`
  (`src/features/main.ts`): off, `LogHistory` reads nothing for them and marks where each stopped, and
  they read what they missed when the module is back. A consumer other pages read too stays out of
  that list.
- **Its part of the achievements overlay** is left out while `AppFeature.modules` names modules that
  are all off.
- Anything else it starts (a timer, a watcher, a screen read, a file it rewrites as the app starts)
  asks `modulesOn(ctx, id)` itself.

What it keeps on disk is never touched by its switch. A switch inside a module that the settings
already keep is a `parts` entry, shown on its card; `idle` says when it is on with nothing set up.

## Conventions

- **Log lines**: a pattern more than one reader needs goes in `src/core/phrases.ts`, one regular
  expression per wording, anchored. A pattern that starts `^(.+)` gets a cheap `includes`/
  `startsWith` look before it runs: most lines are not it.
- **Files kept**: one in the settings folder is listed in `SCHEMAS` (`src/main/schema.ts`) with a
  migration when its shape changes, and one a newer build wrote is never written (`newerBuildWrote`).
  One in the cache folder holds only what can be fetched or read again: it names its shape
  `CACHE_VERSION`, and a file at another number is thrown away or refreshed, never migrated (LT-639).
- **Numbers, times and days** go through `src/core/format.ts` (`num`, `num1`, `pct`, `clock`,
  `duration`, `timeOfDay`, `day`, `when`), never a page's own helper.
- **Pages**: waits use `Pending` (`doing=` for anything but "Loading …"), errors `LoadError` or
  `ErrorText`, ages `<Ago>`, filters `FilterBox`, tabs `Tabs`, choices `Segmented`, and anything that
  cannot be undone a `ConfirmButton` or `showUndo`. Web data is **Refreshed**; a log is **Read again**.
- **Places**: what is set once and seldom opened is a tab of Settings, not a page; what one page
  alone uses is set on that page. A page others open on a given tab names its tabs in
  `src/renderer/src/nav.ts` and is opened with `go(page, tab)`.
- **Files the app keeps** are written through `JsonFile` (`src/main/storeCore.ts`): a `.tmp` file
  renamed over, tried again while another program holds it. Settings-store files have a schema number
  in `src/main/schema.ts`; a change of shape bumps it and adds a migration.
- **IPC families** name what they read or keep, not the page that asks: `character:` is the record,
  the sheet and which exports a character has; `inventory:` the inventory export and the wiki's word
  on items; `gear:` the item catalog and what worn gear does (foci, effects); `stats:` what goes into
  a character's stats beyond the sheet (skill caps, AAs, the in-game stats window). A page calls as
  many families as it reads: Gear calls all four.
- **Game facts** found in play go in `docs/formulas.md` with the date and the reading that settled
  them. A guess stays marked as one in the code until a reading settles it.
- **Words**: British spelling in what the app shows ("colour", "optimiser"); plain sentences, no
  server-code jargon in labels.

## Glossary

| Word | Means |
|---|---|
| character key | `Name_server`, as the game names its files (`eqlog_Name_server.txt`) |
| record | the character's classes, levels, race, deity and focus, kept in the settings, edited on Stats |
| sheet | what the player has told the tracker about a character that no file records (`CharacterSheet`): AC typed in for items, the shield choice and the stats inputs, kept in `characters\<key>.json` |
| stats inputs | the Stats page's part of the sheet (`StatsInputs`, `src/core/statsInputs.ts`): classes, level, skills, AC inputs, stances |
| Motes | the page for motes coming and going: the runs they dropped on, then where they go (the best merge, the merge planner, spell upgrades). The gear finder (`src/core/gearFinder.ts`, Gear › Upgrade finder) looks for better items, not merges |
| export | a file the game writes on `/outputfile inventory`, `achievements` or `faction` |
| log history | every consumer's counts over a character's live log and archives (`log-history.json`) |
| source | a row on Data Sources: something read from the game, the log or the web, and how it fared |
| host | the one overlay window per monitor that draws its overlays as regions |

## Tests and fixtures

Fixtures are real: rows from the client's spell files, lines from a real log. Names in them are
changed to the test characters (Kelwyn, Aldric, Brenna, Corvin, Dorran and so on) before they are
committed: no real player or guild names in the repository.
