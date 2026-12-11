// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { MACE_CAPABILITIES } from "./settings.js";
import { getMaceToggles } from "./toggles.js";
import { tryStartWindcharge } from "./windcharge.js";
import { tryStunSlam } from "./stunslam.js";
import { tryEscapeCobweb } from "../smp/cobweb.js";
import { tryAxeSwitch } from "../smp/axe.js";

/**
 * Runs once per AI tick, after the shared combat logic, only when the
 * current practice mode is "mace". Escaping (if the bot itself got webbed)
 * takes priority over everything else. Stun-slam (hard/hacker) takes
 * priority over the routine axe-switch and windcharge, since it's the
 * bigger punish opportunity when it's available.
 */
export function runMaceTick(bot, target, distance, tickCount, state, difficultyName) {
    const capabilities = MACE_CAPABILITIES[difficultyName] ?? MACE_CAPABILITIES.bot;

    // Mace mode has its own independent settings - reuses SMP's escape and
    // axe-switch functions, but not SMP's toggles, so the two modes can be
    // configured completely separately.
    const toggles = getMaceToggles();

    if (tryEscapeCobweb(bot, target, capabilities, toggles, state, tickCount)) {
        return;
    }

    if (tryStunSlam(bot, target, capabilities, toggles, state, tickCount, distance)) {
        return;
    }

    if (tryStartWindcharge(bot, target, capabilities, state, tickCount, distance)) {
        return;
    }

    tryAxeSwitch(bot, target, capabilities, toggles, state, tickCount, distance);
}
