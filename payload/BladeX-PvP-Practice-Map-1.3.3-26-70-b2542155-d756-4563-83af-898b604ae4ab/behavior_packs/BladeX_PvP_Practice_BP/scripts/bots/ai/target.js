// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { world } from "@minecraft/server";
import { PLAYER_EYE_HEIGHT } from "../utils.js";
import { BOT_NAMES } from "../../game/constants.js";

const BOT_NAME_SET = new Set(Object.values(BOT_NAMES));

/**
 * Finds the nearest real player to the bot, in the same dimension, within
 * maxRange, with a clear line of sight. Ignores every BladeX_* bot.
 */
export function findTarget(bot, maxRange) {
    let nearest = null;
    let nearestDistSq = Infinity;

    for (const player of world.getAllPlayers()) {
        if (BOT_NAME_SET.has(player.name)) continue;
        if (player.dimension.id !== bot.dimension.id) continue;

        const dx = player.location.x - bot.location.x;
        const dy = player.location.y - bot.location.y;
        const dz = player.location.z - bot.location.z;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq > maxRange * maxRange) continue;
        if (distSq >= nearestDistSq) continue;
        if (!hasLineOfSight(bot, player)) continue;

        nearestDistSq = distSq;
        nearest = player;
    }

    return nearest;
}

/**
 * Raycasts from the bot's eyes toward the target's eyes. If a solid block
 * is hit before reaching the target, the bot can't see (or attack) them.
 */
export function hasLineOfSight(bot, target) {
    try {
        const origin = {
            x: bot.location.x,
            y: bot.location.y + PLAYER_EYE_HEIGHT,
            z: bot.location.z,
        };
        const targetPos = {
            x: target.location.x,
            y: target.location.y + PLAYER_EYE_HEIGHT,
            z: target.location.z,
        };

        const dx = targetPos.x - origin.x;
        const dy = targetPos.y - origin.y;
        const dz = targetPos.z - origin.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (distance === 0) return true;

        const direction = { x: dx / distance, y: dy / distance, z: dz / distance };

        const hit = bot.dimension.getBlockFromRay(origin, direction, {
            maxDistance: distance,
        });

        // No block intercepted the ray before reaching the target = clear LOS.
        return !hit;
    } catch (e) {
        // If getBlockFromRay isn't available or throws, fail open (assume
        // LOS) rather than making the bot permanently blind.
        return true;
    }
}
