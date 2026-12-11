// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
export const LOBBY = {
    playerSpawn: {
        x: 7,
        y: -15,
        z: -9,
    },

    playerFacing: {
        x: 3,
        y: -14,
        z: -9,
    },

    practiceBot: {
        x: -2,
        y: -15,
        z: -9,
    },
};

// Each arena has separate spawn points for the bot and for players, so they
// don't land on top of each other when a match starts.
export const PRACTICE_ARENAS = {
    main: {
        bot: { x: -247, y: 143, z: -245 },
        player: { x: -235, y: 144, z: -245 },
    },

    grass: {
        bot: { x: 209, y: 160, z: -238 },
        player: { x: 220, y: 161, z: -238 },
    },

    big: {
        bot: { x: 100000, y: 0, z: -100004 },
        player: { x: 100000, y: 0, z: -100000 },
    },
};
