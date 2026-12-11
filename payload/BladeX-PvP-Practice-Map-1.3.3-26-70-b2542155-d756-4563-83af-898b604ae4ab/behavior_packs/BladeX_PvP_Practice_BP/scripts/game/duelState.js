// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, world } from "@minecraft/server";

// ── Outgoing requests ──
// Map<senderId, DuelRequest>
const outgoing = new Map();

// ── Active duels ──
// Map<duelId, ActiveDuel>
const activeDuels = new Map();

let nextDuelId = 1;

const REQUEST_EXPIRY_TICKS = 20 * 60 * 3; // 3 minutes

// ── Request API ──

export function sendDuelRequest(sender, target, config) {
    if (outgoing.has(sender.id)) {
        return { ok: false, reason: "You already have a pending duel request." };
    }

    const request = {
        senderId: sender.id,
        senderName: sender.name,
        targetId: target.id,
        targetName: target.name,
        gamemode: config.gamemode,
        difficulty: config.difficulty,
        map: config.map,
        bestOf: config.bestOf,
        expiryTick: system.currentTick + REQUEST_EXPIRY_TICKS,
    };

    outgoing.set(sender.id, request);
    return { ok: true, request };
}

export function getOutgoingRequest(senderId) {
    return outgoing.get(senderId) ?? null;
}

export function cancelRequest(senderId) {
    return outgoing.delete(senderId);
}

export function removeRequestByTarget(targetId) {
    for (const [sid, req] of outgoing) {
        if (req.targetId === targetId) {
            outgoing.delete(sid);
            return req;
        }
    }
    return null;
}

export function findRequestToTarget(targetId) {
    for (const req of outgoing.values()) {
        if (req.targetId === targetId) return req;
    }
    return null;
}

// ── Expiry cleanup ──

system.runInterval(() => {
    const now = system.currentTick;
    const expired = [];

    for (const [sid, req] of outgoing) {
        if (now >= req.expiryTick) {
            expired.push(sid);
        }
    }

    for (const sid of expired) {
        const req = outgoing.get(sid);
        outgoing.delete(sid);

        const sender = world.getPlayers({ name: req.senderName })[0];
        if (sender) {
            sender.sendMessage("§cYour duel request to §f" + req.targetName + " §cexpired.");
        }
    }
}, 20); // check every second

// ── Active duel API ──

export function createDuel(data) {
    const id = nextDuelId++;
    const duel = {
        id,
        type: data.type,               // "bot" | "player"
        gamemode: data.gamemode,
        difficulty: data.difficulty,
        map: data.map,
        bestOf: data.bestOf,
        currentRound: 1,
        player1Score: 0,
        player2Score: 0,
        player1: data.player1,         // host / bot-duel player
        player2: data.player2,         // acceptor / bot name
        botName: data.botName ?? null,
        startedAt: system.currentTick,
        ended: false,
        pearlCleanupInterval: null,
    };
    activeDuels.set(id, duel);
    return duel;
}

export function getDuel(id) {
    return activeDuels.get(id) ?? null;
}

export function getActiveDuelForPlayer(playerId) {
    for (const duel of activeDuels.values()) {
        if (duel.ended) continue;
        if (duel.player1?.id === playerId) return duel;
        if (duel.player2?.id === playerId) return duel;
    }
    return null;
}

export function endDuel(id) {
    const duel = activeDuels.get(id);
    if (duel) duel.ended = true;
}

export function removeDuel(id) {
    activeDuels.delete(id);
}

export function getAllActiveDuels() {
    return [...activeDuels.values()].filter((d) => !d.ended);
}

// ── Helpers ──

export function isPlayerInDuel(playerId) {
    return getActiveDuelForPlayer(playerId) !== null;
}

export function isMapInUse(mapKey) {
    for (const duel of activeDuels.values()) {
        if (duel.ended) continue;
        if (duel.map === mapKey) return true;
    }
    return false;
}

export function areAllArenasOccupied(availableMaps) {
    for (const mapKey of availableMaps) {
        if (!isMapInUse(mapKey)) return false;
    }
    return true;
}
