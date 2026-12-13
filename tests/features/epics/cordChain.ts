import type { GearQuestData } from '../../../src/features/epics/gearQuests'

// The Spirit Wracked Cord chain as Goals › Quests kept it from 2026-12-10 to 12-11 (eqlwiki quest pages
// at the revisions given), taken off when its quests proved not in game. Kept here as a real chain to
// walk the gear quest machinery through: three parts, items and deeds, faction hand-ins.

/** Brood of Di`Zok faction: Herald Telcha's hand-ins, as both rings' steps say them. */
const TELCHA_HAND_INS =
  'hand Herald Telcha Green Goblin Skins (one a hand-in) or Mt. Death Mineral Salts (two a hand-in), from the goblins of Frontier Mountains, Temple of Droga and Mines of Nurga; killing them helps too'

/** Herald Telcha's hand-ins: a skin, or two salts, each worth the same, about +3 Brood of Di`Zok (the wiki's count). */
const TELCHA = {
  faction: 'Brood of Di`Zok',
  gain: 3,
  items: [
    { item: 'Green Goblin Skin', per: 1 },
    { item: 'Mt. Death Mineral Salts', per: 2 }
  ]
}

export const CORD_CHAIN: GearQuestData = {
  reward: 'Spirit Wracked Cord',
  parts: [
    {
      page: "Di'Zok Signet of Service Quest",
      revision: 203217,
      level: 51,
      intro: 'Herald Telcha, the small sarnak at the Chardok zone-in, gives the first ring to a servant of the Sarnak at Warmly.',
      steps: [
        {
          deed: 'Warmly with the Brood of Di`Zok',
          how: `Raise the Brood of Di\`Zok to Warmly: ${TELCHA_HAND_INS}`,
          zone: 'Chardok',
          note: 'Telcha takes them even while you are KOS',
          handIns: { ...TELCHA, reach: 750, reachWord: 'Warmly', fromNone: 604 }
        },
        {
          item: "Di'Zok Signet of Service",
          how: 'At level 51 or more, say “I serve the sarnak” to Herald Telcha',
          zone: 'Chardok',
          note: 'keep it: the next part shows it and hands it in',
          uses: ['Warmly with the Brood of Di`Zok']
        }
      ]
    },
    {
      page: 'Regal Band of Bathezid Quest',
      revision: 203218,
      level: 51,
      intro: 'Prove Warlord Skargus of the Droga goblins a traitor, and bring Herald Telcha the head with your signet.',
      steps: [
        {
          item: "Traitor's note",
          how: 'Give a goblin traitor your Di’Zok Signet of Service (it comes back), then say “What’s the plan?” and “What evidence?”',
          zone: 'Temple of Droga',
          note: 'dining room, northwest wall (0, -115); 2–3 hour spawn; on Di`Zok faction, so a test of your standing'
        },
        {
          item: 'Forged Note to Courier',
          how: 'Give a sarnak spy the Traitor’s note, then say “I am ready to proceed” and “I will get the report”',
          zone: 'Frontier Mountains',
          note: '(1880, 3600)',
          uses: ["Traitor's note"]
        },
        {
          item: "Drogan Warlord's Insignia",
          how: 'Kill a Drogan goblin until one drops (random drop)',
          zone: 'Temple of Droga or Mines of Nurga'
        },
        {
          item: 'Report to Skargus',
          how: 'Say “I am your contact” to a shady goblin, then give it the Forged Note to Courier and the Drogan Warlord’s Insignia',
          zone: "Warslik's Woods",
          note: 'near Cabilis, 2nd floor (-1650, -1135); 24-hour spawn; it despawns after',
          uses: ['Forged Note to Courier', "Drogan Warlord's Insignia"]
        },
        {
          deed: 'Warlord Skargus spawned',
          how: 'Give an angry goblin the Report to Skargus: it leads you to Skargus’s chamber, and Warlord Skargus spawns',
          zone: 'Temple of Droga',
          note: '(150, 1950); 3-day spawn (±10%)',
          uses: ['Report to Skargus']
        },
        {
          item: 'Head of Skargus',
          how: 'Kill Warlord Skargus (level 56, a Shadow Knight with Harm Touch)',
          zone: 'Temple of Droga',
          note: 'loot the Head of Skargus',
          uses: ['Warlord Skargus spawned']
        },
        {
          deed: 'Ally with the Brood of Di`Zok',
          how: `Raise the Brood of Di\`Zok to Ally: ${TELCHA_HAND_INS}`,
          zone: 'Chardok',
          note: 'the wiki is not sure the hand-in needs Ally rather than Warmly',
          unverified: true,
          handIns: { ...TELCHA, reach: 1100, reachWord: 'Ally', fromNone: 720 }
        },
        {
          item: 'Regal Band of Bathezid',
          how: 'Give Herald Telcha your Di’Zok Signet of Service and the Head of Skargus',
          zone: 'Chardok',
          note: '5 charges of Aegis of Bathezid; Telcha recharges it while you stay Ally',
          uses: ["Di'Zok Signet of Service", 'Head of Skargus', 'Ally with the Brood of Di`Zok']
        }
      ]
    },
    {
      page: 'Spirit Wracked Cord Quest',
      revision: 203214,
      level: 55,
      intro: 'Queen Velazul Di`zok in Chardok asks an Ally for an urn from Charasis and a dragon’s sinew from Sebilis (“What service?”, “What additional components?”).',
      steps: [
        {
          item: 'Spirit Wracked Urn',
          how: 'Kill Drusella Sathir until the urn drops',
          zone: 'The Howling Stones',
          note: 'drops sometimes'
        },
        {
          item: 'Undead Dragon Sinew',
          how: 'Kill Trakanon or a sebilite juggernaut until the sinew drops',
          zone: 'Ruins of Old Sebilis',
          note: 'Trakanon about one kill in three, sometimes more than one; the juggernauts very rarely'
        },
        {
          item: 'Spirit Wracked Cord',
          how: 'Give Queen Velazul Di`zok the Undead Dragon Sinew, the Spirit Wracked Urn and your Regal Band of Bathezid',
          zone: 'Chardok',
          note: 'the band comes back with the cord; multi-questable, but whoever gave the band loses it',
          uses: ['Spirit Wracked Urn', 'Undead Dragon Sinew', 'Regal Band of Bathezid']
        }
      ]
    }
  ]
}
