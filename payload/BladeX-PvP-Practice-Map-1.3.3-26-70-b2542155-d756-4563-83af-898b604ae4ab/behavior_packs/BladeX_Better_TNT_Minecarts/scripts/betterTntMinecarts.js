import { world, system } from "@minecraft/server";
import { isTntEnabled } from "./tntSettings.js";

// Better TNT Minecarts.
// 1. An arrow that goes through fire is set on fire at any distance and speed. The game only sees an arrow at the end of each
//    tick (a fast arrow moves ~3 blocks per tick and can skip a fire cell), so the whole path is checked: from the shooter's eye
//    to where the arrow appeared, then from its last position to its current one. The arrow keeps its full speed.
// 2. A burning arrow that hits a TNT minecart blows it up at once; the faster it was launched, the bigger the explosion:
//      level 1 slow arrow | level 2 half-drawn bow | level 3 full bow or crossbow
//    (speeds in blocks per tick: full bow ~3.0, crossbow ~3.15, half bow ~1.3). The explosion is the cart's own
//    (entities/tnt_minecart.json, groups bladex:explode_level_1..3), which hurts players like a real TNT minecart.
//    Keep POWER_BY_LEVEL in sync with that file.
// 3. Safety net: if the hit is never reported (possible very close up), a cart the burning arrow was flying at is detonated a
//    few ticks after the arrow should have reached it.
import { TNT_CONFIG as CFG } from "./tntConfig.js";
import { drawTicksOf, bowSpeedForDraw, holdsCrossbow } from "./shooterPrep.js";

const LEVELS = [...CFG.levels].sort((x, y) => x.minSpeed - y.minSpeed);
const POWER_BY_LEVEL = Object.fromEntries(LEVELS.map((l) => [l.level, l.power]));

const TNT_MINECART = "minecraft:tnt_minecart";
const ARROW = "minecraft:arrow";
const FIRE_BLOCKS = new Set(["minecraft:fire", "minecraft:soul_fire", "minecraft:lava", "minecraft:flowing_lava"]);
const SWEEP_STEP = CFG.sweepStep;
const BURN_SECONDS = CFG.burnSeconds;
const SPEED_SAMPLE_TICKS = 4;      // the launch speed is the best speed seen in an arrow's first ticks
const TRACK_MAX_TICKS = 400;       // stop following an arrow after this long
const RELEASE_MAX_BLOCKS = CFG.releaseMaxBlocks;
const CART_HALF_WIDTH = CFG.cartHalfWidth;
const CART_HEIGHT = CFG.cartHeight;
const FALLBACK_GRACE_TICKS = CFG.fallbackGraceTicks;
const NEAR_BLOCKS = CFG.slow.nearBlocks;
const CLOSE_BLOCKS = CFG.slow.closeBlocks;
const SLOW_FACTOR = CFG.slow.factor;
const SLOW_TICKS = CFG.slow.ticks;

// Every arrow in flight: id -> record.
const tracked = new Map();

// Launch info kept after an arrow is no longer followed; otherwise the level would come from its current (tiny) speed at impact.
const launchInfo = new Map(); // arrow id -> { speed, crossbow, tick }

function forget(record) {
    launchInfo.set(record.id, {
        speed: record.speed, crossbow: record.crossbow, tick: system.currentTick,
        pos: record.last ? copy(record.last) : undefined, ignited: !!record.ignited,
        shooter: (() => { try { return ownerOf(record.arrow); } catch { return undefined; } })(),
    });
    tracked.delete(record.id);
}

function copy(p) { return { x: p.x, y: p.y, z: p.z }; }

function speedOf(entity) {
    try {
        const v = entity.getVelocity();
        return Math.hypot(v.x, v.y, v.z);
    } catch { return 0; }
}

// Where the shot came from: the shooter's eye when the arrow was released.
function eyeOf(arrow) {
    try {
        const owner = arrow.getComponent("minecraft:projectile")?.owner;
        if (owner?.isValid) return copy(owner.getHeadLocation());
    } catch {}
    return undefined;
}


// The speed used for the level: the measured launch speed, or the level 3 minimum for a crossbow.
function levelSpeed(record, fallback = 0) {
    // Nothing known about this arrow: assume the configured level rather than its current (hit) speed.
    if (!record || !(record.speed > 0)) {
        const unknown = LEVELS.find((l) => l.level === CFG.unknownArrowLevel) ?? LEVELS[LEVELS.length - 1];
        return record?.crossbow ? LEVELS[LEVELS.length - 1].minSpeed : Math.max(unknown.minSpeed, 0);
    }
    const measured = record.speed;
    if (record?.crossbow) return Math.max(measured, LEVELS[LEVELS.length - 1].minSpeed);
    return measured;
}

function isBurning(entity) {
    try { return entity.getComponent("minecraft:onfire") !== undefined; } catch { return false; }
}

function featureEnabled() {
    return isTntEnabled();
}

// Walk the segment cell by cell: is there fire on it, and is something solid in the way?
function scanSegment(dimension, from, to) {
    const result = { fire: false, blocked: false };
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const length = Math.hypot(dx, dy, dz);
    const steps = Math.max(1, Math.ceil(length / SWEEP_STEP));
    let lastKey = ""; // the starting block counts too
    let lastReachKey = "";
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = Math.floor(from.x + dx * t), y = Math.floor(from.y + dy * t), z = Math.floor(from.z + dz * t);
        // Flying just above a flame also counts (the flame is drawn taller than its block): look a little below.
        if (!result.fire && CFG.fireReachAbove > 0) {
            const below = Math.floor(from.y + dy * t - CFG.fireReachAbove);
            const reachKey = `${x},${below},${z}`;
            if (below < y && reachKey !== lastReachKey) {
                lastReachKey = reachKey;
                const under = dimension.getBlock({ x, y: below, z });
                if (under && FIRE_BLOCKS.has(under.typeId)) result.fire = true;
            }
        }
        const key = `${x},${y},${z}`;
        if (key === lastKey) continue;
        lastKey = key;
        const block = dimension.getBlock({ x, y, z });
        if (!block) continue;
        if (FIRE_BLOCKS.has(block.typeId)) result.fire = true;
        else if (block.isSolid) result.blocked = true;
    }
    return result;
}

function pathHasFire(dimension, from, to) {
    try { return scanSegment(dimension, from, to).fire; } catch { return false; }
}

// Distance along the ray (origin o, unit direction d) to the box, or undefined if missed.
export function rayBoxDistance(o, d, min, max) {
    let tMin = 0, tMax = Infinity;
    for (const axis of ["x", "y", "z"]) {
        if (Math.abs(d[axis]) < 1e-9) {
            if (o[axis] < min[axis] || o[axis] > max[axis]) return undefined;
            continue;
        }
        let t1 = (min[axis] - o[axis]) / d[axis];
        let t2 = (max[axis] - o[axis]) / d[axis];
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return undefined;
    }
    return tMin;
}

export function levelForSpeed(speed) {
    let level = 1;
    for (const l of LEVELS) if (speed >= l.minSpeed) level = l.level;
    return level;
}

// ---------------------------------------------------------------------------------------
// Following arrows

function igniteArrow(arrow) {
    try { arrow.setOnFire(BURN_SECONDS); } catch {}
}

function track(arrow) {
    const location = copy(arrow.location);
    const record = {
        id: arrow.id,
        arrow,
        born: system.currentTick,
        speed: 0,            // launch speed
        origin: eyeOf(arrow),
        spawn: location,     // where the arrow appeared
        last: location,      // where it was at the last check
        spawnSwept: false,   // eye -> spawn point already checked for fire
        ignited: false,      // the arrow is burning (it was, or went through fire)
        launchV: undefined,  // full launch velocity, kept while the arrow is slowed
        slowedUntil: 0,      // tick at which the full speed is given back (0 = not slowed)
        fallbackPlanned: false,
        crossbow: CFG.crossbowAlwaysMaxLevel && holdsCrossbow(ownerOf(arrow)),
    };
    tracked.set(arrow.id, record);
    return record;
}

// Set an arrow's velocity. The projectile component's shoot() is the proper way; an impulse is the fallback.
function setArrowVelocity(arrow, v, method) {
    if (method === "shoot") {
        arrow.getComponent("minecraft:projectile").shoot({ x: v.x, y: v.y, z: v.z });
    } else {
        arrow.clearVelocity();
        arrow.applyImpulse({ x: v.x, y: v.y, z: v.z });
    }
}

// Slow a freshly shot arrow for a few ticks so the game can see it cross fire and reach a close
// minecart. The launch speed is read BEFORE slowing and kept: it decides the explosion level.
function slowDown(record, now) {
    try {
        const arrow = record.arrow;
        const v = arrow.getVelocity();
        const speed = Math.hypot(v.x, v.y, v.z);
        if (speed < 0.5) return false;
        record.speed = Math.max(record.speed, speed);
        record.launchV = { x: v.x, y: v.y, z: v.z };
        // Only the top level (full bow / crossbow) is fast enough to need slowing.
        const topLevel = LEVELS[LEVELS.length - 1].level;
        if (CFG.slow.onlyMaxLevel && levelForSpeed(levelSpeed(record, speed)) < topLevel) {
            record.wantsSlow = false;
            return false;
        }
        const dir = { x: v.x / speed, y: v.y / speed, z: v.z / speed };
        let slow;
        if (record.cartDistance !== undefined && record.cartDistance <= CLOSE_BLOCKS) {
            // Close: a fixed speed along the shot direction; the arrow entity file is asked first, then it is enforced.
            slow = { x: dir.x * CFG.slow.closeSpeed, y: dir.y * CFG.slow.closeSpeed, z: dir.z * CFG.slow.closeSpeed };
            let entityEvent = false;
            try { arrow.triggerEvent("bladex:close_tnt_arrow"); entityEvent = true; } catch {}
            record.slowLabel = `${CFG.slow.closeSpeed} blocks/tick (shooter within ${CLOSE_BLOCKS} blocks, arrow entity event ${entityEvent ? "ok" : "failed"})`;
        } else {
            // Farther away (up to nearBlocks): a percentage of the launch speed.
            slow = { x: v.x * SLOW_FACTOR, y: v.y * SLOW_FACTOR, z: v.z * SLOW_FACTOR };
            record.slowLabel = `${Math.round(SLOW_FACTOR * 100)}% of full speed`;
        }
        record.slowV = slow;
        record.slowMethod = undefined;
        for (const method of ["shoot", "impulse"]) {
            try { setArrowVelocity(arrow, slow, method); record.slowMethod = method; break; } catch {}
        }
        if (!record.slowMethod) return false;
        record.slowedUntil = now + SLOW_TICKS;
        record.slowChecked = false;
        return true;
    } catch { return false; }
}

// One tick after slowing: did it really slow down? If not, try the other method once.
function checkSlowed(record) {
    record.slowChecked = true;
    try {
        const arrow = record.arrow;
        const now = speedOf(arrow);
        const launch = Math.hypot(record.launchV.x, record.launchV.y, record.launchV.z);
        const worked = now < launch * 0.6;
        if (!worked && record.slowMethod === "shoot") {
            const slow = record.slowV;
            try { setArrowVelocity(arrow, slow, "impulse"); record.slowMethod = "impulse"; } catch {}
        }
    } catch {}
}

function restoreSpeed(record) {
    try {
        const arrow = record.arrow;
        if (arrow.isValid && record.launchV) {
            try { setArrowVelocity(arrow, record.launchV, record.slowMethod === "impulse" ? "impulse" : "shoot"); }
            catch { setArrowVelocity(arrow, record.launchV, "impulse"); }
        }
    } catch {}
    record.slowedUntil = 0;
}

// Sideways distance from the shooter to the nearest TNT minecart within nearBlocks, or undefined when there is none.
function tntCartDistance(arrow, origin) {
    try {
        let best;
        // The search is 3D and a little wider than the limit; the limit itself is the sideways distance.
        for (const cart of arrow.dimension.getEntities({ type: TNT_MINECART, location: origin, maxDistance: NEAR_BLOCKS + 2 })) {
            const c = cart.location;
            const d = Math.hypot(c.x - origin.x, c.z - origin.z);
            if (d <= NEAR_BLOCKS && (best === undefined || d < best)) best = d;
        }
        return best;
    } catch { return undefined; }
}

// The shooter was tagged before the shot (see shooterPrep.js), so the arrow entity file already launched this
// arrow slow. Work out the speed the shot really had (the level comes from that), and remember it so the arrow
// gets it back after a few ticks. Returns true when the arrow was found to be launched slow.
function preSlowed(record, now) {
    try {
        const arrow = record.arrow;
        const owner = ownerOf(arrow);
        if (!CFG.preShot.enabled || !owner?.hasTag?.(CFG.preShot.tag)) return false;
        const v = arrow.getVelocity();
        const current = Math.hypot(v.x, v.y, v.z);
        if (current < 1e-6) return false;
        const full = record.crossbow || holdsCrossbow(owner) ? CFG.preShot.crossbowSpeed : bowSpeedForDraw(drawTicksOf(owner));
        // Launched slow = well under the speed this shot should have had; otherwise the normal path handles it.
        if (current >= full * 0.75) return false;
        const dir = { x: v.x / current, y: v.y / current, z: v.z / current };
        record.speed = Math.max(record.speed, full);
        record.launchV = { x: dir.x * full, y: dir.y * full, z: dir.z * full };
        record.slowV = { x: v.x, y: v.y, z: v.z };
        record.slowMethod = "entity";
        record.slowLabel = `${current.toFixed(2)} blocks/tick from the arrow entity file`;
        record.slowedUntil = now + SLOW_TICKS;
        record.slowChecked = false;
        record.preSlowed = true;
        return true;
    } catch { return false; }
}


world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    try {
        if (entity.typeId !== ARROW || !featureEnabled()) return;
        const record = track(entity);
        if (preSlowed(record, system.currentTick)) return;
        const cartDistance = CFG.slow.enabled && record.origin ? tntCartDistance(entity, record.origin) : undefined;
        if (cartDistance !== undefined) {
            record.cartDistance = cartDistance;
            record.wantsSlow = true;
            slowDown(record, system.currentTick);
        }
    } catch {}
});

function updateArrow(record, now) {
    const arrow = record.arrow;
    if (!arrow.isValid || now - record.born > TRACK_MAX_TICKS) { forget(record); return; }

    const age = now - record.born;
    // The speed was not there yet when the arrow spawned: look again on its first ticks.
    if (!record.preSlowed && !record.launchV && age <= 1 && preSlowed(record, now)) {
        // launched slow by the arrow entity file: nothing more to do now
    } else if (record.wantsSlow && !record.launchV && age <= 2) {
        slowDown(record, now);
    }
    if (record.slowedUntil && !record.slowChecked && age >= 1) checkSlowed(record);
    if (record.slowedUntil && (now >= record.slowedUntil || (CFG.slow.endWhenIgnited && record.ignited))) restoreSpeed(record);
    const speed = record.slowedUntil && record.launchV ? Math.hypot(record.launchV.x, record.launchV.y, record.launchV.z) : speedOf(arrow);
    if (age <= SPEED_SAMPLE_TICKS) record.speed = Math.max(record.speed, speed);
    if (!record.origin) record.origin = eyeOf(arrow);

    const dimension = arrow.dimension;
    const current = copy(arrow.location);

    if (!record.ignited && isBurning(arrow)) record.ignited = true;
    if (!record.ignited) {
        // The part the game never sees: from the shooter's eye to where the arrow appeared.
        if (!record.spawnSwept && record.origin) {
            record.spawnSwept = true;
            if (pathHasFire(dimension, record.origin, record.spawn)) record.ignited = true;
        }
        // And everything the arrow flew through since the last check.
        if (!record.ignited && pathHasFire(dimension, record.last, current)) record.ignited = true;
        if (record.ignited) igniteArrow(arrow);
    }
    // Geometry: a burning arrow whose path crossed a TNT minecart's box hit it, whether or not
    // the game reported the hit. Checked for the part before the arrow appeared too.
    if (record.ignited) {
        if (!record.spawnCartChecked && record.origin) {
            record.spawnCartChecked = true;
            if (cartOnPath(record, dimension, record.origin, record.spawn)) { record.last = current; return; }
        }
        if (cartOnPath(record, dimension, record.last, current)) { record.last = current; return; }
    }
    record.last = current;

    if (!record.fallbackPlanned && record.origin && speed >= 0.5) {
        record.fallbackPlanned = true;
        planFallback(record, speed);
    }
    if (age > 5 && speed < 0.05) forget(record); // stuck in a block
}

system.runInterval(() => {
    if (tracked.size === 0) return;
    const now = system.currentTick;
    for (const record of [...tracked.values()]) {
        try { updateArrow(record, now); } catch { forget(record); }
    }
}, 1);

// ---------------------------------------------------------------------------------------
// The explosion

// Carts already being detonated. The cart explodes on the next tick (fuse 0), so it is
// still valid for a moment and must not be detonated twice.
const detonated = new Map(); // cart id -> tick

system.runInterval(() => {
    const now = system.currentTick;
    for (const [id, tick] of detonated) if (now - tick > 200) detonated.delete(id);
    for (const [id, info] of launchInfo) if (now - info.tick > 600) launchInfo.delete(id);
}, 200);

// Blow the cart up, once (safe to call from every path: the first call wins). The cart's OWN explosion is used because a script
// explosion makes the crater but did not hurt players.
function detonate(cart, speed, shooter, how) {
    try {
        if (!cart?.isValid || detonated.has(cart.id)) return;
        detonated.set(cart.id, system.currentTick);
        const level = levelForSpeed(speed);
        const power = POWER_BY_LEVEL[level];
        const source = shooter?.isValid ? shooter : undefined;

        const scriptExplosion = () => {
            const location = cart.location;
            const dimension = cart.dimension;
            cart.remove();
            // The explosion's source is a TNT minecart entity (it is removed right after), which is what makes
            // a script explosion hurt players like a real TNT minecart does.
            let carrier;
            try { carrier = dimension.spawnEntity(TNT_MINECART, location); } catch {}
            dimension.createExplosion(location, power, { breaksBlocks: true, causesFire: false, source: carrier ?? source });
            try { if (carrier?.isValid) carrier.remove(); } catch {}
        };
        if (CFG.explosionMode === "script") {
            scriptExplosion();
        } else {
            try {
                cart.triggerEvent(`bladex:explode_level_${level}`);
            } catch {
                // The entity file is not loaded (another pack overrides the cart): fall back to a script explosion.
                scriptExplosion();
            }
        }
    } catch (err) {
        console.warn(`[Better Combat] TNT minecart explosion failed: ${err}`);
    }
}

function ownerOf(arrow) {
    try { return arrow.getComponent("minecraft:projectile")?.owner; } catch { return undefined; }
}

// Returns how the arrow counts as burning, or undefined when this hit should be left alone.
function ignitionOf(cart, arrow) {
    if (!cart || cart.typeId !== TNT_MINECART) return undefined;
    if (!arrow || arrow.typeId !== ARROW) return undefined;
    if (!featureEnabled()) return undefined;
    try { if (!world.gameRules.tntExplodes) return undefined; } catch { return undefined; }
    if (isBurning(arrow)) return "arrow on fire";

    const record = tracked.get(arrow.id);
    if (!record) return undefined;
    if (record.ignited) return "arrow went through fire";
    // The hit can happen in the same tick the arrow crossed the fire, before the per-tick check ran.
    try {
        const dimension = cart.dimension;
        let fire = false;
        if (!record.spawnSwept && record.origin) {
            record.spawnSwept = true;
            fire = pathHasFire(dimension, record.origin, record.spawn);
        }
        if (!fire) fire = pathHasFire(dimension, record.last, copy(arrow.location));
        // Same block as fire right now (the block the arrow is in when it hits).
        if (!fire) fire = pathHasFire(dimension, copy(arrow.location), copy(arrow.location));
        if (fire) { record.ignited = true; igniteArrow(arrow); return "arrow went through fire"; }
    } catch {}
    return undefined;
}

// Does the segment from -> to pass through a TNT minecart (with nothing solid in front of it)?
// If so, blow that cart up. Returns true when a cart was detonated.
function cartOnPath(record, dimension, from, to) {
    try {
        const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
        const length = Math.hypot(dx, dy, dz);
        if (length < 1e-6) return false;
        const dir = { x: dx / length, y: dy / length, z: dz / length };
        let best;
        for (const cart of dimension.getEntities({ type: TNT_MINECART, location: from, maxDistance: length + 3 })) {
            if (!cart.isValid || detonated.has(cart.id)) continue;
            const c = cart.location;
            const t = rayBoxDistance(from, dir,
                { x: c.x - CART_HALF_WIDTH, y: c.y - 0.1, z: c.z - CART_HALF_WIDTH },
                { x: c.x + CART_HALF_WIDTH, y: c.y + CART_HEIGHT, z: c.z + CART_HALF_WIDTH });
            if (t === undefined || t > length) continue;
            if (!best || t < best.t) best = { cart, t };
        }
        if (!best) return false;
        const entry = { x: from.x + dir.x * best.t, y: from.y + dir.y * best.t, z: from.z + dir.z * best.t };
        if (scanSegment(dimension, from, entry).blocked) return false;
        const shooter = ownerOf(record.arrow);
        const cart = best.cart;
        const speed = levelSpeed(record);
        system.run(() => detonate(cart, speed, shooter, `arrow path crossed the cart (${best.t.toFixed(1)} blocks)`));
        return true;
    } catch { return false; }
}

function arrowSpeed(arrow) {
    const record = tracked.get(arrow.id) ?? launchInfo.get(arrow.id);
    return levelSpeed(record, speedOf(arrow));
}

// Main path. A TNT minecart explodes on its own when it is damaged by a burning arrow,
// at the game's fixed size. Catch that damage BEFORE it is applied, cancel it, and
// explode the cart ourselves at the size the arrow's speed calls for.
world.beforeEvents.entityHurt.subscribe((event) => {
    try {
        const cart = event.hurtEntity;
        const arrow = event.damageSource?.damagingProjectile;
        const how = ignitionOf(cart, arrow);
        if (!how) return;
        event.cancel = true;
        const speed = arrowSpeed(arrow);
        const shooter = event.damageSource?.damagingEntity;
        system.run(() => detonate(cart, speed, shooter, how));
    } catch (err) {
        console.warn(`[Better Combat] TNT minecart hurt handler failed: ${err}`);
    }
});

// Backup path, in case no hurt event is produced for the hit.
world.afterEvents.projectileHitEntity.subscribe((event) => {
    try {
        const cart = event.getEntityHit()?.entity;
        const arrow = event.projectile;
        if (!cart?.isValid) return;
        const how = ignitionOf(cart, arrow);
        if (!how) return;
        detonate(cart, arrowSpeed(arrow), event.source, how);
    } catch (err) {
        console.warn(`[Better Combat] TNT minecart arrow hit failed: ${err}`);
    }
});

// The game itself can prime the cart when a burning arrow hits its body (fixed size, whatever the
// arrow's speed). When that happens, find the burning arrow that was just there and swap the cart's
// explosion for the level's one before the fuse runs out.
function arrowNear(cart) {
    const c = cart.location, now = system.currentTick;
    const near = (p) => p && Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) <= 4;
    for (const record of tracked.values()) {
        try {
            if ((record.ignited || isBurning(record.arrow)) && near(record.arrow.location)) return { speed: levelSpeed(record), shooter: ownerOf(record.arrow) };
        } catch {}
    }
    for (const info of launchInfo.values()) {
        if (info.ignited && now - info.tick <= 6 && near(info.pos)) return { speed: levelSpeed(info), shooter: info.shooter };
    }
    return undefined;
}
world.afterEvents.dataDrivenEntityTrigger?.subscribe(({ entity, eventId }) => {
    try {
        if (entity?.typeId !== TNT_MINECART || !featureEnabled() || detonated.has(entity.id)) return;
        const found = arrowNear(entity);
        if (!found) return;
        detonate(entity, found.speed, found.shooter, `game ignited the cart (${eventId}), swapped to the arrow's level`);
    } catch (err) {
        console.warn(`[Better Combat] TNT minecart ignition swap failed: ${err}`);
    }
}, { entityTypes: [TNT_MINECART], eventTypes: ["minecraft:on_prime", "minecraft:on_instant_prime"] });

// ---------------------------------------------------------------------------------------
// Safety net: the game may never report the hit when the cart is very close.

function planFallback(record, speed) {
    try {
        if (!world.gameRules.tntExplodes) return;
        const arrow = record.arrow;
        const v = record.launchV ?? arrow.getVelocity();
        const len = Math.hypot(v.x, v.y, v.z);
        if (len < 0.5) return;
        const dir = { x: v.x / len, y: v.y / len, z: v.z / len };
        const origin = record.origin;
        const dimension = arrow.dimension;

        let best;
        for (const cart of dimension.getEntities({ type: TNT_MINECART, location: origin, maxDistance: RELEASE_MAX_BLOCKS })) {
            const c = cart.location;
            const t = rayBoxDistance(origin, dir,
                { x: c.x - CART_HALF_WIDTH, y: c.y - 0.1, z: c.z - CART_HALF_WIDTH },
                { x: c.x + CART_HALF_WIDTH, y: c.y + CART_HEIGHT, z: c.z + CART_HALF_WIDTH });
            if (t === undefined || t > RELEASE_MAX_BLOCKS) continue;
            if (!best || t < best.t) best = { cart, t };
        }
        if (!best) return;

        // Something solid between the shooter and the cart stops the arrow first.
        const entry = { x: origin.x + dir.x * best.t, y: origin.y + dir.y * best.t, z: origin.z + dir.z * best.t };
        if (scanSegment(dimension, origin, entry).blocked) return;

        const shooter = ownerOf(arrow);
        const delay = Math.max(1, Math.ceil(best.t / len)) + FALLBACK_GRACE_TICKS;
        system.runTimeout(() => {
            // Only if the arrow really was burning / went through fire, and nothing detonated the cart yet.
            if (!record.ignited) return;
            detonate(best.cart, Math.max(speed, levelSpeed(record)), shooter, `arrow went through fire (release check, ${best.t.toFixed(1)} blocks)`);
        }, delay);
    } catch (err) {
        console.warn(`[Better Combat] TNT minecart release check failed: ${err}`);
    }
}


// ---- Diagnostics: what happens to a TNT minecart that is NOT blown up by us ---------------------------
// (hit by hand, by an arrow without fire, ...). Only logs; nothing here changes the game.
const cartHurt = new Map(); // cart id -> { tick, text }

world.afterEvents.entityHurt?.subscribe(({ hurtEntity, damage, damageSource }) => {
    try {
        if (hurtEntity?.typeId !== TNT_MINECART || !featureEnabled()) return;
        const arrow = damageSource?.damagingProjectile;
        const text = `cause ${damageSource?.cause}, damage ${damage}, by ${damageSource?.damagingEntity?.typeId ?? "nothing"}`
            + (arrow ? `, arrow ${isBurning(arrow) ? "burning" : "not burning"}` : "");
        cartHurt.set(hurtEntity.id, { tick: system.currentTick, text });
    } catch {}
});

world.beforeEvents.entityRemove?.subscribe(({ removedEntity }) => {
    try {
        if (removedEntity?.typeId !== TNT_MINECART) return;
        const id = removedEntity.id;
        const hurt = cartHurt.get(id);
        if (!hurt || system.currentTick - hurt.tick > 100 || detonated.has(id)) return;
        const location = copy(removedEntity.location);
        const dimension = removedEntity.dimension;
        system.runTimeout(() => {
            try {
                const drops = [];
                for (const item of dimension.getEntities({ type: "minecraft:item", location, maxDistance: 3 })) {
                    drops.push(item.getComponent("minecraft:item")?.itemStack?.typeId ?? "item");
                }
            } catch {}
        }, 3);
        cartHurt.delete(id);
    } catch {}
});
