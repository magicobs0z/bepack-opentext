// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
// Mace mode difficulty capability gating. Combat itself (reach, crit,
// strafe, jump, s-tap, sneak-hit) is unchanged sword-mode combat - the
// bot's default state is holding its sword and fighting exactly like
// sword mode, until a mace-specific action takes over briefly.
//
// escapeCobwebs/useAxe reuse SMP's own tryEscapeCobweb/tryAxeSwitch
// functions and SMP's own toggles - these field names match what those
// functions expect so no adapter code is needed.
export const MACE_CAPABILITIES = {
    bot: {
        windcharge: false,
        escapeCobwebs: false,
        useAxe: false,
        stunSlam: false,
    },

    easy: {
        windcharge: true,
        escapeCobwebs: true,
        useAxe: false,
        stunSlam: false,
    },

    normal: {
        windcharge: true,
        escapeCobwebs: true,
        useAxe: true,
        stunSlam: false,
    },

    hard: {
        windcharge: true,
        escapeCobwebs: true,
        useAxe: true,
        stunSlam: true,
    },

    hacker: {
        windcharge: true,
        escapeCobwebs: true,
        useAxe: true,
        stunSlam: true,
    },
};

// windchargeLevel -> interval between windcharge-mace attempts.
// 3 = disabled entirely.
export const WINDCHARGE_INTERVAL_TICKS = {
    1: 120, // ~6s
    2: 200, // ~10s
    3: null,
};

export const MACE_TRIGGER_RANGE = 6; // must already be roughly this close to the target to bother windcharging
export const WINDCHARGE_THROW_WINDUP_TICKS = 2;
export const WINDCHARGE_LAUNCH_WAIT_TICKS = 10; // time for the explosion to actually launch the bot
export const PROJECTILE_PIN_TICKS = 6; // how long to keep re-teleporting the projectile onto the bot to force it to detonate
export const MACE_SWING_RANGE = 3.5;
export const MACE_SWING_FALL_DISTANCE = 1.5; // swing as soon as it's fallen at least this far from its peak
export const MACE_SWING_COOLDOWN_TICKS = 10; // between repeated swings during a Wind Burst bounce-chain
export const MACE_POLL_SAFETY_CAP_TICKS = 200; // hard stop (~10s airborne) in case something's wrong and it never lands
export const MACE_SEQUENCE_SWAP_BACK_DELAY_TICKS = 4;

export const STUN_SLAM_RANGE = 3.5;
export const STUN_SLAM_COOLDOWN_TICKS = 60; // ~3s
export const STUN_SLAM_AXE_TO_MACE_DELAY_TICKS = 2; // "within 2 ticks or less", per spec
