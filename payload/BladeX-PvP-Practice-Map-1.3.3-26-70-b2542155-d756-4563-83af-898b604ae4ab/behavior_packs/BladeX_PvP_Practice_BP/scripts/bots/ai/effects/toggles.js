// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { savePersisted, loadPersisted } from "../../../game/persistence.js";

const PERSIST_KEY = "bot_effects";

const toggles = {
    strength: { enabled: true, amplifier: 1 },
    speed: { enabled: true, amplifier: 1 },
    fireResistance: { enabled: false },
    showParticles: true,
};

loadPersisted(PERSIST_KEY, (loaded) => {
    if (loaded && typeof loaded === "object") {
        Object.assign(toggles, loaded);
    }
});

export function getEffectToggles() {
    // deep copy - nested objects (strength/speed) shouldn't be mutable
    // through the returned reference
    return JSON.parse(JSON.stringify(toggles));
}

export function setEffectToggles(partial) {
    Object.assign(toggles, partial);
    savePersisted(PERSIST_KEY, toggles);
}
