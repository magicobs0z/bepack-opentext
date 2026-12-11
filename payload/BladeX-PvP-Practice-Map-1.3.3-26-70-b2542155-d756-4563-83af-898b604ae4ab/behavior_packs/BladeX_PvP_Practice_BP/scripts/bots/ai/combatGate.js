// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { GameMode } from "@minecraft/server";

let combatActive = false;

export function setCombatActive(active) {
    combatActive = active;
}

export function isCombatActive() {
    return combatActive;
}

/**
 * True if the bot is still in a valid combat state: alive, in Survival
 * mode, and combat hasn't been stopped. Used to guard deferred timeouts
 * so they don't fire after a match ends and the bot is back in the lobby.
 *
 * NOTE: getGameMode() may not be available on SimulatedPlayer (gametest
 * module) — if it throws, we fall through to the combatActive check rather
 * than blocking everything. The spawn code already ensures Survival mode.
 */
export function isBotCombatReady(bot) {
    if (!bot?.isValid) return false;
    try {
        if (bot.getGameMode() !== GameMode.Survival) return false;
    } catch (e) {
        // getGameMode may not be available on SimulatedPlayer - don't block
    }
    return combatActive;
}
