export type TermCategory =
  | "tyres"
  | "aerodynamics"
  | "vehicle_dynamics"
  | "race_engineering"
  | "energy_systems";

export interface RacingTermEntry {
  term: string;
  category: TermCategory;
  aliases: string[];
  definition: string;
  engineeringTip: string;
  source: "builtin" | "learned";
}

export interface TermMatchResult {
  matched: boolean;
  entry: RacingTermEntry | null;
  confidence: number; // 0..1
  matchedToken: string | null;
  unknownTerms: string[];
}

const STORAGE_KEY = "f1_race_engineer_kb_v1";

const BUILTIN_TERMS: RacingTermEntry[] = [
  // Tyres
  {
    term: "slicks",
    category: "tyres",
    aliases: ["slick", "dry tyre", "dry tire"],
    definition: "Smooth treadless tyres used on dry asphalt for maximum contact patch and grip.",
    engineeringTip: "Avoid standing water on slicks; aquaplaning risk spikes rapidly.",
    source: "builtin",
  },
  {
    term: "soft",
    category: "tyres",
    aliases: ["softs", "c5", "c4", "red tyre"],
    definition: "Softest dry compound delivering peak grip and fastest lap time with higher wear.",
    engineeringTip: "Use for qualifying or short final stints; manage traction out of slow corners.",
    source: "builtin",
  },
  {
    term: "medium",
    category: "tyres",
    aliases: ["mediums", "c3", "yellow tyre"],
    definition: "Balanced dry compound combining strong pace with durable stint life.",
    engineeringTip: "Ideal versatile race tyre for flexible one-stop windows.",
    source: "builtin",
  },
  {
    term: "hard",
    category: "tyres",
    aliases: ["hards", "c2", "c1", "white tyre"],
    definition: "Hardest dry compound designed for minimal degradation over long stints.",
    engineeringTip: "Takes longer to warm up on out-laps; push progressively through fast sweeps.",
    source: "builtin",
  },
  {
    term: "intermediate",
    category: "tyres",
    aliases: ["inter", "inters", "green tyre", "damp tyre"],
    definition: "Grooved green-walled tyre engineered for damp or drying tracks with light water.",
    engineeringTip: "Cool them on damp patches if the racing line starts drying out.",
    source: "builtin",
  },
  {
    term: "full wet",
    category: "tyres",
    aliases: ["wet", "wets", "blue tyre", "rain tyre"],
    definition: "Deep-tread wet tyre built to disperse heavy standing water and prevent aquaplaning.",
    engineeringTip: "Switch back to inters once spray drops and a clear drying line appears.",
    source: "builtin",
  },
  {
    term: "graining",
    category: "tyres",
    aliases: ["grayning", "grained", "grain"],
    definition: "Rubber tears and rolls into small balls on the tread when sliding across cold or rough tarmac.",
    engineeringTip: "Ease entry speed and keep steering smooth until the surface cleans up.",
    source: "builtin",
  },
  {
    term: "blistering",
    category: "tyres",
    aliases: ["blister", "blisters"],
    definition: "Sub-surface overheating causes rubber to bubble and chunk away from the carcass.",
    engineeringTip: "Reduce lateral load in high-speed corners and shift brake bias slightly.",
    source: "builtin",
  },
  {
    term: "degradation",
    category: "tyres",
    aliases: ["deg", "tyre deg", "tire deg", "dropoff", "cliff"],
    definition: "Progressive loss of tyre grip and lap pace as rubber wears and heats through a stint.",
    engineeringTip: "Monitor corner wear balance and lift slightly on corner entry to delay the cliff.",
    source: "builtin",
  },
  {
    term: "overheating",
    category: "tyres",
    aliases: ["hot tyres", "thermal deg", "cooking tyres"],
    definition: "Tyre core or surface exceeds optimal window, causing greasy feel and lost traction.",
    engineeringTip: "Short-shift on exits and avoid sliding across kerbs.",
    source: "builtin",
  },
  {
    term: "warm-up",
    category: "tyres",
    aliases: ["warmup", "tyre prep", "cold tyres"],
    definition: "Building tyre core and surface temperature into the operating grip window.",
    engineeringTip: "Weave gently on formation/out-laps and apply firm straight-line braking.",
    source: "builtin",
  },
  // Aerodynamics
  {
    term: "downforce",
    category: "aerodynamics",
    aliases: ["df", "aero load", "grip load"],
    definition: "Vertical aerodynamic force pressing the car onto the tarmac for faster cornering.",
    engineeringTip: "More front wing sharpens turn-in but can add drag on long straights.",
    source: "builtin",
  },
  {
    term: "drag",
    category: "aerodynamics",
    aliases: ["aero drag", "air resistance"],
    definition: "Aerodynamic resistance opposing forward motion, reducing top speed on straights.",
    engineeringTip: "Lower wing settings reduce drag on power circuits like Monza.",
    source: "builtin",
  },
  {
    term: "drs",
    category: "aerodynamics",
    aliases: ["drag reduction system", "rear wing flap"],
    definition: "Movable rear wing flap opened in DRS zones to cut drag and boost overtaking speed.",
    engineeringTip: "Activate within 1.0s of the car ahead at detection points under green flags.",
    source: "builtin",
  },
  {
    term: "dirty air",
    category: "aerodynamics",
    aliases: ["turbulent air", "wake"],
    definition: "Disturbed wake behind another car that strips front downforce and increases understeer.",
    engineeringTip: "Back off slightly in high-speed corners or switch lines to cool the tyres.",
    source: "builtin",
  },
  {
    term: "clean air",
    category: "aerodynamics",
    aliases: ["free air", "clear air"],
    definition: "Uninterrupted airflow ahead giving maximum downforce and consistent tyre temperatures.",
    engineeringTip: "Use clean air after an undercut or overcut to bank peak lap times.",
    source: "builtin",
  },
  {
    term: "ground effect",
    category: "aerodynamics",
    aliases: ["venturi", "underfloor", "floor aero"],
    definition: "Underbody Venturi tunnels generate high downforce with low drag close to the asphalt.",
    engineeringTip: "Avoid violent kerb hits that upset floor ride height and aero balance.",
    source: "builtin",
  },
  {
    term: "aero balance",
    category: "aerodynamics",
    aliases: ["balance", "front rear balance"],
    definition: "Distribution of aerodynamic downforce between front and rear axles.",
    engineeringTip: "Add front wing for understeer; reduce front wing for loose high-speed rear.",
    source: "builtin",
  },
  // Vehicle Dynamics
  {
    term: "understeer",
    category: "vehicle_dynamics",
    aliases: ["push", "tight", "nose wash"],
    definition: "Front tyres lose grip before the rear, causing the car to run wide toward the outside edge.",
    engineeringTip: "Trail brake slightly deeper or add front wing at the next pit stop.",
    source: "builtin",
  },
  {
    term: "oversteer",
    category: "vehicle_dynamics",
    aliases: ["loose", "snap", "rear step"],
    definition: "Rear tyres lose grip before the front, rotating the car sharply toward the apex.",
    engineeringTip: "Smooth throttle application on exit and shift brake bias slightly forward.",
    source: "builtin",
  },
  {
    term: "lock-up",
    category: "vehicle_dynamics",
    aliases: ["lockup", "locked wheel", "flat spot"],
    definition: "One or more wheels stop rotating under heavy braking, risking flat spots and wide entries.",
    engineeringTip: "Bleed brake pressure slightly as downforce falls off in the braking zone.",
    source: "builtin",
  },
  {
    term: "wheelspin",
    category: "vehicle_dynamics",
    aliases: ["spin up", "tc slip", "rear spin"],
    definition: "Driven rear tyres spin faster than road speed on acceleration, overheating rubber.",
    engineeringTip: "Feed throttle progressively or raise traction control one step.",
    source: "builtin",
  },
  {
    term: "traction",
    category: "vehicle_dynamics",
    aliases: ["exit grip", "drive out"],
    definition: "Ability to transfer engine power to the track when accelerating out of corners.",
    engineeringTip: "Straighten the wheel earlier before reaching full throttle.",
    source: "builtin",
  },
  {
    term: "brake bias",
    category: "vehicle_dynamics",
    aliases: ["brake balance", "bbal", "bb"],
    definition: "Split of braking force between front and rear brakes (expressed as front %).",
    engineeringTip: "Move bias forward for stability; move rearward to help rotate into hairpins.",
    source: "builtin",
  },
  {
    term: "differential",
    category: "vehicle_dynamics",
    aliases: ["diff", "on throttle diff", "off throttle diff"],
    definition: "Drivetrain unit controlling speed difference between left and right rear wheels.",
    engineeringTip: "Softer diff improves traction out of slow hairpins; firmer boosts high-speed stability.",
    source: "builtin",
  },
  {
    term: "suspension",
    category: "vehicle_dynamics",
    aliases: ["ride height", "dampers", "springs"],
    definition: "Mechanical linkage controlling weight transfer, tyre contact, and kerb compliance.",
    engineeringTip: "Avoid riding high kerbs hard when suspension damage is elevated.",
    source: "builtin",
  },
  {
    term: "kerbs",
    category: "vehicle_dynamics",
    aliases: ["kerb", "curb", "curbs", "sausage kerb"],
    definition: "Painted ridged strips at corner apexes and exits marking track limits.",
    engineeringTip: "Use dry kerbs smoothly; avoid wet painted kerbs which have low grip.",
    source: "builtin",
  },
  // Race Engineering
  {
    term: "undercut",
    category: "race_engineering",
    aliases: ["under cut"],
    definition: "Pitting before a rival to exploit fresh-tyre pace and leapfrog them when they stop.",
    engineeringTip: "Most effective when within 1.0–2.8s behind and exiting into clean air.",
    source: "builtin",
  },
  {
    term: "overcut",
    category: "race_engineering",
    aliases: ["over cut"],
    definition: "Staying out longer than a rival who pits, banking fast laps on warm tyres before boxing.",
    engineeringTip: "Works well when new tyres take time to switch on or traffic blocks the rival.",
    source: "builtin",
  },
  {
    term: "box, box",
    category: "race_engineering",
    aliases: ["box", "box box", "pit this lap", "bocks"],
    definition: "Standard radio call instructing the driver to enter the pit lane this lap.",
    engineeringTip: "Respect the 60 km/h pit speed limiter before the white entry line.",
    source: "builtin",
  },
  {
    term: "delta time",
    category: "race_engineering",
    aliases: ["delta", "target delta", "lap delta"],
    definition: "Live time difference versus a reference lap, rival, or VSC target speed.",
    engineeringTip: "Stay positive under VSC to avoid speeding penalties.",
    source: "builtin",
  },
  {
    term: "out-lap",
    category: "race_engineering",
    aliases: ["outlap", "exit lap"],
    definition: "First lap after exiting the pit lane on newly fitted tyres.",
    engineeringTip: "Build temperature smoothly before leaning fully on the front axle.",
    source: "builtin",
  },
  {
    term: "in-lap",
    category: "race_engineering",
    aliases: ["inlap", "entry lap"],
    definition: "Final lap of a stint immediately before entering the pit lane.",
    engineeringTip: "Push on the in-lap to maximize undercut/overcut gains, then brake cleanly for pit entry.",
    source: "builtin",
  },
  {
    term: "formation lap",
    category: "race_engineering",
    aliases: ["warm-up lap", "parade lap"],
    definition: "Pre-race lap behind the Safety Car used to warm tyres and brakes before grid start.",
    engineeringTip: "Never overtake the Safety Car or ahead cars during formation.",
    source: "builtin",
  },
  {
    term: "safety car",
    category: "race_engineering",
    aliases: ["sc", "bernd", "queue"],
    definition: "Physical lead car neutralizing race pace after serious incidents or heavy hazards.",
    engineeringTip: "Hold queue position, warm tyres safely, and watch for cheap pit windows.",
    source: "builtin",
  },
  {
    term: "vsc",
    category: "race_engineering",
    aliases: ["virtual safety car"],
    definition: "Electronic neutralization limiting every car to a strict sector delta time without a lead car.",
    engineeringTip: "Watch your delta closely and react fast when VSC Ending flashes.",
    source: "builtin",
  },
  {
    term: "red flag",
    category: "race_engineering",
    aliases: ["session suspended", "red"],
    definition: "Immediate suspension of the session due to extreme hazard, debris, or severe weather.",
    engineeringTip: "Slow down safely and return directly to the pit lane.",
    source: "builtin",
  },
  {
    term: "yellow flag",
    category: "race_engineering",
    aliases: ["yellow", "double yellow", "single yellow"],
    definition: "Sector hazard warning requiring reduced speed and strictly forbidding overtaking.",
    engineeringTip: "Be prepared to stop under double yellows.",
    source: "builtin",
  },
  // Energy Systems
  {
    term: "ers",
    category: "energy_systems",
    aliases: ["energy recovery system", "battery", "boost"],
    definition: "Hybrid system recovering braking energy to deploy extra electrical power on straights.",
    engineeringTip: "Use Mode 1 to harvest in corners, Mode 3 for overtakes or qualifying.",
    source: "builtin",
  },
  {
    term: "mgu-k",
    category: "energy_systems",
    aliases: ["mguk", "kinetic generator"],
    definition: "Motor Generator Unit–Kinetic that harvests deceleration energy and drives the crankshaft.",
    engineeringTip: "Firm braking zones recharge your battery fastest.",
    source: "builtin",
  },
  {
    term: "energy deployment",
    category: "energy_systems",
    aliases: ["deploy", "battery dump", "ers deploy"],
    definition: "Spending stored battery energy for additional horsepower out of corners and on straights.",
    engineeringTip: "Pair deployment with DRS when attacking into the next braking zone.",
    source: "builtin",
  },
  {
    term: "energy harvesting",
    category: "energy_systems",
    aliases: ["harvest", "regen", "recharge"],
    definition: "Capturing kinetic energy under braking and lift-and-coast to refill the ERS battery.",
    engineeringTip: "Drop to Mode 1 when defending is not needed to prepare an attack lap.",
    source: "builtin",
  },
  {
    term: "state of charge",
    category: "energy_systems",
    aliases: ["soc", "battery pct", "battery level"],
    definition: "Percentage of usable electrical energy currently stored in the ERS battery.",
    engineeringTip: "Avoid dropping below 20% SoC on the final straight before the finish.",
    source: "builtin",
  },
];

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

export class RacingTerminologyKB {
  private entries: RacingTermEntry[] = [];

  constructor() {
    this.entries = [...BUILTIN_TERMS];
    this.loadLearned();
  }

  public get size(): number {
    return this.entries.length;
  }

  private loadLearned(): void {
    try {
      if (typeof localStorage === "undefined") return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as RacingTermEntry[];
      if (!Array.isArray(parsed)) return;
      for (const item of parsed) {
        if (item && typeof item.term === "string" && typeof item.definition === "string") {
          if (!this.entries.some((e) => e.term.toLowerCase() === item.term.toLowerCase())) {
            this.entries.push({ ...item, source: "learned" });
          }
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  public learnTerm(entry: Omit<RacingTermEntry, "source">): void {
    const key = entry.term.trim().toLowerCase();
    if (!key) return;
    if (this.entries.some((e) => e.term.toLowerCase() === key)) return;
    const learned: RacingTermEntry = { ...entry, term: entry.term.trim(), source: "learned" };
    this.entries.push(learned);
    try {
      if (typeof localStorage !== "undefined") {
        const onlyLearned = this.entries.filter((e) => e.source === "learned");
        localStorage.setItem(STORAGE_KEY, JSON.stringify(onlyLearned));
      }
    } catch {
      // Ignore quota errors
    }
  }

  public isDefinitionQuestion(query: string): boolean {
    const q = query.trim().toLowerCase();
    return (
      q.startsWith("what is ") ||
      q.startsWith("what's ") ||
      q.startsWith("what does ") ||
      q.startsWith("define ") ||
      q.startsWith("explain ") ||
      q.startsWith("meaning of ")
    );
  }

  public lookup(query: string): TermMatchResult {
    const q = query
      .toLowerCase()
      .replace(/[.,!?;:"()]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!q) {
      return { matched: false, entry: null, confidence: 0, matchedToken: null, unknownTerms: [] };
    }

    // 1. Exact phrase / alias match (word-boundary safe so "sc" never matches "vsc")
    for (const entry of this.entries) {
      const candidates = [entry.term, ...entry.aliases].map((s) => s.toLowerCase());
      for (const c of candidates) {
        if (q === c) {
          return {
            matched: true,
            entry,
            confidence: 0.99,
            matchedToken: c,
            unknownTerms: [],
          };
        }
        const escaped = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
        if (re.test(q)) {
          return {
            matched: true,
            entry,
            confidence: 0.96,
            matchedToken: c,
            unknownTerms: [],
          };
        }
      }
    }

    // 2. Fuzzy token match for typos / STT variations (e.g. "grayning" -> "graining")
    const tokens = q.split(" ").filter((t) => t.length >= 4);
    let bestEntry: RacingTermEntry | null = null;
    let bestToken: string | null = null;
    let bestDist = 3;

    for (const tok of tokens) {
      for (const entry of this.entries) {
        const candidates = [entry.term, ...entry.aliases]
          .map((s) => s.toLowerCase())
          .filter((s) => !s.includes(" "));
        for (const c of candidates) {
          const dist = levenshtein(tok, c);
          const maxAllowed = c.length >= 7 ? 2 : 1;
          if (dist <= maxAllowed && dist < bestDist) {
            bestDist = dist;
            bestEntry = entry;
            bestToken = tok;
          }
        }
      }
    }

    if (bestEntry && bestToken) {
      const confidence = bestDist === 1 ? 0.85 : 0.72;
      return {
        matched: true,
        entry: bestEntry,
        confidence,
        matchedToken: bestToken,
        unknownTerms: [],
      };
    }

    // 3. Detect possible unfamiliar uppercase abbreviations (e.g. "MGU-H", "POR", "ERSX")
    const abbrs = query
      .split(/\s+/)
      .map((w) => w.replace(/[^A-Za-z0-9-]/g, ""))
      .filter((w) => w.length >= 2 && w.length <= 6 && w === w.toUpperCase() && /[A-Z]/.test(w));

    return {
      matched: false,
      entry: null,
      confidence: 0,
      matchedToken: null,
      unknownTerms: abbrs,
    };
  }
}
