import type { CommunityRaw } from '../../src/core/community'

/** A small SEQO community file: Lady Vox, a ghoul, a mammoth seen once, a reward chest, a fungus drone and one hand-in. */
export const RAW: CommunityRaw = {
  schema: 1,
  built: '2026-12-07T23:52:54.247Z',
  installs: 24,
  records: 1000,
  mobs: {
    'The Permafrost Caverns|Lady Vox': {
      zone: 'The Permafrost Caverns',
      mob: 'Lady Vox',
      players: 16,
      kills: 432,
      respawn: { s: 469, n: 277 },
      drops: { 'White Dragon Scales': { n: 130, players: 12 }, 'Kavruul`s Mystic Pouch': { n: 165, players: 15 } },
      factions: { 'Ry`Gorr Clan Snow Orcs': { v: 3, n: 40 }, 'Coldain': { v: -10, n: 40 } }
    },
    'The Ruins of Old Guk|a frenzied ghoul': {
      zone: 'The Ruins of Old Guk',
      mob: 'a frenzied ghoul',
      players: 16,
      kills: 316,
      drops: { 'Torn Page of Magi`kot pg. 3': { n: 339, players: 16 } }
    },
    'Everfrost Peaks|corrupted wooly mammoth': { zone: 'Everfrost Peaks', mob: 'corrupted wooly mammoth', players: 2, kills: 1, drops: { 'White Dragon Scales': { n: 9, players: 2 } } },
    'The Permafrost Caverns|Reward Chest': { zone: 'The Permafrost Caverns', mob: 'Reward Chest', players: 4, kills: 0, drops: { 'White Dragon Scales': { n: 3, players: 3 } } },
    'The City of Guk|A fungus drone': { zone: 'The City of Guk', mob: 'A fungus drone', players: 4, kills: 5, level: 31 }
  },
  npcs: {
    'Lake Nerius|Retainer Ozval': {
      zone: 'Lake Nerius',
      npc: 'Retainer Ozval',
      dialog: ['Welcome, {me}.'],
      turnins: [{ items: [['Exquisite Gem Setter', 1], ['Peerless Sapphire', 1]], n: 12, players: 11 }]
    }
  },
  tasks: {},
  crawls: { 'The Permafrost Caverns': { n: 9, players: 6 } }
}
