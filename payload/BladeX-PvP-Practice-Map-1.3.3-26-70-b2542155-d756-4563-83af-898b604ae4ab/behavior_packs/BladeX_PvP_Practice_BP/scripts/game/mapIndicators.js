// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { world } from "@minecraft/server";

// Clears this whole strip, then sets one block in it to redstone_block
// depending on the selected difficulty.
const DIFFICULTY_INDICATOR_CLEAR = {
    from: { x: 15, y: -12, z: 1 },
    to: { x: 7, y: -12, z: 1 },
};

const DIFFICULTY_INDICATOR_BLOCKS = {
    bot: { x: 15, y: -12, z: 1 },
    easy: { x: 13, y: -12, z: 1 },
    normal: { x: 11, y: -12, z: 1 },
    hard: { x: 9, y: -12, z: 1 },
    hacker: { x: 7, y: -12, z: 1 },
};

// Same idea for arena.
const ARENA_INDICATOR_CLEAR = {
    from: { x: 5, y: -12, z: 1 },
    to: { x: 3, y: -12, z: 1 },
};

const ARENA_INDICATOR_BLOCKS = {
    main: { x: 5, y: -12, z: 1 },
    grass: { x: 4, y: -12, z: 1 },
    big: { x: 3, y: -12, z: 1 },
};

// Same idea for mode.
const MODE_INDICATOR_CLEAR = {
    from: { x: 0, y: -12, z: -19 },
    to: { x: 3, y: -12, z: -19 },
};

const MODE_INDICATOR_BLOCKS = {
    smp: { x: 0, y: -12, z: -19 },
    mace: { x: 1, y: -12, z: -19 },
    sword: { x: 2, y: -12, z: -19 },
};

// Same idea for gear tier.
const GEAR_INDICATOR_CLEAR = {
    from: { x: 0, y: -7, z: -19 },
    to: { x: 1, y: -7, z: -19 },
};

const GEAR_INDICATOR_BLOCKS = {
    diamond: { x: 0, y: -7, z: -19 },
    netherite: { x: 1, y: -7, z: -19 },
};

function getOverworld() {
    return world.getDimension("overworld");
}

// NOTE: uses the synchronous runCommand (not runCommandAsync, which was
// removed in Script API 1.21.70+) - this needs to run somewhere that isn't
// read-only/early-execution, which a custom command handler already is.
function clearThenSetRedstoneBlock(clearRange, targetPos) {
    const dimension = getOverworld();
    const { from, to } = clearRange;

    try {
        dimension.runCommand(
            `fill ${from.x} ${from.y} ${from.z} ${to.x} ${to.y} ${to.z} air`
        );
    } catch (e) {
        console.warn("Map indicator clear failed:", e);
    }

    try {
        dimension.runCommand(
            `setblock ${targetPos.x} ${targetPos.y} ${targetPos.z} redstone_block`
        );
    } catch (e) {
        console.warn("Map indicator setblock failed:", e);
    }
}

/**
 * Clears the difficulty indicator strip, then sets the block matching the
 * given difficulty to redstone_block.
 */
export function updateDifficultyIndicator(difficulty) {
    const target = DIFFICULTY_INDICATOR_BLOCKS[difficulty];
    if (!target) return;

    clearThenSetRedstoneBlock(DIFFICULTY_INDICATOR_CLEAR, target);
}

/**
 * Clears the arena indicator strip, then sets the block matching the given
 * arena to redstone_block.
 */
export function updateArenaIndicator(arenaName) {
    const target = ARENA_INDICATOR_BLOCKS[arenaName];
    if (!target) return;

    clearThenSetRedstoneBlock(ARENA_INDICATOR_CLEAR, target);
}

/**
 * Clears the mode indicator strip, then sets the block matching the given
 * mode to redstone_block.
 */
export function updateModeIndicator(mode) {
    const target = MODE_INDICATOR_BLOCKS[mode];
    if (!target) return;

    clearThenSetRedstoneBlock(MODE_INDICATOR_CLEAR, target);
}

/**
 * Clears the gear tier indicator strip, then sets the block matching the
 * given tier to redstone_block.
 */
export function updateGearIndicator(tier) {
    const target = GEAR_INDICATOR_BLOCKS[tier];
    if (!target) return;

    clearThenSetRedstoneBlock(GEAR_INDICATOR_CLEAR, target);
}
