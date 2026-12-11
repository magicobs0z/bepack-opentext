// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, world } from '@minecraft/server';
import { SWORD_DUEL_SETTINGS } from './duelConfig.js';
import { faceTarget, approach, strafe, aggroStrafe, retreat, tryJumpReset, trySneakHit } from '../movement.js';
import { canAttack, performAttack } from '../attack.js';
import { regearWatchdog } from '../gear.js';
import { setCombatActive } from '../combatGate.js';
import { shouldHeal, startHealSequence, tickHeal } from '../duelSmp/heal.js';

const AI_TICK_INTERVAL = 1;
const GEAR_CHECK_INTERVAL_TICKS = 20;

let duelAiIntervalId = null;
let duelTickCount = 0;
let duelState = {};
let duelBotEntity = null;
let duelTargetEntity = null;
let duelDifficultyName = 'normal';

export function startSwordDuelAI(bot, target, difficultyName = 'normal') {
    stopSwordDuelAI();

    const settings = SWORD_DUEL_SETTINGS[difficultyName];
    if (!settings) {
        console.warn(`startSwordDuelAI: unknown difficulty '${difficultyName}'.`);
        return;
    }

    duelTickCount = 0;
    duelState = { healState: 'idle', healGeneration: 0 };
    duelBotEntity = bot;
    duelTargetEntity = target;
    duelDifficultyName = difficultyName;

    setCombatActive(true);

    duelAiIntervalId = system.runInterval(() => {
        duelTickCount++;
        try {
            runSwordDuelTick(bot, target, settings, difficultyName);
        } catch (e) {
            console.warn('Sword duel AI tick error:', e);
        }
    }, AI_TICK_INTERVAL);
}

export function stopSwordDuelAI() {
    if (duelAiIntervalId !== null) {
        system.clearRun(duelAiIntervalId);
        duelAiIntervalId = null;
    }
    duelBotEntity = null;
    duelTargetEntity = null;
    setCombatActive(false);
}

export function isSwordDuelAIRunning() {
    return duelAiIntervalId !== null;
}

world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource }) => {
    if (!duelBotEntity || hurtEntity.id !== duelBotEntity.id) return;
    if (!damageSource?.damagingEntity) return;

    duelState.pendingPCrit = true;
    duelState.hitStreak = 0;
    duelState.aggroMode = false;
});

function runSwordDuelTick(bot, target, settings, difficultyName) {
    if (!bot?.isValid || !target?.isValid) return;

    const busy = duelState.busyUntilTick && duelTickCount < duelState.busyUntilTick;

    if (!busy && duelTickCount % GEAR_CHECK_INTERVAL_TICKS === 0) {
        regearWatchdog(bot, 'diamond', false);
    }

    // Heal only for bot difficulty
    if (difficultyName === 'bot') {
        const isHealing = tickHeal(bot, target, duelState, duelTickCount);
        if (!isHealing && shouldHeal(bot, duelState, duelTickCount)) {
            startHealSequence(bot, target, duelState, duelTickCount);
            return;
        }
        if (isHealing) {
            if (!duelState.suppressFaceTarget) {
                faceTarget(bot, target, settings);
            }
            return;
        }
    }

    if (!duelState.suppressFaceTarget) {
        faceTarget(bot, target, settings);
    }

    if (!settings.active) return;
    if (busy) return;

    const dx = target.location.x - bot.location.x;
    const dy = target.location.y - bot.location.y;
    const dz = target.location.z - bot.location.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const inRange = distance <= settings.reach;

    if (inRange && !duelState.wasInRange) {
        duelState.reactionUntilTick = duelTickCount + settings.reactionDelayTicks;
    }
    duelState.wasInRange = inRange;

    const inCritMode = settings.canCrit && duelState.comboIsCrit;

    if (!settings.movementEnabled) {
        bot.stopMoving();
    } else if (duelState.backpedalUntilTick && duelTickCount < duelState.backpedalUntilTick) {
        retreat(bot);
    } else if (inRange && duelState.aggroMode) {
        aggroStrafe(bot, target, settings, duelState, distance);
    } else if (inRange && inCritMode) {
        approach(bot, target, settings, distance);
    } else if (inRange) {
        bot.stopMoving();
        strafe(bot, target, settings, duelState);
        trySneakHit(bot, settings, duelState, duelTickCount, distance);
    } else {
        approach(bot, target, settings, distance);
    }

    tryJumpReset(bot, settings, duelState, duelTickCount);

    if (settings.attackEnabled && canAttack(bot, target, settings, distance, duelTickCount, duelState)) {
        performAttack(bot, target, settings, duelState, duelTickCount, distance);
    }
}
