// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import {
    system,
    world,
    CustomCommandStatus,
    CustomCommandParamType,
    CommandPermissionLevel,
} from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import {
    sendDuelRequest,
    getOutgoingRequest,
    cancelRequest,
    removeRequestByTarget,
    findRequestToTarget,
    isPlayerInDuel,
    getActiveDuelForPlayer,
    areAllArenasOccupied,
} from "../game/duelState.js";
import { isInStunslamPractice } from "./stunslam.js";
import {
    getAvailableDuelBot,
    startBotDuel,
    startPlayerDuel,
    forceEndDuel,
} from "../bots/duelManager.js";
import { AVAILABLE_MAP_KEYS, getMapData } from "../game/duelLocations.js";
import { VALID_DIFFICULTIES } from "../game/config.js";

const BOT_GAMEMODES = ["SMP", "UHC", "Sword", "Mace"];
const PLAYER_GAMEMODES = [
    "SMP",
    "UHC",
    "Sword",
    "Mace",
    "Crystal",
    "Spear Mace",
    "Elytra Mace",
    "Pot PvP",
    "Cart PvP",
];
const BEST_OF_OPTIONS = [1, 3, 5];

const BOT_NAME_SET = new Set(["BladeX_Bot", "BladeX_Duel", "BladeX_Duel2"]);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    // ── /bpp:duels ── opens the duel UI
    customCommandRegistry.registerCommand(
        {
            name: "bpp:duels",
            description: "Open the duels menu to challenge a bot or player.",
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
            system.run(() => openMainForm(player));
            return { status: CustomCommandStatus.Success };
        }
    );

    // ── /bpp:duel ── management commands (accept / deny / cancel / leave)
    customCommandRegistry.registerCommand(
        {
            name: "bpp:duel",
            description: "Manage duel requests and active duels.",
            permissionLevel: CommandPermissionLevel.Any,
            cheatsRequired: false,
            mandatoryParameters: [],
            optionalParameters: [
                { name: "subcommand", type: CustomCommandParamType.String },
            ],
        },
        (origin, subcommand) => {
            const player = origin.sourceEntity;
            if (!player) {
                return {
                    status: CustomCommandStatus.Failure,
                    message: "This command must be run by a player.",
                };
            }

            const sub = (subcommand ?? "").toLowerCase();

            if (sub === "accept") {
                return handleAccept(player);
            }
            if (sub === "deny") {
                return handleDeny(player);
            }
            if (sub === "cancel") {
                return handleCancel(player);
            }
            if (sub === "leave") {
                return handleLeave(player);
            }

            return {
                status: CustomCommandStatus.Failure,
                message: "§cUsage: /bpp:duel <accept|deny|cancel|leave>",
            };
        }
    );
});

// ── Subcommand Handlers ──

function handleAccept(player) {
    const req = findRequestToTarget(player.id);
    if (!req) {
        return {
            status: CustomCommandStatus.Failure,
            message: "§cYou don't have any pending duel requests.",
        };
    }

    const sender = world.getPlayers({ name: req.senderName })[0];
    if (!sender) {
        removeRequestByTarget(player.id);
        return {
            status: CustomCommandStatus.Failure,
            message: "§cThe player who sent the request is no longer online.",
        };
    }

    cancelRequest(sender.id);

    system.run(() => {
        const duel = startPlayerDuel(
            sender,
            player,
            req.gamemode,
            req.difficulty,
            req.map,
            req.bestOf
        );

        if (duel) {
            sender.sendMessage(`§a${player.name} §eaccepted your duel request!`);
            player.sendMessage(`§eDuel starting against §a${sender.name}§e!`);
        }
    });

    return { status: CustomCommandStatus.Success };
}

function handleDeny(player) {
    const req = findRequestToTarget(player.id);
    if (!req) {
        return {
            status: CustomCommandStatus.Failure,
            message: "§cYou don't have any pending duel requests.",
        };
    }

    const sender = world.getPlayers({ name: req.senderName })[0];
    cancelRequest(req.senderId);

    if (sender) {
        sender.sendMessage(`§c${player.name} denied your duel request.`);
    }
    player.sendMessage("§cDuel request denied.");

    return { status: CustomCommandStatus.Success };
}

function handleCancel(player) {
    const req = getOutgoingRequest(player.id);
    if (!req) {
        return {
            status: CustomCommandStatus.Failure,
            message: "§cYou don't have an outgoing duel request to cancel.",
        };
    }

    const target = world.getPlayers({ name: req.targetName })[0];
    cancelRequest(player.id);

    if (target) {
        target.sendMessage(`§c${player.name} cancelled the duel request.`);
    }
    player.sendMessage("§cYou cancelled the duel request.");

    return { status: CustomCommandStatus.Success };
}

function handleLeave(player) {
    const duel = getActiveDuelForPlayer(player.id);
    if (!duel || duel.ended) {
        return {
            status: CustomCommandStatus.Failure,
            message: "§cYou are not in a duel.",
        };
    }

    system.run(() => {
        forceEndDuel(duel, player);
    });

    return { status: CustomCommandStatus.Success };
}

// ── Main UI ──

function openMainForm(player) {
    if (isPlayerInDuel(player.id)) {
        player.sendMessage("§cYou are already in a duel.");
        return;
    }
    if (isInStunslamPractice(player.id)) {
        player.sendMessage("§cYou are in stun slam practice. Type /bpp:ssleave to exit first.");
        return;
    }
    if (areAllArenasOccupied(AVAILABLE_MAP_KEYS)) {
        player.sendMessage("§cAll arenas are currently in use. Please wait.");
        return;
    }

    const form = new ActionFormData()
        .title("BladeX Duels")
        .button("Duel Bot")
        .button("Duel Player")
        .button("Exit");

    form.show(player).then((response) => {
        if (response.canceled) return;

        if (response.selection === 0) {
            handleDuelBot(player);
        } else if (response.selection === 1) {
            handleDuelPlayer(player);
        }
        // selection === 2 = Exit, do nothing
    }).catch((e) => {
        console.warn("Duel main form error:", e);
    });
}

// ── Duel Bot ──

function handleDuelBot(player) {
    const botName = getAvailableDuelBot();
    if (!botName) {
        player.sendMessage("§cThe bot is occupied.");
        player.playSound("mob.villager.no");
        return;
    }

    openGamemodeForm(player, BOT_GAMEMODES, (gamemode) => {
        openBotConfigForm(player, gamemode, (config) => {
            const duel = startBotDuel(
                player,
                botName,
                gamemode,
                config.difficulty,
                config.map,
                config.bestOf
            );

            if (!duel) {
                player.sendMessage("§cFailed to start duel. The bot slot has been freed.");
            }
        });
    });
}

// ── Duel Player ──

function handleDuelPlayer(player) {
    const others = world.getAllPlayers().filter((p) => {
        if (p.id === player.id) return false;
        if (BOT_NAME_SET.has(p.name)) return false;
        return true;
    });

    if (others.length === 0) {
        player.sendMessage("§cNo other players are online.");
        return;
    }

    others.sort((a, b) => a.name.localeCompare(b.name));

    const form = new ActionFormData().title("Select a Player");
    for (const p of others) {
        form.button(p.name);
    }

    form.show(player).then((response) => {
        if (response.canceled || response.selection === undefined) return;

        const target = others[response.selection];
        if (!target?.isValid) {
            player.sendMessage("§cThat player is no longer online.");
            return;
        }

        openGamemodeForm(player, PLAYER_GAMEMODES, (gamemode) => {
            openPlayerConfigForm(player, (config) => {
                const result = sendDuelRequest(player, target, {
                    gamemode,
                    difficulty: "normal",
                    map: config.map,
                    bestOf: config.bestOf,
                });

                if (!result.ok) {
                    player.sendMessage(`§c${result.reason}`);
                    return;
                }

                player.sendMessage(
                    `§aDuel request sent to §f${target.name}§a. Type §c/bpp:duel cancel §ato cancel.`
                );
                target.sendMessage(
                    `§e${player.name} §fhas challenged you to a §6${gamemode} §fduel on §a${getMapData(config.map).name}§f (Best of ${config.bestOf}).\n` +
                    `Type §a/bpp:duel accept §fto accept or §c/bpp:duel deny §fto deny.`
                );
                target.playSound("random.toast");
            });
        });
    }).catch((e) => {
        console.warn("Duel player select form error:", e);
    });
}

// ── Gamemode Selection ──

function openGamemodeForm(player, gamemodes, onSelect) {
    const form = new ActionFormData().title("Choose a Gamemode");
    for (const gm of gamemodes) {
        form.button(gm);
    }

    form.show(player).then((response) => {
        if (response.canceled || response.selection === undefined) return;
        onSelect(gamemodes[response.selection]);
    }).catch((e) => {
        console.warn("Duel gamemode form error:", e);
    });
}

// ── Configuration ──

function openConfigForm(player, onConfirm) {
    const mapKeys = [...AVAILABLE_MAP_KEYS];
    if (mapKeys.length === 0) {
        player.sendMessage("§cNo duel maps are available.");
        return;
    }

    const mapLabels = mapKeys.map((k) => getMapData(k).name);
    const difficultyLabels = [...VALID_DIFFICULTIES];
    const bestOfLabels = BEST_OF_OPTIONS.map((n) => `Best of ${n}`);

    const form = new ModalFormData()
        .title("Configuration")
        .dropdown("Difficulty", difficultyLabels, { defaultValueIndex: 2 })
        .dropdown("Map", mapLabels, { defaultValueIndex: 0 })
        .dropdown("Best of", bestOfLabels, { defaultValueIndex: 0 });

    form.show(player).then((response) => {
        if (response.canceled || !response.formValues) return;

        const [diffIndex, mapIndex, bestOfIndex] = response.formValues;

        onConfirm({
            difficulty: difficultyLabels[diffIndex] ?? "normal",
            map: mapKeys[mapIndex] ?? mapKeys[0],
            bestOf: BEST_OF_OPTIONS[bestOfIndex] ?? 1,
        });
    }).catch((e) => {
        console.warn("Duel config form error:", e);
    });
}

function openPlayerConfigForm(player, onConfirm) {
    const mapKeys = [...AVAILABLE_MAP_KEYS];
    if (mapKeys.length === 0) {
        player.sendMessage("§cNo duel maps are available.");
        return;
    }

    const mapLabels = mapKeys.map((k) => getMapData(k).name);
    const bestOfLabels = BEST_OF_OPTIONS.map((n) => `Best of ${n}`);

    const form = new ModalFormData()
        .title("Configuration")
        .dropdown("Map", mapLabels, { defaultValueIndex: 0 })
        .dropdown("Best of", bestOfLabels, { defaultValueIndex: 0 });

    form.show(player).then((response) => {
        if (response.canceled || !response.formValues) return;

        const [mapIndex, bestOfIndex] = response.formValues;

        onConfirm({
            map: mapKeys[mapIndex] ?? mapKeys[0],
            bestOf: BEST_OF_OPTIONS[bestOfIndex] ?? 1,
        });
    }).catch((e) => {
        console.warn("Duel player config form error:", e);
    });
}

function openBotConfigForm(player, gamemode, onConfirm) {
    const mapKeys = [...AVAILABLE_MAP_KEYS];
    if (mapKeys.length === 0) {
        player.sendMessage("§cNo duel maps are available.");
        return;
    }

    const mapLabels = mapKeys.map((k) => getMapData(k).name);
    const difficultyLabels = [...VALID_DIFFICULTIES].filter((d) => d !== "bot");
    const bestOfLabels = BEST_OF_OPTIONS.map((n) => `Best of ${n}`);

    const form = new ModalFormData()
        .title("Configuration")
        .dropdown("Difficulty", difficultyLabels, { defaultValueIndex: 1 })
        .dropdown("Map", mapLabels, { defaultValueIndex: 0 })
        .dropdown("Best of", bestOfLabels, { defaultValueIndex: 0 });

    form.show(player).then((response) => {
        if (response.canceled || !response.formValues) return;

        const [diffIndex, mapIndex, bestOfIndex] = response.formValues;

        onConfirm({
            difficulty: difficultyLabels[diffIndex] ?? "normal",
            map: mapKeys[mapIndex] ?? mapKeys[0],
            bestOf: BEST_OF_OPTIONS[bestOfIndex] ?? 1,
        });
    }).catch((e) => {
        console.warn("Duel bot config form error:", e);
    });
}
