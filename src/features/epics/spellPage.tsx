import { Tabs } from '../../renderer/src/components/ui'
import { useRemembered } from '../../renderer/src/remember'
import { GEAR_QUESTS, SPELL_QUESTS } from './core'
import { ChecklistPage, checklistParts, type ChecklistPageConfig } from './page'
import { Artes } from './artePage'

// Goals › Quests (an optional module of its own, Settings › Modules; its id is still 'spellquests', so
// the switch and the choices kept before it was renamed carry over): a tab each for the quests that
// give a class spell and those that give gear, each list a checklist like an epic's, from the counts
// and ticks the Epics module keeps. Spell Quests are the five class spells a quest gives (Tashania,
// Ice Comet, Divine Might, Life Leech, Call of Flame); it opens on every class's, and the class pick
// narrows them to the character's. Gear Quests are for every class, so they have no class pick. Artes
// are Kunark's three Arte tasks, with a route through them (artePage.tsx).

/** The classes a spell quest is for, as a sentence ends: "an Enchanter, a Wizard, … and a Ranger". */
const SPELL_CLASSES = SPELL_QUESTS.map((q) => `${/^[AEIOU]/.test(q.cls) ? 'an' : 'a'} ${q.cls}`)
  .join(', ')
  .replace(/, ([^,]*)$/, ' and $1')

const SPELLS: ChecklistPageConfig = {
  kind: 'spell',
  id: 'spellquests',
  title: 'Quests',
  section: 'Spell quests',
  lead: 'What each class spell a quest gives takes, and how much of it you hold; where to hunt for the rest.',
  how: (
    <>
      <div>
        <b>The quests</b> are the five class spells a quest gives (Tashania, Ice Comet, Divine Might, Life Leech and Call of Flame), each from its eqlwiki quest page; SEQO chose
        the five. A step with steps under it is a hand-in or a combine: its reward in hand covers what makes it, as does the spell’s scroll. Most pieces are ground spawns, which
        may leave no line in your log: the inventory export counts them, or tick them off. The ten Old Silver Coins share one name, and the ten Rods too, so they are counted
        together: tick each spot off as you pick it up.
      </div>
      {checklistParts.WHAT_YOU_HOLD}
      {checklistParts.TICK_OFF}
    </>
  ),
  credit: <>Spell quests from their eqlwiki quest pages, with SEQO’s (RealMaeel) notes from the EQ Legends Tools quest guides.</>,
  cls: 'all',
  classes: SPELL_QUESTS.map((q) => q.cls),
  empty: (picked) => `No spell quest for ${picked}: the five are for ${SPELL_CLASSES}.`
}

const GEAR: ChecklistPageConfig = {
  kind: 'gear',
  id: 'gearquests',
  title: 'Quests',
  section: 'Gear quests',
  lead: 'What each quest chain that gives a piece of gear takes, and how much of it you hold; where to hunt for the rest.',
  how: (
    <>
      <div>
        <b>The quests</b> give a piece of gear any class may wear, each as its walkthrough from the eqlwiki quest pages: a chain of several quests in the order they are done, each
        step numbered with what it gives. A step is done when you hold what it gives, tick it off, or hold what a later step made of it. What a hand-in hands back is still yours. A
        faction step reads where you stand from your factions export (/outputfile faction) and the log since, with your race, class and deity modifiers: done once the con is there,
        with about how many hand-ins are left and how many the items you hold make. None is in game for now: the Spirit Wracked Cord chain came off when its quests proved not in
        game (the Cord drops from Grand Lorekeeper Kino Shai`din).
      </div>
      {checklistParts.WHAT_YOU_HOLD}
      {checklistParts.TICK_OFF}
    </>
  ),
  credit: <>Gear quests from their eqlwiki quest pages.</>,
  cls: 'all',
  classes: [],
  empty: () => (GEAR_QUESTS.length ? 'No gear quest matches.' : 'No gear quest yet.')
}

type QuestTab = 'spell' | 'gear' | 'artes'

const TABS: [QuestTab, string][] = [
  ['spell', 'Spell Quests'],
  ['gear', 'Gear Quests'],
  ['artes', 'Artes']
]

export function Quests() {
  const [saved, setTab] = useRemembered<QuestTab>('quests.tab', 'spell')
  const tab = TABS.some(([id]) => id === saved) ? saved : 'spell'
  const tabs = (
    <>
      <Tabs className="mb-16" label="Quests kind" value={tab} onChange={setTab} tabs={TABS} />
      {/* The panel's own heading, for heading navigation from "Quests" (LT-707). */}
      <h2 className="sr-only">{TABS.find(([id]) => id === tab)?.[1]}</h2>
    </>
  )
  if (tab === 'artes') return <Artes tabs={tabs} />
  // Each tab its own page state: its view, filter and count source are kept apart.
  return <ChecklistPage key={tab} config={tab === 'gear' ? GEAR : SPELLS} tabs={tabs} />
}
