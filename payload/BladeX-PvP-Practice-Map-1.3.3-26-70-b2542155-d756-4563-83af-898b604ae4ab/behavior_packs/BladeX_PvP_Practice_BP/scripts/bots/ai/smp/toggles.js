// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { savePersisted, loadPersisted } from "../../../game/persistence.js";

const PERSIST_KEY = "smp_toggles";

// escapeMethod: "disabled" | "water" | "pearl" - single choice instead of
// two independent toggles, since only one method can be active at a time.
const toggles = {
    cobwebs: true,
    pearlToReach: true,
    axe: true,
    escapeMethod: "water",
};

loadPersisted(PERSIST_KEY, (loaded) => {
    if (loaded && typeof loaded === "object") {
        Object.assign(toggles, loaded);
    }
});

export function getSmpToggles() {
    return { ...toggles };
}

export function setSmpToggles(partial) {
    Object.assign(toggles, partial);
    savePersisted(PERSIST_KEY, toggles);
}
