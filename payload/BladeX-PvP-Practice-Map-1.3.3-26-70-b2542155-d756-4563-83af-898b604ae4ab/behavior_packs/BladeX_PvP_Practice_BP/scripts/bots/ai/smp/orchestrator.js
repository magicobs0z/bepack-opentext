// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { SMP_CAPABILITIES } from "./settings.js";
import { getSmpToggles } from "./toggles.js";
import { tryPlaceCobwebOnTarget, tryEscapeCobweb, isTargetFullyWebbed } from "./cobweb.js";
import { tryPearlToReach } from "./pearl.js";
import { tryAxeSwitch } from "./axe.js";

/**
 * Called just before the normal attack decision. If the target's whole
 * hitbox is covered in cobwebs, the bot just doesn't attack this tick -
 * returns true so the caller skips the normal attack.
 */
export function runSmpPreAttack(bot, target) {
    return isTargetFullyWebbed(target);
}

/**
 * Runs once per AI tick, after the shared combat logic, only when the
 * current practice mode is "smp". Escaping (if the bot itself got webbed)
 * takes priority over every offensive action.
 */
export function runSmpTick(bot, target, distance, tickCount, state, difficultyName) {
    const capabilities = SMP_CAPABILITIES[difficultyName] ?? SMP_CAPABILITIES.bot;
    const toggles = getSmpToggles();

    if (tryEscapeCobweb(bot, target, capabilities, toggles, state, tickCount)) {
        return;
    }

    tryPlaceCobwebOnTarget(bot, target, capabilities, toggles, state, tickCount, distance);
    tryPearlToReach(bot, target, capabilities, toggles, state, tickCount, distance);
    tryAxeSwitch(bot, target, capabilities, toggles, state, tickCount, distance);
}
