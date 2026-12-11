// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
// Hard-coded UHC duel bot configuration. Completely separate from all practice toggles.
export const UHC_SETTINGS = {
    active: true,
    reach: 2.5,
    canCrit: true,
    strafeIntensity: 0.5,
    jumpToReach: true,
    jumpResets: 1,
    sneakHit: true,
    sTap: true,
    predictiveAim: false,
    edgeHitSkipDelay: false,
    aggroCapable: true,
    reactionDelayTicks: 1,
    movementEnabled: true,
    attackEnabled: true,
};

export const UHC_CAPABILITIES = {
    placeCobwebs: true,
    escapeCobwebs: true,
    useAxe: true,
    useLava: true,
};

export const UHC_LIMITS = {
    cobwebsPerRound: 8,
    gapplesPerRound: 10,
    cobwebCooldownTicks: 200, // ~10s
    lavaCooldownTicks: 120, // ~6s
    healCooldownTicks: 60, // ~3s between heal checks
};
