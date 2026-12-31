#!/usr/bin/env bun
/**
 * Exports 25 standalone 1920x1080 dark blueprint map cards (PNG + standalone SVG)
 * into `exports/maps/<track_id>.png` and `exports/maps/<track_id>.svg`.
 *
 * Reads authentic 1:1 centerlines, Start/Finish (s=0), pit-lane boxes, corners,
 * and verified DRS zones directly from `public/models/tracks/f1/<id>/<id>_meta.json`.
 * Uses a single headless Chrome CDP session for crisp 2x rendering across all 25 maps.
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dir, "..");
const TRACKS_DIR = path.join(ROOT, "public", "models", "tracks", "f1");
const OUT_DIR = path.join(ROOT, "exports", "maps");
const TMP_HTML_DIR = path.join(OUT_DIR, ".tmp_html");

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN || "",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

const TRACKS_25 = [
  { num: "01", id: "bahrain", name: "SAKHIR", sub: "BAHRAIN", km: "5.412 KM", turns: "15", dir: "CLOCKWISE", shortDir: "CW", flag: "bh" },
  { num: "02", id: "jeddah", name: "JEDDAH CORNICHE", sub: "SAUDI ARABIA", km: "6.174 KM", turns: "27", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "sa" },
  { num: "03", id: "albert_park", name: "ALBERT PARK", sub: "AUSTRALIA", km: "5.278 KM", turns: "14", dir: "CLOCKWISE", shortDir: "CW", flag: "au" },
  { num: "04", id: "baku", name: "BAKU CITY CIRCUIT", sub: "AZERBAIJAN", km: "6.003 KM", turns: "20", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "az" },
  { num: "05", id: "imola", name: "IMOLA", sub: "ITALY", km: "4.909 KM", turns: "19", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "it" },
  { num: "06", id: "madring", name: "MADRING", sub: "SPAIN", km: "5.414 KM", turns: "22", dir: "CLOCKWISE", shortDir: "CW", flag: "es" },
  { num: "07", id: "miami", name: "MIAMI", sub: "USA", km: "5.412 KM", turns: "19", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "us" },
  { num: "08", id: "monaco", name: "MONACO", sub: "MONTE CARLO", km: "3.337 KM", turns: "19", dir: "CLOCKWISE", shortDir: "CW", flag: "mc" },
  { num: "09", id: "montreal", name: "MONTREAL", sub: "CANADA", km: "4.361 KM", turns: "14", dir: "CLOCKWISE", shortDir: "CW", flag: "ca" },
  { num: "10", id: "hungaroring", name: "HUNGARORING", sub: "HUNGARY", km: "4.381 KM", turns: "14", dir: "CLOCKWISE", shortDir: "CW", flag: "hu" },
  { num: "11", id: "red_bull_ring", name: "RED BULL RING", sub: "AUSTRIA", km: "4.318 KM", turns: "10", dir: "CLOCKWISE", shortDir: "CW", flag: "at" },
  { num: "12", id: "silverstone", name: "SILVERSTONE", sub: "GREAT BRITAIN", km: "5.891 KM", turns: "18", dir: "CLOCKWISE", shortDir: "CW", flag: "gb" },
  { num: "13", id: "spa_francorchamps", name: "SPA-FRANCORCHAMPS", sub: "BELGIUM", km: "7.004 KM", turns: "19", dir: "CLOCKWISE", shortDir: "CW", flag: "be" },
  { num: "14", id: "zandvoort", name: "ZANDVOORT", sub: "NETHERLANDS", km: "4.259 KM", turns: "14", dir: "CLOCKWISE", shortDir: "CW", flag: "nl" },
  { num: "15", id: "monza", name: "MONZA", sub: "ITALY", km: "5.793 KM", turns: "11", dir: "CLOCKWISE", shortDir: "CW", flag: "it" },
  { num: "16", id: "marina_bay", name: "MARINA BAY", sub: "SINGAPORE", km: "4.940 KM", turns: "19", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "sg" },
  { num: "17", id: "suzuka", name: "SUZUKA", sub: "JAPAN", km: "5.807 KM", turns: "18", dir: "FIGURE-8 CLOCKWISE", shortDir: "FIG-8 CW", flag: "jp" },
  { num: "18", id: "shanghai", name: "SHANGHAI", sub: "CHINA", km: "5.451 KM", turns: "16", dir: "CLOCKWISE", shortDir: "CW", flag: "cn" },
  { num: "19", id: "cota", name: "COTA", sub: "USA", km: "5.513 KM", turns: "20", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "us" },
  { num: "20", id: "mexico_city", name: "MEXICO CITY", sub: "MEXICO", km: "4.304 KM", turns: "17", dir: "CLOCKWISE", shortDir: "CW", flag: "mx" },
  { num: "21", id: "interlagos", name: "INTERLAGOS", sub: "BRAZIL", km: "4.309 KM", turns: "15", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "br" },
  { num: "22", id: "yas_marina", name: "YAS MARINA", sub: "ABU DHABI, UAE", km: "5.281 KM", turns: "16", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "ae" },
  { num: "23", id: "barcelona", name: "BARCELONA", sub: "SPAIN", km: "4.657 KM", turns: "14", dir: "CLOCKWISE", shortDir: "CW", flag: "es" },
  { num: "24", id: "las_vegas", name: "LAS VEGAS", sub: "USA", km: "6.201 KM", turns: "17", dir: "COUNTER-CLOCKWISE", shortDir: "CCW", flag: "us" },
  { num: "25", id: "lusail", name: "LUSAIL", sub: "QATAR", km: "5.419 KM", turns: "16", dir: "CLOCKWISE", shortDir: "CW", flag: "qa" },
];

function extractXZ(entry) {
  if (Array.isArray(entry)) return [Number(entry[0]), Number(entry.length >= 3 ? entry[2] : entry[1])];
  if (entry && Array.isArray(entry.pos)) return [Number(entry.pos[0]), Number(entry.pos.length >= 3 ? entry.pos[2] : entry.pos[1])];
  return [Number(entry?.x ?? 0), Number(entry?.z ?? entry?.y ?? 0)];
}

function flagSvg(code) {
  const s = (body) =>
    `<svg viewBox="0 0 36 24" width="42" height="28" style="border-radius:3px;border:1px solid rgba(255,255,255,0.24);display:block;flex-shrink:0" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  switch (code) {
    case "bh": return s(`<rect width="36" height="24" fill="#CE1126"/><polygon points="0,0 10,0 14,2.4 10,4.8 14,7.2 10,9.6 14,12 10,14.4 14,16.8 10,19.2 14,21.6 10,24 0,24" fill="#FFF"/>`);
    case "sa": return s(`<rect width="36" height="24" fill="#006C35"/><rect x="8" y="8" width="20" height="2.4" rx="1.2" fill="#FFF"/><rect x="11" y="12" width="14" height="1.5" rx="0.7" fill="#FFF"/><rect x="10" y="15.5" width="16" height="1.4" rx="0.7" fill="#FFF"/><circle cx="26.5" cy="16.2" r="1.4" fill="#FFF"/>`);
    case "au": return s(`<rect width="36" height="24" fill="#00008B"/><rect width="18" height="12" fill="#012169"/><path d="M0,0 L18,12 M18,0 L0,12" stroke="#FFF" stroke-width="2.4"/><path d="M0,0 L18,12 M18,0 L0,12" stroke="#C8102E" stroke-width="1.2"/><path d="M9,0 V12 M0,6 H18" stroke="#FFF" stroke-width="3.6"/><path d="M9,0 V12 M0,6 H18" stroke="#C8102E" stroke-width="2"/><circle cx="9" cy="18" r="2.2" fill="#FFF"/><circle cx="27" cy="6" r="1.3" fill="#FFF"/><circle cx="31" cy="11" r="1.3" fill="#FFF"/><circle cx="27" cy="17" r="1.5" fill="#FFF"/><circle cx="23" cy="12" r="1.2" fill="#FFF"/>`);
    case "az": return s(`<rect width="36" height="8" fill="#00B5E2"/><rect y="8" width="36" height="8" fill="#EF3340"/><rect y="16" width="36" height="8" fill="#509E2F"/><circle cx="17.5" cy="12" r="2.8" fill="#FFF"/><circle cx="18.3" cy="12" r="2.2" fill="#EF3340"/><circle cx="21" cy="12" r="1" fill="#FFF"/>`);
    case "it": return s(`<rect width="12" height="24" fill="#009246"/><rect x="12" width="12" height="24" fill="#FFF"/><rect x="24" width="12" height="24" fill="#CE2B37"/>`);
    case "es": return s(`<rect width="36" height="24" fill="#AA151B"/><rect y="6" width="36" height="12" fill="#F1BF00"/><rect x="8.5" y="9.2" width="4.2" height="5.6" rx="1" fill="#AA151B" stroke="#854D0E" stroke-width="0.6"/><circle cx="10.6" cy="11.8" r="1.1" fill="#F1BF00"/>`);
    case "us": return s(`<rect width="36" height="24" fill="#FFF"/>${[0,2,4,6,8,10,12].map(i=>`<rect y="${(i*24/13).toFixed(2)}" width="36" height="${(24/13).toFixed(2)}" fill="#B22234"/>`).join("")}<rect width="15" height="12.92" fill="#3C3B6E"/>${[2.2,5.0,7.8,10.6].map(y=>[2.5,6.0,9.5,12.8].map(x=>`<circle cx="${x}" cy="${y}" r="0.65" fill="#FFF"/>`).join("")).join("")}`);
    case "mc": return s(`<rect width="36" height="12" fill="#CE1126"/><rect y="12" width="36" height="12" fill="#FFF"/>`);
    case "ca": return s(`<rect width="9" height="24" fill="#FF0000"/><rect x="9" width="18" height="24" fill="#FFF"/><rect x="27" width="9" height="24" fill="#FF0000"/><path d="M18,5.5 L19.4,9.5 L22,8.5 L20.8,12 L23.5,13 L20,14.5 L20.5,16.5 L18.5,16 L18.5,19 H17.5 V16 L15.5,16.5 L16,14.5 L12.5,13 L15.2,12 L14,8.5 L16.6,9.5 Z" fill="#FF0000"/>`);
    case "hu": return s(`<rect width="36" height="8" fill="#CD2A3E"/><rect y="8" width="36" height="8" fill="#FFF"/><rect y="16" width="36" height="8" fill="#436F4D"/>`);
    case "at": return s(`<rect width="36" height="8" fill="#ED2939"/><rect y="8" width="36" height="8" fill="#FFF"/><rect y="16" width="36" height="8" fill="#ED2939"/>`);
    case "gb": return s(`<rect width="36" height="24" fill="#012169"/><path d="M0,0 L36,24 M36,0 L0,24" stroke="#FFF" stroke-width="5"/><path d="M0,0 L36,24 M36,0 L0,24" stroke="#C8102E" stroke-width="2.4"/><path d="M18,0 V24 M0,12 H36" stroke="#FFF" stroke-width="7.2"/><path d="M18,0 V24 M0,12 H36" stroke="#C8102E" stroke-width="4.2"/>`);
    case "be": return s(`<rect width="12" height="24" fill="#111"/><rect x="12" width="12" height="24" fill="#FAE042"/><rect x="24" width="12" height="24" fill="#ED2939"/>`);
    case "nl": return s(`<rect width="36" height="8" fill="#AE1C28"/><rect y="8" width="36" height="8" fill="#FFF"/><rect y="16" width="36" height="8" fill="#21468B"/>`);
    case "sg": return s(`<rect width="36" height="12" fill="#EF3340"/><rect y="12" width="36" height="12" fill="#FFF"/><circle cx="8" cy="6" r="3.6" fill="#FFF"/><circle cx="9.2" cy="6" r="3.0" fill="#EF3340"/><circle cx="12.5" cy="4.2" r="0.6" fill="#FFF"/><circle cx="14.2" cy="5.5" r="0.6" fill="#FFF"/><circle cx="13.5" cy="7.6" r="0.6" fill="#FFF"/><circle cx="11.2" cy="7.6" r="0.6" fill="#FFF"/><circle cx="10.6" cy="5.5" r="0.6" fill="#FFF"/>`);
    case "jp": return s(`<rect width="36" height="24" fill="#FFF"/><circle cx="18" cy="12" r="6.8" fill="#BC002D"/>`);
    case "cn": return s(`<rect width="36" height="24" fill="#DE2910"/><circle cx="7" cy="6.8" r="2.7" fill="#FFDE00"/><circle cx="12.5" cy="3.2" r="0.9" fill="#FFDE00"/><circle cx="14.4" cy="5.8" r="0.9" fill="#FFDE00"/><circle cx="14.0" cy="9.0" r="0.9" fill="#FFDE00"/><circle cx="11.8" cy="11.2" r="0.9" fill="#FFDE00"/>`);
    case "mx": return s(`<rect width="12" height="24" fill="#006847"/><rect x="12" width="12" height="24" fill="#FFF"/><rect x="24" width="12" height="24" fill="#CE1126"/><circle cx="18" cy="12" r="2.6" fill="#8D5524"/><path d="M16.2,13.6 Q18,15 19.8,13.6" stroke="#006847" stroke-width="1" fill="none"/>`);
    case "br": return s(`<rect width="36" height="24" fill="#009739"/><polygon points="18,3 32,12 18,21 4,12" fill="#FEDD00"/><circle cx="18" cy="12" r="5" fill="#012169"/><path d="M13.3,11.3 Q18,9.8 22.8,12.7" stroke="#FFF" stroke-width="1.2" fill="none"/>`);
    case "ae": return s(`<rect x="9" width="27" height="8" fill="#00732F"/><rect x="9" y="8" width="27" height="8" fill="#FFF"/><rect x="9" y="16" width="27" height="8" fill="#000"/><rect width="9" height="24" fill="#FF0000"/>`);
    case "qa": {
      const teeth = [];
      for (let i = 0; i < 9; i++) {
        teeth.push(`10,${((i * 24) / 9).toFixed(2)} 14.5,${(((i + 0.5) * 24) / 9).toFixed(2)}`);
      }
      return s(`<rect width="36" height="24" fill="#8A1538"/><polygon points="0,0 ${teeth.join(" ")} 10,24 0,24" fill="#FFF"/>`);
    }
    default: return s(`<rect width="36" height="24" fill="#334155"/>`);
  }
}

function buildMapSvg(track) {
  const metaPath = path.join(TRACKS_DIR, track.id, `${track.id}_meta.json`);
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const rawArr = Array.isArray(meta.spline) && meta.spline.length >= 20
    ? meta.spline
    : Array.isArray(meta.racingLine) && meta.racingLine.length >= 20
      ? meta.racingLine
      : [];
  const pts = rawArr.map(extractXZ);
  const progress = rawArr.map((entry, idx) =>
    typeof entry?.p === "number" ? entry.p : idx / Math.max(1, rawArr.length - 1),
  );
  const pitBoxes = Array.isArray(meta.pitLane?.boxes)
    ? meta.pitLane.boxes.map((b) => extractXZ(b?.pos ?? b)).filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z))
    : [];
  const drsZones = Array.isArray(meta.drsZones)
    ? meta.drsZones.filter((z) => z && typeof z.startProgress === "number" && typeof z.endProgress === "number")
    : [];
  const corners = Array.isArray(meta.corners)
    ? meta.corners.filter((c) => c && typeof c.progress === "number" && typeof c.number === "number")
    : [];

  const vw = 620;
  const vh = 480;
  const pad = 42;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const bw = Math.max(maxX - minX, 1);
  const bh = Math.max(maxZ - minZ, 1);
  const scale = Math.min((vw - pad * 2) / bw, (vh - pad * 2) / bh);
  const offX = (vw - bw * scale) * 0.5;
  const offZ = (vh - bh * scale) * 0.5;
  const toSvg = ([x, z]) => [offX + (x - minX) * scale, offZ + (z - minZ) * scale];
  const mapped = pts.map(toSvg);
  const n = mapped.length;

  const dMain = mapped.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ") + " Z";

  let pitSvg = "";
  if (pitBoxes.length >= 2) {
    const pm = pitBoxes.map(toSvg);
    const dPit = pm.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    pitSvg = `<path d="${dPit}" fill="none" stroke="#F59E0B" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>`;
  }

  let drsSvg = "";
  if (drsZones.length > 0) {
    const parts = [];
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
      for (const seg of segs) {
        const d = seg.map((item, idx) => `${idx === 0 ? "M" : "L"}${item.pt[0].toFixed(1)},${item.pt[1].toFixed(1)}`).join(" ");
        parts.push(`<path d="${d}" fill="none" stroke="#22C55E" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" opacity="0.28"/>`);
        parts.push(`<path d="${d}" fill="none" stroke="#4ADE80" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>`);
      }
    }
    drsSvg = parts.join("");
  }

  // Start / Finish marker at s = 0
  const p0 = mapped[0];
  const pn = mapped[Math.min(4, n - 1)];
  const pp = mapped[(n - Math.min(4, n - 1)) % n];
  let tx = pn[0] - pp[0], ty = pn[1] - pp[1];
  const tl = Math.hypot(tx, ty) || 1;
  tx /= tl; ty /= tl;
  const nx = -ty, ny = tx;
  const sfHalf = 11;
  const sfx1 = p0[0] - nx * sfHalf, sfy1 = p0[1] - ny * sfHalf;
  const sfx2 = p0[0] + nx * sfHalf, sfy2 = p0[1] + ny * sfHalf;

  // Two directional arrows (at 4% and 52% of lap)
  const arrows = [0.045, 0.52].map((frac) => {
    const ai = Math.max(1, Math.floor(n * frac));
    const pa = mapped[ai];
    const p1 = mapped[(ai - 2 + n) % n];
    const p2 = mapped[(ai + 2) % n];
    let ax = p2[0] - p1[0], ay = p2[1] - p1[1];
    const al = Math.hypot(ax, ay) || 1;
    ax /= al; ay /= al;
    const anx = -ay, any = ax;
    return `<polygon points="${(pa[0]+ax*8).toFixed(1)},${(pa[1]+ay*8).toFixed(1)} ${(pa[0]-ax*5+anx*5.5).toFixed(1)},${(pa[1]-ay*5+any*5.5).toFixed(1)} ${(pa[0]-ax*5-anx*5.5).toFixed(1)},${(pa[1]-ay*5-any*5.5).toFixed(1)}" fill="#FFFFFF" stroke="#E10600" stroke-width="1.2"/>`;
  }).join("");

  // Non-overlapping turn number badges (only where meta.corners[] exists)
  const badges = [];
  for (const c of corners) {
    const cp = ((c.progress % 1) + 1) % 1;
    let bestIdx = 0, bestDiff = 9;
    for (let i = 0; i < n; i++) {
      const diff = Math.abs(progress[i] - cp);
      if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
    }
    const p = mapped[bestIdx];
    const pa = mapped[(bestIdx - 2 + n) % n];
    const pb = mapped[(bestIdx + 2) % n];
    let cx = pb[0] - pa[0], cy = pb[1] - pa[1];
    const cl = Math.hypot(cx, cy) || 1;
    cx /= cl; cy /= cl;
    const bx = Math.max(18, Math.min(vw - 18, p[0] - cy * 18));
    const by = Math.max(18, Math.min(vh - 18, p[1] + cx * 18));
    badges.push({ num: c.number, x: bx, y: by });
  }
  // Iterative repulsion pass so no two badges overlap (< 20px)
  for (let iter = 0; iter < 12; iter++) {
    for (let i = 0; i < badges.length; i++) {
      for (let j = i + 1; j < badges.length; j++) {
        const dx = badges[j].x - badges[i].x;
        const dy = badges[j].y - badges[i].y;
        const d = Math.hypot(dx, dy) || 0.1;
        if (d < 21) {
          const push = (21 - d) * 0.5;
          const ux = dx / d, uy = dy / d;
          badges[i].x = Math.max(18, Math.min(vw - 18, badges[i].x - ux * push));
          badges[i].y = Math.max(18, Math.min(vh - 18, badges[i].y - uy * push));
          badges[j].x = Math.max(18, Math.min(vw - 18, badges[j].x + ux * push));
          badges[j].y = Math.max(18, Math.min(vh - 18, badges[j].y + uy * push));
        }
      }
    }
  }
  const badgeSvg = badges.map((b) =>
    `<g><circle cx="${b.x.toFixed(1)}" cy="${b.y.toFixed(1)}" r="8.5" fill="#0B0E14" stroke="#E2E8F0" stroke-width="1"/><text x="${b.x.toFixed(1)}" y="${(b.y + 3).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-size="8" font-weight="700" font-family="SF Mono, Menlo, monospace">${b.num}</text></g>`
  ).join("");

  const fid = `g-${track.id}`;
  const svg = `<svg viewBox="0 0 ${vw} ${vh}" width="${vw}" height="${vh}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;display:block">
  <defs>
    <filter id="${fid}" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="4" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <path d="${dMain}" fill="none" stroke="#E10600" stroke-width="11" stroke-linejoin="round" stroke-linecap="round" opacity="0.38" filter="url(#${fid})"/>
  <path d="${dMain}" fill="none" stroke="#E10600" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>
  ${drsSvg}
  <path d="${dMain}" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>
  ${pitSvg}
  <line x1="${sfx1.toFixed(1)}" y1="${sfy1.toFixed(1)}" x2="${sfx2.toFixed(1)}" y2="${sfy2.toFixed(1)}" stroke="#0B0E14" stroke-width="6.5"/>
  <line x1="${sfx1.toFixed(1)}" y1="${sfy1.toFixed(1)}" x2="${sfx2.toFixed(1)}" y2="${sfy2.toFixed(1)}" stroke="#FFFFFF" stroke-width="4.2" stroke-dasharray="3.6,3.6"/>
  ${arrows}
  ${badgeSvg}
</svg>`;

  return { svg, drsCount: drsZones.length, cornerCount: corners.length, elevDelta: meta.elevationDeltaM ?? null };
}

function buildHtml(track, info) {
  const drsLabel = info.drsCount > 0 ? `${info.drsCount} VERIFIED` : "ACTIVE AERO READY";
  const drsColor = info.drsCount > 0 ? "#4ADE80" : "#F59E0B";
  const elevText = info.elevDelta != null ? `${Number(info.elevDelta).toFixed(1)} m` : "—";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 960px; height: 540px; overflow: hidden;
    background: #121417; color: #F8FAFC;
    font-family: "SF Pro Display", "Inter", "Helvetica Neue", Arial, sans-serif;
  }
  .card {
    width: 960px; height: 540px; padding: 18px 20px;
    display: grid; grid-template-columns: 64% 36%; gap: 16px;
    background: radial-gradient(circle at 30% 20%, rgba(225,6,0,0.09), transparent 60%), #121417;
    position: relative;
  }
  .card::before {
    content: ""; position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(31,36,43,0.52) 1px, transparent 1px),
      linear-gradient(90deg, rgba(31,36,43,0.52) 1px, transparent 1px);
    background-size: 24px 24px; pointer-events: none;
  }
  .card > * { position: relative; z-index: 1; }
  .canvas-box {
    border: 1px solid #2A313C; border-radius: 10px;
    background: rgba(14,17,22,0.86); padding: 10px;
    display: flex; align-items: center; justify-content: center;
    position: relative;
  }
  .badge-tl {
    position: absolute; top: 12px; left: 14px;
    font-size: 9.5px; font-weight: 800; letter-spacing: 1.4px; color: #94A3B8;
  }
  .side {
    display: flex; flex-direction: column; justify-content: space-between;
    border: 1px solid #2A313C; border-radius: 10px;
    background: rgba(14,17,22,0.94); padding: 16px 18px;
  }
  .top-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .num { font-family: "SF Mono", Menlo, monospace; font-size: 13px; font-weight: 800; color: #E10600; letter-spacing: 1.4px; }
  .title { font-size: 22px; font-weight: 900; letter-spacing: 0.7px; line-height: 1.08; color: #FFF; margin-top: 2px; }
  .sub { font-size: 11px; font-weight: 600; letter-spacing: 1.2px; color: #94A3B8; margin-top: 4px; }
  .specs {
    display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
    border-top: 1px solid rgba(255,255,255,0.09); border-bottom: 1px solid rgba(255,255,255,0.09);
    padding: 12px 0;
  }
  .stat { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 6px; padding: 7px 10px; }
  .stat-k { font-size: 8.5px; font-weight: 700; letter-spacing: 1.1px; color: #94A3B8; }
  .stat-v { font-family: "SF Mono", Menlo, monospace; font-size: 14px; font-weight: 800; color: #FFF; margin-top: 2px; }
  .legend { display: flex; flex-direction: column; gap: 6px; font-size: 10.5px; color: #CBD5E1; }
  .lg-title { font-size: 9px; font-weight: 800; letter-spacing: 1.2px; color: #94A3B8; margin-bottom: 2px; }
  .lg-row { display: flex; align-items: center; gap: 8px; }
  .sw { width: 18px; height: 3.5px; border-radius: 2px; display: inline-block; flex-shrink: 0; }
  .notes {
    background: rgba(225,6,0,0.08); border: 1px solid rgba(225,6,0,0.35);
    border-radius: 7px; padding: 9px 11px; font-size: 9.8px; line-height: 1.38; color: #E2E8F0;
  }
  .notes strong { color: #FFF; }
  .notes .hdr { font-size: 8.8px; font-weight: 800; letter-spacing: 1.1px; color: #F59E0B; margin-bottom: 3px; }
</style>
</head>
<body>
  <div class="card">
    <div class="canvas-box">
      <div class="badge-tl">1:1 BLUEPRINT &bull; ${track.id.toUpperCase()}</div>
      ${info.svg}
    </div>
    <div class="side">
      <div>
        <div class="top-row">
          <div>
            <div class="num">CIRCUIT ${track.num} / 25</div>
            <div class="title">${track.name}</div>
            <div class="sub">${track.sub} &bull; ${track.dir}</div>
          </div>
          ${flagSvg(track.flag)}
        </div>
      </div>

      <div class="specs">
        <div class="stat"><div class="stat-k">LAP LENGTH</div><div class="stat-v">${track.km}</div></div>
        <div class="stat"><div class="stat-k">CORNERS</div><div class="stat-v">${track.turns} TURNS</div></div>
        <div class="stat"><div class="stat-k">ELEVATION &Delta;</div><div class="stat-v">${elevText}</div></div>
        <div class="stat"><div class="stat-k">DRS ZONES</div><div class="stat-v" style="font-size:10.5px;color:${drsColor};margin-top:5px">${drsLabel}</div></div>
      </div>

      <div class="legend">
        <div class="lg-title">MAP LEGEND</div>
        <div class="lg-row"><span class="sw" style="background:#FFF;box-shadow:0 0 5px #E10600"></span>1:1 Uniform-Scale Centerline</div>
        <div class="lg-row"><span class="sw" style="background:repeating-linear-gradient(90deg,#FFF 0 4px,#0B0E14 4px 8px);border:1px solid #475569"></span>Start / Finish Line (s = 0)</div>
        <div class="lg-row"><span class="sw" style="background:#F59E0B"></span>Pit Lane (from pitLane.boxes)</div>
        ${info.drsCount > 0 ? `<div class="lg-row"><span class="sw" style="background:#4ADE80"></span>Verified 2025 DRS Zones (${info.drsCount})</div>` : ""}
        ${info.cornerCount > 0 ? `<div class="lg-row"><span style="width:14px;height:14px;border-radius:50%;border:1px solid #E2E8F0;display:inline-flex;align-items:center;justify-content:center;font-size:8px;font-family:SF Mono,monospace;margin:0 2px">1</span>Corner Numbers (meta.corners)</div>` : ""}
      </div>

      <div class="notes">
        <div class="hdr">2025 DRS VS 2026 ACTIVE AERO</div>
        <div><strong>2025:</strong> Rear flap opens 85 mm (+10–12 km/h) when &lt; 1.0 s at Detection Point.</div>
        <div style="margin-top:3px"><strong>2026:</strong> Z-Mode (corners) / X-Mode (straights) + MOM (+350 kW up to 337 km/h).</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(TMP_HTML_DIR, { recursive: true });

  // First write all 25 standalone SVGs and temporary HTML wrappers
  const items = [];
  for (const track of TRACKS_25) {
    const info = buildMapSvg(track);
    fs.writeFileSync(path.join(OUT_DIR, `${track.id}.svg`), info.svg, "utf8");
    const htmlFile = path.join(TMP_HTML_DIR, `${track.id}.html`);
    fs.writeFileSync(htmlFile, buildHtml(track, info), "utf8");
    items.push({ track, htmlFile, pngFile: path.join(OUT_DIR, `${track.id}.png`) });
  }
  console.log(`[MAPS] Wrote ${items.length} standalone SVGs to exports/maps/`);

  // Render all 25 PNGs via a single headless Chrome CDP session
  const chrome = CHROME_CANDIDATES.find((c) => fs.existsSync(c));
  if (!chrome) throw new Error("No local Chrome/Brave binary found.");
  const port = 9333 + Math.floor(Math.random() * 200);
  const proc = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      `--remote-debugging-port=${port}`,
      "--window-size=960,540",
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 150));
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`);
        if (res.ok) { targets = await res.json(); break; }
      } catch {}
    }
    if (!targets || targets.length === 0) throw new Error("Failed to connect to Chrome CDP.");
    const wsUrl = targets[0].webSocketDebuggerUrl;
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let nextId = 1;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    await send("Emulation.setDeviceMetricsOverride", {
      width: 960, height: 540, deviceScaleFactor: 2, mobile: false,
    });
    await send("Page.enable");

    for (const item of items) {
      await send("Page.navigate", { url: `file://${item.htmlFile}` });
      await new Promise((r) => setTimeout(r, 180));
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(item.pngFile, Buffer.from(data, "base64"));
    }
    ws.close();
    console.log(`[MAPS] Exported ${items.length} crisp 1920x1080 PNG maps to exports/maps/`);
  } finally {
    proc.kill();
    fs.rmSync(TMP_HTML_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
