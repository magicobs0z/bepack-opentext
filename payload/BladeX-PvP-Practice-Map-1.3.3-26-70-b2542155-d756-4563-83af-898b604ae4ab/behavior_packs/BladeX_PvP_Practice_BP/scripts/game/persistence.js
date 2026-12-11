// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { system, world } from "@minecraft/server";

const PREFIX = "bpp:";

/**
 * Persists a JSON-serializable value under the given key. Deferred via
 * system.run since setDynamicProperty can't be called in early-execution
 * mode, and callers (config setters, UI form submissions, etc.) may run
 * from contexts where that restriction applies.
 */
export function savePersisted(key, value) {
    system.run(() => {
        try {
            world.setDynamicProperty(PREFIX + key, JSON.stringify(value));
        } catch (e) {
            console.warn(`Failed to save persisted '${key}':`, e);
        }
    });
}

/**
 * Loads a previously-saved value and calls onLoaded(value) with it, if one
 * exists. Also deferred (read restrictions on dynamic properties are less
 * clearly documented than write, but deferring is safe either way and
 * matches every other world-touching call in this codebase). Callers
 * should initialize their own in-memory defaults synchronously and treat
 * this as a delayed override, since it can't return a value directly.
 */
export function loadPersisted(key, onLoaded) {
    system.run(() => {
        try {
            const raw = world.getDynamicProperty(PREFIX + key);
            if (raw === undefined) return;
            onLoaded(JSON.parse(raw));
        } catch (e) {
            console.warn(`Failed to load persisted '${key}':`, e);
        }
    });
}
