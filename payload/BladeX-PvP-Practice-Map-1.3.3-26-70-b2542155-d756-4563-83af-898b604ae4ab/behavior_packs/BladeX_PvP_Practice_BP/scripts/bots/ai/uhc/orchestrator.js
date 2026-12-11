// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, world } from '@minecraft/server';
import { faceTarget, approach, strafe, aggroStrafe, retreat, tryJumpReset, trySneakHit } from '../movement.js';
import { canAttack, performAttack } from '../attack.js';
import { runSmpPreAttack } from '../smp/orchestrator.js';
import { tryPlaceCobwebOnTarget, tryEscapeCobweb, tryExtinguishFire } from '../smp/cobweb.js';
import { tryAxeSwitch } from '../smp/axe.js';
import { regearWatchdog } from '../gear.js';
import { mirrorEffects } from '../duelSmp/effects.js';
import { shouldHeal, startHealSequence, tickHeal, abortHeal } from './heal.js';
import { equipHeldItem, HELD_SLOT } from '../smp/gear.js';
import { makeSword, makeAxe } from '../gear.js';
import { isBotCombatReady } from '../combatGate.js';
import { UHC_SETTINGS, UHC_CAPABILITIES, UHC_LIMITS } from './duelConfig.js';

const AI_TICK_INTERVAL = 1;
const GEAR_CHECK_INTERVAL_TICKS = 20;
const LAVA_PLACE_RANGE = 4;
const LAVA_HOLD_TICKS = 4;
const WALL_CHECK_TICKS = 10;
const WALL_STUCK_THRESHOLD = 0.3;

let duelAiIntervalId = null;
let duelTickCount = 0;
let duelState = {};
let duelBotEntity = null;
let duelTargetEntity = null;

export function startUHCDuelAI(bot, target) {
    stopUHCDuelAI();

    duelTickCount = 0;
    duelState = {
        cobwebsRemaining: UHC_LIMITS.cobwebsPerRound,
        gapplesRemaining: UHC_LIMITS.gapplesPerRound,
        hadTotem: false,
    };
    duelBotEntity = bot;
    duelTargetEntity = target;

    duelAiIntervalId = system.runInterval(() => {
        duelTickCount++;
        try {
            runUHCDuelTick(bot, target);
        } catch (e) {
            console.warn('UHC duel AI tick error:', e);
        }
    }, AI_TICK_INTERVAL);
}

export function stopUHCDuelAI() {
    if (duelAiIntervalId !== null) {
        system.clearRun(duelAiIntervalId);
        duelAiIntervalId = null;
    }
    duelBotEntity = null;
    duelTargetEntity = null;
}

export function isUHCDuelAIRunning() {
    return duelAiIntervalId !== null;
}

world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource }) => {
    if (!duelBotEntity || hurtEntity.id !== duelBotEntity.id) return;
    if (!damageSource?.damagingEntity) return;

    duelState.pendingPCrit = true;
    duelState.hitStreak = 0;
    duelState.aggroMode = false;
});

function getBotHealth(bot) {
    try {
        const health = bot.getComponent('minecraft:health');
        return health ? health.currentValue : 20;
    } catch (e) {
        return 20;
    }
}

function getDistance(bot, target) {
    const dx = bot.location.x - target.location.x;
    const dy = bot.location.y - target.location.y;
    const dz = bot.location.z - target.location.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function runUHCDuelTick(bot, target) {
    if (!bot?.isValid || !target?.isValid) return;

    const settings = UHC_SETTINGS;
    const tickCount = duelTickCount;
    const state = duelState;
    const busy = state.busyUntilTick && tickCount < state.busyUntilTick;

    // Fire extinguishing is highest priority — bypasses busy state
    if (tryExtinguishFire(bot, state, tickCount)) {
        return;
    }

    if (!busy && tickCount % GEAR_CHECK_INTERVAL_TICKS === 0) {
        regearWatchdog(bot, 'diamond', false);
    }

    mirrorEffects(bot, target);

    // Heal logic
    const isHealing = tickHeal(bot, target, state, tickCount);
    if (!isHealing && shouldHeal(bot, target, state, tickCount)) {
        startHealSequence(bot, target, state, tickCount);
        return;
    }
    if (isHealing) {
        if (!state.suppressFaceTarget) {
            faceTarget(bot, target, settings);
        }
        return;
    }

    if (!settings.active) {
        faceTarget(bot, target, settings);
        return;
    }

    if (busy) {
        if (!state.suppressFaceTarget) {
            faceTarget(bot, target, settings);
        }
        return;
    }

    const distance = getDistance(bot, target);

    if (!state.suppressFaceTarget) {
        faceTarget(bot, target, settings);
    }

    const inRange = distance <= settings.reach;

    if (inRange && !state.wasInRange) {
        state.reactionUntilTick = tickCount + settings.reactionDelayTicks;
    }
    state.wasInRange = inRange;

    const inCritMode = settings.canCrit && state.comboIsCrit;

    // Wall collision detection
    if (!settings.movementEnabled) {
        bot.stopMoving();
    } else if (state.backpedalUntilTick && tickCount < state.backpedalUntilTick) {
        retreat(bot);
    } else if (inRange && state.aggroMode) {
        aggroStrafe(bot, target, settings, state, distance);
    } else if (inRange && inCritMode) {
        approachWithWallCheck(bot, target, settings, distance);
    } else if (inRange) {
        bot.stopMoving();
        strafe(bot, target, settings, state);
        trySneakHit(bot, settings, state, tickCount, distance);
    } else {
        approachWithWallCheck(bot, target, settings, distance);
    }

    tryJumpReset(bot, settings, state, tickCount);

    const attackSuppressed = runSmpPreAttack(bot, target);
    if (!attackSuppressed && settings.attackEnabled && canAttack(bot, target, settings, distance, tickCount, state)) {
        performAttack(bot, target, settings, state, tickCount, distance);
    }

    // Cobweb escape (water only)
    if (!tryEscapeCobweb(bot, target, UHC_CAPABILITIES, { escapeMethod: 'water' }, state, tickCount)) {
        // Cobweb placement with count limit
        tryPlaceCobwebUHC(bot, target, state, tickCount, distance);

        // Axe on shields
        tryAxeSwitch(bot, target, UHC_CAPABILITIES, { axe: true }, state, tickCount, distance);

        // Lava placement
        tryPlaceLava(bot, target, state, tickCount, distance);
    }
}

// ── Wall Collision Fix ──

function approachWithWallCheck(bot, target, settings, distance) {
    const now = duelTickCount;
    const state = duelState;

    if (!state.lastApproachPos || now - (state.lastApproachTick ?? 0) > WALL_CHECK_TICKS) {
        state.lastApproachPos = { x: bot.location.x, y: bot.location.y, z: bot.location.z };
        state.lastApproachTick = now;
        state.lastApproachTargetDist = distance;
        state.wallAvoidDirection = null;
    }

    if (state.wallAvoidDirection !== null && now - (state.wallAvoidTick ?? 0) < 15) {
        const angle = state.wallAvoidDirection;
        const dx = Math.sin(angle);
        const dz = Math.cos(angle);
        bot.moveToLocation({
            x: bot.location.x + dx * 3,
            y: bot.location.y,
            z: bot.location.z + dz * 3,
        }, { speed: 1 });
        return;
    }

    if (now - (state.lastApproachTick ?? 0) >= WALL_CHECK_TICKS) {
        const moved = Math.sqrt(
            Math.pow(bot.location.x - state.lastApproachPos.x, 2) +
            Math.pow(bot.location.z - state.lastApproachPos.z, 2)
        );
        const distImproved = state.lastApproachTargetDist - distance;

        if (moved < WALL_STUCK_THRESHOLD || distImproved < 0.5) {
            const toTargetX = target.location.x - bot.location.x;
            const toTargetZ = target.location.z - bot.location.z;
            const baseAngle = Math.atan2(toTargetX, toTargetZ);
            const side = Math.random() < 0.5 ? 1 : -1;
            state.wallAvoidDirection = baseAngle + side * (Math.PI / 3);
            state.wallAvoidTick = now;
        }

        state.lastApproachPos = { x: bot.location.x, y: bot.location.y, z: bot.location.z };
        state.lastApproachTick = now;
        state.lastApproachTargetDist = distance;
    }

    approach(bot, target, settings, distance);
}

// ── Cobweb with Count Limit ──

function tryPlaceCobwebUHC(bot, target, state, tickCount, distance) {
    if (state.cobwebsRemaining <= 0) return;
    if (!UHC_CAPABILITIES.placeCobwebs) return;
    if (state.lastCobwebPlace && tickCount - state.lastCobwebPlace < UHC_LIMITS.cobwebCooldownTicks) return;

    const before = state.lastCobwebPlace;
    tryPlaceCobwebOnTarget(bot, target, UHC_CAPABILITIES, { cobwebs: true }, state, tickCount, distance);
    if (state.lastCobwebPlace !== before) {
        state.cobwebsRemaining--;
    }
}

// ── Lava Placement ──

const LAVA_ID = 'minecraft:lava_bucket';

function isSolidBlock(block) {
    if (!block || !block.typeId) return false;
    const id = block.typeId;
    return id !== 'minecraft:air' &&
           id !== 'minecraft:cave_air' &&
           id !== 'minecraft:void_air' &&
           id !== 'minecraft:water' &&
           id !== 'minecraft:flowing_water' &&
           id !== 'minecraft:lava' &&
           id !== 'minecraft:flowing_lava' &&
           id !== 'minecraft:fire' &&
           id !== 'minecraft:soul_fire' &&
           id !== 'minecraft:nether_portal' &&
           id !== 'minecraft:end_portal' &&
           id !== 'minecraft:cobweb';
}

function isWaterBlock(block) {
    if (!block || !block.typeId) return false;
    const id = block.typeId;
    return id === 'minecraft:water' || id === 'minecraft:flowing_water';
}

function findLavaPlacementPos(bot, target) {
    const dim = bot.dimension;
    const tx = Math.floor(target.location.x);
    const ty = Math.floor(target.location.y);
    const tz = Math.floor(target.location.z);

    // Check: solid below target feet -> place lava at target feet
    try {
        const below = dim.getBlock({ x: tx, y: ty - 1, z: tz });
        const placeBlock = dim.getBlock({ x: tx, y: ty, z: tz });
        if (isSolidBlock(below) && !isWaterBlock(placeBlock)) {
            return { x: tx, y: ty, z: tz };
        }
    } catch (e) {}

    // Check sides at feet level
    const sides = [
        { solid: { x: tx + 1, y: ty, z: tz }, place: { x: tx, y: ty, z: tz } },
        { solid: { x: tx - 1, y: ty, z: tz }, place: { x: tx, y: ty, z: tz } },
        { solid: { x: tx, y: ty, z: tz + 1 }, place: { x: tx, y: ty, z: tz } },
        { solid: { x: tx, y: ty, z: tz - 1 }, place: { x: tx, y: ty, z: tz } },
    ];

    for (const side of sides) {
        try {
            const block = dim.getBlock(side.solid);
            const placeBlock = dim.getBlock(side.place);
            if (isSolidBlock(block) && !isWaterBlock(placeBlock)) {
                return side.place;
            }
        } catch (e) {}
    }

    // Check sides at head level
    const headSides = [
        { solid: { x: tx + 1, y: ty + 1, z: tz }, place: { x: tx, y: ty + 1, z: tz } },
        { solid: { x: tx - 1, y: ty + 1, z: tz }, place: { x: tx, y: ty + 1, z: tz } },
        { solid: { x: tx, y: ty + 1, z: tz + 1 }, place: { x: tx, y: ty + 1, z: tz } },
        { solid: { x: tx, y: ty + 1, z: tz - 1 }, place: { x: tx, y: ty + 1, z: tz } },
    ];

    for (const side of headSides) {
        try {
            const block = dim.getBlock(side.solid);
            const placeBlock = dim.getBlock(side.place);
            if (isSolidBlock(block) && !isWaterBlock(placeBlock)) {
                return side.place;
            }
        } catch (e) {}
    }

    return null;
}

function faceBlock(bot, pos) {
    const dx = (pos.x + 0.5) - bot.location.x;
    const dy = (pos.y + 0.5) - bot.location.y;
    const dz = (pos.z + 0.5) - bot.location.z;
    const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
    const distH = Math.sqrt(dx * dx + dz * dz);
    const pitch = (Math.atan2(-dy, distH) * 180) / Math.PI;
    try {
        bot.setRotation({ x: pitch, y: yaw });
    } catch (e) {}
}

function tryPlaceLava(bot, target, state, tickCount, distance) {
    if (!UHC_CAPABILITIES.useLava) return;
    if (distance > LAVA_PLACE_RANGE) return;
    if (tickCount - (state.lastLavaPlace ?? -Infinity) < UHC_LIMITS.lavaCooldownTicks) return;

    const placePos = findLavaPlacementPos(bot, target);
    if (!placePos) return;

    state.lastLavaPlace = tickCount;
    state.lavaPlacePos = placePos;
    state.busyUntilTick = tickCount + LAVA_HOLD_TICKS + 16;
    state.suppressFaceTarget = true;

    equipHeldItem(bot, LAVA_ID);

    system.runTimeout(() => {
        if (!isBotCombatReady(bot)) { state.suppressFaceTarget = false; return; }

        // Face the placement position and place lava
        faceBlock(bot, placePos);
        try {
            bot.dimension.runCommand(`setblock ${placePos.x} ${placePos.y} ${placePos.z} lava`);
        } catch (e) {}

        // Wait 0.5s then remove lava by setting to air
        system.runTimeout(() => {
            if (!isBotCombatReady(bot)) { state.suppressFaceTarget = false; return; }

            try {
                bot.dimension.runCommand(`setblock ${placePos.x} ${placePos.y} ${placePos.z} air`);
            } catch (e) {}

            equipHeldItem(bot, makeSword());
            state.suppressFaceTarget = false;
        }, 10);
    }, LAVA_HOLD_TICKS);
}
