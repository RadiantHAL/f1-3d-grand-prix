import type { ClimateClass, WeatherModel } from "./types";

export interface Climate {
  label: string;
  rainDayChance: number; // chance a given day has any shower
  maxShowers: number;
  heavyChance: number; // chance a shower peaks as heavy rain
  burstMins: [number, number]; // shower length
  spellMins: [number, number]; // how long the sky holds between changes
  sky: [number, number, number]; // weights for clear / light cloud / overcast
  airC: number;
  trackC: number;
  dryRate: number; // multiplier on track drying
  uncertainty: number; // 0..1, how wrong an approximate forecast can be
}

export const CLIMATES: Record<ClimateClass, Climate> = {
  changeable: {
    label: "Changeable / Wet", rainDayChance: 0.58, maxShowers: 2, heavyChance: 0.35,
    burstMins: [14, 34], spellMins: [8, 20], sky: [0.15, 0.3, 0.55], airC: 19, trackC: 28, dryRate: 0.9, uncertainty: 0.8,
  },
  arid: {
    label: "Arid / Desert", rainDayChance: 0.008, maxShowers: 1, heavyChance: 0.05,
    burstMins: [8, 14], spellMins: [25, 55], sky: [0.82, 0.15, 0.03], airC: 31, trackC: 40, dryRate: 1.5, uncertainty: 0.2,
  },
  humid: {
    label: "Hot & Humid", rainDayChance: 0.45, maxShowers: 1, heavyChance: 0.75,
    burstMins: [9, 18], spellMins: [10, 25], sky: [0.3, 0.4, 0.3], airC: 31, trackC: 43, dryRate: 1.8, uncertainty: 0.6,
  },
  cool: {
    label: "Cool / Cold", rainDayChance: 0.36, maxShowers: 1, heavyChance: 0.25,
    burstMins: [14, 30], spellMins: [12, 28], sky: [0.2, 0.35, 0.45], airC: 15, trackC: 21, dryRate: 0.65, uncertainty: 0.55,
  },
  temperate: {
    label: "Temperate", rainDayChance: 0.22, maxShowers: 1, heavyChance: 0.3,
    burstMins: [12, 26], spellMins: [14, 32], sky: [0.5, 0.33, 0.17], airC: 25, trackC: 36, dryRate: 1.1, uncertainty: 0.45,
  },
};

/** Game preset ids, plus real circuit names so added tracks pick up the right profile. */
const CIRCUIT_CLIMATE: Record<string, ClimateClass> = {
  spa_francorchamps: "changeable", silver_moor: "changeable", inter_hills: "changeable", sakura_alps: "changeable",
  yas_twilight: "arid", bahrain: "arid", jeddah: "arid", qatar: "arid", abu_dhabi: "arid",
  marina_bay: "humid", cota_austin: "humid", miami: "humid", singapore: "humid",
  zandvoort_dunes: "cool", las_vegas: "cool", imola: "cool",
  monza_park: "temperate", monte_azur: "temperate", red_bull_ring: "temperate",
};

/** Circuits whose sessions run from late afternoon into the night: temperatures fall through them. */
export const NIGHT_COOLING_C: Record<string, number> = {
  yas_twilight: 9, bahrain: 8, jeddah: 6, qatar: 7, abu_dhabi: 9, las_vegas: 5, marina_bay: 3, singapore: 3,
};

export function climateClassFor(trackId: string): ClimateClass {
  return CIRCUIT_CLIMATE[trackId] ?? "temperate";
}

/** Chaos keeps the venue's temperatures and drying but ignores its rain odds. */
export function climateFor(trackId: string, model: WeatherModel): Climate {
  const c = CLIMATES[climateClassFor(trackId)];
  if (model !== "chaos") return c;
  return {
    ...c, label: `Chaos • ${c.label} temperatures`, rainDayChance: 0.8, maxShowers: 3, heavyChance: 0.5,
    burstMins: [7, 22], spellMins: [4, 14], sky: [0.34, 0.33, 0.33], uncertainty: 0.95,
  };
}
