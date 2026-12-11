// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { EquipmentSlot, ItemStack, EnchantmentTypes } from "@minecraft/server";
import { REGEAR_DURABILITY_THRESHOLD } from "./settings.js";
import { getGearTier } from "../../game/config.js";

const ARMOR_PIECES = [
    { slot: EquipmentSlot.Head, suffix: "helmet" },
    { slot: EquipmentSlot.Chest, suffix: "chestplate" },
    { slot: EquipmentSlot.Legs, suffix: "leggings" },
    { slot: EquipmentSlot.Feet, suffix: "boots", featherFalling: true },
];

const SWORD_SLOT = 0;

function tierItemId(suffix, tier = getGearTier()) {
    return `minecraft:${tier}_${suffix}`;
}

/**
 * Exposed for SMP files (axe.js, pearl.js, smp/cobweb.js) that need to
 * re-equip the bot's sword/axe respecting the current gear tier AND its
 * enchantments - swapping to a bare, unenchanted ItemStack was the bug
 * that made enchants disappear after switching items and back.
 *
 * Accepts an optional tier override (e.g. "diamond" for SMP duels) so the
 * duel bot's gear matches its gamemode regardless of the global practice
 * config.
 */
export function makeSword(tier = getGearTier()) {
    return enchant(new ItemStack(tierItemId("sword", tier), 1), [
        ["minecraft:sharpness", 5],
        ["minecraft:unbreaking", 3],
        ["minecraft:mending", 1],
    ]);
}

export function makeSwordDuel() {
    return enchant(new ItemStack("minecraft:diamond_sword", 1), [
        ["minecraft:unbreaking", 3],
        ["minecraft:mending", 1],
    ]);
}

export function makeUHCSword() {
    return enchant(new ItemStack("minecraft:diamond_sword", 1), [
        ["minecraft:sharpness", 3],
        ["minecraft:unbreaking", 3],
        ["minecraft:mending", 1],
    ]);
}

export function makeAxe(tier = getGearTier()) {
    return enchant(new ItemStack(tierItemId("axe", tier), 1), [
        ["minecraft:sharpness", 5],
        ["minecraft:unbreaking", 3],
        ["minecraft:mending", 1],
    ]);
}

/**
 * The mace item has no material-tier variants (unlike sword/axe/armor),
 * so it isn't run through tierItemId. enchantChoice is "breach" (level 4)
 * or "density" (level 5) - the two are mutually exclusive in real
 * Minecraft too, so only one is ever applied.
 */
export function makeMace(enchantChoice, windBurst = true) {
    const enchants = [
        ["minecraft:unbreaking", 3],
        ["minecraft:mending", 1],
    ];

    if (enchantChoice === "density") {
        enchants.push(["minecraft:density", 5]);
    } else {
        enchants.push(["minecraft:breach", 4]);
    }

    if (windBurst) {
        enchants.push(["minecraft:wind_burst", 1]);
    }

    return enchant(new ItemStack("minecraft:mace", 1), enchants);
}

function enchant(stack, enchants) {
    try {
        const enchantable = stack.getComponent("minecraft:enchantable");
        if (!enchantable) return stack;

        for (const [enchantId, level] of enchants) {
            const type = EnchantmentTypes.get(enchantId);
            if (type) enchantable.addEnchantment({ type, level });
        }
    } catch (e) {
        console.warn("Failed to apply enchantments:", e);
    }

    return stack;
}

export function makeArmorPiece(piece, tier = getGearTier()) {
    const enchants = [
        ["minecraft:protection", 4],
        ["minecraft:unbreaking", 3],
        ["minecraft:mending", 1],
    ];

    if (piece.featherFalling) {
        enchants.push(["minecraft:feather_falling", 4]);
    }

    return enchant(new ItemStack(tierItemId(piece.suffix, tier), 1), enchants);
}

function makeTotem() {
    return new ItemStack("minecraft:totem_of_undying", 1);
}

/**
 * True once an item is missing, is the wrong gear tier (e.g. tier was
 * changed mid-match), or its remaining durability has dropped to
 * REGEAR_DURABILITY_THRESHOLD or below (about to break).
 */
function needsRegear(item, expectedTypeId) {
    if (!item) return true;
    if (expectedTypeId && item.typeId !== expectedTypeId) return true;

    const durability = item.getComponent("minecraft:durability");
    if (!durability) return false; // no durability component = can't break

    const remaining = durability.maxDurability - durability.damage;
    return remaining <= REGEAR_DURABILITY_THRESHOLD;
}

/**
 * Gives the bot a full enchanted armor set + sword at the given tier
 * (defaults to global config), and an infinite totem. Same loadout for
 * every difficulty (per spec) except "bot", which never fights but still
 * gets geared up.
 */
export function equipBotGear(bot, tier = getGearTier()) {
    const equippable = bot.getComponent("minecraft:equippable");
    const inventory = bot.getComponent("minecraft:inventory")?.container;

    if (!equippable) {
        console.warn("equipBotGear: bot has no equippable component.");
        return;
    }

    for (const piece of ARMOR_PIECES) {
        equippable.setEquipment(piece.slot, makeArmorPiece(piece, tier));
    }

    equippable.setEquipment(EquipmentSlot.Offhand, makeTotem());

    const sword = makeSword(tier);

    if (inventory) {
        inventory.setItem(SWORD_SLOT, sword);
    }

    // Belt-and-suspenders: EquipmentSlot.Mainhand exists as its own slot in
    // the real API alongside the hotbar-based approach above. Setting both
    // means clearBotGear() below can reliably clear whichever one is
    // actually authoritative for what the bot is rendered holding.
    try {
        equippable.setEquipment(EquipmentSlot.Mainhand, sword.clone());
    } catch (e) {
        // Mainhand may not be a settable slot in every environment - the
        // inventory-based approach above is the fallback.
    }

    // NOTE: assumes SimulatedPlayer/Player exposes a settable
    // selectedSlotIndex to choose the held hotbar slot - verify in-game.
    try {
        bot.selectedSlotIndex = SWORD_SLOT;
    } catch (e) {
        console.warn("Failed to select sword slot:", e);
    }
}

/**
 * Called periodically while practice or duels are running. Regears a piece
 * once it's missing, the wrong tier, or about to break (see needsRegear),
 * and restores the totem if it's ever missing. Accepts an optional tier
 * override so duel bots maintain their gamemode-specific gear regardless of
 * the global practice config.
 *
 * Set regearTotem=false for duel bots that manage their own totem count
 * (e.g. SMP with 2 totems) to prevent infinite totem regearing.
 */
export function regearWatchdog(bot, tier = getGearTier(), regearTotem = true) {
    const equippable = bot.getComponent("minecraft:equippable");
    if (!equippable) return;

    for (const piece of ARMOR_PIECES) {
        const current = equippable.getEquipment(piece.slot);

        if (needsRegear(current, tierItemId(piece.suffix, tier))) {
            equippable.setEquipment(piece.slot, makeArmorPiece(piece, tier));
        }
    }

    if (regearTotem) {
        const offhand = equippable.getEquipment(EquipmentSlot.Offhand);
        // Don't replace a shield with a totem — bot only gets 1 totem, then
        // plays with shield permanently after it pops (SMP duel spec).
        if (!offhand || (offhand.typeId !== "minecraft:totem_of_undying" && offhand.typeId !== "minecraft:shield")) {
            equippable.setEquipment(EquipmentSlot.Offhand, makeTotem());
        }
    }

    const inventory = bot.getComponent("minecraft:inventory")?.container;
    const sword = inventory?.getItem(SWORD_SLOT);

    if (inventory && needsRegear(sword, tierItemId("sword", tier))) {
        inventory.setItem(SWORD_SLOT, makeSword(tier));
    }
}

/**
 * Strips all armor, offhand, and inventory items from the bot - used when
 * it's returned to the lobby after practice so it doesn't stand around
 * still holding its sword.
 */
export function clearBotGear(bot) {
    const equippable = bot.getComponent("minecraft:equippable");
    const inventory = bot.getComponent("minecraft:inventory")?.container;

    if (equippable) {
        equippable.setEquipment(EquipmentSlot.Head);
        equippable.setEquipment(EquipmentSlot.Chest);
        equippable.setEquipment(EquipmentSlot.Legs);
        equippable.setEquipment(EquipmentSlot.Feet);
        equippable.setEquipment(EquipmentSlot.Offhand);

        try {
            equippable.setEquipment(EquipmentSlot.Mainhand);
        } catch (e) {
            // see the matching note in equipBotGear
        }
    }

    if (inventory) {
        for (let i = 0; i < inventory.size; i++) {
            inventory.setItem(i);
        }
    }
}
