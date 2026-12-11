// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import {
    system,
    world,
    CustomCommandStatus,
    CommandPermissionLevel,
    GameMode,
    EquipmentSlot,
    ItemStack,
    EnchantmentTypes,
    ItemTypes,
} from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";
import { LOBBY } from "../game/locations.js";
import { loadKit } from "../kits/load.js";

const PRACTICE_BOT_NAME = "BladeX_Practice";
const BOT_SPAWN = { x: 16, y: -15, z: 8 };
const PLAYER_SPAWN = { x: 16, y: -15, z: 5 };
const KIT_CHEST = { x: 24, y: -20, z: -1 };
const BETTER_SHIELD_MODE_TAG = "bladex:better_shield_on";
const NORMAL_SHIELD = "minecraft:shield";
const CUSTOM_SHIELD = "bladex:shield";

let practiceBot = null;
let practiceInterval = null;
let activePlayer = null;

export function isInStunslamPractice(playerId) {
    return activePlayer !== null && activePlayer.id === playerId;
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    customCommandRegistry.registerCommand(
        {
            name: "bpp:stunslam",
            description: "Start stun slam practice.",
            permissionLevel: CommandPermissionLevel.Any,
            cheatsRequired: false,
        },
        (origin) => {
            const player = origin.sourceEntity;
            if (!player) {
                return {
                    status: CustomCommandStatus.Failure,
                    message: "This command must be run by a player.",
                };
            }
            system.run(() => startStunslamPractice(player));
            return { status: CustomCommandStatus.Success };
        }
    );

    customCommandRegistry.registerCommand(
        {
            name: "bpp:ssleave",
            description: "Leave stun slam practice.",
            permissionLevel: CommandPermissionLevel.Any,
            cheatsRequired: false,
        },
        (origin) => {
            const player = origin.sourceEntity;
            if (!player) {
                return {
                    status: CustomCommandStatus.Failure,
                    message: "This command must be run by a player.",
                };
            }
            system.run(() => leaveStunslamPractice(player));
            return { status: CustomCommandStatus.Success };
        }
    );
});

// The BladeX shield is optional. It is used only when the BladeX Better Shield
// add-on is installed (the item type exists) AND currently switched on.
// Better Shield signals "ON" with an entity tag on every player and on this
// bot (tags are visible across behavior packs; dynamic properties are not).
function isBetterShieldEnabled() {
    try {
        if (!ItemTypes.get(CUSTOM_SHIELD)) return false;
    } catch {
        return false;
    }
    try {
        if (practiceBot?.isValid && practiceBot.hasTag(BETTER_SHIELD_MODE_TAG)) return true;
    } catch {}
    try {
        for (const player of world.getAllPlayers()) {
            if (player.hasTag(BETTER_SHIELD_MODE_TAG)) return true;
        }
    } catch {}
    return false;
}

function cloneShield(source, targetId) {
    const replacement = new ItemStack(targetId, 1);
    try {
        const sourceDurability = source?.getComponent("minecraft:durability");
        const targetDurability = replacement.getComponent("minecraft:durability");
        if (sourceDurability && targetDurability) {
            targetDurability.damage = Math.min(sourceDurability.damage, targetDurability.maxDurability - 1);
        }
    } catch {}
    try {
        const sourceEnchantable = source?.getComponent("minecraft:enchantable");
        const targetEnchantable = replacement.getComponent("minecraft:enchantable");
        if (sourceEnchantable && targetEnchantable) {
            const enchantments = sourceEnchantable.getEnchantments();
            if (enchantments.length) targetEnchantable.addEnchantments(enchantments);
        }
    } catch {}
    try {
        if (source?.nameTag) replacement.nameTag = source.nameTag;
    } catch {}
    try {
        const lore = source?.getLore?.();
        if (Array.isArray(lore) && lore.length) replacement.setLore(lore);
    } catch {}
    return replacement;
}

function isCustomShieldModeActive() {
    return isBetterShieldEnabled();
}

function getDesiredShieldId() {
    return isCustomShieldModeActive() ? CUSTOM_SHIELD : NORMAL_SHIELD;
}

function isShieldInFront(attacker, bot) {
    try {
        const view = bot.getViewDirection?.();
        const a = attacker?.location;
        const b = bot?.location;
        if (!view || !a || !b) return false;
        const ax = a.x - b.x;
        const az = a.z - b.z;
        const vl = Math.hypot(Number(view.x) || 0, Number(view.z) || 0);
        const al = Math.hypot(ax, az);
        if (vl <= 0.0001 || al <= 0.0001) return false;
        return ((view.x * ax + view.z * az) / (vl * al)) >= 0;
    } catch {
        return false;
    }
}

let stunslamBlockedTick = -1;
let stunslamShieldDisabledUntilTick = 0;
let stunslamLastDamageTick = -999999;

function damagePracticeShield(amount) {
    const damageAmount = Math.max(0, Number(amount) || 0);
    if (damageAmount <= 0) return;
    if (stunslamLastDamageTick === system.currentTick) return;
    stunslamLastDamageTick = system.currentTick;

    system.run(() => {
        try {
            if (!practiceBot?.isValid) return;
            const equippable = practiceBot.getComponent("minecraft:equippable");
            const shield = equippable?.getEquipment(EquipmentSlot.Mainhand);
            if (!shield || shield.typeId !== CUSTOM_SHIELD) return;

            const durability = shield.getComponent("minecraft:durability");
            if (!durability) return;

            const nextDamage = durability.damage + damageAmount;
            if (nextDamage >= durability.maxDurability) {
                equippable.setEquipment(EquipmentSlot.Mainhand, undefined);
                try { practiceBot.dimension.playSound("random.break", practiceBot.location); } catch {}
                return;
            }

            // This mutation is intentionally inside system.run(), outside the
            // restricted entityHurt before-event.
            durability.damage = nextDamage;
            equippable.setEquipment(EquipmentSlot.Mainhand, shield);
            try { practiceBot.dimension.playSound("item.shield.block", practiceBot.location); } catch {}
        } catch (e) {
            console.warn(`[BladeX PvP Practice] StunSlam custom shield durability error: ${e instanceof Error ? e.message : String(e)}`);
        }
    });
}

function startStunslamShieldDisabled() {
    stunslamShieldDisabledUntilTick = system.currentTick + 100; // 5 seconds

    // Same sound as the normal-player shield disable. Deferred because this
    // runs inside the restricted entityHurt before-event.
    system.run(() => {
        try {
            practiceBot.dimension.playSound("random.break", practiceBot.location);
        } catch {}
    });
}

function isStunslamShieldDisabled() {
    return system.currentTick < stunslamShieldDisabledUntilTick;
}

function getPracticeAttacker(event) {
    try {
        if (event?.damageSource?.damagingEntity?.isValid !== false) return event.damageSource.damagingEntity;
    } catch {}
    try {
        if (activePlayer?.isValid) return activePlayer;
    } catch {}
    return undefined;
}

function getAttackerHeldItem(attacker) {
    try {
        return attacker?.getComponent("minecraft:inventory")?.container?.getItem(attacker.selectedSlotIndex);
    } catch {}
    return undefined;
}

function isAxe(attacker) {
    return !!getAttackerHeldItem(attacker)?.typeId?.includes("axe");
}

function preservePracticeAttackerMovement(attacker) {
    if (!attacker) return;

    // Capture the attacker's velocity before the shield hit is resolved.
    // Clearing velocity outright makes walking/jumping feel broken, while a
    // fixed downward impulse makes mace blocks feel like the attacker is
    // forcibly knocked down. Instead, compensate only for the velocity delta
    // that appeared during the blocked hit.
    let before;
    try {
        const velocity = attacker.getVelocity?.();
        if (!velocity) return;
        before = { x: Number(velocity.x) || 0, y: Number(velocity.y) || 0, z: Number(velocity.z) || 0 };
    } catch {
        return;
    }

    system.run(() => {
        try {
            if (attacker.isValid === false) return;
            const current = attacker.getVelocity?.();
            if (!current) return;
            // Only correct horizontal knockback. Preserve vertical velocity
            // so jumping, falling, and gravity are not overwritten.
            const impulse = {
                x: before.x - (Number(current.x) || 0),
                y: 0,
                z: before.z - (Number(current.z) || 0),
            };
            if (Math.abs(impulse.x) + Math.abs(impulse.y) + Math.abs(impulse.z) > 0.001) {
                attacker.applyImpulse?.(impulse);
            }
        } catch (e) {
            console.warn(`[BladeX PvP Practice] StunSlam movement compensation error: ${e instanceof Error ? e.message : String(e)}`);
        }
    });
}

function startStunslamPractice(player) {
    // Only one player can practice at a time
    if (activePlayer !== null && activePlayer.id !== player.id) {
        player.sendMessage("§cSomeone is already using stun slam practice.");
        return;
    }
    cleanupPractice();
    stunslamShieldDisabledUntilTick = 0;
    stunslamLastDamageTick = -999999;

    const dim = world.getDimension("overworld");

    // Spawn bot
    try {
        practiceBot = spawnSimulatedPlayer(
            { x: BOT_SPAWN.x, y: BOT_SPAWN.y, z: BOT_SPAWN.z, dimension: dim },
            PRACTICE_BOT_NAME,
            GameMode.Survival
        );
    } catch (e) {
        console.warn("Failed to spawn practice bot:", e);
        player.sendMessage("§cFailed to spawn practice bot.");
        return;
    }

    // Mark the bot so other BladeX systems can identify the actual
    // SimulatedPlayer even when normal player queries do not expose it.
    try {
        practiceBot.addTag("bladex:stunslam_bot");
    } catch (e) {
        console.warn(`[BladeX PvP Practice] could not tag the practice bot: ${e instanceof Error ? e.stack || e.message : String(e)}`);
    }

    // Force crouch immediately after spawn
    forceCrouch(practiceBot);

    // Give bot gear
    try {
        const container = practiceBot.getComponent("minecraft:inventory")?.container;
        const equippable = practiceBot.getComponent("minecraft:equippable");

        if (container) {
            // Fill inventory with backup shields
            const shield = new ItemStack("minecraft:shield", 1);
            try {
                const unbreaking = EnchantmentTypes.get("unbreaking");
                if (unbreaking) {
                    shield.addEnchantment({ type: unbreaking, level: 3 });
                }
            } catch (e) {}

            for (let i = 0; i < 9; i++) {
                container.setItem(i, shield);
            }
        }

        if (equippable) {
            // Shield in main hand
            const mainShield = new ItemStack(getDesiredShieldId(), 1);
            try {
                const unbreaking = EnchantmentTypes.get("unbreaking");
                if (unbreaking) {
                    mainShield.addEnchantment({ type: unbreaking, level: 3 });
                }
            } catch (e) {}
            equippable.setEquipment(EquipmentSlot.Mainhand, mainShield);

            // Totem in offhand
            equippable.setEquipment(EquipmentSlot.Offhand, new ItemStack("minecraft:totem_of_undying", 1));
        }
    } catch (e) {
        console.warn("Failed to equip practice bot:", e);
    }

    // Teleport player and give kit
    try {
        player.teleport(PLAYER_SPAWN, { dimension: dim });
        loadKit(player, KIT_CHEST);
        player.sendMessage("Stun Slam Practice Started!");
    } catch (e) {
        console.warn("Failed to teleport/equip player:", e);
        player.sendMessage("§cFailed to set up practice.");
        cleanupPractice();
        return;
    }

    activePlayer = player;

    // Face the nearest player from the first tick on.
    facePracticeBotToNearestPlayer();

    // Start management interval — run every tick for responsive crouching
    practiceInterval = system.runInterval(() => {
        if (!practiceBot?.isValid) {
            cleanupPractice();
            return;
        }

        // Crouch while the shield is up, stand while it is axe-disabled.
        forceCrouch(practiceBot);

        // Always face the nearest player so the shield is held toward them.
        facePracticeBotToNearestPlayer();

        // Keep bot at spawn position (no knockback)
        const dx = practiceBot.location.x - BOT_SPAWN.x;
        const dy = practiceBot.location.y - BOT_SPAWN.y;
        const dz = practiceBot.location.z - BOT_SPAWN.z;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5 || Math.abs(dz) > 0.5) {
            try {
                practiceBot.teleport(BOT_SPAWN, { dimension: dim });
                // Teleport can reset the pose, so keep the bot crouching.
                // The resource-pack animation independently lowers the shield
                // while the cooldown is active.
                forceCrouch(practiceBot);
            } catch (e) {}
        }

        // Maintain the shield in the main hand. The Better Shield addon exposes
        // its global ON/OFF state through a normal entity tag on the real player.
        // If that tag is present, StunSlam uses bladex:shield; otherwise it uses
        // the vanilla minecraft:shield.
        try {
            const equippable = practiceBot.getComponent("minecraft:equippable");
            const container = practiceBot.getComponent("minecraft:inventory")?.container;
            // Read the shared world setting directly. This is authoritative and
            // does not depend on SimulatedPlayer tag/query visibility.
            const useCustomShield = isCustomShieldModeActive();
            const desiredId = useCustomShield ? CUSTOM_SHIELD : NORMAL_SHIELD;

            if (equippable) {
                const mainhand = equippable.getEquipment(EquipmentSlot.Mainhand);
                if (useCustomShield && mainhand?.typeId === CUSTOM_SHIELD && isStunslamShieldDisabled()) {
                    try { mainhand.getComponent("minecraft:cooldown")?.startCooldown(practiceBot); } catch {}
                }

                if (mainhand?.typeId === desiredId) {
                    // Already using the correct shield type.
                } else if (mainhand?.typeId === NORMAL_SHIELD || mainhand?.typeId === CUSTOM_SHIELD) {
                    // Switch the shield type while keeping the shield in the main hand.
                    equippable.setEquipment(EquipmentSlot.Mainhand, cloneShield(mainhand, desiredId));
                } else {
                    // Main hand has no shield. Search inventory for either shield type.
                    let foundShield = null;
                    let foundSlot = -1;

                    if (container) {
                        for (let i = 0; i < container.size; i++) {
                            const item = container.getItem(i);
                            if (item?.typeId === NORMAL_SHIELD || item?.typeId === CUSTOM_SHIELD) {
                                foundShield = item;
                                foundSlot = i;
                                break;
                            }
                        }
                    }

                    if (foundShield) {
                        equippable.setEquipment(EquipmentSlot.Mainhand, cloneShield(foundShield, desiredId));
                        if (foundSlot >= 0) container.setItem(foundSlot, undefined);
                    } else {
                        equippable.setEquipment(EquipmentSlot.Mainhand, new ItemStack(desiredId, 1));
                    }
                }
            }
        } catch (e) {
            console.warn(`[BladeX PvP Practice] Failed to maintain StunSlam shield: ${e instanceof Error ? e.message : String(e)}`);
        }

        // Re-equip totem if missing from offhand
        try {
            const equippable = practiceBot.getComponent("minecraft:equippable");
            const offhand = equippable?.getEquipment(EquipmentSlot.Offhand);
            if (!offhand || offhand.typeId !== "minecraft:totem_of_undying") {
                equippable.setEquipment(EquipmentSlot.Offhand, new ItemStack("minecraft:totem_of_undying", 1));
            }
        } catch (e) {}
    }, 1);
}

function facePracticeBotToNearestPlayer() {
    try {
        if (!practiceBot?.isValid) return;
        const origin = practiceBot.location;
        let nearest = null;
        let nearestDistSq = Infinity;
        for (const p of world.getAllPlayers()) {
            if (!p?.isValid || p === practiceBot || p.id === practiceBot.id) continue;
            if (typeof p.name === "string" && p.name.startsWith("BladeX_")) continue; // other bots
            if (p.dimension.id !== practiceBot.dimension.id) continue;
            const dx = p.location.x - origin.x;
            const dy = p.location.y - origin.y;
            const dz = p.location.z - origin.z;
            const d = dx * dx + dy * dy + dz * dz;
            if (d < nearestDistSq) { nearest = p; nearestDistSq = d; }
        }
        if (!nearest) nearest = activePlayer?.isValid ? activePlayer : null;
        if (!nearest) return;

        const dx = nearest.location.x - origin.x;
        const dz = nearest.location.z - origin.z;
        const dy = (nearest.location.y + 1.6) - (origin.y + 1.6);
        const horizontal = Math.hypot(dx, dz);
        if (horizontal < 0.001) return;
        const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
        const pitch = (-Math.atan2(dy, horizontal) * 180) / Math.PI;
        practiceBot.setRotation({ x: pitch, y: yaw });
    } catch {}
}

function forceCrouch(bot) {
    if (!bot?.isValid) return;
    try {
        // Crouching raises the shield; while the axe disable is running the bot
        // stands up so the shield animation stops, then crouches again.
        bot.isSneaking = !isStunslamShieldDisabled();
    } catch (e) {
        console.warn("Failed to crouch bot (isSneaking):", e);
    }
}

function leaveStunslamPractice(player) {
    if (!isInStunslamPractice(player.id)) {
        player.sendMessage("§cYou are not in stun slam practice.");
        return;
    }
    cleanupPractice();
    try {
        // Clear player inventory
        const container = player.getComponent("minecraft:inventory")?.container;
        if (container) {
            for (let i = 0; i < container.size; i++) {
                container.setItem(i, undefined);
            }
        }
        player.teleport(LOBBY.playerSpawn, {
            dimension: world.getDimension("overworld"),
            facingLocation: LOBBY.playerFacing,
        });
        player.runCommand("gamemode survival @s");
        player.sendMessage("§aReturned to lobby.");
    } catch (e) {
        player.sendMessage("§cFailed to return to lobby.");
    }
}

function cleanupPractice() {
    if (practiceInterval !== null) {
        try {
            system.clearRun(practiceInterval);
        } catch (e) {}
        practiceInterval = null;
    }
    if (practiceBot?.isValid) {
        try {
            practiceBot.remove();
        } catch (e) {}
    }
    practiceBot = null;
    activePlayer = null;
    stunslamShieldDisabledUntilTick = 0;
    stunslamLastDamageTick = -999999;
}

// Cleanup when player leaves
world.beforeEvents.entityHurt.subscribe((event) => {
    if (!practiceBot?.isValid || event?.hurtEntity !== practiceBot) return;
    if (!isBetterShieldEnabled()) return;

    const cause = event?.damageSource?.cause;
    if (cause !== "entityAttack" && cause !== "maceSmash") return;

    try {
        const equippable = practiceBot.getComponent("minecraft:equippable");
        const shield = equippable?.getEquipment(EquipmentSlot.Mainhand);
        if (!shield || shield.typeId !== CUSTOM_SHIELD || !practiceBot.isSneaking) return;
        if (isStunslamShieldDisabled()) return;

        const attacker = getPracticeAttacker(event);
        if (!attacker || !isShieldInFront(attacker, practiceBot)) return;

        const axeHit = isAxe(attacker);
        const maceHit = cause === "maceSmash";

        // Match the normal-player Better Shield path:
        // - axe: block the hit, then disable the shield for 5 seconds
        // - mace smash: block, take 10 durability, preserve the attacker's
        //   existing movement, and suppress the defender's Wind Burst launch
        // - normal attack: block and take 1 durability
        event.cancel = true;
        stunslamBlockedTick = system.currentTick;

        if (axeHit) {
            startStunslamShieldDisabled();
            preservePracticeAttackerMovement(attacker);
            return;
        }

        if (maceHit) {
            preservePracticeAttackerMovement(attacker);
            // Preserve the intended shield-vs-mace effect: push the attacker
            // downward after compensating for horizontal shield-hit knockback.
            system.run(() => {
                try {
                    if (attacker?.isValid !== false) attacker?.applyImpulse?.({ x: 0, y: -2, z: 0 });
                } catch (e) {
                    console.warn(`[BladeX PvP Practice] StunSlam mace downward push failed: ${e instanceof Error ? e.message : String(e)}`);
                }
            });

            // Wind Burst is applied to the shield holder after the mace hit;
            // clear the bot's velocity for several ticks just like Better Shield.
            for (const delay of [0, 1, 2, 3]) {
                system.runTimeout(() => {
                    try {
                        if (practiceBot?.isValid) practiceBot.clearVelocity?.();
                    } catch {}
                }, delay);
            }
            damagePracticeShield(10);
            return;
        }

        preservePracticeAttackerMovement(attacker);
        damagePracticeShield(1);
    } catch (e) {
        console.warn(`[BladeX PvP Practice] STUNSLAM custom shield block error: ${e instanceof Error ? e.message : String(e)}`);
    }
});

world.afterEvents.entityHurt.subscribe((event) => {
    if (!practiceBot?.isValid || event?.hurtEntity !== practiceBot) return;
    try {
        const cause = String(event.damageSource?.cause ?? "unknown");
        const health = practiceBot.getComponent("minecraft:health");
        const current = health?.currentValue;

        // SimulatedPlayer builds can report the after-event even when the
        // before-event path is skipped. In that case, undo the damage for a
        // front-facing custom shield hit so the bot still behaves like the
        // Better Shield custom shield.
        if (isBetterShieldEnabled() && !isStunslamShieldDisabled() && stunslamBlockedTick !== system.currentTick) {
            const eq = practiceBot.getComponent("minecraft:equippable");
            const shield = eq?.getEquipment(EquipmentSlot.Mainhand);
            const attacker = getPracticeAttacker(event);
            if (shield?.typeId === CUSTOM_SHIELD && practiceBot.isSneaking &&
                (cause === "entityAttack" || cause === "maceSmash") && attacker &&
                isShieldInFront(attacker, practiceBot) && health) {
                const damage = Number(event.damage ?? 0);
                if (damage > 0) health.setCurrentValue(Math.min(health.defaultValue, current + damage));
            }
        }
    } catch (e) {
        console.warn(`[BladeX PvP Practice] STUNSLAM BOT HURT CHECK ERROR | ${e instanceof Error ? e.message : String(e)}`);
    }
});

world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    if (activePlayer && activePlayer.id === playerId) {
        cleanupPractice();
    }
});
