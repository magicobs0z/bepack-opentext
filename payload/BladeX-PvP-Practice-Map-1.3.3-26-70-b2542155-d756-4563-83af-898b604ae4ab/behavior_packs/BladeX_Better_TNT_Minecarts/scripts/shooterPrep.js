import { world, system } from "@minecraft/server";
import { isTntEnabled } from "./tntSettings.js";
import { TNT_CONFIG as CFG } from "./tntConfig.js";

// Shooter preparation for Better TNT Minecarts. A point-blank arrow can hit a cart in the very tick it is created, before a script
// can slow it. So while a player stands near a TNT minecart and is about to fire a full-power shot, they get a tag; entities/arrow.json
// checks it when an arrow is created and launches that arrow slow (group bladex:close_tnt_arrow). The tag is removed when the
// conditions stop.
const CFG_PRE = CFG.preShot;
const TNT_MINECART = "minecraft:tnt_minecart";
const BOW = "minecraft:bow";
const CROSSBOW = "minecraft:crossbow";

// Bow draw state per player: { start, released, releasedAt, drawTicks }
const draws = new Map();

export function holdsCrossbow(player) {
    return mainhand(player) === CROSSBOW;
}

function mainhand(player) {
    try { return player.getComponent("minecraft:equippable")?.getEquipment("Mainhand")?.typeId; } catch { return undefined; }
}

world.afterEvents.itemStartUse?.subscribe((event) => {
    try {
        if (event.itemStack?.typeId !== BOW) return;
        draws.set(event.source.id, { start: system.currentTick, released: false, releasedAt: 0, drawTicks: 0 });
    } catch {}
});

function onRelease(event) {
    try {
        const state = draws.get(event.source.id);
        if (!state || state.released) return;
        state.released = true;
        state.releasedAt = system.currentTick;
        state.drawTicks = system.currentTick - state.start;
    } catch {}
}
world.afterEvents.itemReleaseUse?.subscribe(onRelease);
world.afterEvents.itemStopUse?.subscribe(onRelease);

// How long the player had drawn the bow (also valid for a few ticks after the release).
export function drawTicksOf(player) {
    const state = draws.get(player?.id);
    if (!state) return undefined;
    return state.released ? state.drawTicks : system.currentTick - state.start;
}

// Launch speed of a bow arrow after `ticks` of drawing (vanilla formula, full draw = 3.0).
export function bowSpeedForDraw(ticks) {
    if (ticks === undefined) return CFG_PRE.bowFullSpeed;
    const f = Math.min(ticks, 20) / 20;
    const power = Math.min(1, (f * f + 2 * f) / 3);
    return CFG_PRE.bowFullSpeed * power;
}

function featureEnabled() {
    try { return isTntEnabled() && CFG.slow.enabled && CFG_PRE.enabled; } catch { return false; }
}

function cartWithin(player, blocks) {
    try {
        const p = player.location;
        for (const cart of player.dimension.getEntities({ type: TNT_MINECART, location: p, maxDistance: blocks + 1 })) {
            const c = cart.location;
            if (Math.hypot(c.x - p.x, c.z - p.z) <= blocks) return true;
        }
    } catch {}
    return false;
}

function wantsTag(player, now) {
    const held = mainhand(player);
    if (held !== CROSSBOW && held !== BOW) return false;
    if (!cartWithin(player, CFG.slow.closeBlocks)) return false;
    if (held === CROSSBOW) return true;
    const state = draws.get(player.id);
    if (!state) return false;
    if (!state.released) return now - state.start >= CFG_PRE.fullDrawTicks;
    // just released: keep the tag until the arrow has been created
    return now - state.releasedAt <= 3 && state.drawTicks >= CFG_PRE.fullDrawTicks;
}

function setTag(player, on) {
    try {
        const has = player.hasTag(CFG_PRE.tag);
        if (on && !has) player.addTag(CFG_PRE.tag);
        else if (!on && has) player.removeTag(CFG_PRE.tag);
    } catch {}
}

system.runInterval(() => {
    const now = system.currentTick;
    const enabled = featureEnabled();
    for (const player of world.getAllPlayers()) {
        try { setTag(player, enabled && wantsTag(player, now)); } catch {}
    }
    for (const [id, state] of draws) if (state.released && now - state.releasedAt > 40) draws.delete(id);
}, CFG_PRE.checkEveryTicks);

// A stale tag must not survive a log-out.
world.afterEvents.playerSpawn.subscribe(({ player }) => setTag(player, false));
