// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, world } from "@minecraft/server";
import { getConfig } from "../game/config.js";
import { getBot, removeBot } from "./manager.js";
import { sendBotToArena, returnBotToLobby } from "./practice.js";
import { LOBBY, PRACTICE_ARENAS } from "../game/locations.js";
import { BOT_NAMES } from "../game/constants.js";
import { startBotAI, stopBotAI } from "./ai/difficulty.js";
import { removeThrownPearls } from "./ai/smp/pearl.js";
import { isPlayerInDuel } from "../game/duelState.js";

const START_DELAY_TICKS = 20; // ~1 second
const START_SOUND = "random.orb";
const JOIN_SOUND = "random.orb";
const END_MESSAGE = "§cPractice Session Ended";
const LEFT_MESSAGE = "§7You left practice.";
const NOT_STARTED_MESSAGE = "§cPractice hasn't been started yet.";
const ALREADY_PRACTICING_MESSAGE = "§cYou're already practicing.";
const BOT_RESPAWN_DELAY_TICKS = 20;

// How close a real player needs to be to the current arena for /bpp:practice
// leave to consider the arena still "occupied" (see stopPractice below).
const ARENA_OCCUPIED_RADIUS = 100;

const BOT_NAME_SET = new Set(Object.values(BOT_NAMES));

// Practice is FFA: multiple players can be in the arena against the one
// shared bot at once (it always attacks whichever of them is nearest).
const practicingPlayers = new Map(); // id -> player
const pendingReturnPlayerIds = new Set(); // players waiting on a post-death respawn

export function isPracticeRunning() {
    return practicingPlayers.size > 0;
}

export function getPracticingPlayers() {
    return [...practicingPlayers.values()];
}

export function startPractice(player) {
    if (practicingPlayers.has(player.id)) {
        throw new Error("You are already practicing.");
    }

    if (isPlayerInDuel(player.id)) {
        throw new Error("You cannot start practice while in a duel.");
    }

    const config = getConfig();
    const arena = PRACTICE_ARENAS[config.arena];

    if (!arena) {
        throw new Error(`Unknown arena '${config.arena}'.`);
    }

    const isFirstPlayer = practicingPlayers.size === 0;
    practicingPlayers.set(player.id, player);

    // Step 1: teleport the joining player into the arena immediately.
    player.teleport(arena.player, {
        dimension: player.dimension,
    });

    if (isFirstPlayer) {
        sendBotToArena(config.arena);
    }

    // Step 2: wait ~1 second, then play the start sound for this player.
    // Players are expected to already have their kit before starting -
    // practice does not load kits for them.
    system.runTimeout(() => {
        if (!practicingPlayers.has(player.id)) return; // left/died during the delay

        player.playSound(START_SOUND);

        if (isFirstPlayer) {
            const bot = getBot();
            if (bot) {
                startBotAI(bot, config.difficulty, config.mode);
            }
        }
    }, START_DELAY_TICKS);

    return true;
}

/**
 * /bpp:practice join - for players joining a session someone else already
 * started. Unlike startPractice, this never kicks off a new session by
 * itself: if nothing is running, the player is told so (and not moved) so
 * they know to use start instead / wait for one.
 */
export function joinPractice(player) {
    if (!isPracticeRunning()) {
        player.sendMessage(NOT_STARTED_MESSAGE);
        return false;
    }

    if (practicingPlayers.has(player.id)) {
        player.sendMessage(ALREADY_PRACTICING_MESSAGE);
        return false;
    }

    if (isPlayerInDuel(player.id)) {
        player.sendMessage("§cYou cannot join practice while in a duel.");
        return false;
    }

    const config = getConfig();
    const arena = PRACTICE_ARENAS[config.arena];

    if (!arena) {
        player.sendMessage(NOT_STARTED_MESSAGE);
        return false;
    }

    practicingPlayers.set(player.id, player);

    player.teleport(arena.player, {
        dimension: player.dimension,
    });

    system.runTimeout(() => {
        if (!practicingPlayers.has(player.id)) return; // left/died during the delay
        player.playSound(JOIN_SOUND);
    }, START_DELAY_TICKS);

    return true;
}

/**
 * Manual end via /bpp:practice leave. The requesting player always gets
 * teleported back to spawn - but the session (bot AI, everyone else) only
 * actually ends once no real player is left within ARENA_OCCUPIED_RADIUS of
 * the current arena, regardless of what the tracked player set looks like.
 */
export function stopPractice(player) {
    if (!practicingPlayers.has(player.id)) return false;

    practicingPlayers.delete(player.id);

    const config = getConfig();
    const arena = PRACTICE_ARENAS[config.arena];
    // exclude the leaving player themselves - they haven't moved yet at
    // this point, so without this they'd always count as "still there".
    const arenaOccupied = arena && isArenaOccupied(arena.player, player.id);

    if (!arenaOccupied) {
        const remainingTracked = [...practicingPlayers.values()];
        practicingPlayers.clear();
        stopBotAI();
        returnBotToLobby(); // bot moves first - visual fix

        for (const p of remainingTracked) {
            try {
                p.sendMessage(END_MESSAGE);
            } catch (e) {
                // ignore - player may already be invalid
            }
        }
    }

    player.sendMessage(LEFT_MESSAGE);
    player.teleport(LOBBY.playerSpawn, {
        dimension: world.getDimension("overworld"),
        facingLocation: LOBBY.playerFacing,
    });

    return true;
}

/**
 * True if any practicing player, other than excludePlayerId, is still
 * within ARENA_OCCUPIED_RADIUS of the given arena center, in the
 * overworld. Random non-practicing players wandering into the arena no
 * longer keep the session alive.
 */
function isArenaOccupied(arenaCenter, excludePlayerId) {
    for (const p of practicingPlayers.values()) {
        if (p.id === excludePlayerId) continue;
        if (!p.dimension || p.dimension.id !== "minecraft:overworld") continue;

        const dx = p.location.x - arenaCenter.x;
        const dy = p.location.y - arenaCenter.y;
        const dz = p.location.z - arenaCenter.z;

        if (dx * dx + dy * dy + dz * dz <= ARENA_OCCUPIED_RADIUS * ARENA_OCCUPIED_RADIUS) {
            return true;
        }
    }

    return false;
}

// ==========================================
// Match-end detection: bot death or a practicing player's death
// ==========================================

world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
    const bot = getBot();

    // A practicing player died: remove just them (others keep practicing).
    // They can't be teleported until they respawn, so that happens via the
    // playerSpawn listener below.
    if (practicingPlayers.has(deadEntity.id)) {
        const player = practicingPlayers.get(deadEntity.id);
        practicingPlayers.delete(deadEntity.id);

        try {
            player.sendMessage(END_MESSAGE);
        } catch (e) {
            // player entity may be briefly invalid right at death
        }

        pendingReturnPlayerIds.add(deadEntity.id);

        if (practicingPlayers.size === 0) {
            stopBotAI();
            returnBotToLobby();
        }

        return;
    }

    // The shared bot died: it leaves the game entirely (rather than
    // auto-respawning) - /bpp:botspawn is now the only way to bring it
    // back. This cleanup always runs, whether or not a practice session was
    // active - previously this was gated on practicingPlayers.size > 0, so
    // an admin /kill-ing the idle lobby bot never actually removed it,
    // leaving isBotSpawned() stuck true and /bpp:botspawn permanently
    // refusing with "already in the world".
    if (bot && deadEntity.id === bot.id) {
        const players = [...practicingPlayers.values()];
        practicingPlayers.clear();
        stopBotAI();

        for (const player of players) {
            try {
                player.sendMessage(END_MESSAGE);
            } catch (e) {
                // ignore
            }
        }

        world.sendMessage("§eBladeX_Bot left the game");

        system.runTimeout(() => {
            removeThrownPearls(bot.dimension);
            removeBot();

            for (const player of players) {
                if (player?.isValid) {
                    player.teleport(LOBBY.playerSpawn, {
                        dimension: world.getDimension("overworld"),
                        facingLocation: LOBBY.playerFacing,
                    });
                }
            }
        }, BOT_RESPAWN_DELAY_TICKS);
    }
});

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (initialSpawn) return;
    if (!pendingReturnPlayerIds.has(player.id)) return;

    pendingReturnPlayerIds.delete(player.id);

    player.teleport(LOBBY.playerSpawn, {
        dimension: world.getDimension("overworld"),
        facingLocation: LOBBY.playerFacing,
    });
});

// A player disconnecting entirely (not using /bpp:practice leave) needs the
// same cleanup - without it, their entry in practicingPlayers/
// pendingReturnPlayerIds lingers forever: inflating the practicing count so
// the arena never reads as "empty" for whoever's left, and making them
// appear to still be "in practice" if they reconnect, even though they're
// standing in the lobby.
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    pendingReturnPlayerIds.delete(playerId);

    if (!practicingPlayers.has(playerId)) return;

    practicingPlayers.delete(playerId);

    if (practicingPlayers.size === 0) {
        stopBotAI();
        returnBotToLobby();
    }
});
