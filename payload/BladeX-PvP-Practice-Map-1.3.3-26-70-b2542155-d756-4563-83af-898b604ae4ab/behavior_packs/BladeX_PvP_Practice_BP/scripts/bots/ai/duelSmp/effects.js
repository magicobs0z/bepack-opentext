// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { EffectTypes } from "@minecraft/server";

const MIRRORED_EFFECTS = new Set([
    "minecraft:strength",
    "minecraft:speed",
]);

const MIN_REAPPLY_DURATION = 40; // 2 seconds - don't reapply if bot already has >2s left

/**
 * Checks the target player's active effects and mirrors Strength and Speed
 * onto the bot with identical duration and amplifier. Avoids spam-reapplying
 * if the bot already has the effect with sufficient remaining time.
 */
export function mirrorEffects(bot, target) {
    if (!bot?.isValid || !target?.isValid) return;

    try {
        const targetEffects = target.getEffects();
        if (!targetEffects) return;

        for (const te of targetEffects) {
            if (!MIRRORED_EFFECTS.has(te.typeId)) continue;

            const botEffect = bot.getEffect(te.typeId);
            if (botEffect && botEffect.duration > MIN_REAPPLY_DURATION) {
                continue; // bot already has it with enough time left
            }

            try {
                bot.addEffect(te.typeId, te.duration, {
                    amplifier: te.amplifier,
                    showParticles: false,
                });
            } catch (e) {
                // effect may not be applicable
            }
        }
    } catch (e) {
        // target may not have getEffects available
    }
}
