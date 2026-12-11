// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
let match = {
    player: null,
    bot: null,
    arena: null,
    difficulty: null,
    mode: null,
};

export function getMatch() {
    return match;
}

export function setMatch(data) {
    match = {
        ...match,
        ...data,
    };
}

export function resetMatch() {
    match = {
        player: null,
        bot: null,
        arena: null,
        difficulty: null,
        mode: null,
    };
}