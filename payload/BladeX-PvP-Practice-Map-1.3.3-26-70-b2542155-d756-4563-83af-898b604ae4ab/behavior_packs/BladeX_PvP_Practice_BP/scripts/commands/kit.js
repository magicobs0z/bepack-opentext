// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import {
    system,
    CustomCommandStatus,
    CustomCommandParamType,
    CommandPermissionLevel,
} from "@minecraft/server";

import { loadKit } from "../kits/load.js";

const KIT_ACTION_ENUM = "bpp:kit_action";

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {

    customCommandRegistry.registerEnum(KIT_ACTION_ENUM, ["load"]);

    customCommandRegistry.registerCommand(
        {
            name: "bpp:kit",
            description: "Loads a kit from a double chest.",
            permissionLevel: CommandPermissionLevel.GameDirectors,
            cheatsRequired: false,
            mandatoryParameters: [
                { name: KIT_ACTION_ENUM, type: CustomCommandParamType.Enum },
                { name: "x", type: CustomCommandParamType.Integer },
                { name: "y", type: CustomCommandParamType.Integer },
                { name: "z", type: CustomCommandParamType.Integer },
                {
                    name: "player",
                    type: CustomCommandParamType.PlayerSelector,
                },
            ],
        },

        // usage: /bpp:kit load <x> <y> <z> <player>
        (origin, action, x, y, z, players) => {
            const player = Array.isArray(players) ? players[0] : players;

            if (!player) {
                return {
                    status: CustomCommandStatus.Failure,
                    message: "No player selected.",
                };
            }

            system.run(() => {
                loadKit(player, { x, y, z });
            });

            return {
                status: CustomCommandStatus.Success,
            };
        }
    );
});
