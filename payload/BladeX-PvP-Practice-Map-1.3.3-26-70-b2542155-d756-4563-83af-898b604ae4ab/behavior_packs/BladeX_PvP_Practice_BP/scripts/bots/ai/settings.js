// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
// Per-difficulty combat tuning. Keeping these numbers here (separate from
// game/config.js, which only stores the currently-selected mode/difficulty/
// arena) means difficulty balancing can be tweaked without touching any
// command or flow code.
//
// "bot" is intentionally inert: active=false means the AI loop only faces
// the nearest player and never moves/attacks (matches the lobby bot).
//
// sneakHit = crouches briefly when close to the target, only during
//            "normal hit mode" (non-crit) streaks.
// sTap = walks in, hits, briefly steps backward so the target can't
//        counter-hit, repeated quickly - only used on non-crit swings.
// edgeHitSkipDelay = at (near-)max reach, skip the crit-jump/p-crit timing
//                    entirely and just poke immediately - hacker only.
export const AI_DIFFICULTIES = {
    bot: {
        active: false,
    },

    easy: {
        active: true,
        reach: 2,
        canCrit: false,
        strafeIntensity: 0,
        jumpToReach: false,
        jumpResets: 0,
        sneakHit: false,
        sTap: false,
        predictiveAim: false,
        edgeHitSkipDelay: false,
        aggroCapable: false,
        reactionDelayTicks: 2,
    },

    normal: {
        active: true,
        reach: 2.5,
        canCrit: true,
        strafeIntensity: 0.35,
        jumpToReach: true,
        jumpResets: 0,
        sneakHit: false,
        sTap: false,
        predictiveAim: false,
        edgeHitSkipDelay: false,
        aggroCapable: false,
        reactionDelayTicks: 1,
    },

    hard: {
        active: true,
        reach: 3,
        canCrit: true,
        strafeIntensity: 0.65,
        jumpToReach: true,
        jumpResets: 1,
        sneakHit: true,
        sTap: true,
        predictiveAim: false,
        edgeHitSkipDelay: false,
        aggroCapable: true,
        reactionDelayTicks: 1,
    },

    hacker: {
        active: true,
        reach: 3,
        canCrit: true,
        strafeIntensity: 1,
        jumpToReach: true,
        jumpResets: 2,
        sneakHit: true,
        sTap: true,
        predictiveAim: true,
        edgeHitSkipDelay: true,
        aggroCapable: true,
        reactionDelayTicks: 0,
    },
};

// Shared across every difficulty for now - none of the difficulties are
// supposed to differ in raw attack *speed*, only accuracy/movement/timing.
// This is the value the regular-MCBE-vs-BladeX-better-PVP toggle (discussed
// separately, not built yet) will eventually control.
export const ATTACK_INTERVAL_TICKS = 7; // ~0.35s, matches vanilla MCBE hit speed

export const DETECTION_RANGE = 100;
export const JUMP_TO_REACH_DISTANCE = 4;
export const STRAFE_SWITCH_TICKS = 15;
export const JUMP_RESET_COOLDOWN_TICKS = 40;

// Ticks to wait after jumping before swinging on a crit attempt. Needs to be
// late enough that the bot is actually falling (past the jump apex) rather
// than still rising.
export const CRIT_SWING_DELAY_TICKS = 7;

// edgeHitSkipDelay: how close to max reach counts as "the edge" for hacker's
// instant no-delay poke.
export const EDGE_HIT_RANGE_MARGIN = 0.3;

// Regear a piece once its remaining durability drops to this or below
// (rather than on any damage at all).
export const REGEAR_DURABILITY_THRESHOLD = 5;

// Sneak-hit: crouches when within this range of the target.
export const SNEAK_HIT_RANGE = 5;
export const SNEAK_HIT_COOLDOWN_TICKS = 25;

// S-tap: how long (ticks) the bot steps backward after a non-crit hit.
export const S_TAP_BACKPEDAL_TICKS = 5;

// Crit-combo system: instead of rolling crit-or-not on every single swing,
// the bot commits to a short streak (2-3 hits) of one type, then rerolls.
export const CRIT_COMBO_CHANCE = 0.60; // odds a new streak is a crit streak
export const COMBO_MIN_HITS = 2;
export const COMBO_MAX_HITS = 3;

// p-crit: when the player lands a hit on the bot, the resulting knockback
// briefly puts the bot in the air - swinging while it falls from that
// knockback (rather than from a deliberate jump) is a "p-crit". Most of the
// time the very next swing after being hit takes advantage of this instead
// of continuing/rerolling the normal combo system.
export const P_CRIT_CHANCE = 0.85;
export const P_CRIT_SWING_DELAY_TICKS = 5;

// Full-aggro: once the bot lands this many hits in a row without the player
// landing one back, it drops s-tap/sneak-hit entirely and just keeps
// pressing/strafing to stay right on top of the target, critting every
// swing, until it gets hit again. Hard/hacker only (see aggroCapable).
export const AGGRO_HIT_STREAK_THRESHOLD = 3;
export const AGGRO_FOLLOW_DISTANCE = 1.5;
export const AGGRO_FOLLOW_TOLERANCE = 0.3;
