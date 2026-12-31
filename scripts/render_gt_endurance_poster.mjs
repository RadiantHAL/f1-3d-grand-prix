#!/usr/bin/env bun
/**
 * Programmatic HTML/SVG poster exporter for all 24 Endurance & GT circuits
 * matching the user's reference layout (`ENDURANCE & GT MAX CIRCUITS`).
 *
 * Reads every circuit centerline & pit lane directly from `public/models/tracks/** /*_meta.json`
 * using a SINGLE UNIFORM scale factor so zero tracks are stretched or distorted.
 * Exports 3000x4000 PNG (`deviceScaleFactor: 2`) to `exports/gt_endurance_24_circuits_final.png`.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dir, "..");
const TRACKS_DIR = path.join(ROOT, "public", "models", "tracks");
const EXPORTS_DIR = path.join(ROOT, "exports");
const HTML_OUT = path.join(EXPORTS_DIR, "gt_endurance_24_circuits.html");
const PNG_OUT = path.join(EXPORTS_DIR, "gt_endurance_24_circuits_final.png");

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN || "",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

const CIRCUITS = [
  { num: "01", name: "LE MANS", meta: "endurance/le_mans/le_mans_meta.json", km: "13.626 KM", turns: "38T", dir: "CW", cc: "FR" },
  { num: "02", name: "DAYTONA", meta: "endurance/daytona_road/daytona_road_meta.json", km: "5.729 KM", turns: "12T", dir: "CCW", cc: "US" },
  { num: "03", name: "SEBRING", meta: "endurance/sebring/sebring_meta.json", km: "6.019 KM", turns: "17T", dir: "CW", cc: "US" },
  { num: "04", name: "SPA", meta: "f1/spa_francorchamps/spa_francorchamps_meta.json", km: "7.004 KM", turns: "19T", dir: "CW", cc: "BE" },
  { num: "05", name: "NORDSCHLEIFE", meta: "endurance/nordschleife/nordschleife_meta.json", km: "20.832 KM", turns: "170T", dir: "CW", cc: "DE" },
  { num: "06", name: "FUJI SPEEDWAY", meta: "endurance/fuji/fuji_meta.json", km: "4.563 KM", turns: "16T", dir: "CW", cc: "JP" },
  { num: "07", name: "ROAD ATLANTA", meta: "endurance/road_atlanta/road_atlanta_meta.json", km: "4.088 KM", turns: "12T", dir: "CW", cc: "US" },
  { num: "08", name: "WATKINS GLEN", meta: "gt/watkins_glen/watkins_glen_meta.json", km: "5.472 KM", turns: "11T", dir: "CW", cc: "US" },
  { num: "09", name: "ROAD AMERICA", meta: "gt/road_america/road_america_meta.json", km: "6.515 KM", turns: "14T", dir: "CW", cc: "US" },
  { num: "10", name: "BATHURST", meta: "gt/bathurst/bathurst_meta.json", km: "6.213 KM", turns: "23T", dir: "CCW", cc: "AU" },
  { num: "11", name: "NURBURGRING GP", meta: "gt/nurburgring_gp/nurburgring_gp_meta.json", km: "5.148 KM", turns: "15T", dir: "CW", cc: "DE" },
  { num: "12", name: "LAGUNA SECA", meta: "gt/laguna_seca/laguna_seca_meta.json", km: "3.602 KM", turns: "11T", dir: "CCW", cc: "US" },
  { num: "13", name: "BRANDS HATCH", meta: "gt/brands_hatch/brands_hatch_meta.json", km: "3.916 KM", turns: "9T", dir: "CW", cc: "GB" },
  { num: "14", name: "DONINGTON PARK", meta: "gt/donington_park/donington_park_meta.json", km: "4.020 KM", turns: "12T", dir: "CW", cc: "GB" },
  { num: "15", name: "MISANO", meta: "gt/misano/misano_meta.json", km: "4.226 KM", turns: "16T", dir: "CW", cc: "IT" },
  { num: "16", name: "KYALAMI", meta: "gt/kyalami/kyalami_meta.json", km: "4.522 KM", turns: "16T", dir: "CCW", cc: "ZA" },
  { num: "17", name: "HOCKENHEIMRING", meta: "gt/hockenheimring/hockenheimring_meta.json", km: "4.574 KM", turns: "17T", dir: "CW", cc: "DE" },
  { num: "18", name: "PORTIMAO", meta: "gt/portimao/portimao_meta.json", km: "4.653 KM", turns: "15T", dir: "CW", cc: "PT" },
  { num: "19", name: "PAUL RICARD", meta: "gt/paul_ricard/paul_ricard_meta.json", km: "5.842 KM", turns: "15T", dir: "CW", cc: "FR" },
  { num: "20", name: "MONZA", meta: "f1/monza/monza_meta.json", km: "5.793 KM", turns: "11T", dir: "CW", cc: "IT" },
  { num: "21", name: "IMOLA", meta: "f1/imola/imola_meta.json", km: "4.909 KM", turns: "19T", dir: "CCW", cc: "IT" },
  { num: "22", name: "SILVERSTONE", meta: "f1/silverstone/silverstone_meta.json", km: "5.891 KM", turns: "18T", dir: "CW", cc: "GB" },
  { num: "23", name: "SUZUKA", meta: "f1/suzuka/suzuka_meta.json", km: "5.807 KM", turns: "18T", dir: "CW", cc: "JP" },
  { num: "24", name: "INTERLAGOS", meta: "f1/interlagos/interlagos_meta.json", km: "4.309 KM", turns: "15T", dir: "CCW", cc: "BR" },
];

function flagSvg(cc) {
  switch (cc) {
    case "FR": return `<svg viewBox="0 0 30 20"><rect width="10" height="20" fill="#0055A4"/><rect x="10" width="10" height="20" fill="#FFFFFF"/><rect x="20" width="10" height="20" fill="#EF4135"/></svg>`;
    case "BE": return `<svg viewBox="0 0 30 20"><rect width="10" height="20" fill="#111111"/><rect x="10" width="10" height="20" fill="#FDDA24"/><rect x="20" width="10" height="20" fill="#EF3340"/></svg>`;
    case "DE": return `<svg viewBox="0 0 30 20"><rect width="30" height="7" fill="#111111"/><rect y="7" width="30" height="6" fill="#DD0000"/><rect y="13" width="30" height="7" fill="#FFCE00"/></svg>`;
    case "IT": return `<svg viewBox="0 0 30 20"><rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#FFFFFF"/><rect x="20" width="10" height="20" fill="#CE2B37"/></svg>`;
    case "JP": return `<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#FFFFFF"/><circle cx="15" cy="10" r="6" fill="#BC002D"/></svg>`;
    case "PT": return `<svg viewBox="0 0 30 20"><rect width="12" height="20" fill="#006600"/><rect x="12" width="18" height="20" fill="#FF0000"/><circle cx="12" cy="10" r="4" fill="#FFCC00"/></svg>`;
    case "BR": return `<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#009B3A"/><polygon points="15,2 28,10 15,18 2,10" fill="#FEDF00"/><circle cx="15" cy="10" r="4.2" fill="#002776"/></svg>`;
    case "ZA": return `<svg viewBox="0 0 30 20"><rect width="30" height="10" fill="#E03C31"/><rect y="10" width="30" height="10" fill="#001489"/><path d="M0,0 L12,10 L0,20" fill="#111" stroke="#FFB81C" stroke-width="2"/><path d="M0,0 L14,10 L30,10 M0,20 L14,10" fill="none" stroke="#007749" stroke-width="3.2"/></svg>`;
    case "GB": return `<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#012169"/><path d="M0,0 L30,20 M30,0 L0,20" stroke="#FFF" stroke-width="3.6"/><path d="M0,0 L30,20 M30,0 L0,20" stroke="#C8102E" stroke-width="1.8"/><path d="M15,0 V20 M0,10 H30" stroke="#FFF" stroke-width="5.2"/><path d="M15,0 V20 M0,10 H30" stroke="#C8102E" stroke-width="2.8"/></svg>`;
    case "AU": return `<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#00008B"/><rect width="14" height="10" fill="#012169"/><path d="M0,0 L14,10 M14,0 L0,10" stroke="#FFF" stroke-width="2"/><path d="M7,0 V10 M0,5 H14" stroke="#FFF" stroke-width="2.6"/><path d="M7,0 V10 M0,5 H14" stroke="#C8102E" stroke-width="1.4"/><circle cx="22" cy="6" r="1.1" fill="#FFF"/><circle cx="25" cy="10" r="1.1" fill="#FFF"/><circle cx="21" cy="14" r="1.2" fill="#FFF"/><circle cx="8" cy="15" r="1.6" fill="#FFF"/></svg>`;
    case "US": return `<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#B22234"/>${[2,6,10,14,18].map(y=>`<rect y="${y}" width="30" height="2" fill="#FFF"/>`).join("")}<rect width="13" height="11" fill="#3C3B6E"/><circle cx="4" cy="3.5" r="1" fill="#FFF"/><circle cx="9" cy="3.5" r="1" fill="#FFF"/><circle cx="6.5" cy="6" r="1" fill="#FFF"/><circle cx="4" cy="8.5" r="1" fill="#FFF"/><circle cx="9" cy="8.5" r="1" fill="#FFF"/></svg>`;
    default: return `<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#334155"/></svg>`;
  }
}

function buildTrackSvg(metaPath) {
  const full = path.join(TRACKS_DIR, metaPath);
  const meta = JSON.parse(fs.readFileSync(full, "utf8"));
  const arr = meta.spline || meta.centerline || meta.racingLine || meta.points || [];
  const rawPts = arr
    .map((s) => (Array.isArray(s) ? [Number(s[0]), Number(s[2] ?? s[1])] : s?.pos ? [Number(s.pos[0]), Number(s.pos[2])] : s?.position ? [Number(s.position[0]), Number(s.position[2])] : null))
    .filter(Boolean);
  if (rawPts.length < 3) {
    throw new Error(`No centerline points found in ${metaPath} (keys: ${Object.keys(meta).join(",")})`);
  }
  const pitRaw = (meta.pitLane?.centerline || meta.pitLane?.path || [])
    .map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[2] ?? p[1])] : p?.pos ? [Number(p.pos[0]), Number(p.pos[2])] : null))
    .filter(Boolean);
  const allPts = [...rawPts, ...pitRaw];
  const xs = allPts.map((p) => p[0]);
  const zs = allPts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const W = 310, H = 195, PAD = 22;
  const bw = Math.max(maxX - minX, 1);
  const bh = Math.max(maxZ - minZ, 1);
  const scale = Math.min((W - 2 * PAD) / bw, (H - 2 * PAD) / bh);
  const ox = (W - bw * scale) / 2 - minX * scale;
  const oy = (H - bh * scale) / 2 - minZ * scale;
  const tx = (x) => ox + x * scale;
  const tz = (z) => oy + z * scale;

  const mainD = rawPts
    .map((p, i) => `${i === 0 ? "M" : "L"}${tx(p[0]).toFixed(1)},${tz(p[1]).toFixed(1)}`)
    .join(" ") + " Z";
  const pitD = pitRaw.length >= 2
    ? pitRaw.map((p, i) => `${i === 0 ? "M" : "L"}${tx(p[0]).toFixed(1)},${tz(p[1]).toFixed(1)}`).join(" ")
    : "";

  const p0 = rawPts[0];
  const p1 = rawPts[Math.min(3, rawPts.length - 1)];
  const dx = tx(p1[0]) - tx(p0[0]);
  const dy = tz(p1[1]) - tz(p0[1]);
  const ll = Math.hypot(dx, dy) || 1;
  const nx = -dy / ll, ny = dx / ll;
  const sx = tx(p0[0]), sy = tz(p0[1]);
  const sf = `<line x1="${(sx - nx * 8).toFixed(1)}" y1="${(sy - ny * 8).toFixed(1)}" x2="${(sx + nx * 8).toFixed(1)}" y2="${(sy + ny * 8).toFixed(1)}" stroke="#F8FAFC" stroke-width="4" stroke-dasharray="2.5,2.5"/>`;

  return `<svg viewBox="0 0 ${W} ${H}" class="track-svg" xmlns="http://www.w3.org/2000/svg">
    <path d="${mainD}" fill="none" stroke="rgba(56,189,248,0.28)" stroke-width="8.5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${mainD}" fill="none" stroke="#FFFFFF" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>
    ${pitD ? `<path d="${pitD}" fill="none" stroke="#F59E0B" stroke-width="2.2" stroke-linecap="round" opacity="0.95"/>` : ""}
    ${sf}
  </svg>`;
}

const cardsHtml = CIRCUITS.map((c) => `
  <section class="cell">
    <span class="tick tl"></span><span class="tick tr"></span><span class="tick bl"></span><span class="tick br"></span>
    <div class="cell-head">
      <div class="cell-title"><span class="num">${c.num}</span><span class="pipe">|</span><span>${c.name}</span></div>
      <div class="flag">${flagSvg(c.cc)}</div>
    </div>
    <div class="map-wrap">${buildTrackSvg(c.meta)}</div>
    <div class="cell-foot">${c.km} &nbsp;|&nbsp; ${c.turns} &nbsp;|&nbsp; ${c.dir}</div>
  </section>
`).join("");

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1500px; height: 2000px; background: #0E131A; color: #F1F5F9; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif; overflow: hidden; }
  .poster {
    width: 1500px; height: 2000px; padding: 30px 42px 24px; display: flex; flex-direction: column;
    background-color: #0E131A;
    background-image:
      linear-gradient(rgba(148,163,184,0.06) 1px, transparent 1px),
      linear-gradient(90deg, rgba(148,163,184,0.06) 1px, transparent 1px),
      radial-gradient(circle at 50% 0%, rgba(56,189,248,0.10), transparent 52%);
    background-size: 32px 32px, 32px 32px, 100% 100%;
  }
  header { text-align: center; padding-bottom: 12px; border-bottom: 1px solid rgba(148,163,184,0.22); margin-bottom: 14px; }
  h1 { font-size: 68px; font-weight: 900; letter-spacing: 3px; line-height: 1.02; color: #FFFFFF; }
  .sub { margin-top: 6px; font-size: 22px; font-weight: 500; letter-spacing: 2.2px; color: #CBD5E1; }
  .regs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 14px; }
  .reg-box { background: rgba(17,24,39,0.82); border-radius: 6px; padding: 12px 22px; border: 1.5px solid; }
  .reg-end { border-color: #D9A441; }
  .reg-gt { border-color: #38BDF8; }
  .reg-box h2 { font-size: 22px; font-weight: 800; letter-spacing: 1px; margin-bottom: 10px; padding-bottom: 6px; border-bottom: 1px solid rgba(255,255,255,0.12); }
  .reg-end h2 { color: #FBBF24; }
  .reg-gt h2 { color: #38BDF8; }
  .reg-box ul { list-style: none; display: flex; flex-direction: column; gap: 6px; font-size: 18px; color: #E2E8F0; }
  .reg-box li::before { content: "▪"; margin-right: 10px; color: #94A3B8; }
  .grid { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(4, 1fr); grid-template-rows: repeat(6, minmax(0, 1fr)); gap: 10px; }
  .cell { position: relative; min-height: 0; background: rgba(20,27,36,0.92); border: 1px solid rgba(148,163,184,0.22); border-radius: 4px; padding: 8px 10px 7px; display: flex; flex-direction: column; overflow: hidden; }
  .tick { position: absolute; width: 10px; height: 10px; border-color: rgba(226,232,240,0.45); border-style: solid; border-width: 0; }
  .tick.tl { top: 4px; left: 4px; border-top-width: 1.5px; border-left-width: 1.5px; }
  .tick.tr { top: 4px; right: 4px; border-top-width: 1.5px; border-right-width: 1.5px; }
  .tick.bl { bottom: 4px; left: 4px; border-bottom-width: 1.5px; border-left-width: 1.5px; }
  .tick.br { bottom: 4px; right: 4px; border-bottom-width: 1.5px; border-right-width: 1.5px; }
  .cell-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .cell-title { font-size: 18px; font-weight: 800; letter-spacing: 0.7px; color: #F8FAFC; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .num { color: #CBD5E1; font-variant-numeric: tabular-nums; }
  .pipe { margin: 0 5px; color: #64748B; }
  .flag { width: 32px; height: 21px; flex-shrink: 0; border-radius: 2px; overflow: hidden; border: 1px solid rgba(255,255,255,0.2); }
  .flag svg { width: 100%; height: 100%; display: block; }
  .map-wrap { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; }
  .track-svg { width: 100%; height: 100%; display: block; }
  .cell-foot { text-align: center; font-size: 15px; font-weight: 600; letter-spacing: 0.8px; color: #CBD5E1; font-variant-numeric: tabular-nums; padding-top: 2px; }
  footer { flex-shrink: 0; margin-top: 12px; border-top: 2px solid #D9A441; border-bottom: 2px solid #38BDF8; padding: 9px 0; text-align: center; font-size: 19px; font-weight: 800; letter-spacing: 2px; color: #E2E8F0; background: rgba(15,23,42,0.85); }
</style>
</head>
<body>
  <main class="poster">
    <header>
      <h1>ENDURANCE &amp; GT MAX CIRCUITS</h1>
      <div class="sub">24 PROTOTYPE &amp; GRAND TOURING VENUES &bull; TRACK PROFILES &amp; REGULATIONS</div>
    </header>
    <section class="regs">
      <div class="reg-box reg-end">
        <h2>ENDURANCE (HYPERCAR / LMP2)</h2>
        <ul>
          <li>Multi-Class Traffic Management</li>
          <li>Full Course Yellow &amp; Slow Zones</li>
          <li>Stint Energy &amp; Night Transitions</li>
        </ul>
      </div>
      <div class="reg-box reg-gt">
        <h2>GT3 (GRAND TOURING)</h2>
        <ul>
          <li>Balance of Performance (BoP)</li>
          <li>ABS &amp; Traction Control Systems</li>
          <li>Mandatory Pit Window &amp; Fuel Strategy</li>
        </ul>
      </div>
    </section>
    <section class="grid">${cardsHtml}</section>
    <footer>ENDURANCE &amp; GT TECHNICAL BLUEPRINT DIRECTORY &bull; 24 MAX CIRCUITS &bull; 1:1 UNIFORM SCALE</footer>
  </main>
</body>
</html>
`;

fs.mkdirSync(EXPORTS_DIR, { recursive: true });
fs.writeFileSync(HTML_OUT, html, "utf8");
console.log(`[POSTER HTML] Wrote ${HTML_OUT} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);

const chrome = CHROME_CANDIDATES.find((c) => fs.existsSync(c));
if (!chrome) throw new Error("No local Chrome/Brave binary found. Set CHROME_BIN.");

const res = spawnSync(
  chrome,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=2",
    "--window-size=1500,2000",
    `--screenshot=${PNG_OUT}`,
    `file://${HTML_OUT}`,
  ],
  { stdio: "inherit" },
);
if (res.status !== 0 || !fs.existsSync(PNG_OUT)) {
  throw new Error(`Chrome screenshot failed for ${PNG_OUT} (exit ${res.status})`);
}
console.log(`[POSTER PNG] Wrote ${PNG_OUT} (${(fs.statSync(PNG_OUT).size / 1024).toFixed(1)} KB)`);
