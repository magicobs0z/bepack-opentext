// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import {
    world,
    EquipmentSlot,
} from "@minecraft/server";

export function loadKit(player, chestPos) {
    const overworld = world.getDimension("overworld");

    const chest = overworld.getBlock(chestPos);
    if (!chest) {
        player.sendMessage("§cInvalid chest coordinates.");
        return;
    }

    const container = chest.getComponent("minecraft:inventory")?.container;

    if (!container) {
        player.sendMessage("§cBlock is not a chest.");
        return;
    }

    if (container.size !== 54) {
        player.sendMessage("§cChest must be a double chest.");
        return;
    }

    const inventory = player.getComponent("minecraft:inventory")?.container;
    const equippable = player.getComponent("minecraft:equippable");

    if (!inventory || !equippable) {
        player.sendMessage("§cFailed to access player inventory.");
        return;
    }

    // Clear inventory
    for (let i = 0; i < inventory.size; i++) {
        inventory.setItem(i);
    }

    // Clear equipment
    equippable.setEquipment(EquipmentSlot.Head);
    equippable.setEquipment(EquipmentSlot.Chest);
    equippable.setEquipment(EquipmentSlot.Legs);
    equippable.setEquipment(EquipmentSlot.Feet);
    equippable.setEquipment(EquipmentSlot.Offhand);

    // Armor
    equippable.setEquipment(EquipmentSlot.Head, container.getItem(0)?.clone());
    equippable.setEquipment(EquipmentSlot.Chest, container.getItem(1)?.clone());
    equippable.setEquipment(EquipmentSlot.Legs, container.getItem(2)?.clone());
    equippable.setEquipment(EquipmentSlot.Feet, container.getItem(3)?.clone());

    // Offhand
    equippable.setEquipment(EquipmentSlot.Offhand, container.getItem(8)?.clone());

    // Inventory Row 1 (Chest slots 18-26)
    for (let i = 0; i < 9; i++) {
        inventory.setItem(9 + i, container.getItem(18 + i)?.clone());
    }

    // Inventory Row 2 (Chest slots 27-35)
    for (let i = 0; i < 9; i++) {
        inventory.setItem(18 + i, container.getItem(27 + i)?.clone());
    }

    // Inventory Row 3 (Chest slots 36-44)
    for (let i = 0; i < 9; i++) {
        inventory.setItem(27 + i, container.getItem(36 + i)?.clone());
    }

    // Hotbar (Chest slots 45-53)
    for (let i = 0; i < 9; i++) {
        inventory.setItem(i, container.getItem(45 + i)?.clone());
    }

    player.sendMessage("§aKit loaded!");
}