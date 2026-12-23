// The newer spells of each class and the older spell each takes the place of, for Motes › Spell plan.
//
// Worked out on 2026-12-23 from the client's spell file: for each spell a class gets from 51 to 60, its
// best spell from 50 down that does the same job (category, what it does, target, resist), the
// strongest of the line only. A spell counts when its eqlwiki page puts it in the Classic or Kunark era.
// Ports, illusions, cures, summoned items, roots and disciplines are left out. Shaman and Shadow Knight
// are checked by hand instead (CHECKED in spellPlan.ts).

import type { ClassId } from '../shared/game/classes'

/**
 * Name, level, the spell it replaces, how many times as strong it is with neither ranked, and what a rank
 * adds to either in percent (shared/game/guide.ts); 0 and 0 where ranks do not add to what it does.
 * `false` at the end: the wiki does not say where it comes from.
 */
export type PairRow = readonly [name: string, level: number, replaces: string, ratio: number, perRank: number, sourced?: false]

export const SPELL_PAIRS: Partial<Record<ClassId, readonly PairRow[]>> = {
  clr: [
    ['Remedy', 51, 'Greater Healing', 1.38, 3],
    ['Epitaph of Life', 52, 'Turning of the Unnatural', 2.02, 3, false],
    ['Heroism', 52, 'Resolution', 1.6, 10],
    ['Upheaval', 52, 'Word Divine', 2.14, 6],
    ['Symbol of Marzin', 54, 'Symbol of Naltron', 1.72, 10],
    ['Exile Undead', 55, 'Banish Undead', 2.02, 6],
    ['Judgment', 56, 'Retribution', 2.16, 6, false],
    ['Bulwark of Faith', 57, 'Shield of Words', 1.19, 2],
    ['Enforced Reverence', 58, 'Sound of Force', 1.36, 6],
    ['Ethereal Light', 58, 'Healing Light', 2.5, 3, false],
    ['Celestial Elixir', 59, 'Celestial Healing', 1.67, 3],
    ['Blessing of Aegolism', 60, 'Blessing of Temperance', 1.44, 10, false],
    ['Word of Redemption', 60, 'Word of Healing', 3.3, 3]
  ],
  pal: [
    ['Force', 52, 'Holy Might', 1.5, 6],
    ['Expel Undead', 54, 'Dismiss Undead', 1.58, 6],
    ['Yaulp III', 56, 'Yaulp II', 1.33, 2],
    ['Symbol of Naltron', 58, 'Symbol of Pinzarn', 1.81, 10],
    ['Resolution', 60, 'Valor', 1.25, 10],
    ['Shield of Words', 60, 'Armor of Faith', 1.24, 2]
  ],
  rng: [
    ['Firestrike', 52, 'Call of Flame', 1.41, 6],
    ['Storm Strength', 53, 'Strength of Earth', 2.33, 2],
    ['Drones of Doom', 54, 'Swarm of Pain', 2.79, 3],
    ['Skin like Diamond', 54, 'Skin like Steel', 2, 10],
    ['Shield of Spikes', 58, 'Shield of Brambles', 0, 0],
    ['Dustdevil', 59, 'Careless Lightning', 5.54, 6],
    ['Enveloping Roots', 60, 'Ensnaring Roots', 1.83, 3],
    ['Thorncoat', 60, 'Spikecoat', 1.25, 2]
  ],
  dru: [
    ['Breath of Ro', 52, 'Immolate', 1.21, 3],
    ['Winged Death', 53, 'Drifting Death', 1.38, 3],
    ['Blizzard', 54, 'Avalanche', 3.92, 6],
    ['Regrowth', 54, 'Chloroplast', 2.67, 3],
    ['Exile Summoned', 55, 'Banish Summoned', 1.48, 6],
    ['Girdle of Karana', 55, 'Storm Strength', 1.2, 2],
    ["Tunare's Request", 55, 'Allure of the Wild', 0, 0],
    ['Vengeance of Nature', 55, 'Vengeance of the Wild', 2.21, 3, false],
    ['Bladecoat', 56, 'Thorncoat', 1.2, 2],
    ['Breath of Karana', 56, 'Fury of Air', 1.76, 6],
    ['Engorging Roots', 56, 'Engulfing Roots', 1.19, 3],
    ['Natureskin', 57, 'Skin like Nature', 1.6, 3],
    ['Fist of Karana', 58, 'Lightning Blast', 1.7, 6],
    ['Regrowth of the Grove', 58, 'Pack Chloroplast', 2.67, 3],
    ['Shield of Blades', 58, 'Shield of Thorns', 0, 0],
    ['Legacy of Thorn', 59, 'Legacy of Spike', 0, 0],
    ['Wildfire', 59, 'Starfire', 2.04, 6]
  ],
  brd: [
    ["Largo's Assonant Binding", 51, "Selo's Consonant Chain", 0, 0, false],
    ['Song of Twilight', 53, "Sionachie's Dreams", 0, 0],
    ['Cantata of Replenishment', 55, 'Cantata of Soothing', 3, 3],
    ["Jonthan's Inspiration", 58, "Jonthan's Provocation", 1.26, 2.5]
  ],
  nec: [
    ['Plague', 52, 'Scourge', 1.59, 3],
    ['Scent of Terris', 52, 'Scent of Darkness', 1.33, 2],
    ['Shadowbond', 54, 'Pact of Shadow', 1.56, 3],
    ['Shield of the Magi', 54, 'Arch Shielding', 1.67, 10],
    ['Cessation of Cor', 56, 'Asystole', 1.89, 3],
    ['Demi Lich', 56, 'Lich', 0, 0],
    ['Exile Undead', 57, 'Banish Undead', 2.02, 6],
    ['Vexing Mordinia', 57, 'Bond of Death', 1.52, 3],
    ['Pyrocruor', 58, 'Ignite Blood', 1.28, 3],
    ['Devouring Darkness', 59, 'Cascading Darkness', 1.71, 3],
    ['Emissary of Thule', 59, 'Invoke Death', 0, 0],
    ['Enslave Death', 60, 'Cajole Undead', 0, 0],
    ['Trucidation', 60, 'Drain Soul', 3.69, 6]
  ],
  wiz: [
    ["Atol's Spectral Shackles", 51, 'Bonds of Force', 0, 0],
    ["Jyll's Static Pulse", 53, 'Thunderclap', 2.13, 6],
    ['Elemental Cloak', 54, 'Elemental Armor', 1.5, 2, false],
    ['Shield of the Magi', 54, 'Arch Shielding', 1.67, 10],
    ['Voltaic Draught', 54, 'Lightning Shock', 1.21, 6],
    ["Markar's Discord", 56, "Markar's Clash", 3.75, 6],
    ['Retribution of Al`Kabor', 56, 'Frost Storm', 1.76, 6, false],
    ['Draught of Ice', 57, 'Ice Shock', 1.47, 6],
    ['Pillar of Flame', 57, 'Lava Storm', 2.37, 6],
    ['Invert Gravity', 59, 'Gravity Flux', 1.28, 6],
    ['Vengeance of Al`Kabor', 59, 'Energy Storm', 4, 6, false],
    ["Elnerick's Electrical Rending", 60, 'Rend', 2.1, 6, false],
    ["Garrison's Superior Sundering", 60, 'Enticement of Flame', 3.95, 6, false]
  ],
  mag: [
    ['Elemental Empathy', 52, 'Burnout III', 1, 2.5, false],
    ['Phantom Armor', 52, 'Phantom Plate', 1.67, 3],
    ['Elemental Cloak', 54, 'Elemental Armor', 1.5, 2, false],
    ['Scars of Sigil', 54, 'Cinder Bolt', 1.22, 6],
    ['Shield of the Magi', 54, 'Arch Shielding', 1.67, 10],
    ['Sirocco', 55, 'Rain of Lava', 3.66, 6],
    ['Cadeau of Flame', 56, 'Shield of Lava', 1.32, 2],
    ['Exile Summoned', 56, 'Banish Summoned', 1.48, 6],
    ['Shock of Steel', 57, 'Shock of Swords', 2.04, 6],
    ['Malosini', 58, 'Malaisement', 1.5, 2],
    ['Velocity', 58, 'Expedience', 0, 0],
    ['Manastorm', 59, 'Rain of Swords', 2.08, 6],
    ['Seeking Flame of Seukor', 59, 'Lava Bolt', 1.97, 6],
    ['Greater Vocaration: Water', 60, 'Monster Summoning II', 0, 0],
    ['Shock of Fiery Blades', 60, 'Blaze', 3.1, 6, false],
    ['Wind of the Desert', 60, 'Flame Arc', 5.8, 6, false]
  ],
  enc: [
    ['Clarity II', 52, 'Clarity', 0, 0],
    ['Rune V', 52, 'Rune IV', 0, 0],
    ['Cripple', 53, 'Incapacitate', 1.38, 2],
    ['Dementia', 54, 'Discordant Mind', 1.48, 6],
    ['Shield of the Magi', 54, 'Arch Shielding', 1.67, 10],
    ["Zumaik's Animation", 55, "Kintaz's Animation", 0, 0, false],
    ['Augment', 56, 'Augmentation', 3, 2.5],
    ['Gift of Pure Thought', 56, 'Boon of the Clear Mind', 0, 0],
    ['Overwhelming Splendor', 56, 'Adorning Grace', 1.25, 2],
    ['Enlightenment', 57, 'Brilliance', 0, 0],
    ['Tashanian', 57, 'Tashania', 1.18, 2],
    ['Umbra', 57, 'Shadow', 1.15, 2],
    ['Bedlam', 58, 'Berserker Spirit', 1.25, 2],
    ['Wondrous Rapidity', 58, 'Swift Like the Wind', 1.17, 2.5, false],
    ['Asphyxiate', 59, 'Gasping Embrace', 1.52, 3],
    ['Rapture', 59, 'Dazzle', 0, 0],
    ['Dictate', 60, 'Allure', 0, 0]
  ],
  bst: [
    ['Venom of the Snake', 52, 'Envenomed Breath', 2.44, 3],
    ['Furious Strength', 54, 'Raging Strength', 1.31, 2],
    ['Ice Shard', 54, 'Spirit Strike', 5.18, 6, false],
    ["Sha's Restoration", 55, 'Vigor of Zehkes', 2.18, 3, false],
    ['Incapacitate', 56, 'Listless Power', 1.33, 2],
    ['Shifting Shield', 56, 'Protect', 1.33, 2],
    ['Dexterity', 57, 'Spirit of Monkey', 2.5, 2],
    ['Stamina', 57, 'Spirit of Ox', 1.74, 2],
    ["Sha's Ferocity", 59, "Yekan's Quickening", 1.42, 2.5, false],
    ['Spiritual Purity', 59, 'Spiritual Light', 2.33, 3, false],
    ['Spirit of Khati Sha', 60, 'Spirit of Kashek', 0, 0, false],
    ['Spiritual Strength', 60, 'Spiritual Brawn', 2, 10, false]
  ]
}
