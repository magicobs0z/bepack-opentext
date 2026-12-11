// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
/**
 * Duel arena configurations. Each map defines spawn points for bot duels
 * and player duels, the centre used for pearl cleanup, and the mcfunction
 * that rebuilds the arena before a match.
 */

export const DUEL_MAPS = {
    greenfield: {
        name: "Greenfield",
        // Bot duel spawns
        botDuel: {
            player: { x: 486, y: 92, z: -423 },
            bot:    { x: 441, y: 92, z: -423 },
        },
        // Player duel spawns (host / acceptor)
        playerDuel: {
            host:     { x: 486, y: 92, z: -423 },
            acceptor: { x: 441, y: 92, z: -423 },
        },
        // Both players should face roughly toward each other.
        // Player at 486 looks toward 441  (west / negative X)  → yaw 90
        // Bot/player at 441 looks toward 486 (east / positive X) → yaw -90
        // x = pitch (0 = level), y = yaw
        facing: {
            playerSide: { x: 0, y: 90 },   // facing west  (toward bot)
            botSide:    { x: 0, y: -90 },  // facing east  (toward player)
        },
        // Centre for pearl-cleanup radius check
        pearlCentre: { x: 464, y: 91, z: -423 },
        pearlRadius: 100,
        // Name of the .mcfunction file in the pack's functions/ folder
        setupFunction: "greenfield",
    },
    dustland: {
        name: "DustLand",
        // Bot duel spawns
        botDuel: {
            player: { x: -419, y: 231, z: 506 },
            bot:    { x: -419, y: 231, z: 459 },
        },
        // Player duel spawns (host / acceptor)
        playerDuel: {
            host:     { x: -419, y: 231, z: 506 },
            acceptor: { x: -419, y: 231, z: 459 },
        },
        // Player at 506 looks toward 459 (south / negative Z) → yaw 180
        // Bot/player at 459 looks toward 506 (north / positive Z) → yaw 0
        facing: {
            playerSide: { x: 0, y: 180 },
            botSide:    { x: 0, y: 0 },
        },
        // Centre for pearl-cleanup radius check
        pearlCentre: { x: -419, y: 231, z: 482 },
        pearlRadius: 50,
        // Name of the .mcfunction file in the pack's functions/ folder
        setupFunction: "DustLand",
    },
};

export const AVAILABLE_MAP_KEYS = Object.keys(DUEL_MAPS);

export function getMapData(key) {
    return DUEL_MAPS[key.toLowerCase()] ?? null;
}
