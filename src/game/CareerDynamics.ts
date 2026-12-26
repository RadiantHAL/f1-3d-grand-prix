import { CAR_CATALOG, type CarModelId } from "./CarCatalog";
import type { TeamUpgrades } from "./Car";

export type GridRankCategory = "overall" | "aero" | "power" | "chassis";

export interface TeamPerfRatings {
  aero: number;
  power: number;
  chassis: number;
  cooling: number;
  prevOverall: number;
  prevRank: number;
}

export interface GridRankEntry {
  rank: number;
  prevRank: number;
  delta: number; // positive = moved up (▲), negative = dropped (▼), 0 = —
  teamId: CarModelId;
  teamName: string;
  color: string;
  score: number;
  aero: number;
  power: number;
  chassis: number;
  cooling: number;
  isPlayer: boolean;
}

export interface TeammateH2H {
  qualiAhead: number;
  qualiBehind: number;
  raceAhead: number;
  raceBehind: number;
  lastMoraleReason: string;
}

export interface ActiveRivalry {
  rivalTeamId: CarModelId;
  rivalDriver: string;
  rivalTeamName: string;
  rivalColor: string;
  playerPts: number;
  rivalPts: number;
  roundsLeft: number;
  totalRounds: number;
  lastSummary: string | null;
}

export interface DilemmaTag {
  text: string;
  tone: "pos" | "neg" | "neutral";
}

export interface PaddockDilemmaOption {
  label: string;
  tags: DilemmaTag[];
}

export type DilemmaCategory = "upgrade" | "wind_tunnel" | "sponsor" | "media";

export interface PaddockDilemma {
  id: string;
  category: DilemmaCategory;
  title: string;
  prompt: string;
  optionA: PaddockDilemmaOption;
  optionB: PaddockDilemmaOption;
}

export interface SponsorChallenge {
  target: string;
  kind: "podium" | "double_points";
  bonus: number;
  round: number;
}

export interface CareerDynamicsState {
  teamPerf: Record<CarModelId, TeamPerfRatings>;
  teammateH2H: TeammateH2H;
  rivalry: ActiveRivalry | null;
  rivalryHistory: string[];
  activeDilemma: PaddockDilemma | null;
  lastDilemmaRound: number;
  dilemmaCounter: number;
  boardConfidence: number; // 0..100
  playerGripBonus: number;
  teammatePaceBonus: number;
  rdEfficiencyMult: number;
  rdEfficiencyRoundsLeft: number;
  activeSponsorChallenge: SponsorChallenge | null;
  regulationNote: string;
  lastQualiScoredRound: number;
  lastDilemmaNote?: string | null;
}

export interface DriverRatingSet {
  pace: number;
  consist: number;
  tyreMgmt: number;
  wetSkill: number;
}

const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

const hexStr = (n: number): string => `#${n.toString(16).padStart(6, "0")}`;

/** Simple deterministic hash so AI R&D and dilemmas stay reproducible per round/seed. */
function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function readableTeamColor(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum >= 0.16) return hex;
  // Lift very dark navy/black liveries (e.g. Apex RB #0c173d) so bars & text pop on #0B0E14.
  const mix = 0.42;
  const nr = Math.round(r + (180 - r) * mix);
  const ng = Math.round(g + (205 - g) * mix);
  const nb = Math.round(b + (255 - b) * mix);
  return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb.toString(16).padStart(2, "0")}`;
}

export function overallTeamScore(r: {
  aero: number;
  power: number;
  chassis: number;
  cooling: number;
}): number {
  return Math.round(0.32 * r.aero + 0.3 * r.power + 0.24 * r.chassis + 0.14 * r.cooling);
}

export function playerRatingsFromUpgrades(
  base: TeamPerfRatings,
  u: TeamUpgrades,
  effMult: number
): { aero: number; power: number; chassis: number; cooling: number } {
  const m = clamp(effMult, 0.7, 1.15);
  return {
    aero: Math.round(
      clamp(
        base.aero + ((u.frontWing ?? 0) * 3.8 + (u.rearWing ?? 0) * 3.6 + (u.floor ?? 0) * 4.6) * m,
        40,
        99
      )
    ),
    power: Math.round(
      clamp(base.power + ((u.ice ?? 0) * 4.8 + (u.ersBattery ?? 0) * 4.0) * m, 40, 99)
    ),
    chassis: Math.round(
      clamp(base.chassis + ((u.chassis ?? 0) * 5.2 + (u.floor ?? 0) * 2.1) * m, 40, 99)
    ),
    cooling: Math.round(clamp(base.cooling + (u.cooling ?? 0) * 5.6 * m, 40, 99)),
  };
}

export function initialTeamPerf(): Record<CarModelId, TeamPerfRatings> {
  const out = {} as Record<CarModelId, TeamPerfRatings>;
  const scored = CAR_CATALOG.map((spec) => {
    const base = 52 + (spec.aiPace - 0.85) * 195;
    const aero = Math.round(clamp(base + (spec.gripMult - 0.98) * 180, 48, 86));
    const power = Math.round(clamp(base + (spec.topSpeedMult - 0.99) * 180, 48, 86));
    const chassis = Math.round(clamp(base + (spec.accelMult - 0.99) * 170, 48, 86));
    const cooling = Math.round(clamp(base - 1 + (spec.gripMult - 0.98) * 90, 48, 84));
    const overall = overallTeamScore({ aero, power, chassis, cooling });
    return { id: spec.id, aero, power, chassis, cooling, overall };
  });
  scored.sort((a, b) => b.overall - a.overall || a.id.localeCompare(b.id));
  scored.forEach((s, idx) => {
    out[s.id] = {
      aero: s.aero,
      power: s.power,
      chassis: s.chassis,
      cooling: s.cooling,
      prevOverall: s.overall,
      prevRank: idx + 1,
    };
  });
  return out;
}

export function newCareerDynamics(): CareerDynamicsState {
  const state: CareerDynamicsState = {
    teamPerf: initialTeamPerf(),
    teammateH2H: {
      qualiAhead: 0,
      qualiBehind: 0,
      raceAhead: 0,
      raceBehind: 0,
      lastMoraleReason: "Season opener — clean slate",
    },
    rivalry: null,
    rivalryHistory: [],
    activeDilemma: null,
    lastDilemmaRound: -10,
    dilemmaCounter: 0,
    boardConfidence: 72,
    playerGripBonus: 0,
    teammatePaceBonus: 0,
    rdEfficiencyMult: 1.0,
    rdEfficiencyRoundsLeft: 0,
    activeSponsorChallenge: null,
    regulationNote:
      "2026 Active Aero & 50/50 Hybrid PU regulations active. Lower-ranked teams receive extra wind-tunnel catch-up allocation.",
    lastQualiScoredRound: -1,
  };
  maybeTriggerDilemma(state, 0);
  return state;
}

export function normalizeCareerDynamics(raw?: Partial<CareerDynamicsState> | null): CareerDynamicsState {
  const base = newCareerDynamics();
  if (!raw || typeof raw !== "object") return base;
  const teamPerf = { ...base.teamPerf };
  if (raw.teamPerf) {
    for (const spec of CAR_CATALOG) {
      const r = raw.teamPerf[spec.id];
      if (r && Number.isFinite(r.aero) && Number.isFinite(r.power)) {
        teamPerf[spec.id] = {
          aero: clamp(Math.round(r.aero), 40, 99),
          power: clamp(Math.round(r.power), 40, 99),
          chassis: clamp(Math.round(r.chassis), 40, 99),
          cooling: clamp(Math.round(r.cooling), 40, 99),
          prevOverall: Number.isFinite(r.prevOverall) ? Math.round(r.prevOverall) : overallTeamScore(r),
          prevRank: clamp(Math.round(r.prevRank || 1), 1, CAR_CATALOG.length),
        };
      }
    }
  }
  return {
    ...base,
    ...raw,
    teamPerf,
    teammateH2H: { ...base.teammateH2H, ...(raw.teammateH2H ?? {}) },
    rivalryHistory: Array.isArray(raw.rivalryHistory) ? [...raw.rivalryHistory] : [],
    boardConfidence: clamp(Math.round(raw.boardConfidence ?? base.boardConfidence), 0, 100),
    rdEfficiencyMult: Number.isFinite(raw.rdEfficiencyMult) ? clamp(raw.rdEfficiencyMult!, 0.7, 1.15) : 1.0,
    rdEfficiencyRoundsLeft: Math.max(0, Math.round(raw.rdEfficiencyRoundsLeft ?? 0)),
    lastQualiScoredRound: Number.isFinite(raw.lastQualiScoredRound) ? raw.lastQualiScoredRound! : -1,
  };
}

export function computeGridRanking(
  state: CareerDynamicsState,
  playerTeamId: CarModelId,
  playerUpgrades: TeamUpgrades,
  category: GridRankCategory = "overall"
): GridRankEntry[] {
  const entries = CAR_CATALOG.map((spec) => {
    const raw = state.teamPerf[spec.id] ?? initialTeamPerf()[spec.id];
    const isPlayer = spec.id === playerTeamId;
    const eff = isPlayer ? playerRatingsFromUpgrades(raw, playerUpgrades, state.rdEfficiencyMult) : raw;
    const overall = overallTeamScore(eff);
    const score =
      category === "aero"
        ? eff.aero
        : category === "power"
          ? eff.power
          : category === "chassis"
            ? eff.chassis
            : overall;
    return {
      rank: 1,
      prevRank: raw.prevRank,
      delta: 0,
      teamId: spec.id,
      teamName: spec.teamName,
      color: hexStr(spec.primaryHex),
      score,
      aero: eff.aero,
      power: eff.power,
      chassis: eff.chassis,
      cooling: eff.cooling,
      isPlayer,
    };
  });

  // Deterministic tie-breakers: score desc -> aero desc -> power desc -> teamId asc
  entries.sort(
    (a, b) =>
      b.score - a.score ||
      b.aero - a.aero ||
      b.power - a.power ||
      a.teamId.localeCompare(b.teamId)
  );
  entries.forEach((e, idx) => {
    e.rank = idx + 1;
    e.delta = e.prevRank - e.rank;
  });
  return entries;
}

/**
 * Off-track AI team R&D progression between rounds.
 * Mirrors F1 ATR (aero-testing restrictions): top 3 teams gain slightly slower,
 * bottom teams get slightly more catch-up room.
 */
export function advanceAiTeamsRd(
  state: CareerDynamicsState,
  playerTeamId: CarModelId,
  playerUpgrades: TeamUpgrades,
  constructorPoints: Map<CarModelId, number>,
  round: number,
  regulationReset = false
): void {
  const currentRank = computeGridRanking(state, playerTeamId, playerUpgrades, "overall");
  const rankMap = new Map<CarModelId, number>();
  currentRank.forEach((e) => {
    rankMap.set(e.teamId, e.rank);
    const ref = state.teamPerf[e.teamId];
    if (ref) {
      ref.prevRank = e.rank;
      ref.prevOverall = e.score;
    }
  });

  // Constructors' order controls aero-testing allocation
  const wccOrder = [...CAR_CATALOG].sort(
    (a, b) => (constructorPoints.get(b.id) ?? 0) - (constructorPoints.get(a.id) ?? 0) || a.id.localeCompare(b.id)
  );
  const wccPos = new Map<CarModelId, number>();
  wccOrder.forEach((s, idx) => wccPos.set(s.id, idx + 1));

  CAR_CATALOG.forEach((spec, idx) => {
    if (spec.id === playerTeamId) return;
    const r = state.teamPerf[spec.id];
    if (!r) return;
    const pos = wccPos.get(spec.id) ?? idx + 1;
    const atrMult = pos <= 3 ? 0.82 : pos >= 9 ? 1.24 : 1.0;

    if (regulationReset) {
      const adapt = seededUnit(round * 31 + idx * 17 + 5);
      const drop = 10 - Math.round(adapt * 9);
      r.aero = clamp(r.aero - drop + Math.round(seededUnit(idx + round * 3) * 4), 44, 96);
      r.power = clamp(r.power - drop + Math.round(seededUnit(idx + round * 5) * 4), 44, 96);
      r.chassis = clamp(r.chassis - drop + Math.round(seededUnit(idx + round * 7) * 4), 44, 96);
      r.cooling = clamp(r.cooling - Math.round(drop * 0.6), 44, 96);
    } else {
      const gain = (offset: number) => {
        const u = seededUnit((round + 1) * 43 + idx * 13 + offset * 7);
        return u > 0.3 ? Math.round((0.8 + u * 2.1) * atrMult) : 0;
      };
      r.aero = clamp(r.aero + gain(1), 40, 98);
      r.power = clamp(r.power + gain(2), 40, 98);
      r.chassis = clamp(r.chassis + gain(3), 40, 98);
      r.cooling = clamp(r.cooling + gain(4), 40, 98);
    }
  });

  if (regulationReset) {
    state.regulationNote =
      "Major regulation reset applied! Aero & chassis concepts reshuffled across all 11 teams for the new season.";
    state.playerGripBonus = 0;
    state.teammatePaceBonus = 0;
    state.rdEfficiencyMult = 1.0;
    state.rdEfficiencyRoundsLeft = 0;
  } else if (state.rdEfficiencyRoundsLeft > 0) {
    state.rdEfficiencyRoundsLeft -= 1;
    if (state.rdEfficiencyRoundsLeft <= 0) state.rdEfficiencyMult = 1.0;
  }
}

export function ensureActiveRival(
  state: CareerDynamicsState,
  playerTeamId: CarModelId,
  orderedTeams: CarModelId[]
): ActiveRivalry {
  if (state.rivalry && state.rivalry.roundsLeft > 0) return state.rivalry;
  const pIdx = Math.max(0, orderedTeams.indexOf(playerTeamId));
  const candidates = [orderedTeams[pIdx - 1], orderedTeams[pIdx + 1], orderedTeams[pIdx - 2], orderedTeams[pIdx + 2]]
    .filter((id): id is CarModelId => Boolean(id) && id !== playerTeamId);
  const pickId = candidates[0] ?? CAR_CATALOG.find((c) => c.id !== playerTeamId)!.id;
  const spec = CAR_CATALOG.find((c) => c.id === pickId)!;
  const rivalry: ActiveRivalry = {
    rivalTeamId: spec.id,
    rivalDriver: spec.driverName,
    rivalTeamName: spec.teamName,
    rivalColor: hexStr(spec.primaryHex),
    playerPts: 0,
    rivalPts: 0,
    roundsLeft: 3,
    totalRounds: 3,
    lastSummary: null,
  };
  state.rivalry = rivalry;
  return rivalry;
}

export function scoreQualiH2H(
  state: CareerDynamicsState,
  round: number,
  playerPos: number,
  matePos: number,
  rivalPos: number
): void {
  if (state.lastQualiScoredRound === round) return;
  state.lastQualiScoredRound = round;
  if (playerPos > 0 && matePos > 0) {
    if (playerPos < matePos) {
      state.teammateH2H.qualiAhead += 1;
      state.teammateH2H.lastMoraleReason = `Out-qualified by you in R${round + 1} (P${playerPos} vs P${matePos})`;
    } else if (matePos < playerPos) {
      state.teammateH2H.qualiBehind += 1;
      state.teammateH2H.lastMoraleReason = `Beat you in R${round + 1} Qualifying (P${matePos} vs P${playerPos})`;
    }
  }
  if (state.rivalry && playerPos > 0 && rivalPos > 0) {
    if (playerPos < rivalPos) state.rivalry.playerPts += 1;
    else if (rivalPos < playerPos) state.rivalry.rivalPts += 1;
  }
}

export function scoreRaceRivalryAndH2H(
  state: CareerDynamicsState,
  input: {
    round: number;
    playerPos: number;
    matePos: number;
    rivalPos: number;
    playerFastestLap: boolean;
    rivalFastestLap: boolean;
  }
): {
  repDelta: number;
  xpDelta: number;
  boardDelta: number;
  moraleDelta: number;
  arcSummary: string | null;
} {
  let repDelta = 0;
  let xpDelta = 0;
  let boardDelta = input.playerPos <= 3 ? 6 : input.playerPos <= 10 ? 2 : -3;
  let moraleDelta = 0;

  if (input.playerPos > 0 && input.matePos > 0) {
    if (input.playerPos < input.matePos) {
      state.teammateH2H.raceAhead += 1;
      moraleDelta -= 3;
      state.teammateH2H.lastMoraleReason = `Finished behind you in R${input.round + 1} (P${input.matePos})`;
    } else if (input.matePos < input.playerPos) {
      state.teammateH2H.raceBehind += 1;
      moraleDelta += 5;
      state.teammateH2H.lastMoraleReason = `Beat you in R${input.round + 1} (P${input.matePos} vs P${input.playerPos})`;
    }
  }

  let arcSummary: string | null = null;
  if (state.rivalry) {
    const rv = state.rivalry;
    if (input.playerPos > 0 && input.rivalPos > 0) {
      if (input.playerPos < input.rivalPos) rv.playerPts += 2;
      else if (input.rivalPos < input.playerPos) rv.rivalPts += 2;
    }
    if (input.playerFastestLap) rv.playerPts += 1;
    if (input.rivalFastestLap) rv.rivalPts += 1;
    rv.roundsLeft = Math.max(0, rv.roundsLeft - 1);
    rv.lastSummary = `R${input.round + 1}: You P${input.playerPos} vs ${rv.rivalDriver} P${input.rivalPos}`;

    if (rv.roundsLeft === 0) {
      if (rv.playerPts > rv.rivalPts) {
        repDelta += 18;
        xpDelta += 120;
        boardDelta += 8;
        arcSummary = `WON rivalry vs ${rv.rivalDriver} (${rv.playerPts}–${rv.rivalPts}) · +18 REP, +120 XP, +8 Board`;
      } else if (rv.playerPts < rv.rivalPts) {
        repDelta -= 10;
        boardDelta -= 5;
        moraleDelta -= 5;
        arcSummary = `LOST rivalry vs ${rv.rivalDriver} (${rv.playerPts}–${rv.rivalPts}) · -10 REP, -5 Board`;
      } else {
        xpDelta += 40;
        arcSummary = `TIED rivalry vs ${rv.rivalDriver} (${rv.playerPts}–${rv.rivalPts}) · +40 XP`;
      }
      state.rivalryHistory.unshift(arcSummary);
      if (state.rivalryHistory.length > 5) state.rivalryHistory.pop();
      state.rivalry = null;
    }
  }

  state.boardConfidence = clamp(state.boardConfidence + boardDelta, 0, 100);
  return { repDelta, xpDelta, boardDelta, moraleDelta, arcSummary };
}

const DILEMMA_TEMPLATES: Array<Omit<PaddockDilemma, "id">> = [
  {
    category: "upgrade",
    title: "Upgrade Priority",
    prompt: "One new aero package cleared inspection before the weekend. Who runs it first?",
    optionA: {
      label: "Fit to Your Car",
      tags: [
        { text: "+2.5% Grip", tone: "pos" },
        { text: "-12 Morale", tone: "neg" },
      ],
    },
    optionB: {
      label: "Give to Teammate",
      tags: [
        { text: "+15 Morale", tone: "pos" },
        { text: "+Teammate Pace", tone: "pos" },
      ],
    },
  },
  {
    category: "wind_tunnel",
    title: "Wind Tunnel Correlation",
    prompt: "Trackside aero data disagrees slightly with CFD. Recalibrate before Friday?",
    optionA: {
      label: "Recalibrate (-$1.2M)",
      tags: [
        { text: "-$1.2M", tone: "neg" },
        { text: "100% R&D Eff.", tone: "pos" },
      ],
    },
    optionB: {
      label: "Save Cash",
      tags: [
        { text: "Keep $1.2M", tone: "pos" },
        { text: "-15% Eff. (2 Rds)", tone: "neg" },
      ],
    },
  },
  {
    category: "sponsor",
    title: "Sponsor Challenge",
    prompt: "Your title sponsor offers a weekend bonus for an aggressive result target.",
    optionA: {
      label: "Accept Double Points",
      tags: [
        { text: "+$2.0M if Met", tone: "pos" },
        { text: "-5 Board if Miss", tone: "neg" },
      ],
    },
    optionB: {
      label: "Play It Safe",
      tags: [
        { text: "+$0.4M Guaranteed", tone: "pos" },
        { text: "No Risk", tone: "neutral" },
      ],
    },
  },
  {
    category: "media",
    title: "Driver & Media Pressure",
    prompt: "Paddock press questions your teammate's recent form ahead of media day.",
    optionA: {
      label: "Back Teammate Publicly",
      tags: [
        { text: "+10 Morale", tone: "pos" },
        { text: "-5 Board", tone: "neg" },
      ],
    },
    optionB: {
      label: "Demand Better Results",
      tags: [
        { text: "+8 Board", tone: "pos" },
        { text: "-10 Morale", tone: "neg" },
      ],
    },
  },
];

export function maybeTriggerDilemma(state: CareerDynamicsState, round: number): void {
  if (state.activeDilemma) return;
  if (round > 0 && round - state.lastDilemmaRound < 2) return;
  const tpl = DILEMMA_TEMPLATES[state.dilemmaCounter % DILEMMA_TEMPLATES.length];
  state.dilemmaCounter += 1;
  state.lastDilemmaRound = round;
  state.activeDilemma = {
    id: `dil-${round}-${state.dilemmaCounter}`,
    ...tpl,
  };
}

export function resolvePaddockDilemma(
  state: CareerDynamicsState,
  choice: "a" | "b",
  round: number
): { budgetDelta: number; moraleDelta: number; boardDelta: number; note: string } {
  const d = state.activeDilemma;
  if (!d) return { budgetDelta: 0, moraleDelta: 0, boardDelta: 0, note: "" };
  let budgetDelta = 0;
  let moraleDelta = 0;
  let boardDelta = 0;
  let note = "";

  if (d.category === "upgrade") {
    if (choice === "a") {
      state.playerGripBonus = clamp(state.playerGripBonus + 0.025, 0, 0.06);
      moraleDelta = -12;
      state.teammateH2H.lastMoraleReason = "Passed over for new upgrade package";
      note = "New aero package fitted to your car (+2.5% grip, -12 morale).";
    } else {
      state.teammatePaceBonus = clamp(state.teammatePaceBonus + 0.025, 0, 0.06);
      moraleDelta = 15;
      state.teammateH2H.lastMoraleReason = "Given priority on new upgrade package";
      note = "Teammate received the new upgrade (+15 morale, +pace).";
    }
  } else if (d.category === "wind_tunnel") {
    if (choice === "a") {
      budgetDelta = -1.2;
      state.rdEfficiencyMult = 1.0;
      state.rdEfficiencyRoundsLeft = 0;
      note = "Wind tunnel recalibrated (-$1.2M, full R&D efficiency restored).";
    } else {
      state.rdEfficiencyMult = 0.85;
      state.rdEfficiencyRoundsLeft = 2;
      note = "Saved $1.2M — R&D efficiency at 85% for the next 2 rounds.";
    }
  } else if (d.category === "sponsor") {
    if (choice === "a") {
      state.activeSponsorChallenge = {
        target: "Both cars finish in Top 10",
        kind: "double_points",
        bonus: 2.0,
        round,
      };
      note = "Sponsor target accepted: Double Points for +$2.0M.";
    } else {
      budgetDelta = 0.4;
      note = "Played it safe: +$0.4M guaranteed payout banked.";
    }
  } else {
    if (choice === "a") {
      moraleDelta = 10;
      boardDelta = -5;
      state.teammateH2H.lastMoraleReason = "Backed publicly in paddock media";
      note = "Backed teammate publicly (+10 morale, -5 board confidence).";
    } else {
      moraleDelta = -10;
      boardDelta = 8;
      state.teammateH2H.lastMoraleReason = "Publicly pressured for better results";
      note = "Demanded better results (+8 board confidence, -10 morale).";
    }
  }

  state.boardConfidence = clamp(state.boardConfidence + boardDelta, 0, 100);
  state.lastDilemmaNote = note;
  state.activeDilemma = null;
  return { budgetDelta, moraleDelta, boardDelta, note };
}

export function driverRatingsFor(
  basePace: number,
  seedOffset: number,
  bonus = 0
): DriverRatingSet {
  const pace = Math.round(clamp(basePace * 96 + bonus * 140, 62, 99));
  return {
    pace,
    consist: Math.round(clamp(pace - 4 + (seedOffset % 7), 60, 98)),
    tyreMgmt: Math.round(clamp(pace - 5 + ((seedOffset * 3) % 9), 60, 98)),
    wetSkill: Math.round(clamp(pace - 6 + ((seedOffset * 5) % 11), 58, 98)),
  };
}
