// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system } from "@minecraft/server";
import { hasLineOfSight } from "./target.js";
import { attackEntityWithReport } from "./attackBridge.js";
import {
    ATTACK_INTERVAL_TICKS,
    CRIT_SWING_DELAY_TICKS,
    EDGE_HIT_RANGE_MARGIN,
    S_TAP_BACKPEDAL_TICKS,
    CRIT_COMBO_CHANCE,
    COMBO_MIN_HITS,
    COMBO_MAX_HITS,
    P_CRIT_CHANCE,
    P_CRIT_SWING_DELAY_TICKS,
    AGGRO_HIT_STREAK_THRESHOLD,
} from "./settings.js";

/**
 * Whether the bot is allowed to swing this tick: within the difficulty's
 * reach, with a clear line of sight (no attacking through walls), off
 * cooldown, and past its post-detection reaction delay.
 */
export function canAttack(bot, target, settings, distance, tickCount, state) {
    if (distance > settings.reach) return false;
    if (state.reactionUntilTick && tickCount < state.reactionUntilTick) return false;
    if (tickCount - (state.lastAttackTick ?? -Infinity) < ATTACK_INTERVAL_TICKS) return false;
    if (!hasLineOfSight(bot, target)) return false;

    return true;
}

/**
 * Performs the attack. Difficulties that can't crit (easy) always just hit
 * plainly. Everyone else runs the crit-combo/p-crit/aggro system below.
 */
export function performAttack(bot, target, settings, state, tickCount, distance) {
    if (!settings.canCrit) {
        registerLandedHit(state, settings);
        swingPlain(bot, target, settings, state, tickCount);
        return;
    }

    // hacker only: at (near) max reach, skip all crit/p-crit timing and
    // just poke immediately - there's no room to line up a proper jump at
    // the very edge of range anyway.
    if (settings.edgeHitSkipDelay && distance >= settings.reach - EDGE_HIT_RANGE_MARGIN) {
        registerLandedHit(state, settings);
        swingPlain(bot, target, settings, state, tickCount);
        return;
    }

    // Full aggro: after enough hits landed in a row without getting hit
    // back, stop bothering with s-tap/sneak-hit and just crit every swing.
    if (state.aggroMode) {
        if (bot.isOnGround) {
            swingCrit(bot, target, state, tickCount, settings);
        } else {
            registerLandedHit(state, settings);
            swingPlain(bot, target, settings, state, tickCount);
        }
        return;
    }

    // p-crit takes priority: the bot was just hit by the player, so it's
    // airborne from the resulting knockback. Swinging while it falls from
    // that (rather than from a deliberate jump) is a "p-crit" - most of the
    // time this next swing takes advantage of it instead of the normal
    // combo system.
    if (state.pendingPCrit) {
        state.pendingPCrit = false;
        state.comboRemaining = 0; // interrupted - fresh streak starts after this

        if (Math.random() < P_CRIT_CHANCE) {
            system.runTimeout(() => {
                if (!stillAttackable(bot, target, settings)) return;
                try {
                    attackEntityWithReport(bot, target);
                } catch (e) {
                    // target may have died/left range during the knockback window
                }
                registerLandedHit(state, settings);
            }, P_CRIT_SWING_DELAY_TICKS);
        } else {
            registerLandedHit(state, settings);
            swingPlain(bot, target, settings, state, tickCount);
        }

        state.lastAttackTick = tickCount;
        return;
    }

    // Combo streak: commit to a run of 2-3 crit (or 2-3 plain) hits at a
    // time rather than re-rolling every single swing.
    if (!state.comboRemaining) {
        state.comboIsCrit = Math.random() < CRIT_COMBO_CHANCE;
        state.comboRemaining =
            COMBO_MIN_HITS + Math.floor(Math.random() * (COMBO_MAX_HITS - COMBO_MIN_HITS + 1));
    }

    state.comboRemaining--;

    if (state.comboIsCrit && bot.isOnGround) {
        swingCrit(bot, target, state, tickCount, settings);
    } else {
        registerLandedHit(state, settings);
        swingPlain(bot, target, settings, state, tickCount);
    }
}

/**
 * Jumps and swings CRIT_SWING_DELAY_TICKS later while falling. Re-checks
 * range + line of sight right before the delayed swing actually fires -
 * without this, a swing queued up while the target was visible could still
 * land several ticks later even if a wall now blocks it, which is why hits
 * could occasionally land through blocks before.
 */
function swingCrit(bot, target, state, tickCount, settings) {
    bot.jump();

    system.runTimeout(() => {
        if (!stillAttackable(bot, target, settings)) return;
        try {
            attackEntityWithReport(bot, target);
        } catch (e) {
            // target may have died/left range during the jump
        }
        registerLandedHit(state, settings);
    }, CRIT_SWING_DELAY_TICKS);

    state.lastAttackTick = tickCount;
}

function swingPlain(bot, target, settings, state, tickCount) {
    try {
        attackEntityWithReport(bot, target);
    } catch (e) {
        // target may be invalid already
    }

    if (settings.sTap && !state.aggroMode) {
        state.backpedalUntilTick = tickCount + S_TAP_BACKPEDAL_TICKS;
    }

    state.lastAttackTick = tickCount;
}

function registerLandedHit(state, settings) {
    state.hitStreak = (state.hitStreak ?? 0) + 1;

    if (settings?.aggroCapable && state.hitStreak >= AGGRO_HIT_STREAK_THRESHOLD) {
        state.aggroMode = true;
    }
}

/**
 * Re-validates a queued swing right before it fires: target still valid,
 * still within reach, and still has line of sight. settings may be
 * undefined for the plain (non-reach-aware) case - falls back to just
 * checking validity + LOS.
 */
function stillAttackable(bot, target, settings) {
    if (!target?.isValid || !bot?.isValid) return false;

    if (settings) {
        const dx = target.location.x - bot.location.x;
        const dy = target.location.y - bot.location.y;
        const dz = target.location.z - bot.location.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (distance > settings.reach) return false;
    }

    return hasLineOfSight(bot, target);
}
