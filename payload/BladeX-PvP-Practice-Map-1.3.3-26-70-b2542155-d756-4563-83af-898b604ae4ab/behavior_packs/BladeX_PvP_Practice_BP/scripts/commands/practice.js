// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import {
    system,
    CustomCommandStatus,
    CustomCommandParamType,
    CommandPermissionLevel,
    PlayerPermissionLevel,
} from "@minecraft/server";

import { startPractice, joinPractice, stopPractice } from "../bots/practiceManager.js";
import { isInStunslamPractice } from "./stunslam.js";
import {
    setMode,
    setDifficulty,
    setArena,
    setGearTier,
    getConfig,
    VALID_MODES,
    VALID_DIFFICULTIES,
    VALID_ARENAS,
    VALID_GEAR_TIERS,
} from "../game/config.js";
import {
    updateDifficultyIndicator,
    updateArenaIndicator,
    updateModeIndicator,
    updateGearIndicator,
} from "../game/mapIndicators.js";

const ACTION_ENUM = "bpp:practice_action";
const VALUE_ENUM = "bpp:practice_value";

const ACTIONS = ["mode", "difficulty", "arena", "gear", "start", "join", "leave"];
const SETTING_CHANGED_SOUND = "note.pling";

// combined + de-duplicated (currently no overlap, but modes and arenas are
// independent lists and could collide again in the future), used purely for
// command-line autocomplete - the handler validates each value against the
// correct set for the chosen action.
const ALL_VALUES = [
    ...new Set([...VALID_MODES, ...VALID_DIFFICULTIES, ...VALID_ARENAS, ...VALID_GEAR_TIERS]),
];

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {

    customCommandRegistry.registerEnum(ACTION_ENUM, ACTIONS);
    customCommandRegistry.registerEnum(VALUE_ENUM, ALL_VALUES);

    customCommandRegistry.registerCommand(
        {
            name: "bpp:practice",
            description: "Manages practice settings and matches.",
            permissionLevel: CommandPermissionLevel.Any,
            cheatsRequired: false,
            mandatoryParameters: [
                { name: ACTION_ENUM, type: CustomCommandParamType.Enum },
            ],
            optionalParameters: [
                { name: VALUE_ENUM, type: CustomCommandParamType.Enum },
            ],
        },

        // usage:
        //   /bpp:practice mode <sword|smp|mace>
        //   /bpp:practice difficulty <bot|easy|normal|hard|hacker>
        //   /bpp:practice arena <main|grass|big>
        //   /bpp:practice gear <diamond|netherite>
        //   /bpp:practice start
        //   /bpp:practice join
        //   /bpp:practice leave
        (origin, action, value) => {
            const player = origin.sourceEntity;

            switch (action) {
                case "mode": {
                    const denied = requireOperator(player);
                    if (denied) return denied;
                    const result = applySetting(player, value, VALID_MODES, setMode, "mode");
                    if (result.status === CustomCommandStatus.Success) {
                        system.run(() => updateModeIndicator(value));
                    }
                    return result;
                }

                case "difficulty": {
                    const denied = requireOperator(player);
                    if (denied) return denied;
                    const result = applySetting(
                        player,
                        value,
                        VALID_DIFFICULTIES,
                        setDifficulty,
                        "difficulty"
                    );
                    if (result.status === CustomCommandStatus.Success) {
                        system.run(() => updateDifficultyIndicator(value));
                    }
                    return result;
                }

                case "arena": {
                    const denied = requireOperator(player);
                    if (denied) return denied;
                    const result = applySetting(player, value, VALID_ARENAS, setArena, "arena");
                    if (result.status === CustomCommandStatus.Success) {
                        system.run(() => updateArenaIndicator(value));
                    }
                    return result;
                }

                case "gear": {
                    const denied = requireOperator(player);
                    if (denied) return denied;
                    const result = applySetting(
                        player,
                        value,
                        VALID_GEAR_TIERS,
                        setGearTier,
                        "gear",
                        "gearTier"
                    );
                    if (result.status === CustomCommandStatus.Success) {
                        system.run(() => updateGearIndicator(value));
                    }
                    return result;
                }

                case "start": {
                    if (isInStunslamPractice(player.id)) {
                        return {
                            status: CustomCommandStatus.Failure,
                            message: "§cYou are in stun slam practice. Type /bpp:ssleave to exit first.",
                        };
                    }
                    if (!player) {
                        return {
                            status: CustomCommandStatus.Failure,
                            message: "This command must be run by a player.",
                        };
                    }

                    system.run(() => {
                        try {
                            startPractice(player);
                        } catch (e) {
                            player.sendMessage(`§c${e.message}`);
                        }
                    });

                    return { status: CustomCommandStatus.Success };
                }

                case "join": {
                    if (isInStunslamPractice(player.id)) {
                        return {
                            status: CustomCommandStatus.Failure,
                            message: "§cYou are in stun slam practice. Type /bpp:ssleave to exit first.",
                        };
                    }
                    if (!player) {
                        return {
                            status: CustomCommandStatus.Failure,
                            message: "This command must be run by a player.",
                        };
                    }

                    system.run(() => {
                        joinPractice(player);
                    });

                    return { status: CustomCommandStatus.Success };
                }

                case "leave": {
                    if (!player) {
                        return {
                            status: CustomCommandStatus.Failure,
                            message: "This command must be run by a player.",
                        };
                    }

                    system.run(() => {
                        const left = stopPractice(player);
                        if (!left) {
                            player.sendMessage("§cYou're not in a practice session.");
                        }
                    });

                    return { status: CustomCommandStatus.Success };
                }

                default:
                    return {
                        status: CustomCommandStatus.Failure,
                        message: `Unknown action '${action}'.`,
                    };
            }
        }
    );
});

function requireOperator(player) {
    // No sourceEntity means a command block (or similar non-player source)
    // invoked this - those are inherently trusted, so let it through.
    if (!player) return null;

    if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator) {
        return {
            status: CustomCommandStatus.Failure,
            message: "§cYou don't have permission to change practice settings.",
        };
    }

    return null;
}

function applySetting(player, value, validValues, setter, label, configKey = label) {
    if (!value || !validValues.includes(value)) {
        return {
            status: CustomCommandStatus.Failure,
            message: `Expected ${label} to be one of: ${validValues.join(", ")}`,
        };
    }

    try {
        setter(value);
    } catch (e) {
        return {
            status: CustomCommandStatus.Failure,
            message: e.message,
        };
    }

    const displayLabel = `${label[0].toUpperCase()}${label.slice(1)}`;
    const newValue = getConfig()[configKey];

    // Explicit sendMessage + playSound (rather than relying on the command's
    // own feedback message) so everyone gets a clear chat confirmation and a
    // sound cue, not just console-style command output.
    system.run(() => {
        if (!player) return;
        player.sendMessage(`§a${displayLabel} set to §f${newValue}`);
        player.playSound(SETTING_CHANGED_SOUND);
    });

    return { status: CustomCommandStatus.Success };
}
