// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, world } from "@minecraft/server";
import { AI_DIFFICULTIES, DETECTION_RANGE } from "./settings.js";
import { getSwordToggles } from "./toggles.js";
import { findTarget } from "./target.js";
import { faceTarget, approach, strafe, aggroStrafe, retreat, tryJumpReset, trySneakHit } from "./movement.js";
import { canAttack, performAttack } from "./attack.js";
import { equipBotGear, regearWatchdog } from "./gear.js";
import { runSmpTick, runSmpPreAttack } from "./smp/orchestrator.js";
import { runMaceTick } from "./mace/orchestrator.js";
import { tryExtinguishFire } from "./smp/cobweb.js";
import { setCombatActive } from "./combatGate.js";

const AI_TICK_INTERVAL = 1;
const GEAR_CHECK_INTERVAL_TICKS = 20; // once a second

let aiIntervalId = null;
let tickCount = 0;
let state = {};
let activeBot = null; // tracked so the entityHurt listener below knows who to watch

/**
 * Starts the bot's combat AI loop for the given difficulty and mode.
 * Equips gear immediately, then runs target/movement/attack logic every
 * tick, plus SMP-specific actions on top when mode is "smp".
 */
export function startBotAI(bot, difficultyName, mode = "sword") {
    stopBotAI();

    const preset = AI_DIFFICULTIES[difficultyName];

    if (!preset) {
        console.warn(`startBotAI: unknown difficulty '${difficultyName}'.`);
        return;
    }

    // Sword-mode toggles are sword-specific and must not bleed into other
    // modes' combat. Snapshot once per match start (not re-checked live) -
    // a toggle changed mid-fight applies from the next match, not
    // instantly. A toggle being off can only ever turn a feature OFF; it
    // never turns on something the difficulty preset doesn't already have.
    let settings;

    if (mode === "sword") {
        const toggles = getSwordToggles();
        settings = {
            ...preset,
            canCrit: preset.canCrit && toggles.crits,
            sneakHit: preset.sneakHit && toggles.sneakHit,
            sTap: preset.sTap && toggles.sTap,
            jumpResets: toggles.jumpResets ? preset.jumpResets : 0,
            strafeIntensity: toggles.strafe ? preset.strafeIntensity : 0,
            movementEnabled: toggles.movement,
            attackEnabled: toggles.attack,
        };
    } else {
        settings = {
            ...preset,
            movementEnabled: true,
            attackEnabled: true,
        };
    }

    tickCount = 0;
    state = {};
    activeBot = bot;

    setCombatActive(true);
    equipBotGear(bot);

    aiIntervalId = system.runInterval(() => {
        tickCount++;

        try {
            runTick(bot, settings, mode, difficultyName);
        } catch (e) {
            console.warn("Bot AI tick error:", e);
        }
    }, AI_TICK_INTERVAL);
}

export function stopBotAI() {
    if (aiIntervalId !== null) {
        system.clearRun(aiIntervalId);
        aiIntervalId = null;
    }

    setCombatActive(false);
    activeBot = null;
}

// When the bot takes a hit: it's briefly airborne from the knockback, which
// flags a "p-crit" opportunity for the next swing; it also breaks whatever
// hit-streak/aggro-mode was building, since the player landed one back.
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource }) => {
    if (!activeBot || hurtEntity.id !== activeBot.id) return;
    if (!damageSource?.damagingEntity) return; // ignore fall damage etc., not a player hit

    state.pendingPCrit = true;
    state.hitStreak = 0;
    state.aggroMode = false;
});

function runTick(bot, settings, mode, difficultyName) {
    if (!bot?.isValid) return;

    // Mid an SMP action sequence (bucket escape, axe switch, etc) - these
    // borrow the bot's held item slot, so combat/gear-checking are paused
    // to avoid fighting over it. Still faces the target so it doesn't look
    // frozen mid-turn.
    const busy = state.busyUntilTick && tickCount < state.busyUntilTick;

    if (!busy && tickCount % GEAR_CHECK_INTERVAL_TICKS === 0) {
        regearWatchdog(bot);
    }

    if (tryExtinguishFire(bot, state, tickCount)) {
        return;
    }

    const target = findTarget(bot, DETECTION_RANGE);

    if (!target) {
        state.wasInRange = false;
        return;
    }

    // Some SMP/mace action sequences (windcharge, in particular) need full
    // control of the bot's own rotation for a stretch - e.g. looking
    // straight down before throwing a wind charge. Without this, the
    // default per-tick faceTarget() below would immediately overwrite that
    // with a look-at-target rotation on the very next tick, which was the
    // actual cause of the wind charge throwing at the player instead of at
    // its own feet.
    if (!state.suppressFaceTarget) {
        faceTarget(bot, target, settings);
    }

    // "bot" difficulty: look at the nearest player and do nothing else.
    if (!settings.active) return;

    if (busy) return;

    const dx = target.location.x - bot.location.x;
    const dy = target.location.y - bot.location.y;
    const dz = target.location.z - bot.location.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const inRange = distance <= settings.reach;

    if (inRange && !state.wasInRange) {
        state.reactionUntilTick = tickCount + settings.reactionDelayTicks;
    }
    state.wasInRange = inRange;

    // While mid-crit-streak, press forward continuously instead of the
    // usual stop-and-strafe - that stop/strafe cycle is what made the bot
    // look like it "backed off" between crits. Full aggro (hard/hacker
    // only, see aggroCapable) instead keeps strafing hard while holding
    // ~1.5 blocks from the target, rather than walking straight into them.
    // Sneak-hit and the regular strafe are "normal hit mode" (non-crit
    // streak, non-aggro) only.
    const inCritMode = settings.canCrit && state.comboIsCrit;

    if (!settings.movementEnabled) {
        // Movement toggle off: stand in place - still faces/attacks
        // normally if the target happens to already be in range.
        bot.stopMoving();
    } else if (state.backpedalUntilTick && tickCount < state.backpedalUntilTick) {
        // s-tap: for a few ticks right after a non-crit hit, step backward
        // instead of the normal strafe/approach logic.
        retreat(bot);
    } else if (inRange && state.aggroMode) {
        aggroStrafe(bot, target, settings, state, distance);
    } else if (inRange && inCritMode) {
        approach(bot, target, settings, distance);
    } else if (inRange) {
        bot.stopMoving();
        strafe(bot, target, settings, state);
        trySneakHit(bot, settings, state, tickCount, distance);
    } else {
        approach(bot, target, settings, distance);
    }

    tryJumpReset(bot, settings, state, tickCount);

    let attackSuppressed = false;
    if (mode === "smp") {
        attackSuppressed = runSmpPreAttack(bot, target);
    }

    if (!attackSuppressed && settings.attackEnabled && canAttack(bot, target, settings, distance, tickCount, state)) {
        performAttack(bot, target, settings, state, tickCount, distance);
    }

    if (mode === "smp") {
        runSmpTick(bot, target, distance, tickCount, state, difficultyName);
    } else if (mode === "mace") {
        runMaceTick(bot, target, distance, tickCount, state, difficultyName);
    }
}
