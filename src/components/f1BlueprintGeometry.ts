/**
 * Shared 1:1 Formula 1 blueprint track geometry, uniform SVG normalizer,
 * metadata registry (all 25 locked F1 tracks), and cached `_meta.json` loader.
 *
 * Used by both `src/components/F1BlueprintMap.tsx` (Track Detail Card + Circuit
 * Selection Cards) and `src/game/F1Game.ts` so in-game maps match the exported
 * 3000×4000 poster and 1920×1080 blueprint cards identically.
 */

export interface F1BlueprintTrackInfo {
  num: string;
  blenderId: string;
  presetId: string;
  name: string;
  country: string;
  km: string;
  turns: number;
  direction: "CLOCKWISE" | "COUNTER-CLOCKWISE" | "FIGURE-8 CLOCKWISE";
  shortDir: "CW" | "CCW" | "FIG-8 CW";
  flag: string;
}

export const F1_BLUEPRINT_TRACKS: F1BlueprintTrackInfo[] = [
  { num: "01", blenderId: "bahrain", presetId: "bahrain_sakhir", name: "SAKHIR", country: "BAHRAIN", km: "5.412 KM", turns: 15, direction: "CLOCKWISE", shortDir: "CW", flag: "bh" },
  { num: "02", blenderId: "jeddah", presetId: "jeddah_corniche", name: "JEDDAH CORNICHE", country: "SAUDI ARABIA", km: "6.174 KM", turns: 27, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "sa" },
  { num: "03", blenderId: "albert_park", presetId: "albert_park", name: "ALBERT PARK", country: "AUSTRALIA", km: "5.278 KM", turns: 14, direction: "CLOCKWISE", shortDir: "CW", flag: "au" },
  { num: "04", blenderId: "baku", presetId: "baku_city", name: "BAKU CITY CIRCUIT", country: "AZERBAIJAN", km: "6.003 KM", turns: 20, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "az" },
  { num: "05", blenderId: "imola", presetId: "imola_enzo", name: "IMOLA", country: "ITALY", km: "4.909 KM", turns: 19, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "it" },
  { num: "06", blenderId: "madring", presetId: "madring_madrid", name: "MADRING", country: "SPAIN", km: "5.414 KM", turns: 22, direction: "CLOCKWISE", shortDir: "CW", flag: "es" },
  { num: "07", blenderId: "miami", presetId: "miami_autodrome", name: "MIAMI", country: "USA", km: "5.412 KM", turns: 19, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "us" },
  { num: "08", blenderId: "monaco", presetId: "monte_azur", name: "MONACO", country: "MONTE CARLO", km: "3.337 KM", turns: 19, direction: "CLOCKWISE", shortDir: "CW", flag: "mc" },
  { num: "09", blenderId: "montreal", presetId: "montreal_gilles", name: "MONTREAL", country: "CANADA", km: "4.361 KM", turns: 14, direction: "CLOCKWISE", shortDir: "CW", flag: "ca" },
  { num: "10", blenderId: "hungaroring", presetId: "hungaroring", name: "HUNGARORING", country: "HUNGARY", km: "4.381 KM", turns: 14, direction: "CLOCKWISE", shortDir: "CW", flag: "hu" },
  { num: "11", blenderId: "red_bull_ring", presetId: "red_bull_ring", name: "RED BULL RING", country: "AUSTRIA", km: "4.318 KM", turns: 10, direction: "CLOCKWISE", shortDir: "CW", flag: "at" },
  { num: "12", blenderId: "silverstone", presetId: "silver_moor", name: "SILVERSTONE", country: "GREAT BRITAIN", km: "5.891 KM", turns: 18, direction: "CLOCKWISE", shortDir: "CW", flag: "gb" },
  { num: "13", blenderId: "spa_francorchamps", presetId: "spa_francorchamps", name: "SPA-FRANCORCHAMPS", country: "BELGIUM", km: "7.004 KM", turns: 19, direction: "CLOCKWISE", shortDir: "CW", flag: "be" },
  { num: "14", blenderId: "zandvoort", presetId: "zandvoort_dunes", name: "ZANDVOORT", country: "NETHERLANDS", km: "4.259 KM", turns: 14, direction: "CLOCKWISE", shortDir: "CW", flag: "nl" },
  { num: "15", blenderId: "monza", presetId: "monza_park", name: "MONZA", country: "ITALY", km: "5.793 KM", turns: 11, direction: "CLOCKWISE", shortDir: "CW", flag: "it" },
  { num: "16", blenderId: "marina_bay", presetId: "marina_bay", name: "MARINA BAY", country: "SINGAPORE", km: "4.940 KM", turns: 19, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "sg" },
  { num: "17", blenderId: "suzuka", presetId: "sakura_alps", name: "SUZUKA", country: "JAPAN", km: "5.807 KM", turns: 18, direction: "FIGURE-8 CLOCKWISE", shortDir: "FIG-8 CW", flag: "jp" },
  { num: "18", blenderId: "shanghai", presetId: "shanghai_intl", name: "SHANGHAI", country: "CHINA", km: "5.451 KM", turns: 16, direction: "CLOCKWISE", shortDir: "CW", flag: "cn" },
  { num: "19", blenderId: "cota", presetId: "cota_austin", name: "COTA", country: "USA", km: "5.513 KM", turns: 20, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "us" },
  { num: "20", blenderId: "mexico_city", presetId: "mexico_rodriguez", name: "MEXICO CITY", country: "MEXICO", km: "4.304 KM", turns: 17, direction: "CLOCKWISE", shortDir: "CW", flag: "mx" },
  { num: "21", blenderId: "interlagos", presetId: "inter_hills", name: "INTERLAGOS", country: "BRAZIL", km: "4.309 KM", turns: 15, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "br" },
  { num: "22", blenderId: "yas_marina", presetId: "yas_twilight", name: "YAS MARINA", country: "ABU DHABI, UAE", km: "5.281 KM", turns: 16, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "ae" },
  { num: "23", blenderId: "barcelona", presetId: "barcelona_catalunya", name: "BARCELONA", country: "SPAIN", km: "4.657 KM", turns: 14, direction: "CLOCKWISE", shortDir: "CW", flag: "es" },
  { num: "24", blenderId: "las_vegas", presetId: "las_vegas_strip", name: "LAS VEGAS", country: "USA", km: "6.201 KM", turns: 17, direction: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "us" },
  { num: "25", blenderId: "lusail", presetId: "lusail_qatar", name: "LUSAIL", country: "QATAR", km: "5.419 KM", turns: 16, direction: "CLOCKWISE", shortDir: "CW", flag: "qa" },
];

const BY_ID = new Map<string, F1BlueprintTrackInfo>();
for (const info of F1_BLUEPRINT_TRACKS) {
  BY_ID.set(info.blenderId, info);
  BY_ID.set(info.presetId, info);
}

export function getF1BlueprintInfo(presetOrBlenderId: string): F1BlueprintTrackInfo | null {
  return BY_ID.get(presetOrBlenderId) ?? null;
}

export interface RawTrackMetaJson {
  spline?: Array<{ p?: number; pos?: number[]; x?: number; z?: number } | number[]>;
  racingLine?: Array<{ p?: number; pos?: number[]; x?: number; z?: number } | number[]>;
  pitLane?: { boxes?: Array<{ pos?: number[] } | number[]> };
  drsZones?: Array<{ name?: string; startProgress?: number; endProgress?: number }>;
  corners?: Array<{ number?: number; name?: string; progress?: number }>;
  elevationDeltaM?: number;
}

export interface NormalizedTrackSvgData {
  mainPath: string;
  pitPath: string | null;
  drsPaths: string[];
  startFinish: { x1: number; y1: number; x2: number; y2: number };
  arrows: string[];
  turnBadges: Array<{ num: number; x: number; y: number }>;
  drsCount: number;
  cornerCount: number;
  elevationDeltaM: number | null;
}

function extractXZ(entry: unknown): [number, number] {
  if (Array.isArray(entry)) {
    return [Number(entry[0]), Number(entry.length >= 3 ? entry[2] : entry[1])];
  }
  if (entry && typeof entry === "object") {
    const obj = entry as { pos?: number[]; x?: number; z?: number; y?: number };
    if (Array.isArray(obj.pos)) {
      return [Number(obj.pos[0]), Number(obj.pos.length >= 3 ? obj.pos[2] : obj.pos[1])];
    }
    return [Number(obj.x ?? 0), Number(obj.z ?? obj.y ?? 0)];
  }
  return [0, 0];
}

export function normalizeTrackSvgData(
  meta: RawTrackMetaJson,
  vw: number,
  vh: number,
  pad: number,
  includeBadges = true,
): NormalizedTrackSvgData | null {
  const rawArr =
    Array.isArray(meta.spline) && meta.spline.length >= 20
      ? meta.spline
      : Array.isArray(meta.racingLine) && meta.racingLine.length >= 20
        ? meta.racingLine
        : [];
  if (rawArr.length < 20) return null;

  const pts = rawArr.map(extractXZ);
  const progress = rawArr.map((entry, idx) => {
    const p = entry && typeof entry === "object" && !Array.isArray(entry) ? entry.p : undefined;
    return typeof p === "number" ? p : idx / Math.max(1, rawArr.length - 1);
  });

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const bw = Math.max(maxX - minX, 1);
  const bh = Math.max(maxZ - minZ, 1);
  // Single uniform scale factor — strictly preserves 1:1 real-world aspect ratio
  const scale = Math.min((vw - pad * 2) / bw, (vh - pad * 2) / bh);
  const offX = (vw - bw * scale) * 0.5;
  const offZ = (vh - bh * scale) * 0.5;
  const toSvg = ([x, z]: [number, number]): [number, number] => [
    offX + (x - minX) * scale,
    offZ + (z - minZ) * scale,
  ];

  const mapped = pts.map(toSvg);
  const n = mapped.length;
  const mainPath =
    mapped.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ") + " Z";

  const pitBoxes = Array.isArray(meta.pitLane?.boxes)
    ? meta.pitLane!.boxes
        .map((b) => extractXZ(b && typeof b === "object" && !Array.isArray(b) ? b.pos ?? b : b))
        .filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z))
    : [];
  const pitPath =
    pitBoxes.length >= 2
      ? pitBoxes
          .map(toSvg)
          .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
          .join(" ")
      : null;

  const drsZones = Array.isArray(meta.drsZones)
    ? meta.drsZones.filter(
        (z) => z && typeof z.startProgress === "number" && typeof z.endProgress === "number",
      )
    : [];
  const drsPaths: string[] = [];
  for (const z of drsZones) {
    const sp = ((z.startProgress! % 1) + 1) % 1;
    const ep = ((z.endProgress! % 1) + 1) % 1;
    const segs: Array<Array<{ i: number; pt: [number, number] }>> = [];
    let cur: Array<{ i: number; pt: [number, number] }> = [];
    for (let i = 0; i < n; i++) {
      const p = progress[i];
      const inside = sp <= ep ? p >= sp && p <= ep : p >= sp || p <= ep;
      if (inside) {
        if (cur.length > 0 && Math.abs(i - cur[cur.length - 1].i) > 2) {
          if (cur.length >= 2) segs.push(cur);
          cur = [];
        }
        cur.push({ i, pt: mapped[i] });
      }
    }
    if (cur.length >= 2) segs.push(cur);
    for (const seg of segs) {
      drsPaths.push(
        seg.map((item, idx) => `${idx === 0 ? "M" : "L"}${item.pt[0].toFixed(1)},${item.pt[1].toFixed(1)}`).join(" "),
      );
    }
  }

  // Start / Finish marker at s = 0
  const p0 = mapped[0];
  const pn = mapped[Math.min(4, n - 1)];
  const pp = mapped[(n - Math.min(4, n - 1)) % n];
  let tx = pn[0] - pp[0], ty = pn[1] - pp[1];
  const tl = Math.hypot(tx, ty) || 1;
  tx /= tl;
  ty /= tl;
  const nx = -ty, ny = tx;
  const sfHalf = includeBadges ? 9 : 6.5;
  const startFinish = {
    x1: p0[0] - nx * sfHalf,
    y1: p0[1] - ny * sfHalf,
    x2: p0[0] + nx * sfHalf,
    y2: p0[1] + ny * sfHalf,
  };

  // Directional chevrons
  const arrowFracs = includeBadges ? [0.045, 0.52] : [0.045];
  const arrowScale = includeBadges ? 6.5 : 5.0;
  const arrows = arrowFracs.map((frac) => {
    const ai = Math.max(1, Math.floor(n * frac));
    const pa = mapped[ai];
    const p1 = mapped[(ai - 2 + n) % n];
    const p2 = mapped[(ai + 2) % n];
    let ax = p2[0] - p1[0], ay = p2[1] - p1[1];
    const al = Math.hypot(ax, ay) || 1;
    ax /= al;
    ay /= al;
    const anx = -ay, any = ax;
    return [
      `${(pa[0] + ax * arrowScale).toFixed(1)},${(pa[1] + ay * arrowScale).toFixed(1)}`,
      `${(pa[0] - ax * arrowScale * 0.65 + anx * arrowScale * 0.72).toFixed(1)},${(pa[1] - ay * arrowScale * 0.65 + any * arrowScale * 0.72).toFixed(1)}`,
      `${(pa[0] - ax * arrowScale * 0.65 - anx * arrowScale * 0.72).toFixed(1)},${(pa[1] - ay * arrowScale * 0.65 - any * arrowScale * 0.72).toFixed(1)}`,
    ].join(" ");
  });

  // Non-overlapping corner number badges (when meta.corners[] exists)
  const corners = Array.isArray(meta.corners)
    ? meta.corners.filter((c) => c && typeof c.progress === "number" && typeof c.number === "number")
    : [];
  const turnBadges: Array<{ num: number; x: number; y: number }> = [];
  if (includeBadges && corners.length > 0) {
    for (const c of corners) {
      const cp = ((c.progress! % 1) + 1) % 1;
      let bestIdx = 0, bestDiff = 9;
      for (let i = 0; i < n; i++) {
        const diff = Math.abs(progress[i] - cp);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      const p = mapped[bestIdx];
      const pa = mapped[(bestIdx - 2 + n) % n];
      const pb = mapped[(bestIdx + 2) % n];
      let cx = pb[0] - pa[0], cy = pb[1] - pa[1];
      const cl = Math.hypot(cx, cy) || 1;
      cx /= cl;
      cy /= cl;
      turnBadges.push({
        num: c.number!,
        x: Math.max(14, Math.min(vw - 14, p[0] - cy * 15)),
        y: Math.max(14, Math.min(vh - 14, p[1] + cx * 15)),
      });
    }
    for (let iter = 0; iter < 12; iter++) {
      for (let i = 0; i < turnBadges.length; i++) {
        for (let j = i + 1; j < turnBadges.length; j++) {
          const dx = turnBadges[j].x - turnBadges[i].x;
          const dy = turnBadges[j].y - turnBadges[i].y;
          const d = Math.hypot(dx, dy) || 0.1;
          if (d < 18) {
            const push = (18 - d) * 0.5;
            const ux = dx / d, uy = dy / d;
            turnBadges[i].x = Math.max(14, Math.min(vw - 14, turnBadges[i].x - ux * push));
            turnBadges[i].y = Math.max(14, Math.min(vh - 14, turnBadges[i].y - uy * push));
            turnBadges[j].x = Math.max(14, Math.min(vw - 14, turnBadges[j].x + ux * push));
            turnBadges[j].y = Math.max(14, Math.min(vh - 14, turnBadges[j].y + uy * push));
          }
        }
      }
    }
  }

  return {
    mainPath,
    pitPath,
    drsPaths,
    startFinish,
    arrows,
    turnBadges,
    drsCount: drsZones.length,
    cornerCount: corners.length,
    elevationDeltaM: typeof meta.elevationDeltaM === "number" ? meta.elevationDeltaM : null,
  };
}

const META_CACHE = new Map<string, Promise<RawTrackMetaJson | null>>();

export function loadF1BlueprintMeta(presetOrBlenderId: string): Promise<RawTrackMetaJson | null> {
  const info = getF1BlueprintInfo(presetOrBlenderId);
  if (!info) return Promise.resolve(null);
  const key = info.blenderId;
  const cached = META_CACHE.get(key);
  if (cached) return cached;
  const p = fetch(`/models/tracks/f1/${key}/${key}_meta.json`)
    .then((res) => (res.ok ? (res.json() as Promise<RawTrackMetaJson>) : null))
    .catch(() => null);
  META_CACHE.set(key, p);
  return p;
}
