// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system } from "@minecraft/server";

// Cross-addon bridge for SimulatedPlayer attacks.
// EntityHurtBeforeEvent can expose damagingEntity as undefined for
// SimulatedPlayer.attackEntity(), so the bot addon writes a short-lived
// entity tag onto the real target immediately before the attack.
//
// We intentionally use entity tags rather than dynamic properties here.
// Dynamic properties are scoped to the behavior pack that declares them,
// while tags are directly visible to the separate Better Shield behavior pack.
const SIM_ATTACK_PREFIX = "bladex:sim_attack|";
const SIM_ATTACK_CLEANUP_TICKS = 6;

function safeName(bot) {
    try {
        if (typeof bot.name === "string" && bot.name) return bot.name;
    } catch {}
    try {
        if (typeof bot.nameTag === "string" && bot.nameTag) return bot.nameTag;
    } catch {}
    return "<simulated-player>";
}

function getWeapon(bot) {
    try {
        return bot.getComponent("minecraft:inventory")?.container?.getItem(bot.selectedSlotIndex)?.typeId ?? "";
    } catch {
        return "";
    }
}

function removeOldReports(target) {
    try {
        for (const tag of target.getTags()) {
            if (typeof tag === "string" && tag.startsWith(SIM_ATTACK_PREFIX)) {
                try { target.removeTag(tag); } catch {}
            }
        }
    } catch {}
}

export function reportSimulatedAttack(bot, target) {
    if (!bot?.isValid || !target?.isValid) return false;

    try {
        const location = bot.location;
        if (!location) return false;

        removeOldReports(target);

        const tick = system.currentTick;
        const name = safeName(bot).replace(/[|\n\r]/g, "_");
        const weapon = getWeapon(bot).replace(/[|\n\r]/g, "_");

        // Keep the tag compact and deterministic. Entity tags are limited to
        // 256 characters, and these values are all tiny in practice.
        const tag = `${SIM_ATTACK_PREFIX}${tick}|${Number(location.x)}|${Number(location.y)}|${Number(location.z)}|${name}|${weapon}`;
        if (tag.length >= 256) return false;

        const added = target.addTag(tag);
        if (!added) return false;

        // Safety cleanup in case the hurt event is not emitted/cancelled.
        system.runTimeout(() => {
            try { target.removeTag(tag); } catch {}
        }, SIM_ATTACK_CLEANUP_TICKS);

        return true;
    } catch (e) {
        console.warn(`[BladeX PvP Practice] Failed to report simulated attack: ${e instanceof Error ? e.message : String(e)}`);
        return false;
    }
}

export function attackEntityWithReport(bot, target) {
    reportSimulatedAttack(bot, target);
    bot.attackEntity(target);
}
