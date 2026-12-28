export type PowerupCategory = "speed" | "offensive" | "defensive" | "ultimate" | "liquid";

export type PowerupId =
  // Speed
  | "ers_mushroom"
  | "drs_burst"
  | "turbo_drift"
  | "slipstream_surge"
  | "overboost_x"
  // Offensive
  | "aero_missile"
  | "tyre_bomb"
  | "exhaust_blast"
  | "kers_shockwave"
  | "emp_drs"
  // Defensive
  | "carbon_shield"
  | "active_aero_shield"
  | "ghost_tyres"
  | "pit_crew_repair"
  | "traction_overdrive"
  // Ultimate
  | "formula_star"
  | "red_flag"
  | "drs_storm"
  | "champion_mode"
  | "overboost_x_ultimate"
  // Liquid
  | "sticky_slime"
  | "oil_spill"
  | "water_bomb"
  | "sticky_goo"
  | "liquid_nitrogen"
  | "mud_splash"
  | "glue_bomb"
  | "foam_flood"
  | "tar_trap"
  | "hydro_boost"
  // Mario Kart PLUS (+10 New Power-Ups)
  | "spare_chassis"
  | "steward_penalty"
  | "pit_express"
  | "double_lucky"
  | "kerb_hopper"
  | "aero_slingshot"
  | "thermal_overheat"
  | "ecu_glitch"
  | "hologram_decoy"
  | "carbon_armour";

export interface PowerupDef {
  id: PowerupId;
  name: string;
  short: string;
  icon: string;
  category: PowerupCategory;
  duration: number; // seconds (0 = instant)
  rarity: number; // 1 = common, 2 = uncommon, 3 = rare, 4 = ultimate
  colorHex: number;
  cssColor: string;
}

export const CATEGORY_COLORS: Record<PowerupCategory, { hex: number; css: string; label: string }> = {
  speed: { hex: 0x22d3ee, css: "#22d3ee", label: "SPEED" },
  offensive: { hex: 0xef4444, css: "#ef4444", label: "ATTACK" },
  defensive: { hex: 0x3b82f6, css: "#3b82f6", label: "DEFENSE" },
  ultimate: { hex: 0xfacc15, css: "#facc15", label: "ULTIMATE" },
  liquid: { hex: 0x10b981, css: "#10b981", label: "LIQUID" },
};

export const POWERUP_CATALOG: Record<PowerupId, PowerupDef> = {
  ers_mushroom: {
    id: "ers_mushroom",
    name: "ERS Mushroom",
    short: "ERS MUSH",
    icon: "⚡🍄",
    category: "speed",
    duration: 2.6,
    rarity: 1,
    colorHex: 0x22d3ee,
    cssColor: "#22d3ee",
  },
  drs_burst: {
    id: "drs_burst",
    name: "DRS Burst",
    short: "DRS BURST",
    icon: "🪶💨",
    category: "speed",
    duration: 3.2,
    rarity: 1,
    colorHex: 0x4ade80,
    cssColor: "#4ade80",
  },
  turbo_drift: {
    id: "turbo_drift",
    name: "Turbo Drift",
    short: "TURBO DRIFT",
    icon: "🌀🔥",
    category: "speed",
    duration: 4.5,
    rarity: 2,
    colorHex: 0xf97316,
    cssColor: "#f97316",
  },
  slipstream_surge: {
    id: "slipstream_surge",
    name: "Slipstream Surge",
    short: "SLIP SURGE",
    icon: "🌪️",
    category: "speed",
    duration: 3.4,
    rarity: 2,
    colorHex: 0x38bdf8,
    cssColor: "#38bdf8",
  },
  overboost_x: {
    id: "overboost_x",
    name: "Overboost X",
    short: "OVERBOOST X",
    icon: "🚀",
    category: "speed",
    duration: 3.0,
    rarity: 2,
    colorHex: 0x06b6d4,
    cssColor: "#06b6d4",
  },

  aero_missile: {
    id: "aero_missile",
    name: "Aero Missile",
    short: "AERO MISSILE",
    icon: "🎯🚀",
    category: "offensive",
    duration: 0,
    rarity: 2,
    colorHex: 0xef4444,
    cssColor: "#ef4444",
  },
  tyre_bomb: {
    id: "tyre_bomb",
    name: "Tyre Bomb",
    short: "TYRE BOMB",
    icon: "🛞💣",
    category: "offensive",
    duration: 0,
    rarity: 1,
    colorHex: 0xf97316,
    cssColor: "#f97316",
  },
  exhaust_blast: {
    id: "exhaust_blast",
    name: "Exhaust Blast",
    short: "EXHAUST BLAST",
    icon: "💥🔥",
    category: "offensive",
    duration: 0,
    rarity: 2,
    colorHex: 0xf59e0b,
    cssColor: "#f59e0b",
  },
  kers_shockwave: {
    id: "kers_shockwave",
    name: "KERS Shockwave",
    short: "KERS PULSE",
    icon: "⚡💥",
    category: "offensive",
    duration: 0,
    rarity: 3,
    colorHex: 0xa855f7,
    cssColor: "#a855f7",
  },
  emp_drs: {
    id: "emp_drs",
    name: "EMP DRS",
    short: "EMP DRS",
    icon: "📡⚡",
    category: "offensive",
    duration: 0,
    rarity: 2,
    colorHex: 0x6366f1,
    cssColor: "#6366f1",
  },

  carbon_shield: {
    id: "carbon_shield",
    name: "Carbon Shield",
    short: "SHIELD",
    icon: "🛡️",
    category: "defensive",
    duration: 6.0,
    rarity: 1,
    colorHex: 0x3b82f6,
    cssColor: "#3b82f6",
  },
  active_aero_shield: {
    id: "active_aero_shield",
    name: "Active Aero Shield",
    short: "AERO SHIELD",
    icon: "🪽🛡️",
    category: "defensive",
    duration: 5.5,
    rarity: 2,
    colorHex: 0x0ea5e9,
    cssColor: "#0ea5e9",
  },
  ghost_tyres: {
    id: "ghost_tyres",
    name: "Ghost Tyres",
    short: "GHOST TYRES",
    icon: "👻🛞",
    category: "defensive",
    duration: 4.5,
    rarity: 2,
    colorHex: 0xcbd5e1,
    cssColor: "#cbd5e1",
  },
  pit_crew_repair: {
    id: "pit_crew_repair",
    name: "Pit Crew Repair",
    short: "PIT REPAIR",
    icon: "🔧🏎️",
    category: "defensive",
    duration: 0,
    rarity: 2,
    colorHex: 0x10b981,
    cssColor: "#10b981",
  },
  traction_overdrive: {
    id: "traction_overdrive",
    name: "Traction Overdrive",
    short: "TRACTION MAX",
    icon: "🧲🛞",
    category: "defensive",
    duration: 5.0,
    rarity: 1,
    colorHex: 0x14b8a6,
    cssColor: "#14b8a6",
  },

  formula_star: {
    id: "formula_star",
    name: "Formula Star",
    short: "FORMULA STAR",
    icon: "⭐🏎️",
    category: "ultimate",
    duration: 5.0,
    rarity: 4,
    colorHex: 0xfacc15,
    cssColor: "#facc15",
  },
  red_flag: {
    id: "red_flag",
    name: "Red Flag",
    short: "RED FLAG",
    icon: "🚩⚡",
    category: "ultimate",
    duration: 0,
    rarity: 4,
    colorHex: 0xdc2626,
    cssColor: "#dc2626",
  },
  drs_storm: {
    id: "drs_storm",
    name: "DRS Storm",
    short: "DRS STORM",
    icon: "🌪️🪶",
    category: "ultimate",
    duration: 4.5,
    rarity: 4,
    colorHex: 0x22c55e,
    cssColor: "#22c55e",
  },
  champion_mode: {
    id: "champion_mode",
    name: "Champion Mode",
    short: "CHAMPION",
    icon: "🏆🔥",
    category: "ultimate",
    duration: 5.0,
    rarity: 4,
    colorHex: 0xf59e0b,
    cssColor: "#f59e0b",
  },
  overboost_x_ultimate: {
    id: "overboost_x_ultimate",
    name: "Overboost X Ultimate",
    short: "OVERBOOST ULT",
    icon: "💥🚀",
    category: "ultimate",
    duration: 4.2,
    rarity: 4,
    colorHex: 0xe879f9,
    cssColor: "#e879f9",
  },

  sticky_slime: {
    id: "sticky_slime",
    name: "Sticky Slime",
    short: "SLIME",
    icon: "🟢🧪",
    category: "liquid",
    duration: 4.0,
    rarity: 1,
    colorHex: 0x22c55e,
    cssColor: "#22c55e",
  },
  oil_spill: {
    id: "oil_spill",
    name: "Oil Spill",
    short: "OIL SPILL",
    icon: "🛢️",
    category: "liquid",
    duration: 0,
    rarity: 1,
    colorHex: 0x1e293b,
    cssColor: "#64748b",
  },
  water_bomb: {
    id: "water_bomb",
    name: "Water Bomb",
    short: "WATER BOMB",
    icon: "💧💣",
    category: "liquid",
    duration: 0,
    rarity: 2,
    colorHex: 0x0ea5e9,
    cssColor: "#0ea5e9",
  },
  sticky_goo: {
    id: "sticky_goo",
    name: "Sticky Goo",
    short: "STICKY GOO",
    icon: "🟩",
    category: "liquid",
    duration: 3.5,
    rarity: 2,
    colorHex: 0x84cc16,
    cssColor: "#84cc16",
  },
  liquid_nitrogen: {
    id: "liquid_nitrogen",
    name: "Liquid Nitrogen",
    short: "NITRO ICE",
    icon: "❄️🧪",
    category: "liquid",
    duration: 0,
    rarity: 3,
    colorHex: 0x67e8f9,
    cssColor: "#67e8f9",
  },
  mud_splash: {
    id: "mud_splash",
    name: "Mud Splash",
    short: "MUD SPLASH",
    icon: "🟫💦",
    category: "liquid",
    duration: 2.8,
    rarity: 2,
    colorHex: 0x92400e,
    cssColor: "#b45309",
  },
  glue_bomb: {
    id: "glue_bomb",
    name: "Glue Bomb",
    short: "GLUE BOMB",
    icon: "🧴💣",
    category: "liquid",
    duration: 3.5,
    rarity: 2,
    colorHex: 0xfef08a,
    cssColor: "#fde047",
  },
  foam_flood: {
    id: "foam_flood",
    name: "Foam Flood",
    short: "FOAM FLOOD",
    icon: "🫧🌊",
    category: "liquid",
    duration: 0,
    rarity: 2,
    colorHex: 0xf8fafc,
    cssColor: "#e2e8f0",
  },
  tar_trap: {
    id: "tar_trap",
    name: "Tar Trap",
    short: "TAR TRAP",
    icon: "🖤",
    category: "liquid",
    duration: 0,
    rarity: 2,
    colorHex: 0x0f172a,
    cssColor: "#475569",
  },
  hydro_boost: {
    id: "hydro_boost",
    name: "Hydro Boost",
    short: "HYDRO BOOST",
    icon: "🌊🚀",
    category: "liquid",
    duration: 2.8,
    rarity: 2,
    colorHex: 0x06b6d4,
    cssColor: "#06b6d4",
  },
  // Mario Kart PLUS (+10 New Power-Ups)
  spare_chassis: {
    id: "spare_chassis",
    name: "Spare Chassis (+1 Life)",
    short: "+1 LIFE",
    icon: "🛡️✨",
    category: "ultimate",
    duration: 0,
    rarity: 4,
    colorHex: 0xfde047,
    cssColor: "#fde047",
  },
  steward_penalty: {
    id: "steward_penalty",
    name: "Steward's 5s Penalty",
    short: "5S PENALTY",
    icon: "🚩⏱️",
    category: "offensive",
    duration: 5.0,
    rarity: 2,
    colorHex: 0xf59e0b,
    cssColor: "#f59e0b",
  },
  pit_express: {
    id: "pit_express",
    name: "Pit Express (No Limiter)",
    short: "PIT EXPRESS",
    icon: "🏁⚡",
    category: "speed",
    duration: 0,
    rarity: 2,
    colorHex: 0x38bdf8,
    cssColor: "#38bdf8",
  },
  double_lucky: {
    id: "double_lucky",
    name: "Double Lucky Draw",
    short: "2× LUCKY",
    icon: "🎲🎲",
    category: "ultimate",
    duration: 0,
    rarity: 3,
    colorHex: 0xe879f9,
    cssColor: "#e879f9",
  },
  kerb_hopper: {
    id: "kerb_hopper",
    name: "Kerb & Gravel Hopper",
    short: "KERB HOP",
    icon: "🦘💨",
    category: "speed",
    duration: 6.0,
    rarity: 2,
    colorHex: 0x4ade80,
    cssColor: "#4ade80",
  },
  aero_slingshot: {
    id: "aero_slingshot",
    name: "Aero Slingshot",
    short: "SLINGSHOT",
    icon: "🪝🚀",
    category: "speed",
    duration: 3.5,
    rarity: 2,
    colorHex: 0x22d3ee,
    cssColor: "#22d3ee",
  },
  thermal_overheat: {
    id: "thermal_overheat",
    name: "Thermal Overheat Pulse",
    short: "OVERHEAT",
    icon: "🌡️🔥",
    category: "offensive",
    duration: 5.0,
    rarity: 2,
    colorHex: 0xf97316,
    cssColor: "#f97316",
  },
  ecu_glitch: {
    id: "ecu_glitch",
    name: "ECU Glitch",
    short: "ECU GLITCH",
    icon: "📟⚡",
    category: "offensive",
    duration: 2.5,
    rarity: 2,
    colorHex: 0xa855f7,
    cssColor: "#a855f7",
  },
  hologram_decoy: {
    id: "hologram_decoy",
    name: "Hologram Decoy",
    short: "DECOY",
    icon: "👻🛡️",
    category: "defensive",
    duration: 6.0,
    rarity: 2,
    colorHex: 0x60a5fa,
    cssColor: "#60a5fa",
  },
  carbon_armour: {
    id: "carbon_armour",
    name: "Carbon Armour Plate",
    short: "ARMOUR",
    icon: "🧱🛡️",
    category: "defensive",
    duration: 8.0,
    rarity: 2,
    colorHex: 0x94a3b8,
    cssColor: "#94a3b8",
  },
};

const BY_CATEGORY: Record<PowerupCategory, PowerupId[]> = {
  speed: [
    "ers_mushroom",
    "drs_burst",
    "turbo_drift",
    "slipstream_surge",
    "overboost_x",
    "pit_express",
    "kerb_hopper",
    "aero_slingshot",
  ],
  offensive: [
    "aero_missile",
    "tyre_bomb",
    "exhaust_blast",
    "kers_shockwave",
    "emp_drs",
    "steward_penalty",
    "thermal_overheat",
    "ecu_glitch",
  ],
  defensive: [
    "carbon_shield",
    "active_aero_shield",
    "ghost_tyres",
    "pit_crew_repair",
    "traction_overdrive",
    "hologram_decoy",
    "carbon_armour",
  ],
  ultimate: [
    "formula_star",
    "red_flag",
    "drs_storm",
    "champion_mode",
    "overboost_x_ultimate",
    "double_lucky",
  ],
  liquid: [
    "sticky_slime",
    "oil_spill",
    "water_bomb",
    "sticky_goo",
    "liquid_nitrogen",
    "mud_splash",
    "glue_bomb",
    "foam_flood",
    "tar_trap",
    "hydro_boost",
  ],
};

/**
 * Position-weighted power-up selection:
 * - Box category biases toward its color, with Ultimate boxes always giving an Ultimate.
 * - Trailing drivers (lower race position) have higher odds for Ultimates & Attacks.
 */
export interface FusionResult {
  name: string;
  desc: string;
  turboSecs: number;
  shieldSecs: number;
  ghostSecs: number;
  dropHazard: boolean;
  shockwave: boolean;
  ersBonus: number;
}

export function fusePowerups(a: PowerupId, b: PowerupId): FusionResult {
  const catA = POWERUP_CATALOG[a].category;
  const catB = POWERUP_CATALOG[b].category;
  const has = (id: PowerupId) => a === id || b === id;
  const hasCat = (cat: PowerupCategory) => catA === cat || catB === cat;

  if (has("ghost_tyres") && hasCat("speed")) {
    return {
      name: "PHANTOM BOOST",
      desc: "Ghost invulnerability + extreme speed!",
      turboSecs: 4.5,
      shieldSecs: 0,
      ghostSecs: 4.5,
      dropHazard: false,
      shockwave: false,
      ersBonus: 40,
    };
  }
  if (hasCat("defensive") && hasCat("speed")) {
    return {
      name: "PROTECTED TURBO",
      desc: "Armored nitro surge + shield!",
      turboSecs: 4.2,
      shieldSecs: 5.0,
      ghostSecs: 0,
      dropHazard: false,
      shockwave: false,
      ersBonus: 35,
    };
  }
  if (hasCat("offensive") && hasCat("speed")) {
    return {
      name: "FIRE TRAIL",
      desc: "Blazing boost + hazard drop behind!",
      turboSecs: 4.0,
      shieldSecs: 0,
      ghostSecs: 0,
      dropHazard: true,
      shockwave: true,
      ersBonus: 30,
    };
  }
  return {
    name: "OVERBOOST FUSION",
    desc: "Ultimate combo surge + shockwave!",
    turboSecs: 3.8,
    shieldSecs: 3.0,
    ghostSecs: 0,
    dropHazard: false,
    shockwave: true,
    ersBonus: 50,
  };
}

export function rollHybridPowerup(
  boxCategory: PowerupCategory,
  racePos1Based: number,
  totalCars: number
): PowerupId {
  const posRatio = totalCars > 1 ? (racePos1Based - 1) / (totalCars - 1) : 0; // 0 = P1, 1 = last
  const ultChance = boxCategory === "ultimate" ? 1.0 : 0.04 + posRatio * 0.22;

  if (Math.random() < ultChance) {
    const ults = BY_CATEGORY.ultimate;
    return ults[Math.floor(Math.random() * ults.length)];
  }

  // If leading (P1/P2) on an offensive box, sometimes grant defensive/speed for balance
  let cat = boxCategory;
  if (posRatio < 0.25 && cat === "offensive" && Math.random() < 0.35) {
    cat = Math.random() < 0.5 ? "defensive" : "speed";
  }

  const pool = BY_CATEGORY[cat];
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Mario Kart PLUS tiered low-life Lucky Block odds:
 * - 3 Lives: standard odds
 * - 2 Lives: boosted Speed drop odds
 * - 1 Life (`LAST STAND`): High-Tier items only + unlocks `spare_chassis` (+1 Life)!
 */
export function pickWeightedPowerupPlus(
  lives: number,
  racePos1Based: number,
  totalCars: number
): PowerupId {
  if (lives <= 1) {
    if (Math.random() < 0.16) return "spare_chassis";
    const lastStandPool: PowerupId[] = [
      "formula_star",
      "carbon_shield",
      "ghost_tyres",
      "drs_storm",
      "champion_mode",
      "double_lucky",
      "carbon_armour",
      "aero_slingshot",
      "kers_shockwave",
      "overboost_x_ultimate",
    ];
    return lastStandPool[Math.floor(Math.random() * lastStandPool.length)];
  }
  if (lives === 2 && Math.random() < 0.45) {
    const speedPool = BY_CATEGORY.speed;
    return speedPool[Math.floor(Math.random() * speedPool.length)];
  }
  const cats: PowerupCategory[] = ["speed", "offensive", "defensive", "liquid"];
  const cat = cats[Math.floor(Math.random() * cats.length)];
  return rollHybridPowerup(cat, racePos1Based, totalCars);
}

export interface PlusFusionOutcome {
  id: "thunderstorm_surge" | "juggernaut_ram" | "cluster_barrage" | "overcharge_fusion";
  name: string;
  desc: string;
  color: string;
  turboSecs: number;
  shieldSecs: number;
  juggernautSecs: number;
  thunderstormSecs: number;
  missiles: number;
  shockwave: boolean;
}

export function resolvePlusFusion(a: PowerupId, b: PowerupId): PlusFusionOutcome {
  const has = (ids: PowerupId[]) => ids.includes(a) || ids.includes(b);
  const rainLike = has(["water_bomb", "drs_storm", "foam_flood", "hydro_boost"]);
  const ersLike = has(["ers_mushroom", "overboost_x", "overboost_x_ultimate", "formula_star"]);
  const shieldLike = has(["carbon_shield", "active_aero_shield", "carbon_armour"]);
  const drsLike = has(["drs_burst", "slipstream_surge", "aero_slingshot"]);
  const missileLike = has(["aero_missile", "tyre_bomb", "exhaust_blast"]);
  const hazardLike = has(["oil_spill", "sticky_slime", "tar_trap", "sticky_goo", "glue_bomb"]);

  if (rainLike && ersLike) {
    return {
      id: "thunderstorm_surge",
      name: "THUNDERSTORM SURGE",
      desc: "Lightning flash + +45% electric surge!",
      color: "#38bdf8",
      turboSecs: 4.8,
      shieldSecs: 2.0,
      juggernautSecs: 0,
      thunderstormSecs: 5.5,
      missiles: 0,
      shockwave: true,
    };
  }
  if (shieldLike && drsLike) {
    return {
      id: "juggernaut_ram",
      name: "JUGGERNAUT RAM",
      desc: "Invulnerable golden wedge ram!",
      color: "#facc15",
      turboSecs: 4.2,
      shieldSecs: 5.5,
      juggernautSecs: 5.5,
      thunderstormSecs: 0,
      missiles: 0,
      shockwave: true,
    };
  }
  if (missileLike && hazardLike) {
    return {
      id: "cluster_barrage",
      name: "CLUSTER BARRAGE",
      desc: "3 spread missiles clear the pack ahead!",
      color: "#ef4444",
      turboSecs: 1.5,
      shieldSecs: 0,
      juggernautSecs: 0,
      thunderstormSecs: 0,
      missiles: 3,
      shockwave: true,
    };
  }
  return {
    id: "overcharge_fusion",
    name: "OVERCHARGE FUSION",
    desc: "3s super-boost + 360° shockwave pulse!",
    color: "#e879f9",
    turboSecs: 3.2,
    shieldSecs: 2.5,
    juggernautSecs: 0,
    thunderstormSecs: 0,
    missiles: 0,
    shockwave: true,
  };
}
