# SEQO's own community-data code

`parser.js`, `communitydb.js`, `dialogscrub.js` and `communityupload.js` are SEQO's files, copied
unchanged from https://github.com/RealMaeel/seqo at commit a47b8927968bd538f054e3284075586fb52278c4
(MIT, see LICENSE here). They are what SEQO itself uses to turn a log into community records and send
them, so what Legends Tracker shares is made exactly the way SEQO makes it: the same kills, drops,
faction hits and hand-ins, the same names, the same dedupe, and the player's name taken out of NPC
dialog the same way.

Do not edit them here. To take a newer SEQO's, copy the four files over again from its repository,
note the commit above, and run the tests (tests/main/seqoShare.test.ts). The `.d.ts` files beside
them are ours: types for the little of each that src/main/seqoShare.ts calls.
