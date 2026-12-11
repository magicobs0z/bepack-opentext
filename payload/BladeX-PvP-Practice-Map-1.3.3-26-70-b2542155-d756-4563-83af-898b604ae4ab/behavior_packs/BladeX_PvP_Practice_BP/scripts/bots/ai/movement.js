// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system } from "@minecraft/server";
import { getLookAtRotation, getLookAtLocation, PLAYER_EYE_HEIGHT } from "../utils.js";
import {
    JUMP_TO_REACH_DISTANCE,
    STRAFE_SWITCH_TICKS,
    JUMP_RESET_COOLDOWN_TICKS,
    SNEAK_HIT_RANGE,
    SNEAK_HIT_COOLDOWN_TICKS,
    AGGRO_FOLLOW_DISTANCE,
    AGGRO_FOLLOW_TOLERANCE,
} from "./settings.js";

/**
 * Rotates the bot to face the target. For "hacker" difficulty, leads the
 * shot slightly based on the target's current velocity.
 */
export function faceTarget(bot, target, settings) {
    let targetPos = {
        x: target.location.x,
        y: target.location.y + PLAYER_EYE_HEIGHT,
        z: target.location.z,
    };

    if (settings.predictiveAim) {
        try {
            const v = target.getVelocity();
            const lead = 3; // ticks of lead
            targetPos = {
                x: targetPos.x + v.x * lead,
                y: targetPos.y + v.y * lead,
                z: targetPos.z + v.z * lead,
            };
        } catch (e) {
            // predictive aim isn't available - fall back to direct aim
        }
    }

    const rotation = getLookAtRotation(bot.location, targetPos);
    bot.setRotation(rotation);
    bot.lookAtLocation(getLookAtLocation(bot.location, rotation));
}

/**
 * Closes distance to the target. Beyond JUMP_TO_REACH_DISTANCE, difficulties
 * with jumpToReach will jump-sprint in; once close, sprinting stops so
 * strafing/attacking can take over. If a cobweb is directly in the path,
 * sidesteps around it (left or right) instead of walking straight through.
 */
export function approach(bot, target, settings, distance) {
    const destination = computeApproachDestination(bot, target);

    if (settings.jumpToReach && distance > JUMP_TO_REACH_DISTANCE) {
        bot.isSprinting = true;
        if (bot.isOnGround) bot.jump();
        bot.moveToLocation(destination, { speed: 1 });
        return;
    }

    bot.isSprinting = distance > settings.reach;
    bot.moveToLocation(destination, { speed: 1 });
}

/**
 * True if there's a cobweb at (x, z) at either feet or head height - a web
 * only at head level in the path was previously invisible to these checks
 * since they only looked at foot level.
 */
function isWebAtColumn(bot, x, y, z) {
    try {
        const feet = bot.dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
        if (feet?.typeId === "minecraft:web") return true;

        const head = bot.dimension.getBlock({ x: Math.floor(x), y: Math.floor(y) + 1, z: Math.floor(z) });
        return head?.typeId === "minecraft:web";
    } catch (e) {
        return false;
    }
}

/**
 * Straight-line destination toward the target, unless a cobweb sits
 * directly in the path - in that case, offsets sideways (left or right,
 * picked by a coin flip) so the bot walks around it instead of into it.
 * Checks a couple of steps ahead, not just the very next block, so it
 * reacts before it's already adjacent to the web.
 */
function computeApproachDestination(bot, target) {
    const destination = {
        x: target.location.x,
        y: target.location.y,
        z: target.location.z,
    };

    const dx = target.location.x - bot.location.x;
    const dz = target.location.z - bot.location.z;
    const dist2d = Math.sqrt(dx * dx + dz * dz);

    if (dist2d < 0.01) return destination;

    const dirX = dx / dist2d;
    const dirZ = dz / dist2d;

    let blockedByWeb = false;
    for (const stepsAhead of [1, 2]) {
        if (isWebAtColumn(bot, bot.location.x + dirX * stepsAhead, bot.location.y, bot.location.z + dirZ * stepsAhead)) {
            blockedByWeb = true;
            break;
        }
    }

    if (!blockedByWeb) return destination;

    // perpendicular to the direction of travel, offset a couple blocks
    const perpX = -dirZ;
    const perpZ = dirX;
    const side = Math.random() < 0.5 ? 1 : -1;

    return {
        x: destination.x + perpX * side * 2,
        y: destination.y,
        z: destination.z + perpZ * side * 2,
    };
}

/**
 * Checks whether moving `direction` (1 = current strafe direction, -1 =
 * the other way) would step the bot into a cobweb (feet or head height),
 * using the same perpendicular-to-target math as computeApproachDestination.
 */
function wouldStrafeIntoWeb(bot, target, direction) {
    const dx = target.location.x - bot.location.x;
    const dz = target.location.z - bot.location.z;
    const dist2d = Math.sqrt(dx * dx + dz * dz);
    if (dist2d < 0.01) return false;

    const perpX = -(dz / dist2d);
    const perpZ = dx / dist2d;

    return isWebAtColumn(
        bot,
        bot.location.x + perpX * direction,
        bot.location.y,
        bot.location.z + perpZ * direction
    );
}

/**
 * Strafes left/right around the target while in attack range. Intensity
 * (0-1) scales both how far the bot drifts and how often it switches
 * direction feels noticeable, and comes straight from AI_DIFFICULTIES. If
 * the current direction would step into a cobweb, flips to the other side
 * instead of walking into it.
 */
export function strafe(bot, target, settings, state) {
    if (!settings.strafeIntensity) return;

    state.strafeTimer = (state.strafeTimer ?? 0) + 1;

    if (state.strafeTimer >= STRAFE_SWITCH_TICKS) {
        state.strafeTimer = 0;
        state.strafeDirection = (state.strafeDirection ?? 1) * -1;
    }

    let direction = state.strafeDirection ?? 1;

    if (wouldStrafeIntoWeb(bot, target, direction)) {
        direction = -direction;
        state.strafeDirection = direction;
    }

    const leftRight = direction * settings.strafeIntensity;
    bot.moveRelative(leftRight, 0, settings.strafeIntensity);
}

/**
 * Steps directly backward, away from the target - used for the real s-tap
 * (see trySTapBackpedal below), and kept as its own function since it's
 * driven by attack.js rather than a per-tick chance check like the others.
 */
export function retreat(bot) {
    bot.isSprinting = false;
    bot.moveRelative(0, -1, 1);
}

/**
 * Full-aggro movement (hard/hacker only): keeps strafing left/right hard
 * like `strafe()`, but also nudges forward/backward to hold roughly
 * AGGRO_FOLLOW_DISTANCE blocks from the target instead of walking straight
 * into them the way a plain approach() would.
 */
export function aggroStrafe(bot, target, settings, state, distance) {
    bot.isSprinting = true;

    state.strafeTimer = (state.strafeTimer ?? 0) + 1;

    if (state.strafeTimer >= STRAFE_SWITCH_TICKS) {
        state.strafeTimer = 0;
        state.strafeDirection = (state.strafeDirection ?? 1) * -1;
    }

    let direction = state.strafeDirection ?? 1;

    if (wouldStrafeIntoWeb(bot, target, direction)) {
        direction = -direction;
        state.strafeDirection = direction;
    }

    const leftRight = direction * settings.strafeIntensity;

    let forward = 0;
    if (distance > AGGRO_FOLLOW_DISTANCE + AGGRO_FOLLOW_TOLERANCE) {
        forward = 1;
    } else if (distance < AGGRO_FOLLOW_DISTANCE - AGGRO_FOLLOW_TOLERANCE) {
        forward = -1;
    }

    bot.moveRelative(leftRight, forward, 1);
}

/**
 * Occasionally jumps mid-fight to break sprint/attack timing patterns
 * ("jump resets"). Frequency scales with settings.jumpResets (0 = never).
 */
export function tryJumpReset(bot, settings, state, tickCount) {
    if (!settings.jumpResets) return;
    if (!bot.isOnGround) return;
    if (tickCount - (state.lastJumpReset ?? -Infinity) < JUMP_RESET_COOLDOWN_TICKS) return;

    // higher jumpResets tier = more frequent resets
    if (Math.random() > 0.05 * settings.jumpResets) return;

    bot.jump();
    state.lastJumpReset = tickCount;
}

/**
 * Briefly crouches when close to the target ("sneak hit"). Only while
 * grounded, and only within SNEAK_HIT_RANGE - not a general-purpose tic,
 * it's meant to look like a deliberate close-range technique.
 */
export function trySneakHit(bot, settings, state, tickCount, distance) {
    if (!settings.sneakHit) return;
    if (!bot.isOnGround) return;
    if (distance > SNEAK_HIT_RANGE) return;
    if (tickCount - (state.lastSneakHit ?? -Infinity) < SNEAK_HIT_COOLDOWN_TICKS) return;
    if (Math.random() > 0.15) return;

    try {
        bot.isSneaking = true;
    } catch (e) {
        return;
    }

    state.lastSneakHit = tickCount;

    system.runTimeout(() => {
        try {
            bot.isSneaking = false;
        } catch (e) {
            // bot may have despawned/died between the crouch and this callback
        }
    }, 2);
}
