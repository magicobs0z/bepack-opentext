// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { savePersisted, loadPersisted } from "./persistence.js";

const VALID_MODES = [
    "sword",
    "smp",
    "mace",
];

const VALID_DIFFICULTIES = [
    "bot",
    "easy",
    "normal",
    "hard",
    "hacker",
];

const VALID_ARENAS = [
    "main",
    "grass",
    "big",
];

const VALID_GEAR_TIERS = [
    "diamond",
    "netherite",
];

const PERSIST_KEY = "config";

const config = {
    mode: "sword",
    difficulty: "normal",
    arena: "main",
    gearTier: "diamond",
};

// Overwritten shortly after world load if a saved config exists - see the
// note in persistence.js about why this can't be synchronous.
loadPersisted(PERSIST_KEY, (loaded) => {
    if (loaded && typeof loaded === "object") {
        Object.assign(config, loaded);
    }
});

function persist() {
    savePersisted(PERSIST_KEY, config);
}

export function getConfig() {
    return { ...config };
}

export function getMode() {
    return config.mode;
}

export function getDifficulty() {
    return config.difficulty;
}

export function getArena() {
    return config.arena;
}

export function getGearTier() {
    return config.gearTier;
}

export function setMode(mode) {
    mode = mode.toLowerCase();

    if (!VALID_MODES.includes(mode)) {
        throw new Error(`Invalid mode: ${mode}`);
    }

    config.mode = mode;
    persist();
}

export function setDifficulty(difficulty) {
    difficulty = difficulty.toLowerCase();

    if (!VALID_DIFFICULTIES.includes(difficulty)) {
        throw new Error(`Invalid difficulty: ${difficulty}`);
    }

    config.difficulty = difficulty;
    persist();
}

export function setArena(arena) {
    arena = arena.toLowerCase();

    if (!VALID_ARENAS.includes(arena)) {
        throw new Error(`Invalid arena: ${arena}`);
    }

    config.arena = arena;
    persist();
}

export function setGearTier(tier) {
    tier = tier.toLowerCase();

    if (!VALID_GEAR_TIERS.includes(tier)) {
        throw new Error(`Invalid gear tier: ${tier}`);
    }

    config.gearTier = tier;
    persist();
}

export {
    VALID_MODES,
    VALID_DIFFICULTIES,
    VALID_ARENAS,
    VALID_GEAR_TIERS,
};
