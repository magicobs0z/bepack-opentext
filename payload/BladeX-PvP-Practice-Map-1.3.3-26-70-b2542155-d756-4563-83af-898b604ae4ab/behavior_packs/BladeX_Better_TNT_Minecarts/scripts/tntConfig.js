// Better TNT Minecarts: everything you may want to tweak, in one place.
// Edit the numbers, re-pack, done. Speeds are in blocks per tick (20 ticks = 1 second).
export const TNT_CONFIG = {
    // ---- Explosion levels ---------------------------------------------------------------
    // The level of an arrow comes from its LAUNCH speed. A level applies from its minSpeed up
    // to the next level's minSpeed. Keep them in ascending order. You can add or remove levels
    // (the numbers must stay 1, 2, 3 ...); in "cart" mode each level needs a matching
    // bladex:explode_level_N group + event in entities/tnt_minecart.json.
    //   1 barely drawn bow | 2 half drawn bow | 3 full bow (a crossbow is always level 3)
    levels: [
        { level: 1, minSpeed: 0,    power: 4.5 },
        { level: 2, minSpeed: 1.0,  power: 5.75 },
        { level: 3, minSpeed: 2.7,  power: 7.0 },
    ],

    // How the explosion is made.
    //   "cart"   the cart's own explosion (entities/tnt_minecart.json). The REAL power comes from
    //            that file, so change the power there too. Known to hurt players.
    //   "script" the script makes the explosion with the power from `levels` above, so editing the
    //            power here is enough. A TNT minecart is spawned as the explosion's source (this is how
    //            other packs make script explosions hurt players). Not yet tested in game.
    // A crossbow arrow is always level 3 whatever speed was measured.
    crossbowAlwaysMaxLevel: true,
    // If nothing is known about an arrow's launch (should be rare), which level to give it.
    unknownArrowLevel: 3,

    explosionMode: "cart",

    // ---- Slowing the arrow near a cart ---------------------------------------------------
    // Only full-power arrows (level 3: full bow or crossbow) are slowed; weaker arrows keep their speed.
    //   within closeBlocks (sideways): normally slowed BEFORE the shot (see "Before the shot" below);
    //       `closeSpeed` is the script's backup if that did not slow the arrow.
    //   from closeBlocks to nearBlocks: the script slows the arrow after it spawns, to `factor` of its launch speed.
    // `ticks` is the longest it stays slow before getting its full speed back.
    slow: {
        enabled: true,
        closeBlocks: 5,
        nearBlocks: 8,
        factor: 0.25,         // 0.25 = 25% of the launch speed
        closeSpeed: 1.2,      // blocks per tick (a full bow is about 3.0). Same as the power of group bladex:close_tnt_arrow in arrow.json
        onlyMaxLevel: true,
        ticks: 5,
        endWhenIgnited: true, // give the full speed back as soon as the arrow has been through fire
    },

    // ---- Before the shot -------------------------------------------------------------------
    // A shooter within slow.closeBlocks of a TNT minecart who is about to fire a full-power shot gets a tag,
    // and the arrow entity file (entities/arrow.json) launches that arrow slow from its first tick.
    // `tag` must be the same as the has_tag value in arrow.json. The powers of the groups
    // bladex:close_tnt_arrow (bow) and bladex:close_tnt_arrow_crossbow there must be
    // bowFullSpeed x speedFactor and crossbowSpeed x speedFactor.
    preShot: {
        enabled: true,
        tag: "bladex_near_tnt",
        fullDrawTicks: 19,      // a bow counts as fully drawn (level 3) from this many ticks of drawing
        checkEveryTicks: 2,
        speedFactor: 0.4,       // the arrow is launched at this fraction of its speed (0.4 = 40%). The powers in arrow.json are
                                // bowFullSpeed x speedFactor (bow group) and crossbowSpeed x speedFactor (crossbow group)
        bowFullSpeed: 3.0,      // used to give the arrow its speed back afterwards
        crossbowSpeed: 3.15,
    },

    // ---- Fire ---------------------------------------------------------------------------
    burnSeconds: 10,      // how long an ignited arrow burns
    fireReachAbove: 0.3,  // an arrow flying up to this many blocks ABOVE a fire block also catches fire (0 = must be inside the fire block)
    sweepStep: 0.25,      // fire is looked for every this many blocks along the arrow's path

    // ---- Cart hit box used by the path check and the safety net -------------------------
    cartHalfWidth: 0.6,
    cartHeight: 1.0,

    // ---- Safety net (only if the game never reports the hit) -------------------------------
    releaseMaxBlocks: 14,
    fallbackGraceTicks: 3,

};
