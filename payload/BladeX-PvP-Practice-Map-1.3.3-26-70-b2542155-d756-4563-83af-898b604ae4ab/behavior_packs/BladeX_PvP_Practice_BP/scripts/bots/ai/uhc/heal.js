// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system } from '@minecraft/server';
import { equipHeldItem, HELD_SLOT } from '../smp/gear.js';
import { makeSword } from '../gear.js';
import { isBotCombatReady } from '../combatGate.js';
import { UHC_LIMITS } from './duelConfig.js';

const GAPPLE_EAT_TICKS = 35;

function getBotHealth(bot) {
    try {
        const h = bot.getComponent('minecraft:health');
        return h ? h.currentValue : 20;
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

export function shouldHeal(bot, target, state, tickCount) {
    if (state.gapplesRemaining <= 0) return false;
    if (state.healCooldownUntil && tickCount < state.healCooldownUntil) return false;

    const health = getBotHealth(bot);
    const distance = getDistance(bot, target);

    // Critical heal — 4 hearts or less, heal regardless of distance
    if (health <= 8) {
        state.healTargetCount = Math.min(2, state.gapplesRemaining);
        return true;
    }

    // Player is far away (>5 blocks) — heal at 10 hearts or less
    if (distance > 5) {
        if (health <= 20) {
            state.healTargetCount = health <= 12 ? Math.min(2, state.gapplesRemaining) : 1;
            return true;
        }
    }

    // Player is somewhat far (>3 blocks) — heal at 6 hearts or less
    if (distance > 3) {
        if (health <= 12) {
            state.healTargetCount = 1;
            return true;
        }
    }

    return false;
}

export function startHealSequence(bot, target, state, tickCount) {
    state.healGeneration = (state.healGeneration || 0) + 1;
    const gen = state.healGeneration;
    state.healState = 'eating';
    state.healStartTick = tickCount;
    state.healGapplesEaten = 0;
    state.healCooldownUntil = tickCount + UHC_LIMITS.healCooldownTicks;
    state.busyUntilTick = tickCount + 9999;

    eatNextGapple(bot, target, state, gen, tickCount);
}

export function tickHeal(bot, target, state, tickCount) {
    if (state.healState === 'idle' || !state.healState) return false;

    if (!isBotCombatReady(bot)) {
        abortHeal(bot, state);
        return false;
    }

    if (state.healState === 'eating') {
        if (state.healGapplesEaten >= state.healTargetCount || state.gapplesRemaining <= 0) {
            state.healState = 'rushing';
            state.busyUntilTick = tickCount + 1;
            equipHeldItem(bot, makeSword());
            return false;
        }
    }

    if (state.healState === 'rushing') {
        state.healState = 'idle';
        state.busyUntilTick = 0;
        return false;
    }

    return true;
}

export function abortHeal(bot, state) {
    state.healState = 'idle';
    state.healGapplesEaten = 0;
    state.busyUntilTick = 0;
    if (bot?.isValid) {
        equipHeldItem(bot, makeSword());
    }
}

function eatNextGapple(bot, target, state, gen, tickCount) {
    if (!isBotCombatReady(bot)) return;
    if (state.healGeneration !== gen) return;
    if (state.healState !== 'eating') return;
    if (state.gapplesRemaining <= 0) {
        state.healState = 'rushing';
        state.busyUntilTick = tickCount + 1;
        equipHeldItem(bot, makeSword());
        return;
    }

    state.gapplesRemaining--;
    state.healGapplesEaten++;
    equipHeldItem(bot, 'minecraft:golden_apple');

    system.runTimeout(() => {
        if (!isBotCombatReady(bot)) return;
        if (state.healGeneration !== gen) return;
        if (state.healState !== 'eating') return;
        try {
            bot.useItemInSlot(HELD_SLOT);
        } catch (e) {}

        if (state.healGapplesEaten < state.healTargetCount && state.gapplesRemaining > 0) {
            system.runTimeout(() => {
                eatNextGapple(bot, target, state, gen, tickCount + GAPPLE_EAT_TICKS);
            }, GAPPLE_EAT_TICKS);
        } else {
            state.healState = 'rushing';
            state.busyUntilTick = tickCount + GAPPLE_EAT_TICKS + 2;
            equipHeldItem(bot, makeSword());
        }
    }, 2);
}
