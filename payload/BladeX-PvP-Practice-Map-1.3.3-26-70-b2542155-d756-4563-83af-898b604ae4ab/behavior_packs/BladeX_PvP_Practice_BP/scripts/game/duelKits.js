// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { loadKit } from "../kits/load.js";

/**
 * Chest coordinates for each duel gamemode kit.
 * These are double chests that follow the same layout as /bpp:kit load.
 */
const KIT_CHESTS = {
    mace:       { x: 30, y: -18, z: -14 },
    "elytra mace": { x: 30, y: -18, z: -11 },
    smp:        { x: 30, y: -20, z: -14 },
    cart:       { x: 30, y: -20, z: -11 },
    "cart pvp": { x: 30, y: -20, z: -11 },
    uhc:        { x: 30, y: -18, z: -8  },
    "pot pvp":  { x: 30, y: -20, z: -8  },
    "spear mace": { x: 30, y: -18, z: -5  },
    sword:      { x: 30, y: -20, z: -5  },
    crystal:    { x: 30, y: -20, z: -2  },
};

/**
 * Load a duel kit for a player based on the gamemode name.
 * Bots are skipped — they get their gear via equipDuelBotGear().
 */
export function loadDuelKit(player, gamemode) {
    const key = gamemode.toLowerCase();
    const chestPos = KIT_CHESTS[key];

    if (!chestPos) {
        console.warn(`No kit chest defined for gamemode: ${gamemode}`);
        return;
    }

    loadKit(player, chestPos);
}
