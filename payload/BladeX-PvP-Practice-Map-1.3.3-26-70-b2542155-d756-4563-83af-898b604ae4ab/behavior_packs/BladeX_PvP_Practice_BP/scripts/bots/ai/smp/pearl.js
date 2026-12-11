// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system } from "@minecraft/server";
import { equipHeldItem, HELD_SLOT } from "./gear.js";
import { makeSword } from "../gear.js";
import { getLookAtRotation, PLAYER_EYE_HEIGHT } from "../../utils.js";
import { isBotCombatReady } from "../combatGate.js";
import { PEARL_REACH_DISTANCE, PEARL_REACH_COOLDOWN_TICKS, PEARL_START_GRACE_TICKS } from "./settings.js";

const SWAP_BACK_DELAY_TICKS = 10;
const PEARL_AIM_TICKS = 2; // ticks to hold aim before throwing
const WALL_CHECK_DISTANCE = 4; // don't pearl if a solid block is within this many blocks along the aim vector

/**
 * Checks if there's a solid block between the bot and the target within
 * wallCheckDistance blocks. Uses raycast-like stepping to avoid pearling
 * into walls/corners.
 */
export function isBlockedByWall(bot, target) {
    const dx = target.location.x - bot.location.x;
    const dy = target.location.y - bot.location.y;
    const dz = target.location.z - bot.location.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

    const stepX = dx / dist;
    const stepY = dy / dist;
    const stepZ = dz / dist;

    for (let i = 1; i <= WALL_CHECK_DISTANCE; i++) {
        const checkX = Math.floor(bot.location.x + stepX * i);
        const checkY = Math.floor(bot.location.y + stepY * i + PLAYER_EYE_HEIGHT);
        const checkZ = Math.floor(bot.location.z + stepZ * i);

        try {
            const block = bot.dimension.getBlock({ x: checkX, y: checkY, z: checkZ });
            if (block && !block.isAir && !block.isLiquid) {
                return true; // solid block in the way
            }
        } catch (e) {
            // ignore block read errors
        }
    }

    return false;
}

/**
 * Equips a pearl, faces the target, then genuinely throws it via
 * useItemInSlot - a real vanilla ender pearl entity does the actual flying
 * and teleports the bot on landing, same as a real player throwing one.
 * No manual entity-spawning or scripted teleport involved.
 *
 * Sets state.suppressFaceTarget during the aim windup so faceTarget() in
 * the main tick loop doesn't override the aim rotation before the throw.
 */
export function throwPearlAt(bot, target, state, tickCount) {
    const targetPos = {
        x: target.location.x,
        y: target.location.y + PLAYER_EYE_HEIGHT,
        z: target.location.z,
    };

    try {
        bot.setRotation(getLookAtRotation(bot.location, targetPos));
    } catch (e) {
        // facing isn't essential to the mechanic working
    }

    // Lock faceTarget() from overriding our aim during the windup
    state.suppressFaceTarget = true;

    equipHeldItem(bot, "minecraft:ender_pearl");

    state.busyUntilTick = tickCount + SWAP_BACK_DELAY_TICKS + PEARL_AIM_TICKS + 2;

    system.runTimeout(() => {
        if (!isBotCombatReady(bot)) {
            state.suppressFaceTarget = false;
            return;
        }
        try {
            bot.useItemInSlot(HELD_SLOT);
        } catch (e) {
            console.warn("Failed to throw pearl:", e);
        }

        system.runTimeout(() => {
            state.suppressFaceTarget = false;
            if (!isBotCombatReady(bot)) return;
            equipHeldItem(bot, makeSword());
        }, SWAP_BACK_DELAY_TICKS);
    }, PEARL_AIM_TICKS); // 2-tick windup so the rotation actually lands before throwing
}

/**
 * Pearls the bot to the target when they're too far away to chase down
 * normally. Refuses to pearl if a wall is within 4 blocks along the aim
 * vector to avoid wasting pearls into corners.
 */
export function tryPearlToReach(bot, target, capabilities, toggles, state, tickCount, distance) {
    if (!capabilities.pearlToReach || !toggles.pearlToReach) return;
    if (state.busyUntilTick && tickCount < state.busyUntilTick) return;
    if (tickCount < PEARL_START_GRACE_TICKS) return; // walk in at match start, don't pearl immediately
    if (distance < PEARL_REACH_DISTANCE) return;
    if (tickCount - (state.lastPearlReach ?? -Infinity) < PEARL_REACH_COOLDOWN_TICKS) return;
    if (isBlockedByWall(bot, target)) return; // don't pearl into a wall/corner

    state.lastPearlReach = tickCount;
    throwPearlAt(bot, target, state, tickCount);
}

/**
 * Removes any real thrown ender pearl entities still in flight - called
 * when a practice session ends so one doesn't linger around (or land and
 * teleport something) after the match is over.
 */
export function removeThrownPearls(dimension) {
    try {
        const entities = dimension.getEntities({ type: "minecraft:ender_pearl" });
        for (const entity of entities) {
            try {
                entity.remove();
            } catch (e) {
                // entity may already be gone
            }
        }
    } catch (e) {
        console.warn("Failed to clear thrown pearls:", e);
    }
}
