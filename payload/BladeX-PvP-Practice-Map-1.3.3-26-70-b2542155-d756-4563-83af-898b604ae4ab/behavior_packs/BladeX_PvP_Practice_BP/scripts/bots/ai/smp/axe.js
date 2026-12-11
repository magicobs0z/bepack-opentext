// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, EquipmentSlot } from "@minecraft/server";
import { equipHeldItem } from "./gear.js";
import { makeSword, makeAxe } from "../gear.js";
import { isBotCombatReady } from "../combatGate.js";
import { attackEntityWithReport } from "../attackBridge.js";
import { AXE_SWITCH_RANGE, AXE_SWITCH_COOLDOWN_TICKS } from "./settings.js";

/**
 * Whether the target is currently blocking, per the heuristic given:
 * crouching while holding a shield in the offhand specifically (not just
 * carrying one at all, and not mainhand).
 */
function isTargetBlocking(target) {
    try {
        if (!target.isSneaking) return false;

        const equippable = target.getComponent("minecraft:equippable");
        if (!equippable) return false;

        const off = equippable.getEquipment(EquipmentSlot.Offhand);
        return off?.typeId === "minecraft:shield" || off?.typeId === "bladex:shield";
    } catch (e) {
        return false;
    }
}

/**
 * If the target is carrying a shield, switches to the axe, lands one hit,
 * then switches back to the sword. Sets state.busyUntilTick for the
 * duration so it doesn't collide with the normal attack pipeline.
 */
export function tryAxeSwitch(bot, target, capabilities, toggles, state, tickCount, distance) {
    if (!capabilities.useAxe || !toggles.axe) return;
    if (!isTargetBlocking(target)) return;
    if (distance > AXE_SWITCH_RANGE) return;
    if (tickCount - (state.lastAxeSwitch ?? -Infinity) < AXE_SWITCH_COOLDOWN_TICKS) return;

    state.lastAxeSwitch = tickCount;
    state.busyUntilTick = tickCount + 8;

    equipHeldItem(bot, makeAxe());

    system.runTimeout(() => {
        if (!isBotCombatReady(bot)) return;
        if (target?.isValid) {
            try {
                attackEntityWithReport(bot, target);
            } catch (e) {
                // target may have moved out of range during the switch
            }
            state.lastAttackTick = tickCount + 4; // approximate the tick the axe actually lands
        }

        system.runTimeout(() => {
            if (!isBotCombatReady(bot)) return;
            equipHeldItem(bot, makeSword());
        }, 4);
    }, 4);
}
