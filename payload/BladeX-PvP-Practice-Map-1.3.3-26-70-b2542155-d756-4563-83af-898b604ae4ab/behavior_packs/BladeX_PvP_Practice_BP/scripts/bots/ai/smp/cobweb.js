// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system } from "@minecraft/server";
import { equipHeldItem } from "./gear.js";
import { makeSword } from "../gear.js";
import { throwPearlAt } from "./pearl.js";
import { isBotCombatReady } from "../combatGate.js";
import { PRACTICE_ARENAS } from "../../../game/locations.js";
import {
    COBWEB_PLACE_COOLDOWN_TICKS,
    COBWEB_PLACE_RANGE,
    WATER_ESCAPE_HOLD_TICKS,
} from "./settings.js";

// Bedrock's internal id for cobwebs (both block and item form) is "web".
const COBWEB_ID = "minecraft:web";
const AIR_ID = "minecraft:air";
const COBWEB_HOLD_TICKS = 4; // how long the bot visibly holds the web before placing it
const SLOWED_VELOCITY_THRESHOLD = 0.08; // was 0.05 - a head-only web slows horizontal speed less than a feet web, so needed loosening
const BIG_ARENA_CHECK_RADIUS = 300; // generous, since "big" is an isolated void arena far from everything else

/**
 * True while the bot is in (or near) the "big" arena - no block placement
 * is allowed there at all, so this gates both offensive cobweb placement
 * and water-escape.
 */
function isInBigArena(bot) {
    const big = PRACTICE_ARENAS.big;
    if (!big) return false;

    const dx = bot.location.x - big.player.x;
    const dz = bot.location.z - big.player.z;

    return Math.sqrt(dx * dx + dz * dz) <= BIG_ARENA_CHECK_RADIUS;
}

function blockAt(entity, x, y, z) {
    try {
        return entity.dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
    } catch (e) {
        return undefined;
    }
}

/**
 * True if the position has a solid (non-air) block directly below it, or
 * touching one of its 4 orthogonal sides - i.e. placing a web there would
 * actually be anchored to something instead of floating in open air.
 */
function hasNearbySupport(bot, pos) {
    const below = blockAt(bot, pos.x, pos.y - 1, pos.z);
    if (below && below.typeId !== AIR_ID) return true;

    const sides = [
        { x: 1, z: 0 },
        { x: -1, z: 0 },
        { x: 0, z: 1 },
        { x: 0, z: -1 },
    ];

    for (const side of sides) {
        const block = blockAt(bot, pos.x + side.x, pos.y, pos.z + side.z);
        if (block && block.typeId !== AIR_ID) return true;
    }

    return false;
}

/**
 * The body positions a standing entity's hitbox and immediate head-space
 * occupy: feet, head, and one block above the head - the extra level
 * catches a web sitting just above head height (e.g. from an overhang or
 * a slightly-misaligned placement) that would otherwise only be caught by
 * the velocity-based nearby check, which is a weaker signal for
 * head-height webs specifically (they slow horizontal movement less than
 * a feet-level web does).
 */
function bodyPositions(entity) {
    const lower = {
        x: Math.floor(entity.location.x),
        y: Math.floor(entity.location.y),
        z: Math.floor(entity.location.z),
    };
    return [lower, { ...lower, y: lower.y + 1 }, { ...lower, y: lower.y + 2 }];
}

function samePos(a, b) {
    return a.x === b.x && a.y === b.y && a.z === b.z;
}

/**
 * Occasionally webs the target's feet when close enough. Cadence is a flat
 * ~10s cooldown (COBWEB_PLACE_COOLDOWN_TICKS) rather than a low-probability
 * roll, so it lands predictably instead of clustering/going quiet. Refuses
 * to place if it would land on the bot's own body, or if there's nothing
 * solid nearby to anchor it (floating webs in open air).
 */
export function tryPlaceCobwebOnTarget(bot, target, capabilities, toggles, state, tickCount, distance) {
    if (!capabilities.placeCobwebs || !toggles.cobwebs) return;
    if (state.busyUntilTick && tickCount < state.busyUntilTick) return;
    if (distance > COBWEB_PLACE_RANGE) return;
    if (tickCount - (state.lastCobwebPlace ?? -Infinity) < COBWEB_PLACE_COOLDOWN_TICKS) return;
    if (isInBigArena(bot)) return; // no block placement allowed in the big arena

    const pos = {
        x: Math.floor(target.location.x),
        y: Math.floor(target.location.y),
        z: Math.floor(target.location.z),
    };

    // never place on a block the bot's own body (feet or head) occupies -
    // can happen at very close range, and would trap the bot instead.
    const botBody = bodyPositions(bot);
    if (botBody.some((b) => samePos(b, pos))) return;

    if (!hasNearbySupport(bot, pos)) return;

    state.lastCobwebPlace = tickCount;

    placeCobwebWithAnimation(bot, pos, state, tickCount);
}

/**
 * Shared "hold the web, then place it" sequence used for offensive cobweb
 * placement, so the bot visibly carries the item instead of a web just
 * appearing out of nowhere.
 */
export function placeCobwebWithAnimation(bot, pos, state, tickCount, holdTicks = COBWEB_HOLD_TICKS) {
    state.busyUntilTick = Math.max(state.busyUntilTick ?? 0, tickCount + holdTicks + 4);

    equipHeldItem(bot, COBWEB_ID);

    system.runTimeout(() => {
        if (!isBotCombatReady(bot)) return;
        try {
            bot.dimension.runCommand(`setblock ${pos.x} ${pos.y} ${pos.z} web`);
        } catch (e) {
            console.warn("Failed to place cobweb:", e);
        }

        system.runTimeout(() => {
            if (!isBotCombatReady(bot)) return;
            equipHeldItem(bot, makeSword());
        }, 4);
    }, holdTicks);
}

/**
 * All of the bot's own body positions (feet/head/near-head) that are
 * currently webbed - direct overlap always counts as "stuck", regardless
 * of distance math, since the bot's body occupying the same block as the
 * web is the definition of being stuck in it.
 */
function webbedBodyPositions(bot) {
    return bodyPositions(bot).filter((pos) => blockAt(bot, pos.x, pos.y, pos.z)?.typeId === COBWEB_ID);
}

/**
 * Webbed positions in a small neighborhood around the bot - centered at
 * roughly chest height (feet+1) rather than feet, so a radius of 1 still
 * reaches from feet up through near-head without needing a wide search.
 * Used only for the "not directly stuck, but nearby and slowed" trigger,
 * kept deliberately tight (immediately-adjacent blocks only) rather than
 * casting a wide net.
 */
function nearbyWebbedPositions(bot, radius) {
    const bx = Math.floor(bot.location.x);
    const centerY = Math.floor(bot.location.y) + 1;
    const bz = Math.floor(bot.location.z);
    const found = [];

    for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
            for (let dz = -radius; dz <= radius; dz++) {
                const pos = { x: bx + dx, y: centerY + dy, z: bz + dz };
                const block = blockAt(bot, pos.x, pos.y, pos.z);
                if (block?.typeId === COBWEB_ID) found.push(pos);
            }
        }
    }

    return found;
}

function isVelocityAbnormallySlow(bot) {
    try {
        const v = bot.getVelocity();
        const horizontalSpeed = Math.sqrt(v.x * v.x + v.z * v.z);
        return horizontalSpeed > 0 && horizontalSpeed < SLOWED_VELOCITY_THRESHOLD;
    } catch (e) {
        return false;
    }
}

/**
 * If the bot is directly in a cobweb (feet, head, or just above), OR one
 * is immediately next to it and the bot's own velocity suggests it's
 * being slowed by it, escapes via whichever method is configured,
 * targeting whichever block(s) are actually webbed - wherever they are
 * relative to the bot, not just assumed to be at its feet. Sets
 * state.busyUntilTick for the duration - the shared tick loop in
 * difficulty.js skips normal movement/attack while that's active, so this
 * never fights with combat for control of the held item.
 */
export function tryEscapeCobweb(bot, target, capabilities, toggles, state, tickCount) {
    if (!capabilities.escapeCobwebs) return false;
    if (state.busyUntilTick && tickCount < state.busyUntilTick) return false;

    let webPositions = webbedBodyPositions(bot);

    if (webPositions.length === 0 && isVelocityAbnormallySlow(bot)) {
        const nearby = nearbyWebbedPositions(bot, 1);
        if (nearby.length > 0) webPositions = [nearby[0]];
    }

    if (webPositions.length === 0) return false;

    // Water-escape places blocks (water/air) - not allowed in the big
    // arena. Pearl-escape doesn't place anything, so it's unaffected.
    if (toggles.escapeMethod === "water" && !isInBigArena(bot)) {
        performWaterEscape(bot, webPositions, state, tickCount);
        return true;
    }

    if (toggles.escapeMethod === "pearl") {
        performPearlEscape(bot, target, state, tickCount);
        return true;
    }

    return false;
}

/**
 * Full natural-looking bucket sequence: look at the actual webbed
 * position(s) (wherever they are - below, beside, or at head height),
 * equip water bucket, pour (replaces the web with water), hold for ~0.6s,
 * scoop it back up (water -> air, bucket -> water bucket again), then
 * re-equip the sword.
 */
function performWaterEscape(bot, webPositions, state, tickCount) {
    const windup = 4;
    const scoopDelay = 4;
    const swapBackDelay = 4;
    state.busyUntilTick = tickCount + windup + WATER_ESCAPE_HOLD_TICKS + scoopDelay + swapBackDelay;

    // look toward whichever webbed position is being poured on, wherever
    // it actually is relative to the bot (was previously always down,
    // which looked wrong for a web beside the bot instead of under it).
    try {
        const target = webPositions[0];
        const dx = target.x + 0.5 - bot.location.x;
        const dy = target.y + 0.5 - bot.location.y;
        const dz = target.z + 0.5 - bot.location.z;
        const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
        const horizontalDist = Math.sqrt(dx * dx + dz * dz) || 0.001;
        const pitch = (Math.atan2(-dy, horizontalDist) * 180) / Math.PI;
        bot.setRotation({ x: pitch, y: yaw });
    } catch (e) {
        // rotation isn't essential to the mechanic actually working
    }

    equipHeldItem(bot, "minecraft:water_bucket");

    system.runTimeout(() => {
        if (!isBotCombatReady(bot)) return;
        for (const pos of webPositions) {
            try {
                bot.dimension.runCommand(`setblock ${pos.x} ${pos.y} ${pos.z} water`);
            } catch (e) {
                console.warn("Water-escape setblock (pour) failed:", e);
            }
        }

        equipHeldItem(bot, "minecraft:bucket"); // poured out, matches real vanilla mechanic

        system.runTimeout(() => {
            if (!isBotCombatReady(bot)) return;
            for (const pos of webPositions) {
                try {
                    bot.dimension.runCommand(`setblock ${pos.x} ${pos.y} ${pos.z} air`);
                } catch (e) {
                    console.warn("Water-escape setblock (scoop) failed:", e);
                }
            }

            equipHeldItem(bot, "minecraft:water_bucket"); // scooped back up

            system.runTimeout(() => {
                if (!isBotCombatReady(bot)) return;
                equipHeldItem(bot, makeSword());
            }, swapBackDelay);
        }, WATER_ESCAPE_HOLD_TICKS);
    }, windup);
}

/**
 * Escapes by throwing a (visual) ender pearl at the target's position and
 * teleporting there once it "lands" - see pearl.js's throwPearlAt for the
 * shared throw-animation helper.
 */
function performPearlEscape(bot, target, state, tickCount) {
    throwPearlAt(bot, target, state, tickCount);
}

const FIRE_ESCAPE_COOLDOWN_TICKS = 40;

/**
 * If the bot is on fire, places water at its feet to extinguish it,
 * then scoops it back up. Same bucket sequence as cobweb water escape.
 * Returns true if fire was detected and escape initiated.
 */
export function tryExtinguishFire(bot, state, tickCount) {
    // Fire is highest priority — bypasses busy state
    if (tickCount - (state.lastFireEscape ?? -Infinity) < FIRE_ESCAPE_COOLDOWN_TICKS) return false;
    if (isInBigArena(bot)) return false;

    let isOnFire = false;
    try {
        isOnFire = bot.isOnFire;
    } catch (e) {
        return false;
    }

    if (!isOnFire) return false;

    state.lastFireEscape = tickCount;
    performSelfWaterEscape(bot, state, tickCount);
    return true;
}

/**
 * Places water at the bot's feet, holds briefly, then removes it.
 * Same pattern as performWaterEscape but targets the bot's own position.
 */
function performSelfWaterEscape(bot, state, tickCount) {
    const windup = 2;
    const holdTicks = 6;
    const scoopDelay = 4;
    const swapBackDelay = 4;
    state.busyUntilTick = tickCount + windup + holdTicks + scoopDelay + swapBackDelay;

    // Place water at bot's body level (y+1), not ground level, so it
    // occupies the air block the bot is standing in rather than replacing
    // the floor beneath it.
    const pos = {
        x: Math.floor(bot.location.x),
        y: Math.floor(bot.location.y) + 1,
        z: Math.floor(bot.location.z),
    };

    equipHeldItem(bot, "minecraft:water_bucket");

    system.runTimeout(() => {
        if (!isBotCombatReady(bot)) return;
        try {
            bot.dimension.runCommand(`setblock ${pos.x} ${pos.y} ${pos.z} water`);
        } catch (e) {
            console.warn("Fire-extinguish setblock (pour) failed:", e);
        }

        equipHeldItem(bot, "minecraft:bucket");

        system.runTimeout(() => {
            if (!isBotCombatReady(bot)) return;
            try {
                bot.dimension.runCommand(`setblock ${pos.x} ${pos.y} ${pos.z} air`);
            } catch (e) {
                console.warn("Fire-extinguish setblock (scoop) failed:", e);
            }

            equipHeldItem(bot, "minecraft:water_bucket");

            system.runTimeout(() => {
                if (!isBotCombatReady(bot)) return;
                equipHeldItem(bot, makeSword());
            }, swapBackDelay);
        }, holdTicks);
    }, windup);
}

/**
 * Used by the SMP orchestrator: the bot can't hit the target while their
 * whole hitbox (both feet and head level) is covered in cobwebs - it just
 * doesn't attack that tick. As soon as only part of them is webbed (or
 * none), attacking is allowed again as normal.
 */
export function isTargetFullyWebbed(target) {
    const [feet, head] = bodyPositions(target);
    return (
        blockAt(target, feet.x, feet.y, feet.z)?.typeId === COBWEB_ID &&
        blockAt(target, head.x, head.y, head.z)?.typeId === COBWEB_ID
    );
}
