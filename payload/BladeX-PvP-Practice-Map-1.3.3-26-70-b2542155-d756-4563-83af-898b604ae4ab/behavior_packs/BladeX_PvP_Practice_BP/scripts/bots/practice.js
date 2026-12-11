// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { GameMode } from "@minecraft/server";
import { getBot, isBotSpawned, removeBot, spawnBot } from "./manager.js";
import { LOBBY, PRACTICE_ARENAS } from "../game/locations.js";
import { clearBotGear } from "./ai/gear.js";
import { removeThrownPearls } from "./ai/smp/pearl.js";

export function spawnLobbyBot(dimension) {
    if (isBotSpawned()) return getBot();

    const bot = spawnBot(
        {
            x: LOBBY.practiceBot.x,
            y: LOBBY.practiceBot.y,
            z: LOBBY.practiceBot.z,
        },
        dimension
    );

    bot.setGameMode(GameMode.Creative);

    bot.lookAtLocation({
        x: LOBBY.playerSpawn.x,
        y: LOBBY.playerSpawn.y,
        z: LOBBY.playerSpawn.z,
    });

    return bot;
}

export function sendBotToArena(arenaName) {
    const bot = getBot();
    if (!bot) return false;

    const arena = PRACTICE_ARENAS[arenaName];
    if (!arena) return false;

    bot.teleport(
        {
            x: arena.bot.x,
            y: arena.bot.y,
            z: arena.bot.z,
        },
        {
            dimension: bot.dimension,
        }
    );

    bot.setGameMode(GameMode.Survival);

    return true;
}

export function returnBotToLobby() {
    const bot = getBot();
    if (!bot) return false;

    bot.stopMoving();
    bot.stopBuild?.();
    bot.stopBreakingBlock?.();
    bot.stopInteracting?.();
    bot.stopUsingItem?.();
    bot.stopSwimming?.();
    bot.stopGliding?.();

    clearBotGear(bot);
    removeThrownPearls(bot.dimension);

    bot.teleport(
        {
            x: LOBBY.practiceBot.x,
            y: LOBBY.practiceBot.y,
            z: LOBBY.practiceBot.z,
        },
        {
            dimension: bot.dimension,
        }
    );

    bot.setGameMode(GameMode.Creative);

    bot.lookAtLocation({
        x: LOBBY.playerSpawn.x,
        y: LOBBY.playerSpawn.y,
        z: LOBBY.playerSpawn.z,
    });

    return true;
}

export function respawnPracticeBot(dimension) {
    if (isBotSpawned()) return getBot();

    return spawnLobbyBot(dimension);
}

export function resetPracticeBot(dimension) {
    removeBot();
    return spawnLobbyBot(dimension);
}