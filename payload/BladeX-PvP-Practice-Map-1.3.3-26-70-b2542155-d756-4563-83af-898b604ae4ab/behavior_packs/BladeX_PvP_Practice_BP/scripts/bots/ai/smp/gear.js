// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { ItemStack } from "@minecraft/server";

export const HELD_SLOT = 0;

/**
 * Swaps whatever the bot is holding for the given item. Accepts either a
 * plain item id string (creates a bare, unenchanted ItemStack - fine for
 * buckets/pearls/webs) or a pre-built ItemStack (e.g. from gear.js's
 * makeSword()/makeAxe(), which carries the real enchantments). Passing a
 * bare id for the sword/axe was the bug that made enchantments disappear
 * every time the bot switched items and back.
 */
export function equipHeldItem(bot, itemOrId) {
    const inventory = bot.getComponent("minecraft:inventory")?.container;
    if (!inventory) return;

    const item = typeof itemOrId === "string" ? new ItemStack(itemOrId, 1) : itemOrId;

    inventory.setItem(HELD_SLOT, item);

    try {
        bot.selectedSlotIndex = HELD_SLOT;
    } catch (e) {
        // see the matching note in bots/ai/gear.js
    }
}
