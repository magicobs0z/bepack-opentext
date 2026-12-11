// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, world } from "@minecraft/server";
import { getBot } from "./manager.js";
import { getDuelBot } from "./duelManager.js";

const UPDATE_INTERVAL_TICKS = 5;
const HEART = "\u2665"; // ♥

const BOT_NAMES = ["BladeX_Bot", "BladeX_Duel", "BladeX_Duel2"];
const originalNames = new Map(); // entityId -> original nameTag

function getHealth(entity) {
    try {
        const health = entity.getComponent("minecraft:health");
        if (health) return health.currentValue;
    } catch (e) {}
    return 20;
}

function getHealthColor(hp) {
    if (hp >= 16) return "\u00A7a"; // green
    if (hp >= 10) return "\u00A7e"; // yellow
    if (hp >= 5)  return "\u00A76"; // gold
    return "\u00A7c"; // red
}

function updateBotHealthIndicator(entity) {
    if (!entity?.isValid) return;

    const id = entity.id;
    const originalName = entity.name;

    if (!originalNames.has(id)) {
        originalNames.set(id, entity.nameTag || originalName);
    }

    const hp = getHealth(entity);
    const color = getHealthColor(hp);

    entity.nameTag = `${originalName}\n${color}${HEART} \u00A7f${Math.round(hp)}/20`;
}

function clearBotHealthIndicator(entity) {
    if (!entity?.isValid) return;

    const id = entity.id;
    const original = originalNames.get(id);

    if (original) {
        entity.nameTag = original;
        originalNames.delete(id);
    }
}

function findBotByName(name) {
    for (const dimensionId of ["overworld", "nether", "the_end"]) {
        try {
            const dimension = world.getDimension(dimensionId);
            const entities = dimension.getEntities({ name });
            for (const e of entities) {
                if (e.isValid) return e;
            }
        } catch (e) {}
    }
    return null;
}

system.runInterval(() => {
    const tracked = new Set();

    // Practice bot
    const practiceBot = getBot();
    if (practiceBot?.isValid) {
        updateBotHealthIndicator(practiceBot);
        tracked.add(practiceBot.id);
    }

    // Duel bots
    for (const name of ["BladeX_Duel", "BladeX_Duel2"]) {
        const bot = getDuelBot(name);
        if (bot?.isValid) {
            updateBotHealthIndicator(bot);
            tracked.add(bot.id);
        }
    }

    // Cleanup stale entries for despawned bots
    for (const [id, original] of originalNames) {
        if (!tracked.has(id)) {
            originalNames.delete(id);
        }
    }
}, UPDATE_INTERVAL_TICKS);

// Clear indicator when bot dies so the death message shows the clean name
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
    if (BOT_NAMES.includes(deadEntity.name)) {
        clearBotHealthIndicator(deadEntity);
    }
});
