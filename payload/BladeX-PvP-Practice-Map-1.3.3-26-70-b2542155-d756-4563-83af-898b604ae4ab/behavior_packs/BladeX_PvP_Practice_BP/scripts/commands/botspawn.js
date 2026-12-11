// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import {
    system,
    world,
    CustomCommandStatus,
    CommandPermissionLevel,
} from "@minecraft/server";
import { isBotSpawned } from "../bots/manager.js";
import { respawnPracticeBot } from "../bots/practice.js";

function getOverworld() {
    return world.getDimension("overworld");
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    customCommandRegistry.registerCommand(
        {
            name: "bpp:botspawn",
            description: "Spawns the practice bot at the lobby if it's currently missing.",
            // GameDirectors satisfies the permission level command blocks
            // run at by default, so this still works from a command block,
            // while restricting player use to operators.
            permissionLevel: CommandPermissionLevel.GameDirectors,
            cheatsRequired: false,
        },

        (origin) => {
            const player = origin.sourceEntity;

            if (isBotSpawned()) {
                // Only a player gets chat feedback - a command block has
                // nowhere to show it and doesn't need to know.
                if (player) {
                    player.sendMessage("§cBladeX_Bot is already in the world.");
                }
                return { status: CustomCommandStatus.Failure };
            }

            system.run(() => {
                respawnPracticeBot(getOverworld());
            });

            return { status: CustomCommandStatus.Success };
        }
    );
});
