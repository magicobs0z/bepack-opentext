// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
// SMP-specific capability gating per difficulty. Combat itself (reach,
// crit, strafe, jump, s-tap, sneak-hit) is unchanged - this only adds the
// SMP utility actions layered on top of sword mode's difficulty.js loop.
export const SMP_CAPABILITIES = {
    bot: {
        escapeCobwebs: false,
        placeCobwebs: false,
        pearlToReach: false,
        useAxe: false,
    },

    easy: {
        escapeCobwebs: true,
        placeCobwebs: false,
        pearlToReach: false,
        useAxe: false,
    },

    normal: {
        escapeCobwebs: true,
        placeCobwebs: true,
        pearlToReach: true,
        useAxe: true,
    },

    hard: {
        escapeCobwebs: true,
        placeCobwebs: true,
        pearlToReach: true,
        useAxe: true,
    },

    hacker: {
        escapeCobwebs: true,
        placeCobwebs: true,
        pearlToReach: true,
        useAxe: true,
    },
};

export const COBWEB_PLACE_COOLDOWN_TICKS = 200; // ~10s between web placements, per spec
export const COBWEB_PLACE_RANGE = 4;

export const PEARL_REACH_DISTANCE = 10; // pearl in if farther than this
export const PEARL_REACH_COOLDOWN_TICKS = 20; // 1 second
export const PEARL_START_GRACE_TICKS = 100; // ~5s - bot walks in at match start instead

export const WATER_ESCAPE_HOLD_TICKS = 12; // ~0.6s, per spec

export const AXE_SWITCH_RANGE = 3.5;
export const AXE_SWITCH_COOLDOWN_TICKS = 20;

export const WIND_CHARGE_COOLDOWN_TICKS = 20; // 1 second between wind charges
