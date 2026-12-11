// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { GameMode, world } from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";

export const BOT_NAME = "BladeX_Bot";

let bot = null;

/**
 * Removes any stray entities matching BOT_NAME that aren't the tracked bot.
 * Guards against duplicates left behind by a script reload or a crash that
 * skipped cleanup.
 */
export function cleanupDuplicateBots() {
    for (const dimensionId of ["overworld", "nether", "the_end"]) {
        try {
            const dimension = world.getDimension(dimensionId);
            const entities = dimension.getEntities({ name: BOT_NAME });

            for (const entity of entities) {
                if (bot && entity.id === bot.id) continue;
                entity.remove();
            }
        } catch (e) {
            console.warn(`cleanupDuplicateBots failed for ${dimensionId}:`, e);
        }
    }
}

export function spawnBot(location, dimension) {
    if (isBotSpawned()) {
        throw new Error(`${BOT_NAME} is already spawned.`);
    }

    bot = spawnSimulatedPlayer(
        {
            x: location.x,
            y: location.y,
            z: location.z,
            dimension,
        },
        BOT_NAME,
        GameMode.Survival
    );

    return bot;
}

export function getBot() {
    return isBotSpawned() ? bot : null;
}

export function removeBot() {
    if (!isBotSpawned()) {
        bot = null;
        return false;
    }

    try {
        bot.remove();
    } finally {
        bot = null;
    }

    return true;
}

export function isBotSpawned() {
    return bot !== null && bot.isValid;
}