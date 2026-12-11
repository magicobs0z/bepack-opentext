// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system } from "@minecraft/server";
import { getBot, isBotSpawned } from "../../manager.js";
import { getEffectToggles } from "./toggles.js";

const CHECK_INTERVAL_TICKS = 5;
const EFFECT_DURATION_TICKS = 200; // 10s - refreshed well before it can run out, simulating "infinite"

const lastApplied = {}; // effectId -> { enabled, amplifier, showParticles }

/**
 * Applies (or refreshes) a single effect if its toggle is on, or removes
 * it if the toggle is off. amplifier in config is 1-indexed (Level I/II)
 * to match the UI; the API's amplifier is 0-indexed, so it's converted
 * here. Reapplies immediately whenever the desired config actually
 * changes (not just when duration is running low) - otherwise a settings
 * change (e.g. amplifier 1 -> 2) could silently sit stale on an already-
 * applied effect for up to EFFECT_DURATION_TICKS before it took effect.
 */
function syncEffect(bot, effectId, config, showParticles) {
    const desired = {
        enabled: !!config?.enabled,
        amplifier: config?.amplifier ?? 1,
        showParticles,
    };
    const last = lastApplied[effectId];
    const changed =
        !last ||
        last.enabled !== desired.enabled ||
        last.amplifier !== desired.amplifier ||
        last.showParticles !== desired.showParticles;

    if (!desired.enabled) {
        try {
            if (bot.getEffect(effectId)) bot.removeEffect(effectId);
        } catch (e) {
            // effect wasn't present - nothing to do
        }
        lastApplied[effectId] = desired;
        return;
    }

    try {
        const existing = bot.getEffect(effectId);
        // unchanged and still has plenty of time left - don't spam-reapply
        if (!changed && existing && existing.duration > CHECK_INTERVAL_TICKS * 2) return;

        const amplifier = desired.amplifier - 1;
        bot.addEffect(effectId, EFFECT_DURATION_TICKS, { amplifier, showParticles: desired.showParticles });
        lastApplied[effectId] = desired;
    } catch (e) {
        console.warn(`Failed to apply effect '${effectId}':`, e);
    }
}

system.runInterval(() => {
    if (!isBotSpawned()) return;

    const bot = getBot();
    if (!bot?.isValid) return;

    const toggles = getEffectToggles();

    syncEffect(bot, "strength", toggles.strength, toggles.showParticles);
    syncEffect(bot, "speed", toggles.speed, toggles.showParticles);
    syncEffect(bot, "fire_resistance", toggles.fireResistance, toggles.showParticles);
}, CHECK_INTERVAL_TICKS);
