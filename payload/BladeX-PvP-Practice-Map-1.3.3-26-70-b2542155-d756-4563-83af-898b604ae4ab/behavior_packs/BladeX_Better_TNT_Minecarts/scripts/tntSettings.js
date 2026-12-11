import { world } from "@minecraft/server";

const KEY = "bladex:better_tnt_enabled";

export function isTntEnabled() {
    try {
        const value = world.getDynamicProperty(KEY);
        return value === undefined ? true : value === true;
    } catch { return true; }
}

export function setTntEnabled(enabled) {
    try { world.setDynamicProperty(KEY, !!enabled); return !!enabled; }
    catch (err) { console.warn(`[BladeX Better TNT Minecarts] Could not save the setting: ${err}`); return isTntEnabled(); }
}
