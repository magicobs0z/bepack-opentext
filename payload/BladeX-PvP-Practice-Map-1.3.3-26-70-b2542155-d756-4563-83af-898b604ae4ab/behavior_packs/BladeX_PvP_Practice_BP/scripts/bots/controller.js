// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, world } from "@minecraft/server";
import { getBot, isBotSpawned, cleanupDuplicateBots } from "./manager.js";
import { respawnPracticeBot } from "./practice.js";
import { getLookAtLocation, getLookAtRotation } from "./utils.js";
import { LOBBY } from "../game/locations.js";
import { isPracticeRunning } from "./practiceManager.js";

const UPDATE_INTERVAL = 1;
const LOBBY_RADIUS = 50;

function getOverworld() {
    return world.getDimension("overworld");
}

function updateLobbyLook() {
    const bot = getBot();
    if (!bot) return;

    let nearest = null;
    let nearestDistance = Infinity;

    for (const player of world.getAllPlayers()) {
        if (player.name.startsWith("BladeX_")) continue;
        if (player.dimension.id !== bot.dimension.id) continue;

        const dx = player.location.x - bot.location.x;
        const dy = player.location.y - bot.location.y;
        const dz = player.location.z - bot.location.z;

        const distanceSq = dx * dx + dy * dy + dz * dz;

        if (distanceSq > LOBBY_RADIUS * LOBBY_RADIUS) continue;

        if (distanceSq < nearestDistance) {
            nearestDistance = distanceSq;
            nearest = player;
        }
    }

    const target = nearest
        ? nearest.getHeadLocation()
        : {
              x: LOBBY.playerSpawn.x,
              y: LOBBY.playerSpawn.y + 1.62,
              z: LOBBY.playerSpawn.z,
          };

    const rotation = getLookAtRotation(bot.location, target);

    bot.setRotation(rotation);
    bot.lookAtLocation(getLookAtLocation(bot.location, rotation));
}

system.run(() => {
    respawnPracticeBot(getOverworld());
});

// getEntities() can't be called during early world-startup execution, so
// duplicate cleanup is deferred a few ticks and wrapped defensively - it
// must never be able to block the initial bot spawn above.
system.runTimeout(() => {
    try {
        cleanupDuplicateBots();
    } catch (e) {
        console.warn("cleanupDuplicateBots failed:", e);
    }
}, 20);

system.runInterval(() => {
    // The bot no longer auto-respawns if missing - after it dies in a match
    // it stays gone until an admin runs /bpp:botspawn. This loop is only
    // for lobby-idle look behavior now.
    if (!isBotSpawned()) return;

    // The combat AI (bots/ai/difficulty.js) handles the bot's rotation
    // while a match is running - this loop is lobby-idle behavior only.
    if (isPracticeRunning()) return;

    updateLobbyLook();
}, UPDATE_INTERVAL);