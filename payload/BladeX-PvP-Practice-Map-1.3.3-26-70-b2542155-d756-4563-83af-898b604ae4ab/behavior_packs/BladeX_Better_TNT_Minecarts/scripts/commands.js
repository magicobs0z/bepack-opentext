import { system, CustomCommandStatus, CommandPermissionLevel } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { isTntEnabled, setTntEnabled } from "./tntSettings.js";

function showSettings(player) {
    const enabled = isTntEnabled();
    new ActionFormData()
        .title("Better TNT Minecarts")
        .body(`§l§eBetter TNT Minecarts§r  ${enabled ? "§aOn§r" : "§cOff§r"}\n§7Fire-lit arrows blow up TNT minecarts. Faster arrows, bigger blasts.§r`)
        .button(enabled ? "§cTurn Off" : "§aTurn On")
        .button("Close")
        .show(player)
        .then((response) => {
            if (response.canceled || response.selection !== 0) return;
            const next = setTntEnabled(!enabled);
            player.sendMessage(`§6[Better TNT Minecarts]§r ${next ? "§aOn§r" : "§cOff§r"}`);
        })
        .catch((err) => console.warn(`[BladeX Better TNT Minecarts] Settings menu error: ${err}`));
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    customCommandRegistry.registerCommand({
        name: "bt:settings",
        description: "Turn Better TNT Minecarts on or off for this world.",
        permissionLevel: CommandPermissionLevel.Admin,
        cheatsRequired: false,
    }, (origin) => {
        const player = origin?.sourceEntity;
        if (!player || player.typeId !== "minecraft:player") return { status: CustomCommandStatus.Failure, message: "Run this command as a player." };
        system.run(() => showSettings(player));
        return { status: CustomCommandStatus.Success };
    });
});
