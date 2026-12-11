// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { savePersisted, loadPersisted } from "../../game/persistence.js";

const PERSIST_KEY = "sword_toggles";

// Global master switches layered on top of the per-difficulty tuning in
// settings.js. A toggle being OFF means that feature never happens
// regardless of difficulty; ON means it still follows whatever the current
// difficulty already allows (this doesn't force a feature on for a
// difficulty that doesn't have it - e.g. sneak-hit stays off for
// easy/normal even with the toggle on, since only hard/hacker have it).
const toggles = {
    attack: true,
    crits: true,
    movement: true,
    strafe: true,
    sTap: true,
    sneakHit: true,
    jumpResets: true,
};

loadPersisted(PERSIST_KEY, (loaded) => {
    if (loaded && typeof loaded === "object") {
        Object.assign(toggles, loaded);
    }
});

export function getSwordToggles() {
    return { ...toggles };
}

export function setSwordToggles(partial) {
    Object.assign(toggles, partial);
    savePersisted(PERSIST_KEY, toggles);
}
