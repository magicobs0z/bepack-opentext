// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
export const GameState = Object.freeze({
    LOBBY: "lobby",
    COUNTDOWN: "countdown",
    FIGHTING: "fighting",
    END: "end",
});

let currentState = GameState.LOBBY;

export function getGameState() {
    return currentState;
}

export function setGameState(state) {
    currentState = state;
}

export function isLobby() {
    return currentState === GameState.LOBBY;
}

export function isCountdown() {
    return currentState === GameState.COUNTDOWN;
}

export function isFighting() {
    return currentState === GameState.FIGHTING;
}

export function isEnding() {
    return currentState === GameState.END;
}

export function isMatchRunning() {
    return (
        currentState === GameState.COUNTDOWN ||
        currentState === GameState.FIGHTING
    );
}

export function resetGameState() {
    currentState = GameState.LOBBY;
}