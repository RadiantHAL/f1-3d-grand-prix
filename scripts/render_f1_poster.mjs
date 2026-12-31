#!/usr/bin/env bun
/**
 * Programmatic HTML/SVG F1 Technical Blueprint Poster Generator.
 *
 * Reads authentic 1:1 track centerlines, Start/Finish (s=0), pit-lane boxes,
 * and verified DRS zones directly from `public/models/tracks/f1/<id>/<id>_meta.json`.
 * Normalizes every silhouette with a single uniform scale factor so aspect ratio
 * is mathematically 1:1 with zero distortion.
 *
 * Outputs:
 *   - exports/f1_poster_2025_2026.html (1500x2000 CSS px, 3:4)
 *   - exports/f1_circuits_regulations_2025_2026_final.png (3000x4000 px @ 2x)
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dir, "..");
const TRACKS_DIR = path.join(ROOT, "public", "models", "tracks", "f1");
const EXPORTS_DIR = path.join(ROOT, "exports");
const HTML_OUT = path.join(EXPORTS_DIR, "f1_poster_2025_2026.html");
const PNG_OUT = path.join(EXPORTS_DIR, "f1_circuits_regulations_2025_2026_final.png");

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN || "",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

const TRACKS = [
  // Row 1
  { num: "01", id: "bahrain", name: "SAKHIR", sub: "BAHRAIN", km: "5.412 KM", turns: "15 TURNS", dir: "CLOCKWISE", flag: "bh" },
  { num: "02", id: "jeddah", name: "JEDDAH CORNICHE", sub: "SAUDI ARABIA", km: "6.174 KM", turns: "27 TURNS", dir: "COUNTER-CLOCKWISE", flag: "sa" },
  { num: "03", id: "albert_park", name: "ALBERT PARK", sub: "AUSTRALIA", km: "5.278 KM", turns: "14 TURNS", dir: "CLOCKWISE", flag: "au" },
  { num: "04", id: "baku", name: "BAKU CITY CIRCUIT", sub: "AZERBAIJAN", km: "6.003 KM", turns: "20 TURNS", dir: "COUNTER-CLOCKWISE", flag: "az" },
  // Row 2
  { num: "05", id: "imola", name: "IMOLA", sub: "ITALY", km: "4.909 KM", turns: "19 TURNS", dir: "COUNTER-CLOCKWISE", flag: "it" },
  { num: "06", id: "madring", name: "MADRING", sub: "SPAIN", km: "5.414 KM", turns: "22 TURNS", dir: "CLOCKWISE", flag: "es" },
  { num: "07", id: "miami", name: "MIAMI", sub: "USA", km: "5.412 KM", turns: "19 TURNS", dir: "COUNTER-CLOCKWISE", flag: "us" },
  { num: "08", id: "monaco", name: "MONACO", sub: "MONTE CARLO", km: "3.337 KM", turns: "19 TURNS", dir: "CLOCKWISE", flag: "mc" },
  // Row 3
  { num: "09", id: "montreal", name: "MONTREAL", sub: "CANADA", km: "4.361 KM", turns: "14 TURNS", dir: "CLOCKWISE", flag: "ca" },
  { num: "10", id: "hungaroring", name: "HUNGARORING", sub: "HUNGARY", km: "4.381 KM", turns: "14 TURNS", dir: "CLOCKWISE", flag: "hu" },
  { num: "11", id: "red_bull_ring", name: "RED BULL RING", sub: "AUSTRIA", km: "4.318 KM", turns: "10 TURNS", dir: "CLOCKWISE", flag: "at" },
  { num: "12", id: "silverstone", name: "SILVERSTONE", sub: "GREAT BRITAIN", km: "5.891 KM", turns: "18 TURNS", dir: "CLOCKWISE", flag: "gb" },
  // Row 4
  { num: "13", id: "spa_francorchamps", name: "SPA-FRANCORCHAMPS", sub: "BELGIUM", km: "7.004 KM", turns: "19 TURNS", dir: "CLOCKWISE", flag: "be" },
  { num: "14", id: "zandvoort", name: "ZANDVOORT", sub: "NETHERLANDS", km: "4.259 KM", turns: "14 TURNS", dir: "CLOCKWISE", flag: "nl" },
  { num: "15", id: "monza", name: "MONZA", sub: "ITALY", km: "5.793 KM", turns: "11 TURNS", dir: "CLOCKWISE", flag: "it" },
  { num: "16", id: "marina_bay", name: "MARINA BAY", sub: "SINGAPORE", km: "4.940 KM", turns: "19 TURNS", dir: "COUNTER-CLOCKWISE", flag: "sg" },
  // Row 5
  { num: "17", id: "suzuka", name: "SUZUKA", sub: "JAPAN", km: "5.807 KM", turns: "18 TURNS", dir: "FIGURE-8 CLOCKWISE", flag: "jp" },
  { num: "18", id: "shanghai", name: "SHANGHAI", sub: "CHINA", km: "5.451 KM", turns: "16 TURNS", dir: "CLOCKWISE", flag: "cn" },
  { num: "19", id: "cota", name: "COTA", sub: "USA", km: "5.513 KM", turns: "20 TURNS", dir: "COUNTER-CLOCKWISE", flag: "us" },
  { num: "20", id: "mexico_city", name: "MEXICO CITY", sub: "MEXICO", km: "4.304 KM", turns: "17 TURNS", dir: "CLOCKWISE", flag: "mx" },
  // Row 6
  { num: "21", id: "interlagos", name: "INTERLAGOS", sub: "BRAZIL", km: "4.309 KM", turns: "15 TURNS", dir: "COUNTER-CLOCKWISE", flag: "br" },
  { num: "22", id: "yas_marina", name: "YAS MARINA", sub: "ABU DHABI, UAE", km: "5.281 KM", turns: "16 TURNS", dir: "COUNTER-CLOCKWISE", flag: "ae" },
];

function extractXZ(entry) {
  if (Array.isArray(entry)) {
    return [Number(entry[0]), Number(entry.length >= 3 ? entry[2] : entry[1])];
  }
  if (entry && Array.isArray(entry.pos)) {
    return [Number(entry.pos[0]), Number(entry.pos.length >= 3 ? entry.pos[2] : entry.pos[1])];
  }
  return [Number(entry?.x ?? 0), Number(entry?.z ?? entry?.y ?? 0)];
}

function loadTrackData(id) {
  const metaPath = path.join(TRACKS_DIR, id, `${id}_meta.json`);
  if (!fs.existsSync(metaPath)) {
    throw new Error(`Missing meta JSON for ${id}: ${metaPath}`);
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const rawArr = Array.isArray(meta.spline) && meta.spline.length >= 20
    ? meta.spline
    : Array.isArray(meta.racingLine) && meta.racingLine.length >= 20
      ? meta.racingLine
      : [];
  if (rawArr.length < 20) {
    throw new Error(`Insufficient centerline points for ${id}: ${rawArr.length}`);
  }
  const pts = rawArr.map(extractXZ);
  const progress = rawArr.map((entry, idx) =>
    typeof entry?.p === "number" ? entry.p : idx / Math.max(1, rawArr.length - 1),
  );
  const pitBoxes = Array.isArray(meta.pitLane?.boxes)
    ? meta.pitLane.boxes.map((b) => extractXZ(b?.pos ?? b)).filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z))
    : [];
  const drsZones = Array.isArray(meta.drsZones)
    ? meta.drsZones.filter(
        (z) => z && typeof z.startProgress === "number" && typeof z.endProgress === "number",
      )
    : [];
  return { pts, progress, pitBoxes, drsZones };
}

function buildTrackSvg(track) {
  const { pts, progress, pitBoxes, drsZones } = loadTrackData(track.id);
  const vw = 316;
  const vh = 166;
  const pad = 16;

  // Include pit boxes gently inside bounding calculation only if nearby so silhouette dominates
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const boundsW = Math.max(maxX - minX, 1);
  const boundsH = Math.max(maxZ - minZ, 1);

  // Single uniform scale factor — strictly preserves 1:1 silhouette with zero distortion
  const scale = Math.min((vw - pad * 2) / boundsW, (vh - pad * 2) / boundsH);
  const offX = (vw - boundsW * scale) * 0.5;
  const offZ = (vh - boundsH * scale) * 0.5;
  const toSvg = ([x, z]) => [offX + (x - minX) * scale, offZ + (z - minZ) * scale];

  const mapped = pts.map(toSvg);
  const dMain = mapped
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ") + " Z";

  // Pit lane overlay (subtle amber-orange line from actual pit boxes)
  let pitSvg = "";
  if (pitBoxes.length >= 2) {
    const pm = pitBoxes.map(toSvg);
    const dPit = pm
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ");
    pitSvg = `<path d="${dPit}" fill="none" stroke="#F59E0B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>`;
  }

  // Verified DRS zones overlay (green highlight along exact [startProgress, endProgress])
  let drsSvg = "";
  if (drsZones.length > 0) {
    const zonePaths = [];
    for (const z of drsZones) {
      const sp = ((z.startProgress % 1) + 1) % 1;
      const ep = ((z.endProgress % 1) + 1) % 1;
      const segs = [];
      let cur = [];
      for (let i = 0; i < pts.length; i++) {
        const p = progress[i];
        const inside = sp <= ep ? (p >= sp && p <= ep) : (p >= sp || p <= ep);
        if (inside) {
          if (cur.length > 0 && Math.abs(i - cur[cur.length - 1].i) > 2) {
            if (cur.length >= 2) segs.push(cur);
            cur = [];
          }
          cur.push({ i, pt: mapped[i] });
        }
      }
      if (cur.length >= 2) segs.push(cur);
      // Order wrap-around zone segments seamlessly
      for (const seg of segs) {
        const d = seg
          .map((item, idx) => `${idx === 0 ? "M" : "L"}${item.pt[0].toFixed(1)},${item.pt[1].toFixed(1)}`)
          .join(" ");
        zonePaths.push(`<path d="${d}" fill="none" stroke="#22C55E" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.34"/>`);
        zonePaths.push(`<path d="${d}" fill="none" stroke="#4ADE80" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>`);
      }
    }
    drsSvg = zonePaths.join("");
  }

  // Start / Finish checkered marker perpendicular at s = 0
  const n = mapped.length;
  const p0 = mapped[0];
  const pNext = mapped[Math.min(4, n - 1)];
  const pPrev = mapped[(n - Math.min(4, n - 1)) % n];
  let tx = pNext[0] - pPrev[0];
  let ty = pNext[1] - pPrev[1];
  const tLen = Math.hypot(tx, ty) || 1;
  tx /= tLen;
  ty /= tLen;
  const nx = -ty;
  const ny = tx;

  const sfHalf = 6.5;
  const sfx1 = p0[0] - nx * sfHalf;
  const sfy1 = p0[1] - ny * sfHalf;
  const sfx2 = p0[0] + nx * sfHalf;
  const sfy2 = p0[1] + ny * sfHalf;

  // Direction chevron slightly ahead of start/finish line
  const aIdx = Math.max(1, Math.floor(n * 0.045));
  const pa = mapped[aIdx];
  const paPrev = mapped[(aIdx - 2 + n) % n];
  const paNext = mapped[(aIdx + 2) % n];
  let atx = paNext[0] - paPrev[0];
  let aty = paNext[1] - paPrev[1];
  const atLen = Math.hypot(atx, aty) || 1;
  atx /= atLen;
  aty /= atLen;
  const anx = -aty;
  const any = atx;
  const tipX = pa[0] + atx * 5.2;
  const tipY = pa[1] + aty * 5.2;
  const b1x = pa[0] - atx * 3.5 + anx * 3.8;
  const b1y = pa[1] - aty * 3.5 + any * 3.8;
  const b2x = pa[0] - atx * 3.5 - anx * 3.8;
  const b2y = pa[1] - aty * 3.5 - any * 3.8;

  const fid = `glow-${track.id}`;
  return {
    drsCount: drsZones.length,
    svg: `<svg viewBox="0 0 ${vw} ${vh}" width="${vw}" height="${vh}" xmlns="http://www.w3.org/2000/svg" class="track-svg">
  <defs>
    <filter id="${fid}" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur stdDeviation="2.6" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <path d="${dMain}" fill="none" stroke="#E10600" stroke-width="6.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.40" filter="url(#${fid})"/>
  <path d="${dMain}" fill="none" stroke="#E10600" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round" opacity="0.88"/>
  ${drsSvg}
  <path d="${dMain}" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
  ${pitSvg}
  <line x1="${sfx1.toFixed(1)}" y1="${sfy1.toFixed(1)}" x2="${sfx2.toFixed(1)}" y2="${sfy2.toFixed(1)}" stroke="#0B0E14" stroke-width="4.2" stroke-linecap="butt"/>
  <line x1="${sfx1.toFixed(1)}" y1="${sfy1.toFixed(1)}" x2="${sfx2.toFixed(1)}" y2="${sfy2.toFixed(1)}" stroke="#FFFFFF" stroke-width="2.8" stroke-dasharray="2.6,2.6" stroke-linecap="butt"/>
  <polygon points="${tipX.toFixed(1)},${tipY.toFixed(1)} ${b1x.toFixed(1)},${b1y.toFixed(1)} ${b2x.toFixed(1)},${b2y.toFixed(1)}" fill="#F8FAFC" stroke="#E10600" stroke-width="0.9"/>
</svg>`,
  };
}

function flagSvg(code) {
  const s = (body) =>
    `<svg viewBox="0 0 36 24" width="32" height="21" class="flag" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  switch (code) {
    case "bh":
      return s(`<rect width="36" height="24" fill="#CE1126"/><polygon points="0,0 10,0 14,2.4 10,4.8 14,7.2 10,9.6 14,12 10,14.4 14,16.8 10,19.2 14,21.6 10,24 0,24" fill="#FFFFFF"/>`);
    case "sa":
      return s(`<rect width="36" height="24" fill="#006C35"/><rect x="8" y="8" width="20" height="2.4" rx="1.2" fill="#FFFFFF"/><rect x="11" y="12" width="14" height="1.5" rx="0.7" fill="#FFFFFF"/><rect x="10" y="15.5" width="16" height="1.4" rx="0.7" fill="#FFFFFF"/><circle cx="26.5" cy="16.2" r="1.4" fill="#FFFFFF"/>`);
    case "au":
      return s(`<rect width="36" height="24" fill="#00008B"/><rect width="18" height="12" fill="#012169"/><path d="M0,0 L18,12 M18,0 L0,12" stroke="#FFFFFF" stroke-width="2.4"/><path d="M0,0 L18,12 M18,0 L0,12" stroke="#C8102E" stroke-width="1.2"/><path d="M9,0 V12 M0,6 H18" stroke="#FFFFFF" stroke-width="3.6"/><path d="M9,0 V12 M0,6 H18" stroke="#C8102E" stroke-width="2"/><circle cx="9" cy="18" r="2.2" fill="#FFFFFF"/><circle cx="27" cy="6" r="1.3" fill="#FFFFFF"/><circle cx="31" cy="11" r="1.3" fill="#FFFFFF"/><circle cx="27" cy="17" r="1.5" fill="#FFFFFF"/><circle cx="23" cy="12" r="1.2" fill="#FFFFFF"/>`);
    case "az":
      return s(`<rect width="36" height="8" fill="#00B5E2"/><rect y="8" width="36" height="8" fill="#EF3340"/><rect y="16" width="36" height="8" fill="#509E2F"/><circle cx="17.5" cy="12" r="2.8" fill="#FFFFFF"/><circle cx="18.3" cy="12" r="2.2" fill="#EF3340"/><circle cx="21" cy="12" r="1" fill="#FFFFFF"/>`);
    case "it":
      return s(`<rect width="12" height="24" fill="#009246"/><rect x="12" width="12" height="24" fill="#FFFFFF"/><rect x="24" width="12" height="24" fill="#CE2B37"/>`);
    case "es":
      return s(`<rect width="36" height="24" fill="#AA151B"/><rect y="6" width="36" height="12" fill="#F1BF00"/><rect x="8.5" y="9.2" width="4.2" height="5.6" rx="1" fill="#AA151B" stroke="#854D0E" stroke-width="0.6"/><circle cx="10.6" cy="11.8" r="1.1" fill="#F1BF00"/>`);
    case "us":
      return s(`<rect width="36" height="24" fill="#FFFFFF"/>${[0,2,4,6,8,10,12].map(i=>`<rect y="${(i*24/13).toFixed(2)}" width="36" height="${(24/13).toFixed(2)}" fill="#B22234"/>`).join("")}<rect width="15" height="12.92" fill="#3C3B6E"/>${[2.2,5.0,7.8,10.6].map(y=>[2.5,6.0,9.5,12.8].map(x=>`<circle cx="${x}" cy="${y}" r="0.65" fill="#FFFFFF"/>`).join("")).join("")}`);
    case "mc":
      return s(`<rect width="36" height="12" fill="#CE1126"/><rect y="12" width="36" height="12" fill="#FFFFFF"/>`);
    case "ca":
      return s(`<rect width="9" height="24" fill="#FF0000"/><rect x="9" width="18" height="24" fill="#FFFFFF"/><rect x="27" width="9" height="24" fill="#FF0000"/><path d="M18,5.5 L19.4,9.5 L22,8.5 L20.8,12 L23.5,13 L20,14.5 L20.5,16.5 L18.5,16 L18.5,19 H17.5 V16 L15.5,16.5 L16,14.5 L12.5,13 L15.2,12 L14,8.5 L16.6,9.5 Z" fill="#FF0000"/>`);
    case "hu":
      return s(`<rect width="36" height="8" fill="#CD2A3E"/><rect y="8" width="36" height="8" fill="#FFFFFF"/><rect y="16" width="36" height="8" fill="#436F4D"/>`);
    case "at":
      return s(`<rect width="36" height="8" fill="#ED2939"/><rect y="8" width="36" height="8" fill="#FFFFFF"/><rect y="16" width="36" height="8" fill="#ED2939"/>`);
    case "gb":
      return s(`<rect width="36" height="24" fill="#012169"/><path d="M0,0 L36,24 M36,0 L0,24" stroke="#FFFFFF" stroke-width="5"/><path d="M0,0 L36,24 M36,0 L0,24" stroke="#C8102E" stroke-width="2.4"/><path d="M18,0 V24 M0,12 H36" stroke="#FFFFFF" stroke-width="7.2"/><path d="M18,0 V24 M0,12 H36" stroke="#C8102E" stroke-width="4.2"/>`);
    case "be":
      return s(`<rect width="12" height="24" fill="#111111"/><rect x="12" width="12" height="24" fill="#FAE042"/><rect x="24" width="12" height="24" fill="#ED2939"/>`);
    case "nl":
      return s(`<rect width="36" height="8" fill="#AE1C28"/><rect y="8" width="36" height="8" fill="#FFFFFF"/><rect y="16" width="36" height="8" fill="#21468B"/>`);
    case "sg":
      return s(`<rect width="36" height="12" fill="#EF3340"/><rect y="12" width="36" height="12" fill="#FFFFFF"/><circle cx="8" cy="6" r="3.6" fill="#FFFFFF"/><circle cx="9.2" cy="6" r="3.0" fill="#EF3340"/><circle cx="12.5" cy="4.2" r="0.6" fill="#FFFFFF"/><circle cx="14.2" cy="5.5" r="0.6" fill="#FFFFFF"/><circle cx="13.5" cy="7.6" r="0.6" fill="#FFFFFF"/><circle cx="11.2" cy="7.6" r="0.6" fill="#FFFFFF"/><circle cx="10.6" cy="5.5" r="0.6" fill="#FFFFFF"/>`);
    case "jp":
      return s(`<rect width="36" height="24" fill="#FFFFFF"/><circle cx="18" cy="12" r="6.8" fill="#BC002D"/>`);
    case "cn":
      return s(`<rect width="36" height="24" fill="#DE2910"/><circle cx="7" cy="6.8" r="2.7" fill="#FFDE00"/><circle cx="12.5" cy="3.2" r="0.9" fill="#FFDE00"/><circle cx="14.4" cy="5.8" r="0.9" fill="#FFDE00"/><circle cx="14.0" cy="9.0" r="0.9" fill="#FFDE00"/><circle cx="11.8" cy="11.2" r="0.9" fill="#FFDE00"/>`);
    case "mx":
      return s(`<rect width="12" height="24" fill="#006847"/><rect x="12" width="12" height="24" fill="#FFFFFF"/><rect x="24" width="12" height="24" fill="#CE1126"/><circle cx="18" cy="12" r="2.6" fill="#8D5524"/><path d="M16.2,13.6 Q18,15 19.8,13.6" stroke="#006847" stroke-width="1" fill="none"/>`);
    case "br":
      return s(`<rect width="36" height="24" fill="#009739"/><polygon points="18,3 32,12 18,21 4,12" fill="#FEDD00"/><circle cx="18" cy="12" r="5" fill="#012169"/><path d="M13.3,11.3 Q18,9.8 22.8,12.7" stroke="#FFFFFF" stroke-width="1.2" fill="none"/>`);
    case "ae":
      return s(`<rect x="9" width="27" height="8" fill="#00732F"/><rect x="9" y="8" width="27" height="8" fill="#FFFFFF"/><rect x="9" y="16" width="27" height="8" fill="#000000"/><rect width="9" height="24" fill="#FF0000"/>`);
    case "qa": {
      const teeth = [];
      for (let i = 0; i < 9; i++) {
        const y0 = (i * 24) / 9;
        const ym = ((i + 0.5) * 24) / 9;
        teeth.push(`10,${y0.toFixed(2)} 14.5,${ym.toFixed(2)}`);
      }
      return s(`<rect width="36" height="24" fill="#8A1538"/><polygon points="0,0 ${teeth.join(" ")} 10,24 0,24" fill="#FFFFFF"/>`);
    }
    default:
      return s(`<rect width="36" height="24" fill="#334155"/>`);
  }
}

const cardsHtml = TRACKS.map((t) => {
  const { svg, drsCount } = buildTrackSvg(t);
  const drsBadge = drsCount > 0
    ? `<span class="drs-badge">${drsCount} DRS</span>`
    : `<span class="pit-badge">PIT</span>`;
  return `
  <article class="card">
    <div class="card-head">
      <div class="card-title-wrap">
        <span class="card-num">${t.num}</span>
        <div class="card-meta">
          <div class="card-name">${t.name}</div>
          <div class="card-sub">(${t.sub}) &bull; <span class="mono">${t.km}</span></div>
        </div>
      </div>
      ${flagSvg(t.flag)}
    </div>
    <div class="card-canvas">${svg}</div>
    <div class="card-foot">
      <span class="mono foot-left">${t.turns} ${drsBadge}</span>
      <span class="foot-right">${t.dir}</span>
    </div>
  </article>`;
}).join("\n");

const panel23 = `
  <article class="card summary-card">
    <div class="sum-head">DRS &amp; OVERRIDE SUMMARY</div>
    <div class="sum-body">
      <svg viewBox="0 0 316 142" width="316" height="142" xmlns="http://www.w3.org/2000/svg">
        <!-- 2025 Side -->
        <text x="12" y="18" fill="#60A5FA" font-size="9.5" font-weight="700" font-family="SF Pro Display, Inter, Helvetica Neue, Arial, sans-serif" letter-spacing="0.6">2025 • DRS ZONES</text>
        <rect x="12" y="28" width="124" height="7" rx="3.5" fill="#1E293B" stroke="#334155" stroke-width="0.8"/>
        <rect x="12" y="28" width="112" height="7" rx="3.5" fill="#22C55E" opacity="0.85"/>
        <rect x="12" y="45" width="124" height="7" rx="3.5" fill="#1E293B" stroke="#334155" stroke-width="0.8"/>
        <rect x="12" y="45" width="90" height="7" rx="3.5" fill="#22C55E" opacity="0.7"/>
        <rect x="12" y="62" width="124" height="7" rx="3.5" fill="#1E293B" stroke="#334155" stroke-width="0.8"/>
        <rect x="12" y="62" width="66" height="7" rx="3.5" fill="#E10600" opacity="0.78"/>
        <!-- Rear wing open diagram -->
        <path d="M22,102 L120,102" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
        <path d="M36,84 L118,90" stroke="#60A5FA" stroke-width="3" stroke-linecap="round"/>
        <line x1="118" y1="90" x2="118" y2="102" stroke="#22C55E" stroke-width="1.5" stroke-dasharray="2,2"/>
        <text x="70" y="121" text-anchor="middle" fill="#CBD5E1" font-size="8.5" font-family="SF Mono, Menlo, monospace">85 mm GAP &bull; +10–12 km/h</text>

        <!-- VS Divider -->
        <line x1="158" y1="12" x2="158" y2="128" stroke="#334155" stroke-width="1" stroke-dasharray="3,3"/>
        <rect x="145" y="54" width="26" height="18" rx="4" fill="#1E242B" stroke="#475569" stroke-width="1"/>
        <text x="158" y="66.5" text-anchor="middle" fill="#F8FAFC" font-size="9" font-weight="800" font-family="SF Pro Display, Inter, Arial, sans-serif">VS</text>

        <!-- 2026 Side -->
        <text x="242" y="18" text-anchor="middle" fill="#F59E0B" font-size="8.6" font-weight="700" font-family="SF Pro Display, Inter, Helvetica Neue, Arial, sans-serif" letter-spacing="0.35">2026 &bull; ACTIVE AERO + MOM</text>
        <!-- Z-Mode vs X-Mode Mini Wing Profiles -->
        <rect x="180" y="28" width="124" height="32" rx="4" fill="#161A20" stroke="#E10600" stroke-width="1" opacity="0.95"/>
        <text x="188" y="40" fill="#94A3B8" font-size="7.5" font-weight="700" font-family="SF Mono, Menlo, monospace">Z-MODE</text>
        <path d="M234,42 L252,36 M262,46 L296,37" stroke="#F8FAFC" stroke-width="2.4" stroke-linecap="round"/>
        <text x="188" y="53" fill="#CBD5E1" font-size="7.2" font-family="SF Pro Display, Arial, sans-serif">Corner high downforce</text>

        <rect x="180" y="66" width="124" height="32" rx="4" fill="#161A20" stroke="#F59E0B" stroke-width="1" opacity="0.95"/>
        <text x="188" y="78" fill="#F59E0B" font-size="7.5" font-weight="700" font-family="SF Mono, Menlo, monospace">X-MODE</text>
        <path d="M234,82 L252,82 M262,82 L296,82" stroke="#F59E0B" stroke-width="2.4" stroke-linecap="round"/>
        <text x="188" y="91" fill="#CBD5E1" font-size="7.2" font-family="SF Pro Display, Arial, sans-serif">Straight low drag</text>

        <rect x="180" y="106" width="124" height="10" rx="5" fill="#1E293B" stroke="#475569" stroke-width="0.8"/>
        <rect x="180" y="106" width="106" height="10" rx="5" fill="#E10600"/>
        <text x="242" y="128" text-anchor="middle" fill="#FDE68A" font-size="8.0" font-family="SF Mono, Menlo, monospace">+350 kW MOM &bull; 337 km/h</text>
      </svg>
    </div>
    <div class="sum-caption">2025 DRS Zones (up to 4 per track) vs 2026 Active Aero &amp; Manual Override push-to-pass zones.</div>
  </article>`;

const panel24 = `
  <article class="card summary-card">
    <div class="sum-head">CAR SPECS COMPARISON</div>
    <div class="sum-body">
      <svg viewBox="0 0 316 142" width="316" height="142" xmlns="http://www.w3.org/2000/svg">
        <!-- 2025 TOP-DOWN SILHOUETTE (wider/longer) -->
        <g transform="translate(80, 10)">
          <text x="0" y="8" text-anchor="middle" fill="#60A5FA" font-size="9.2" font-weight="700" font-family="SF Mono, Menlo, monospace">2025 SPEC</text>
          <!-- Dimension brackets -->
          <line x1="-29" y1="22" x2="29" y2="22" stroke="#60A5FA" stroke-width="0.8" opacity="0.85"/>
          <text x="0" y="19" text-anchor="middle" fill="#93C5FD" font-size="6.8" font-family="SF Mono, Menlo, monospace">2.0 m</text>
          <!-- Front Wing -->
          <g transform="translate(0, 4)">
          <rect x="-26" y="22" width="52" height="7" rx="1.5" fill="none" stroke="#93C5FD" stroke-width="1.2"/>
          <!-- Wheels FL/FR -->
          <rect x="-28" y="34" width="9" height="16" rx="2" fill="#1E293B" stroke="#CBD5E1" stroke-width="1.1"/>
          <rect x="19" y="34" width="9" height="16" rx="2" fill="#1E293B" stroke="#CBD5E1" stroke-width="1.1"/>
          <!-- Suspension -->
          <line x1="-19" y1="42" x2="-7" y2="39" stroke="#94A3B8" stroke-width="1"/>
          <line x1="19" y1="42" x2="7" y2="39" stroke="#94A3B8" stroke-width="1"/>
          <!-- Nose + Monocoque + Floor + Coke-bottle -->
          <path d="M-5,22 L5,22 L7,44 L17,58 L19,86 L9,104 L6,112 L-6,112 L-9,104 L-19,86 L-17,58 L-7,44 Z" fill="#1E293B" stroke="#E2E8F0" stroke-width="1.3"/>
          <!-- Cockpit + Halo -->
          <ellipse cx="0" cy="64" rx="4.5" ry="9" fill="#0B0E14" stroke="#60A5FA" stroke-width="1.1"/>
          <!-- Rear Wheels -->
          <rect x="-29" y="96" width="11" height="18" rx="2" fill="#1E293B" stroke="#CBD5E1" stroke-width="1.1"/>
          <rect x="18" y="96" width="11" height="18" rx="2" fill="#1E293B" stroke="#CBD5E1" stroke-width="1.1"/>
          <!-- Rear Wing -->
          <rect x="-21" y="114" width="42" height="7" rx="1.2" fill="none" stroke="#60A5FA" stroke-width="1.3"/>
          <!-- Wheelbase height marker -->
          <line x1="36" y1="42" x2="36" y2="105" stroke="#60A5FA" stroke-width="0.9"/>
          <text x="39" y="76" fill="#93C5FD" font-size="6.8" font-family="SF Mono, Menlo, monospace">3.6m</text>
          </g>
        </g>

        <!-- Center divider -->
        <line x1="158" y1="12" x2="158" y2="132" stroke="#334155" stroke-width="1" stroke-dasharray="3,3"/>

        <!-- 2026 TOP-DOWN SILHOUETTE (shorter/narrower nimble car) -->
        <g transform="translate(234, 10)">
          <text x="0" y="8" text-anchor="middle" fill="#E10600" font-size="9.2" font-weight="700" font-family="SF Mono, Menlo, monospace">2026 SPEC</text>
          <!-- Dimension brackets -->
          <line x1="-25" y1="22" x2="25" y2="22" stroke="#E10600" stroke-width="0.8" opacity="0.9"/>
          <text x="0" y="19" text-anchor="middle" fill="#FCA5A5" font-size="6.8" font-family="SF Mono, Menlo, monospace">1.9 m</text>
          <!-- Active Front Wing -->
          <g transform="translate(0, 6)">
          <rect x="-23" y="21" width="46" height="6.5" rx="1.5" fill="none" stroke="#F59E0B" stroke-width="1.3"/>
          <!-- Wheels FL/FR (narrower) -->
          <rect x="-25" y="33" width="8" height="15" rx="2" fill="#1E293B" stroke="#F8FAFC" stroke-width="1.1"/>
          <rect x="17" y="33" width="8" height="15" rx="2" fill="#1E293B" stroke="#F8FAFC" stroke-width="1.1"/>
          <!-- Suspension -->
          <line x1="-17" y1="40" x2="-6" y2="38" stroke="#94A3B8" stroke-width="1"/>
          <line x1="17" y1="40" x2="6" y2="38" stroke="#94A3B8" stroke-width="1"/>
          <!-- Shorter/narrower Nimble Body -->
          <path d="M-4.5,21 L4.5,21 L6,42 L14.5,56 L16,80 L8,96 L5.5,103 L-5.5,103 L-8,96 L-16,80 L-14.5,56 L-6,42 Z" fill="#1F161A" stroke="#FFFFFF" stroke-width="1.3"/>
          <!-- Cockpit + Halo -->
          <ellipse cx="0" cy="60" rx="4.2" ry="8.5" fill="#0B0E14" stroke="#E10600" stroke-width="1.1"/>
          <!-- Rear Wheels -->
          <rect x="-26" y="88" width="9.5" height="16.5" rx="2" fill="#1E293B" stroke="#F8FAFC" stroke-width="1.1"/>
          <rect x="16.5" y="88" width="9.5" height="16.5" rx="2" fill="#1E293B" stroke="#F8FAFC" stroke-width="1.1"/>
          <!-- Active Rear Wing -->
          <rect x="-19" y="106" width="38" height="6.5" rx="1.2" fill="none" stroke="#F59E0B" stroke-width="1.3"/>
          <!-- Wheelbase height marker -->
          <line x1="33" y1="40" x2="33" y2="96" stroke="#E10600" stroke-width="0.9"/>
          <text x="36" y="70" fill="#FCA5A5" font-size="6.8" font-family="SF Mono, Menlo, monospace">3.4m</text>
          </g>
        </g>
      </svg>
    </div>
    <div class="spec-lines">
      <div><strong class="blue">2025:</strong> <span class="mono">798 kg</span> &bull; <span class="mono">3.6 m</span> wheelbase &bull; <span class="mono">2.0 m</span> width</div>
      <div><strong class="red">2026:</strong> <span class="mono">768 kg</span> &bull; <span class="mono">3.4 m</span> wheelbase &bull; <span class="mono">1.9 m</span> width &bull; Active front &amp; rear wings</div>
    </div>
  </article>`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1500, initial-scale=1.0" />
<title>Formula 1 World Circuits &amp; Technical Regulations (2025 vs 2026)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1500px;
    height: 2000px;
    overflow: hidden;
    background: #121417;
    color: #F8FAFC;
    font-family: "SF Pro Display", "Inter", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .poster {
    width: 1500px;
    height: 2000px;
    padding: 28px 34px 20px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    background:
      radial-gradient(ellipse 90% 40% at 50% 0%, rgba(225, 6, 0, 0.14), transparent 65%),
      linear-gradient(180deg, #121417 0%, #0E1013 100%);
    position: relative;
  }
  .poster::before {
    content: "";
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(31, 36, 43, 0.45) 1px, transparent 1px),
      linear-gradient(90deg, rgba(31, 36, 43, 0.45) 1px, transparent 1px);
    background-size: 30px 30px;
    pointer-events: none;
  }
  .poster > * { position: relative; z-index: 1; }
  .mono { font-family: "SF Mono", "JetBrains Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
  .blue { color: #60A5FA; }
  .red { color: #F87171; }
  .gold { color: #FBBF24; }

  /* Header */
  .header {
    text-align: center;
    padding-bottom: 4px;
    border-bottom: 1px solid rgba(255,255,255,0.10);
  }
  .header h1 {
    font-size: 38px;
    font-weight: 900;
    letter-spacing: 2.1px;
    color: #FFFFFF;
    line-height: 1.08;
    text-transform: uppercase;
  }
  .header .subtitle {
    margin-top: 6px;
    font-size: 16.5px;
    font-weight: 600;
    letter-spacing: 1.4px;
    color: #E2E8F0;
    text-transform: uppercase;
  }
  .header .subtext {
    margin-top: 4px;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 2.2px;
    color: #94A3B8;
    text-transform: uppercase;
  }

  /* Comparison Section */
  .reg-wrap {
    border: 1px solid #2A313C;
    border-radius: 8px;
    background: rgba(18, 22, 28, 0.92);
    overflow: hidden;
  }
  .reg-banner {
    background: linear-gradient(90deg, rgba(59,130,246,0.16), rgba(30,41,59,0.85) 50%, rgba(225,6,0,0.20));
    border-bottom: 1px solid #2A313C;
    padding: 7px 14px;
    text-align: center;
    font-size: 15px;
    font-weight: 800;
    letter-spacing: 1.6px;
    color: #F8FAFC;
    text-transform: uppercase;
  }
  .reg-cols {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    padding: 12px 14px 13px;
  }
  .reg-box {
    border-radius: 6px;
    padding: 11px 14px;
    background: rgba(11, 14, 20, 0.86);
  }
  .reg-box.era2025 {
    border: 1px solid rgba(59, 130, 246, 0.55);
    box-shadow: inset 0 2px 0 #3B82F6;
  }
  .reg-box.era2026 {
    border: 1px solid rgba(225, 6, 0, 0.65);
    box-shadow: inset 0 2px 0 #E10600;
  }
  .reg-title {
    font-size: 14px;
    font-weight: 800;
    letter-spacing: 1.0px;
    text-transform: uppercase;
    padding-bottom: 6px;
    margin-bottom: 7px;
    border-bottom: 1px solid rgba(255,255,255,0.09);
  }
  .era2025 .reg-title { color: #60A5FA; }
  .era2026 .reg-title { color: #F59E0B; }
  .reg-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 5.5px;
    font-size: 11.4px;
    line-height: 1.36;
    color: #CBD5E1;
  }
  .reg-list li { padding-left: 11px; text-indent: -11px; }
  .reg-list li strong {
    color: #FFFFFF;
    font-weight: 700;
    letter-spacing: 0.2px;
  }
  .era2025 .reg-list li::before { content: "• "; color: #3B82F6; font-weight: 900; }
  .era2026 .reg-list li::before { content: "• "; color: #E10600; font-weight: 900; }

  /* 4x6 Track Grid */
  .grid {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(6, 1fr);
    gap: 11px;
    min-height: 0;
  }
  .card {
    background: rgba(17, 21, 27, 0.94);
    border: 1px solid #262D37;
    border-radius: 7px;
    padding: 9px 11px 8px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: relative;
    overflow: hidden;
  }
  .card::before {
    content: "";
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(31, 36, 43, 0.65) 1px, transparent 1px),
      linear-gradient(90deg, rgba(31, 36, 43, 0.65) 1px, transparent 1px);
    background-size: 18px 18px;
    pointer-events: none;
  }
  .card > * { position: relative; z-index: 1; }
  .card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px;
  }
  .card-title-wrap {
    display: flex;
    align-items: flex-start;
    gap: 7px;
    min-width: 0;
  }
  .card-num {
    font-family: "SF Mono", "JetBrains Mono", Menlo, monospace;
    font-size: 20px;
    font-weight: 800;
    line-height: 1;
    color: #FFFFFF;
    letter-spacing: -0.5px;
    flex-shrink: 0;
  }
  .card-meta { min-width: 0; }
  .card-name {
    font-size: 12.6px;
    font-weight: 800;
    letter-spacing: 0.4px;
    color: #FFFFFF;
    line-height: 1.08;
    white-space: nowrap;
  }
  .card-sub {
    margin-top: 2px;
    font-size: 9.8px;
    font-weight: 600;
    color: #94A3B8;
    letter-spacing: 0.35px;
    white-space: nowrap;
  }
  .flag {
    border-radius: 2px;
    border: 1px solid rgba(255,255,255,0.22);
    flex-shrink: 0;
    display: block;
  }
  .card-canvas {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 0;
    margin: 2px 0;
  }
  .track-svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .card-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 9.6px;
    font-weight: 700;
    letter-spacing: 0.55px;
    color: #CBD5E1;
    border-top: 1px solid rgba(255,255,255,0.07);
    padding-top: 4px;
  }
  .foot-left { display: inline-flex; align-items: center; gap: 5px; }
  .foot-right { color: #94A3B8; font-weight: 600; }
  .drs-badge {
    font-family: "SF Mono", Menlo, monospace;
    font-size: 8px;
    font-weight: 700;
    color: #4ADE80;
    background: rgba(34, 197, 94, 0.14);
    border: 1px solid rgba(74, 222, 128, 0.4);
    border-radius: 3px;
    padding: 0.5px 3.5px;
  }
  .pit-badge {
    font-family: "SF Mono", Menlo, monospace;
    font-size: 8px;
    font-weight: 700;
    color: #FBBF24;
    background: rgba(245, 158, 11, 0.12);
    border: 1px solid rgba(251, 191, 36, 0.32);
    border-radius: 3px;
    padding: 0.5px 3.5px;
  }

  /* Summary Cards 23 & 24 */
  .summary-card {
    border-color: #36404F;
    background: rgba(15, 19, 25, 0.96);
    padding: 9px 11px 8px;
  }
  .sum-head {
    font-size: 11.8px;
    font-weight: 800;
    letter-spacing: 0.9px;
    color: #F8FAFC;
    border-bottom: 1px solid rgba(225, 6, 0, 0.45);
    padding-bottom: 4px;
    margin-bottom: 4px;
  }
  .sum-body {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 0;
  }
  .sum-body svg { width: 100%; height: 100%; display: block; }
  .sum-caption {
    font-size: 9.2px;
    line-height: 1.3;
    color: #CBD5E1;
    text-align: center;
    border-top: 1px solid rgba(255,255,255,0.07);
    padding-top: 4px;
  }
  .spec-lines {
    font-size: 9.3px;
    line-height: 1.38;
    color: #CBD5E1;
    border-top: 1px solid rgba(255,255,255,0.07);
    padding-top: 4px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  /* Legend + Footer */
  .footer-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-top: 1px solid rgba(255,255,255,0.10);
    padding-top: 8px;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 1.5px;
    color: #94A3B8;
    text-transform: uppercase;
  }
  .legend {
    display: inline-flex;
    align-items: center;
    gap: 14px;
    font-size: 9.4px;
    letter-spacing: 0.7px;
  }
  .lg-item { display: inline-flex; align-items: center; gap: 5px; }
  .sw-track { width: 14px; height: 3px; background: #FFFFFF; box-shadow: 0 0 4px #E10600; display: inline-block; }
  .sw-pit { width: 14px; height: 3px; background: #F59E0B; display: inline-block; }
  .sw-drs { width: 14px; height: 3px; background: #4ADE80; display: inline-block; }
</style>
</head>
<body>
  <main class="poster">
    <header class="header">
      <h1>FORMULA 1 WORLD CIRCUITS &amp; TECHNICAL REGULATIONS</h1>
      <div class="subtitle">THE 22 GRAND PRIX TRACKS &bull; 2025 VS 2026 REGULATION BREAKDOWN (DRS, ACTIVE AERO &amp; OVERRIDE)</div>
      <div class="subtext">COMPLETE 22-TRACK TECHNICAL DIRECTORY &bull; AERODYNAMIC &amp; ENERGY SYSTEMS COMPARISON</div>
    </header>

    <section class="reg-wrap">
      <div class="reg-banner">F1 REGULATIONS COMPARISON: 2025 VS 2026 (DRS vs ACTIVE AERO &amp; OVERRIDE)</div>
      <div class="reg-cols">
        <div class="reg-box era2025">
          <div class="reg-title">2025 REGULATIONS: DRS ERA</div>
          <ul class="reg-list">
            <li><strong>DRS (DRAG REDUCTION SYSTEM):</strong> Moveable rear wing flap opens an <span class="mono">85 mm</span> gap. Reduces aerodynamic drag to gain <span class="mono">+10–12 km/h</span> on straights.</li>
            <li><strong>ACTIVATION:</strong> Trailing car must be <span class="mono">&lt; 1.0 s</span> behind the car ahead at the Detection Point.</li>
            <li><strong>1-LAP RULE:</strong> DRS enabled after just 1 lap (Lap 2) following race start, safety car, or restart.</li>
            <li><strong>ZONES:</strong> Designated DRS zones per track with DRS lines; flap automatically closes upon braking.</li>
          </ul>
        </div>
        <div class="reg-box era2026">
          <div class="reg-title">2026 REGULATIONS: ACTIVE AERO &amp; OVERTAKE MODE (MOM)</div>
          <ul class="reg-list">
            <li><strong>ACTIVE AERODYNAMICS:</strong> Movable front and rear wings replace DRS for all cars.</li>
            <li><strong>CORNER MODE (Z-MODE):</strong> Maximum downforce configuration with wings engaged for grip in corners.</li>
            <li><strong>STRAIGHT MODE (X-MODE):</strong> Low-drag setting with wings flattened on designated straights for high top speed.</li>
            <li><strong>OVERTAKE MODE / MANUAL OVERRIDE (MOM):</strong> Chasing car (<span class="mono">&lt; 1.0 s</span>) unlocks <span class="mono">+350 kW</span> electrical boost (<span class="mono">+0.5 MJ</span> up to <span class="mono">337 km/h</span>); lead car derates from <span class="mono">290 km/h</span>.</li>
            <li><strong>NIMBLE CAR CONCEPT:</strong> Shorter (<span class="mono">-200 mm</span> to <span class="mono">3.4 m</span>), narrower (<span class="mono">-100 mm</span> to <span class="mono">1.9 m</span>), lighter (<span class="mono">-30 kg</span> to <span class="mono">768 kg</span>), <span class="mono">50/50</span> ICE/electrical split.</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="grid">
      ${cardsHtml}
      ${panel23}
      ${panel24}
    </section>

    <footer class="footer-bar">
      <span>FORMULA 1 WORLD CHAMPIONSHIP &bull; COMPLETE 22 TRACKS &bull; 2025–2026 TECHNICAL BLUEPRINT INFOGRAPHIC</span>
      <span class="legend">
        <span class="lg-item"><span class="sw-track"></span>1:1 CENTERLINE</span>
        <span class="lg-item"><span class="sw-pit"></span>PIT LANE</span>
        <span class="lg-item"><span class="sw-drs"></span>VERIFIED DRS ZONE</span>
      </span>
    </footer>
  </main>
</body>
</html>
`;

const HTML_OUT_25 = path.join(EXPORTS_DIR, "f1_all_25_poster_2025_2026.html");
const PNG_OUT_25 = path.join(EXPORTS_DIR, "f1_all_25_circuits_regulations_final.png");

const TRACKS_25 = [
  ...TRACKS,
  { num: "23", id: "barcelona", name: "BARCELONA", sub: "SPAIN", km: "4.657 KM", turns: "14 TURNS", dir: "CLOCKWISE", flag: "es" },
  { num: "24", id: "las_vegas", name: "LAS VEGAS", sub: "USA", km: "6.201 KM", turns: "17 TURNS", dir: "COUNTER-CLOCKWISE", flag: "us" },
  { num: "25", id: "lusail", name: "LUSAIL", sub: "QATAR", km: "5.419 KM", turns: "16 TURNS", dir: "CLOCKWISE", flag: "qa" },
];

const cardsHtml25 = TRACKS_25.map((t) => {
  const { svg, drsCount } = buildTrackSvg(t);
  const drsBadge = drsCount > 0
    ? `<span class="drs-badge">${drsCount} DRS</span>`
    : `<span class="pit-badge">PIT</span>`;
  return `
  <article class="card card25">
    <div class="card-head">
      <div class="card-title-wrap">
        <span class="card-num num25">${t.num}</span>
        <div class="card-meta">
          <div class="card-name name25">${t.name}</div>
          <div class="card-sub sub25">(${t.sub}) &bull; <span class="mono">${t.km}</span></div>
        </div>
      </div>
      ${flagSvg(t.flag)}
    </div>
    <div class="card-canvas">${svg}</div>
    <div class="card-foot foot25">
      <span class="mono foot-left">${t.turns} ${drsBadge}</span>
      <span class="foot-right">${t.dir === "COUNTER-CLOCKWISE" ? "CCW" : t.dir === "FIGURE-8 CLOCKWISE" ? "FIG-8 CW" : "CW"}</span>
    </div>
  </article>`;
}).join("\n");

const html25 = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1500, initial-scale=1.0" />
<title>Formula 1 All 25 World Circuits &amp; Technical Regulations (2025 vs 2026)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1500px; height: 2000px; overflow: hidden;
    background: #121417; color: #F8FAFC;
    font-family: "SF Pro Display", "Inter", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .poster {
    width: 1500px; height: 2000px; padding: 26px 32px 18px;
    display: flex; flex-direction: column; gap: 11px;
    background:
      radial-gradient(ellipse 90% 38% at 50% 0%, rgba(225, 6, 0, 0.14), transparent 65%),
      linear-gradient(180deg, #121417 0%, #0E1013 100%);
    position: relative;
  }
  .poster::before {
    content: ""; position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(31, 36, 43, 0.45) 1px, transparent 1px),
      linear-gradient(90deg, rgba(31, 36, 43, 0.45) 1px, transparent 1px);
    background-size: 30px 30px; pointer-events: none;
  }
  .poster > * { position: relative; z-index: 1; }
  .mono { font-family: "SF Mono", "JetBrains Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
  .blue { color: #60A5FA; } .red { color: #F87171; }
  .header { text-align: center; padding-bottom: 4px; border-bottom: 1px solid rgba(255,255,255,0.10); }
  .header h1 { font-size: 37px; font-weight: 900; letter-spacing: 2.0px; color: #FFF; line-height: 1.08; }
  .header .subtitle { margin-top: 5px; font-size: 16px; font-weight: 600; letter-spacing: 1.3px; color: #E2E8F0; }
  .header .subtext { margin-top: 3px; font-size: 10.6px; font-weight: 500; letter-spacing: 2.1px; color: #94A3B8; }
  .reg-wrap { border: 1px solid #2A313C; border-radius: 8px; background: rgba(18, 22, 28, 0.92); overflow: hidden; }
  .reg-banner {
    background: linear-gradient(90deg, rgba(59,130,246,0.16), rgba(30,41,59,0.85) 50%, rgba(225,6,0,0.20));
    border-bottom: 1px solid #2A313C; padding: 6px 14px; text-align: center;
    font-size: 14.5px; font-weight: 800; letter-spacing: 1.5px; color: #F8FAFC;
  }
  .reg-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 10px 12px 11px; }
  .reg-box { border-radius: 6px; padding: 9px 13px; background: rgba(11, 14, 20, 0.86); }
  .reg-box.era2025 { border: 1px solid rgba(59, 130, 246, 0.55); box-shadow: inset 0 2px 0 #3B82F6; }
  .reg-box.era2026 { border: 1px solid rgba(225, 6, 0, 0.65); box-shadow: inset 0 2px 0 #E10600; }
  .reg-title { font-size: 13px; font-weight: 800; letter-spacing: 0.9px; padding-bottom: 5px; margin-bottom: 6px; border-bottom: 1px solid rgba(255,255,255,0.09); }
  .era2025 .reg-title { color: #60A5FA; } .era2026 .reg-title { color: #F59E0B; }
  .reg-list { list-style: none; display: flex; flex-direction: column; gap: 4.5px; font-size: 10.9px; line-height: 1.32; color: #CBD5E1; }
  .reg-list li { padding-left: 11px; text-indent: -11px; }
  .reg-list li strong { color: #FFF; font-weight: 700; }
  .era2025 .reg-list li::before { content: "• "; color: #3B82F6; font-weight: 900; }
  .era2026 .reg-list li::before { content: "• "; color: #E10600; font-weight: 900; }

  .grid25 {
    flex: 1; display: grid; grid-template-columns: repeat(5, 1fr); grid-template-rows: repeat(5, 1fr);
    gap: 9px; min-height: 0;
  }
  .card {
    background: rgba(17, 21, 27, 0.94); border: 1px solid #262D37; border-radius: 7px;
    padding: 8px 9px 7px; display: flex; flex-direction: column; justify-content: space-between;
    position: relative; overflow: hidden;
  }
  .card::before {
    content: ""; position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(31, 36, 43, 0.65) 1px, transparent 1px),
      linear-gradient(90deg, rgba(31, 36, 43, 0.65) 1px, transparent 1px);
    background-size: 16px 16px; pointer-events: none;
  }
  .card > * { position: relative; z-index: 1; }
  .card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 5px; }
  .card-title-wrap { display: flex; align-items: flex-start; gap: 6px; min-width: 0; }
  .card-num.num25 { font-family: "SF Mono", "JetBrains Mono", Menlo, monospace; font-size: 16.5px; font-weight: 800; line-height: 1; color: #FFF; flex-shrink: 0; }
  .card-meta { min-width: 0; }
  .card-name.name25 { font-size: 10.6px; font-weight: 800; letter-spacing: 0.3px; color: #FFF; line-height: 1.08; white-space: nowrap; }
  .card-sub.sub25 { margin-top: 2px; font-size: 8.6px; font-weight: 600; color: #94A3B8; letter-spacing: 0.25px; white-space: nowrap; }
  .flag { width: 25px; height: 17px; border-radius: 2px; border: 1px solid rgba(255,255,255,0.22); flex-shrink: 0; display: block; }
  .card-canvas { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; margin: 2px 0; }
  .track-svg { width: 100%; height: 100%; display: block; }
  .card-foot.foot25 {
    display: flex; align-items: center; justify-content: space-between;
    font-size: 8.6px; font-weight: 700; letter-spacing: 0.45px; color: #CBD5E1;
    border-top: 1px solid rgba(255,255,255,0.07); padding-top: 3.5px;
  }
  .foot-left { display: inline-flex; align-items: center; gap: 4px; }
  .foot-right { color: #94A3B8; font-weight: 700; font-family: "SF Mono", Menlo, monospace; }
  .drs-badge { font-family: "SF Mono", Menlo, monospace; font-size: 7.4px; font-weight: 700; color: #4ADE80; background: rgba(34,197,94,0.14); border: 1px solid rgba(74,222,128,0.4); border-radius: 3px; padding: 0.5px 3px; }
  .pit-badge { font-family: "SF Mono", Menlo, monospace; font-size: 7.4px; font-weight: 700; color: #FBBF24; background: rgba(245,158,11,0.12); border: 1px solid rgba(251,191,36,0.32); border-radius: 3px; padding: 0.5px 3px; }

  /* Balanced bottom 2-column footer strip (Panels 26 & 27) */
  .bottom-strip {
    display: grid; grid-template-columns: 1fr 1fr; gap: 12px; height: 222px; flex-shrink: 0;
  }
  .summary-card { border-color: #36404F; background: rgba(15, 19, 25, 0.96); padding: 9px 14px 8px; }
  .sum-head { font-size: 12px; font-weight: 800; letter-spacing: 1.0px; color: #F8FAFC; border-bottom: 1px solid rgba(225, 6, 0, 0.45); padding-bottom: 4px; margin-bottom: 4px; }
  .sum-body { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; }
  .sum-body svg { width: 100%; height: 100%; display: block; }
  .sum-caption { font-size: 9.8px; line-height: 1.3; color: #CBD5E1; text-align: center; border-top: 1px solid rgba(255,255,255,0.07); padding-top: 4px; }
  .spec-lines { font-size: 10px; line-height: 1.36; color: #CBD5E1; border-top: 1px solid rgba(255,255,255,0.07); padding-top: 4px; display: flex; flex-direction: column; gap: 1.5px; text-align: center; }

  .footer-bar {
    display: flex; align-items: center; justify-content: space-between;
    border-top: 1px solid rgba(255,255,255,0.10); padding-top: 7px;
    font-size: 10.2px; font-weight: 700; letter-spacing: 1.4px; color: #94A3B8;
  }
  .legend { display: inline-flex; align-items: center; gap: 14px; font-size: 9.2px; letter-spacing: 0.7px; }
  .lg-item { display: inline-flex; align-items: center; gap: 5px; }
  .sw-track { width: 14px; height: 3px; background: #FFF; box-shadow: 0 0 4px #E10600; display: inline-block; }
  .sw-pit { width: 14px; height: 3px; background: #F59E0B; display: inline-block; }
  .sw-drs { width: 14px; height: 3px; background: #4ADE80; display: inline-block; }
</style>
</head>
<body>
  <main class="poster">
    <header class="header">
      <h1>FORMULA 1 WORLD CIRCUITS &amp; TECHNICAL REGULATIONS</h1>
      <div class="subtitle">ALL 25 GRAND PRIX TRACKS &bull; 2025 VS 2026 REGULATION BREAKDOWN (DRS, ACTIVE AERO &amp; OVERRIDE)</div>
      <div class="subtext">COMPLETE 25-TRACK TECHNICAL DIRECTORY (2026 CALENDAR + IMOLA LEGACY) &bull; AERODYNAMIC &amp; ENERGY SYSTEMS COMPARISON</div>
    </header>

    <section class="reg-wrap">
      <div class="reg-banner">F1 REGULATIONS COMPARISON: 2025 VS 2026 (DRS vs ACTIVE AERO &amp; OVERRIDE)</div>
      <div class="reg-cols">
        <div class="reg-box era2025">
          <div class="reg-title">2025 REGULATIONS: DRS ERA</div>
          <ul class="reg-list">
            <li><strong>DRS (DRAG REDUCTION SYSTEM):</strong> Moveable rear wing flap opens an <span class="mono">85 mm</span> gap. Reduces aerodynamic drag to gain <span class="mono">+10–12 km/h</span> on straights.</li>
            <li><strong>ACTIVATION:</strong> Trailing car must be <span class="mono">&lt; 1.0 s</span> behind the car ahead at the Detection Point.</li>
            <li><strong>1-LAP RULE:</strong> DRS enabled after just 1 lap (Lap 2) following race start, safety car, or restart.</li>
            <li><strong>ZONES:</strong> Designated DRS zones per track with DRS lines; flap automatically closes upon braking.</li>
          </ul>
        </div>
        <div class="reg-box era2026">
          <div class="reg-title">2026 REGULATIONS: ACTIVE AERO &amp; OVERTAKE MODE (MOM)</div>
          <ul class="reg-list">
            <li><strong>ACTIVE AERODYNAMICS:</strong> Movable front and rear wings replace DRS for all cars.</li>
            <li><strong>CORNER MODE (Z-MODE):</strong> Maximum downforce configuration with wings engaged for grip in corners.</li>
            <li><strong>STRAIGHT MODE (X-MODE):</strong> Low-drag setting with wings flattened on designated straights for high top speed.</li>
            <li><strong>OVERTAKE MODE / MANUAL OVERRIDE (MOM):</strong> Chasing car (<span class="mono">&lt; 1.0 s</span>) unlocks <span class="mono">+350 kW</span> electrical boost (<span class="mono">+0.5 MJ</span> up to <span class="mono">337 km/h</span>); lead car derates from <span class="mono">290 km/h</span>.</li>
            <li><strong>NIMBLE CAR CONCEPT:</strong> Shorter (<span class="mono">-200 mm</span> to <span class="mono">3.4 m</span>), narrower (<span class="mono">-100 mm</span> to <span class="mono">1.9 m</span>), lighter (<span class="mono">-30 kg</span> to <span class="mono">768 kg</span>), <span class="mono">50/50</span> ICE/electrical split.</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="grid25">
      ${cardsHtml25}
    </section>

    <section class="bottom-strip">
      ${panel23}
      ${panel24}
    </section>

    <footer class="footer-bar">
      <span>FORMULA 1 WORLD CHAMPIONSHIP &bull; ALL 25 LOCKED TRACKS &bull; 2025–2026 TECHNICAL BLUEPRINT INFOGRAPHIC</span>
      <span class="legend">
        <span class="lg-item"><span class="sw-track"></span>1:1 CENTERLINE</span>
        <span class="lg-item"><span class="sw-pit"></span>PIT LANE</span>
        <span class="lg-item"><span class="sw-drs"></span>VERIFIED DRS ZONE</span>
      </span>
    </footer>
  </main>
</body>
</html>
`;

fs.mkdirSync(EXPORTS_DIR, { recursive: true });
fs.writeFileSync(HTML_OUT, html, "utf8");
fs.writeFileSync(HTML_OUT_25, html25, "utf8");
console.log(`[POSTER HTML] Wrote ${HTML_OUT} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
console.log(`[POSTER HTML] Wrote ${HTML_OUT_25} (${(Buffer.byteLength(html25) / 1024).toFixed(1)} KB)`);

const chrome = CHROME_CANDIDATES.find((c) => fs.existsSync(c));
if (!chrome) {
  throw new Error("No local Chrome/Brave binary found. Set CHROME_BIN.");
}
function renderPng(htmlFile, pngFile) {
  const res = spawnSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=2",
      "--window-size=1500,2000",
      `--screenshot=${pngFile}`,
      `file://${htmlFile}`,
    ],
    { stdio: "inherit" },
  );
  if (res.status !== 0 || !fs.existsSync(pngFile)) {
    throw new Error(`Chrome screenshot failed for ${pngFile} (exit ${res.status})`);
  }
  const stat = fs.statSync(pngFile);
  console.log(`[POSTER PNG] Wrote ${pngFile} (${(stat.size / 1024).toFixed(1)} KB)`);
}

if (!process.argv.includes("--only25") || !fs.existsSync(PNG_OUT)) {
  renderPng(HTML_OUT, PNG_OUT);
}
renderPng(HTML_OUT_25, PNG_OUT_25);
