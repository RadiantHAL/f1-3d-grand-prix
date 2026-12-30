#!/usr/bin/env bun
/**
 * Automated Headless AI Track Test Driver & Full-Scene Placement Inspector (`?qa=1` / `?inspect=1`).
 *
 * Uses zero-dependency native Bun Chrome DevTools Protocol (CDP) WebSocket against local
 * Google Chrome / Brave (no Playwright required) and `/opt/homebrew/bin/ffmpeg` for WebM tours.
 *
 * Usage:
 *   bun scripts/ai_track_qa.ts <trackId> [--inspect] [--discipline <d>] [--laps <n>] [--no-pit] [--sim-speed <1..4>] [--timeout <sec>]
 */
import fs from "fs";
import path from "path";

const ROOT = path.resolve(import.meta.dir, "..");
const QA_REPORTS_ROOT = path.join(ROOT, "qa_reports");
const FFMPEG_BIN = process.env.FFMPEG_BIN || "/opt/homebrew/bin/ffmpeg";

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN || "",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

interface QaSnapshot {
  ready: boolean;
  qaComplete: boolean;
  trackId: string;
  presetTrackId: string;
  discipline: string;
  position: { x: number; y: number; z: number };
  splineY: number;
  speedKmh: number;
  lap: number;
  completedLaps: number;
  targetLaps: number;
  sector: number;
  passedSectors: number[];
  offTrack: boolean;
  groundedWheels: number;
  verticalVelocity: number;
  isFlipped: boolean;
  collisionCount: number;
  pitState: string;
  pitCompleted: boolean;
  headingErrorDeg: number;
  fps: number;
  elapsedSec: number;
  consoleErrors: string[];
  network404s: string[];
}

class CdpClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  public onEvent: ((method: string, params: any) => void) | null = null;

  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      } else if (msg.method && this.onEvent) {
        this.onEvent(msg.method, msg.params);
      }
    };
  }

  static async connect(wsUrl: string): Promise<CdpClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => reject(new Error("CDP WebSocket connect timeout")), 10000);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve(new CdpClient(ws));
      };
      ws.onerror = (err) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error: ${String(err)}`));
      };
    });
  }

  send(method: string, params: Record<string, any> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close(): void {
    try {
      this.ws.close();
    } catch {}
  }
}

function findChrome(): string {
  for (const bin of CHROME_CANDIDATES) {
    if (fs.existsSync(bin)) return bin;
  }
  throw new Error(`No Chrome/Chromium binary found. Checked: ${CHROME_CANDIDATES.join(", ")}`);
}

async function isUrlUp(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForHttp(url: string, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isUrlUp(url)) return;
    await Bun.sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function inferDiscipline(trackId: string): string {
  const id = trackId.toLowerCase();
  if (id.includes("le_mans") || id.includes("fuji")) return "endurance";
  if (id.includes("bathurst") || id.includes("laguna")) return "gt";
  if (id.includes("turini") || id.includes("varmland") || id.includes("fafe") || id.includes("ouninpohja")) return "rally";
  if (
    id.includes("daytona") ||
    id.includes("bristol") ||
    id.includes("charlotte") ||
    id.includes("eldora") ||
    id.includes("talladega") ||
    id.includes("nascar") ||
    id.includes("speedway")
  ) {
    return "nascar";
  }
  return "f1";
}

function parseCli() {
  const args = process.argv.slice(2);
  let trackId = "";
  let discipline = "";
  let laps = 1;
  let pitTest = true;
  let simSpeed = 4;
  let timeoutSec = 200;
  let inspect = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--inspect") inspect = true;
    else if (a === "--discipline" && args[i + 1]) discipline = args[++i];
    else if (a === "--laps" && args[i + 1]) laps = Math.max(1, Number(args[++i]) || 1);
    else if (a === "--no-pit") pitTest = false;
    else if (a === "--sim-speed" && args[i + 1]) simSpeed = Math.max(1, Math.min(4, Number(args[++i]) || 4));
    else if (a === "--timeout" && args[i + 1]) timeoutSec = Math.max(20, Number(args[++i]) || 200);
    else if (!a.startsWith("-") && !trackId) trackId = a.trim().toLowerCase();
  }
  if (!trackId) {
    console.error("Usage: bun scripts/ai_track_qa.ts <trackId> [--inspect] [--discipline <d>] [--laps <n>] [--no-pit] [--sim-speed <1..4>] [--timeout <sec>]");
    process.exit(1);
  }
  if (!discipline) discipline = inferDiscipline(trackId);
  return { trackId, discipline, laps, pitTest, simSpeed, timeoutSec, inspect };
}

function escHtml(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildPlacementHtml(
  trackId: string,
  placement: any,
  lapReport: any,
  issueShots: Map<number, string>,
  hasVideo: boolean
): string {
  const issues: any[] = placement?.issues || [];
  const pitResults: any[] = placement?.pitPlaceResults || [];
  const pitPassedCount = pitResults.filter((p) => p.status === "PASS").length;
  const pitStatusText =
    placement?.pitAuditStatus === "N/A_SERVICE_PARK"
      ? "N/A"
      : `${pitPassedCount} / ${pitResults.length}`;
  const mapData = placement?.mapData || { centerline: [], pitLane: [], leftBarrier: [], rightBarrier: [] };

  // Compute SVG bounding box
  const allPts = [
    ...(mapData.centerline || []),
    ...(mapData.leftBarrier || []),
    ...(mapData.rightBarrier || []),
    ...pitResults.map((p) => ({ x: p.boxPosition.x, z: p.boxPosition.z })),
    ...issues.map((i) => ({ x: i.position.x, z: i.position.z })),
  ];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of allPts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  if (!isFinite(minX)) {
    minX = -100; maxX = 100; minZ = -100; maxZ = 100;
  }
  const pad = Math.max(40, Math.max(maxX - minX, maxZ - minZ) * 0.08);
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const vbW = 920;
  const vbH = 540;
  const scale = Math.min(vbW / Math.max(maxX - minX, 1), vbH / Math.max(maxZ - minZ, 1));
  const offX = (vbW - (maxX - minX) * scale) / 2;
  const offZ = (vbH - (maxZ - minZ) * scale) / 2;
  const sx = (x: number) => (offX + (x - minX) * scale).toFixed(1);
  const sy = (z: number) => (offZ + (z - minZ) * scale).toFixed(1);
  const poly = (arr: any[], closed = false) =>
    arr.length ? arr.map((p) => `${sx(p.x)},${sy(p.z)}`).join(" ") + (closed ? ` ${sx(arr[0].x)},${sy(arr[0].z)}` : "") : "";

  const pinColor = (sev: string, cat: string) =>
    sev === "CRITICAL" ? "#ff1e3c" : sev === "HIGH" ? "#ff9f0a" : cat === "BARRIER" ? "#e040fb" : "#00e5ff";

  const pitPinsSvg = pitResults
    .map((p) => {
      const hasCrit = (p.issues || []).some((x: any) => x.severity === "CRITICAL");
      const col = p.status === "PASS" ? "#22c55e" : hasCrit ? "#ff1e3c" : "#ff9f0a";
      return (
        `<g class="pin" data-cat="PIT_PLACE" style="cursor:pointer" onclick="focusPit(${p.teamSlot})">` +
        `<rect x="${(Number(sx(p.boxPosition.x)) - 4).toFixed(1)}" y="${(Number(sy(p.boxPosition.z)) - 4).toFixed(1)}" width="8" height="8" rx="1.5" fill="${col}" stroke="#0b0e14" stroke-width="1.5" />` +
        `<title>PIT #${p.teamSlot} • ${p.status}</title></g>`
      );
    })
    .join("");

  const pitTableRows = pitResults
    .map((p) => {
      const col = p.status === "PASS" ? "#22c55e" : "#ff556c";
      const shot = issueShots.get(10000 + p.pitIndex);
      const summary =
        p.status === "PASS"
          ? "OK"
          : (p.issues || []).map((x: any) => escHtml(x.issueType)).join(", ");
      return `<tr id="pit-row-${p.teamSlot}" class="pit-row" data-cat="PIT_PLACE">
        <td><strong>PIT #${p.teamSlot}</strong></td>
        <td>${p.teamSlot}</td>
        <td style="font-family:ui-monospace,monospace;font-size:11px">(${p.boxPosition.x}, ${p.boxPosition.y}, ${p.boxPosition.z})</td>
        <td>${Number(p.headingErrorDeg).toFixed(2)}°</td>
        <td>${p.spacingToNextMeters !== null ? `${Number(p.spacingToNextMeters).toFixed(1)}m` : "—"}</td>
        <td>${p.garageAligned ? "YES" : "NO"}</td>
        <td>${p.crewGrounded ? "YES" : "NO"}</td>
        <td>${p.fastLaneClear ? "YES" : "NO"}</td>
        <td><span class="badge" style="background:${col}">${p.status}</span></td>
        <td style="font-size:11px">${summary}${shot ? ` <a href="${escHtml(shot)}" style="color:#38bdf8">[shot]</a>` : ""}</td>
      </tr>`;
    })
    .join("");

  const pinsSvg = issues
    .filter((i) => i.category !== "PIT_PLACE")
    .map(
      (i) =>
        `<g class="pin" data-cat="${i.category}" style="cursor:pointer" onclick="focusIssue(${i.id})">` +
        `<circle cx="${sx(i.position.x)}" cy="${sy(i.position.z)}" r="${i.severity === "CRITICAL" ? 7 : 5}" fill="${pinColor(i.severity, i.category)}" stroke="#0b0e14" stroke-width="2" />` +
        `<title>#${i.id} ${escHtml(i.issueType)} — ${escHtml(i.objectName)}</title></g>`
    )
    .join("");

  const cardsHtml = issues
    .map((i) => {
      const shot = issueShots.get(i.id);
      const col = pinColor(i.severity, i.category);
      return `<div id="issue-card-${i.id}" class="card" data-cat="${i.category}" style="border-left:4px solid ${col}">
        <div class="card-head">
          <span class="badge" style="background:${col}">${escHtml(i.severity)}</span>
          <span class="cat">${escHtml(i.category)}</span>
          <strong>#${i.id} ${escHtml(i.issueType)}</strong>
          <span class="meta">${escHtml(i.objectName)} • s=${Number(i.splineDistanceS).toFixed(1)}m</span>
        </div>
        <div class="detail">${escHtml(i.detail)}</div>
        <div class="coords">pos: (${i.position.x}, ${i.position.y}, ${i.position.z}) • rot: ${i.rotationDeg}° • inst: ${i.instanceIndex}</div>
        <div class="fix"><b>Fix:</b> ${escHtml(i.suggestedFix)}</div>
        ${shot ? `<img class="shot" src="${escHtml(shot)}" alt="Issue #${i.id}" loading="lazy" />` : ""}
      </div>`;
    })
    .join("");

  const overallPass = (placement?.criticalCount ?? 0) === 0 && lapReport.status === "PASS";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>${escHtml(trackId)} — Placement & Barrier QA Report</title>
<style>
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif; background:#0b0e14; color:#f1f5f9; }
  header { padding:20px 28px; border-bottom:1px solid rgba(255,255,255,.1); display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; background:#101521; }
  h1 { margin:0; font-size:20px; letter-spacing:.03em; }
  .pill { padding:5px 12px; border-radius:999px; font:700 12px ui-monospace,monospace; }
  .pass { background:#16a34a; color:#fff; } .fail { background:#e11d48; color:#fff; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px; padding:18px 28px; }
  .kpi { background:#131926; border:1px solid rgba(255,255,255,.08); border-radius:8px; padding:14px; }
  .kpi .lbl { font-size:11px; color:#94a3b8; text-transform:uppercase; letter-spacing:.06em; }
  .kpi .val { font:700 24px ui-monospace,monospace; margin-top:4px; }
  section { padding:0 28px 24px; }
  .map-wrap, .video-wrap { background:#111723; border:1px solid rgba(255,255,255,.08); border-radius:10px; padding:14px; margin-bottom:18px; }
  svg { width:100%; height:auto; display:block; background:#080b11; border-radius:6px; }
  video { width:100%; max-height:480px; border-radius:6px; background:#000; }
  .filters { display:flex; gap:8px; margin-bottom:14px; }
  .filters button { background:#1e293b; color:#e2e8f0; border:1px solid rgba(255,255,255,.14); padding:6px 12px; border-radius:6px; cursor:pointer; font:600 12px ui-monospace,monospace; }
  .filters button.active { background:#e10600; border-color:#e10600; color:#fff; }
  .cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(390px,1fr)); gap:12px; }
  .card { background:#131926; border:1px solid rgba(255,255,255,.08); border-radius:8px; padding:12px; transition:outline .2s; }
  .card.active { outline:2px solid #38bdf8; }
  .card-head { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-bottom:6px; font-size:13px; }
  .badge { color:#0b0e14; font:700 10px ui-monospace,monospace; padding:2px 6px; border-radius:4px; }
  .cat { font:700 10px ui-monospace,monospace; color:#94a3b8; border:1px solid rgba(255,255,255,.2); padding:1px 5px; border-radius:4px; }
  .meta, .coords { font:500 11px ui-monospace,monospace; color:#94a3b8; }
  .detail { font-size:12.5px; margin:4px 0; color:#e2e8f0; }
  .fix { font-size:12px; color:#86efac; margin:4px 0 8px; }
  .shot { width:100%; border-radius:6px; border:1px solid rgba(255,255,255,.1); display:block; margin-top:6px; }
</style></head><body>
<header>
  <div><h1>${escHtml(trackId.toUpperCase())} — Full-Scene Placement &amp; Barrier Audit</h1>
  <div class="meta">Generated ${escHtml(new Date().toISOString())} • Laps ${lapReport.lapsCompleted}/${lapReport.targetLaps} • Pit Pass ${lapReport.pitPassCompleted ? "OK" : "FAIL"} • Sectors [${(lapReport.passedSectors || []).join(",")}]</div></div>
  <span class="pill ${overallPass ? "pass" : "fail"}">${overallPass ? "PASS" : "FAIL"}</span>
</header>
<div class="grid">
  <div class="kpi"><div class="lbl">Pit Places Passed</div><div class="val" style="color:#22c55e">${pitStatusText}</div></div>
  <div class="kpi"><div class="lbl">Pit Place Issues</div><div class="val" style="color:#ff556c">${placement?.pitPlaceIssueCount ?? 0}</div></div>
  <div class="kpi"><div class="lbl">Barrier Issues</div><div class="val" style="color:#ff556c">${placement?.barrierIssueCount ?? 0}</div></div>
  <div class="kpi"><div class="lbl">Prop Issues</div><div class="val" style="color:#fbbf24">${placement?.propIssueCount ?? 0}</div></div>
  <div class="kpi"><div class="lbl">Critical / High / Med</div><div class="val" style="color:#38bdf8">${placement?.criticalCount ?? 0} / ${placement?.highCount ?? 0} / ${placement?.mediumCount ?? 0}</div></div>
</div>
<section>
  <div class="map-wrap">
    <h3 style="margin:0 0 8px">Interactive 2D Track, Pit Stalls &amp; Barrier Map (click any pin or square)</h3>
    <svg viewBox="0 0 ${vbW} ${vbH}">
      <polyline fill="none" stroke="#334155" stroke-width="10" points="${poly(mapData.centerline, true)}" />
      <polyline fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 3" points="${poly(mapData.leftBarrier, true)}" />
      <polyline fill="none" stroke="#a78bfa" stroke-width="1.5" stroke-dasharray="4 3" points="${poly(mapData.rightBarrier, true)}" />
      <polyline fill="none" stroke="#22c55e" stroke-width="4" points="${poly(mapData.pitLane, false)}" />
      <polyline fill="none" stroke="#e2e8f0" stroke-width="1.2" points="${poly(mapData.centerline, true)}" />
      ${pitPinsSvg}
      ${pinsSvg}
    </svg>
  </div>
  ${pitResults.length > 0 ? `<div class="map-wrap" style="overflow-x:auto">
    <h3 style="margin:0 0 8px">Pit Places Audit Table (Pit #1 .. Pit #${pitResults.length})</h3>
    <table style="width:100%;border-collapse:collapse;font-size:12px">
      <thead><tr style="text-align:left;border-bottom:1px solid rgba(255,255,255,.15);color:#94a3b8">
        <th>Stall</th><th>Slot</th><th>Position (x,y,z)</th><th>Heading Err</th><th>Spacing</th><th>Garage</th><th>Crew</th><th>Fast Lane</th><th>Status</th><th>Details</th>
      </tr></thead>
      <tbody>${pitTableRows}</tbody>
    </table>
  </div>` : ""}
  ${hasVideo ? `<div class="video-wrap"><h3 style="margin:0 0 8px">1-Lap + Pit-Lane Visual Tour (<a href="lap_tour.webm" style="color:#38bdf8">lap_tour.webm</a>)</h3><video src="lap_tour.webm" controls muted playsinline></video></div>` : ""}
  <div class="filters">
    <button class="active" onclick="filterIssues('all', this)">ALL (${issues.length})</button>
    <button onclick="filterIssues('PIT_PLACE', this)">PIT PLACES (${placement?.pitPlaceIssueCount ?? 0})</button>
    <button onclick="filterIssues('BARRIER', this)">BARRIERS ONLY (${placement?.barrierIssueCount ?? 0})</button>
    <button onclick="filterIssues('PROP', this)">PROPS ONLY (${placement?.propIssueCount ?? 0})</button>
  </div>
  <div class="cards">${cardsHtml || '<div class="kpi">Zero barrier, pit-place, or prop placement issues detected!</div>'}</div>
</section>
<script>
function filterIssues(cat, btn) {
  document.querySelectorAll('.filters button').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('.card, .pin').forEach(el => {
    const show = cat === 'all' || el.dataset.cat === cat;
    el.style.display = show ? '' : 'none';
  });
}
function focusIssue(id) {
  document.querySelectorAll('.card').forEach(c => c.classList.remove('active'));
  const el = document.getElementById('issue-card-' + id);
  if (el) { el.classList.add('active'); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
}
function focusPit(slot) {
  document.querySelectorAll('.pit-row').forEach(r => r.style.background = '');
  const el = document.getElementById('pit-row-' + slot);
  if (el) { el.style.background = 'rgba(56,189,248,0.18)'; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
}
</script></body></html>`;
}

async function main() {
  const cfg = parseCli();
  const reportDir = path.join(QA_REPORTS_ROOT, cfg.trackId);
  const issuesDir = path.join(reportDir, "issues");
  fs.mkdirSync(reportDir, { recursive: true });
  if (cfg.inspect) fs.mkdirSync(issuesDir, { recursive: true });
  const reportPath = path.join(reportDir, "ai_lap_report.json");
  const failShotPath = path.join(reportDir, "ai_failure.png");
  const videoPath = path.join(reportDir, "lap_tour.webm");
  const htmlPath = path.join(reportDir, "placement_report.html");
  const placementJsonPath = path.join(reportDir, "placement_audit.json");

  let serverProc: ReturnType<typeof Bun.spawn> | null = null;
  let baseUrl = "http://127.0.0.1:5173";
  if (!(await isUrlUp(baseUrl))) {
    baseUrl = "http://127.0.0.1:4173";
    if (!(await isUrlUp(baseUrl))) {
      serverProc = Bun.spawn(["bun", "run", "preview", "--", "--port", "4173", "--host", "127.0.0.1"], {
        cwd: ROOT,
        stdout: "ignore",
        stderr: "ignore",
      });
      await waitForHttp(baseUrl, 20000);
    }
  }

  const cdpPort = 9222 + (process.pid % 500);
  const userDataDir = `/tmp/f1-qa-chrome-${process.pid}`;
  fs.mkdirSync(userDataDir, { recursive: true });
  const chromeBin = findChrome();

  const chromeProc = Bun.spawn(
    [
      chromeBin,
      "--headless=new",
      `--remote-debugging-port=${cdpPort}`,
      "--window-size=800,450",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--use-gl=angle",
      "--use-angle=swiftshader-webgl",
      "--enable-unsafe-swiftshader",
      "--disable-dev-shm-usage",
      "--autoplay-policy=no-user-gesture-required",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" }
  );

  // Optional ffmpeg pipe for lap_tour.webm in --inspect mode
  let ffmpegProc: ReturnType<typeof Bun.spawn> | null = null;
  let ffmpegStdin: FileSink | null = null;
  let framesWritten = 0;
  if (cfg.inspect && fs.existsSync(FFMPEG_BIN)) {
    ffmpegProc = Bun.spawn(
      [
        FFMPEG_BIN,
        "-y",
        "-f", "image2pipe",
        "-c:v", "png",
        "-framerate", "6",
        "-i", "-",
        "-c:v", "libvpx",
        "-b:v", "900k",
        "-deadline", "realtime",
        "-cpu-used", "5",
        "-pix_fmt", "yuv420p",
        videoPath,
      ],
      { stdin: "pipe", stdout: "ignore", stderr: "ignore" }
    );
    ffmpegStdin = ffmpegProc.stdin as FileSink;
  }

  let cdp: CdpClient | null = null;
  const consoleErrors: string[] = [];
  const network404s: string[] = [];
  let failureReason: string | null = null;
  let failurePosition: { x: number; y: number; z: number } | null = null;
  let screenshotRel: string | null = null;
  let lastSnap: QaSnapshot | null = null;
  let maxVertVel = 0;
  let minGrounded = 4;
  let fpsSum = 0;
  let fpsSamples = 0;
  let stuckSec = 0;
  let lastPollMs = Date.now();
  let checkedSpawnHeading = false;
  let startTimeMs = Date.now();
  let lastFrameMs = 0;
  let placementReport: any = null;
  const issueShots = new Map<number, string>();

  const captureFailureShot = async () => {
    if (!cdp || screenshotRel) return;
    try {
      const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      if (shot?.data) {
        fs.writeFileSync(failShotPath, Buffer.from(shot.data, "base64"));
        screenshotRel = path.relative(ROOT, failShotPath);
      }
    } catch {}
  };

  try {
    const cdpListUrl = `http://127.0.0.1:${cdpPort}/json/list`;
    await waitForHttp(cdpListUrl, 15000);
    const targets: any[] = await (await fetch(cdpListUrl)).json();
    const page = targets.find((t) => t.type === "page") ?? targets[0];
    if (!page?.webSocketDebuggerUrl) throw new Error("No CDP page target found");

    cdp = await CdpClient.connect(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Network.enable");

    cdp.onEvent = (method, params) => {
      if (method === "Runtime.exceptionThrown") {
        const desc = params?.exceptionDetails?.exception?.description || params?.exceptionDetails?.text || "Uncaught exception";
        consoleErrors.push(String(desc));
      } else if (method === "Log.entryAdded" && params?.entry?.level === "error") {
        const text = String(params.entry.text || "");
        const url = String(params.entry.url || "");
        if (!url.includes("favicon.ico") && !text.includes("favicon.ico") && !url.includes("/api/")) {
          consoleErrors.push(url ? `${text} (${url})` : text);
        }
      } else if (method === "Network.responseReceived") {
        const status = Number(params?.response?.status || 0);
        const url = String(params?.response?.url || "");
        if (status >= 400 && !url.includes("favicon.ico") && !url.includes("/api/")) {
          network404s.push(`${status} ${url}`);
        }
      }
    };

    const inspectQ = cfg.inspect ? "&inspect=1" : "";
    const targetUrl = `${baseUrl}/?qa=1${inspectQ}&track=${encodeURIComponent(cfg.trackId)}&discipline=${encodeURIComponent(cfg.discipline)}&laps=${cfg.laps}&pitTest=${cfg.pitTest ? "1" : "0"}&simSpeed=${cfg.simSpeed}`;
    console.log(`[AI QA] Launching ${cfg.trackId} (inspect=${cfg.inspect}, laps=${cfg.laps}, pitTest=${cfg.pitTest}, simSpeed=${cfg.simSpeed}x) -> ${targetUrl}`);
    startTimeMs = Date.now();
    await cdp.send("Page.navigate", { url: targetUrl });

    const deadlineMs = Date.now() + cfg.timeoutSec * 1000;
    let lastLogMs = 0;

    while (Date.now() < deadlineMs) {
      await Bun.sleep(250);
      const nowMs = Date.now();
      const pollDtSec = (nowMs - lastPollMs) / 1000;
      lastPollMs = nowMs;

      const evalRes = await cdp.send("Runtime.evaluate", {
        expression: "window.__TRACK_QA__ || null",
        returnByValue: true,
      });
      const snap = evalRes?.result?.value as QaSnapshot | null;

      if (network404s.length > 0) {
        failureReason = `Asset HTTP error: ${network404s[0]}`;
        failurePosition = snap?.position ?? null;
        await captureFailureShot();
        break;
      }
      if (consoleErrors.length > 0) {
        failureReason = `JS/WebGL error: ${consoleErrors[0]}`;
        failurePosition = snap?.position ?? null;
        await captureFailureShot();
        break;
      }

      if (!snap || !snap.ready) continue;
      lastSnap = snap;

      // Stream PNG frames into ffmpeg for lap_tour.webm during --inspect
      if (cfg.inspect && ffmpegStdin && nowMs - lastFrameMs >= 650 && framesWritten < 240) {
        lastFrameMs = nowMs;
        try {
          const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
          if (shot?.data) {
            ffmpegStdin.write(Buffer.from(shot.data, "base64"));
            framesWritten++;
          }
        } catch {}
      }

      if (snap.consoleErrors?.length) {
        consoleErrors.push(...snap.consoleErrors);
        failureReason = `Runtime console.error: ${snap.consoleErrors[0]}`;
        failurePosition = snap.position;
        await captureFailureShot();
        break;
      }

      maxVertVel = Math.max(maxVertVel, Math.abs(snap.verticalVelocity || 0));
      minGrounded = Math.min(minGrounded, snap.groundedWheels ?? 4);
      if (snap.fps > 0) {
        fpsSum += snap.fps;
        fpsSamples += 1;
      }

      if (!checkedSpawnHeading) {
        checkedSpawnHeading = true;
        if (snap.headingErrorDeg > 10.0) {
          failureReason = `Sideways spawn: heading error ${snap.headingErrorDeg.toFixed(2)}° (> 10°)`;
          failurePosition = snap.position;
          await captureFailureShot();
          break;
        }
      }
      if (snap.position.y < snap.splineY - 1.5) {
        failureReason = `Void drop: y=${snap.position.y.toFixed(2)}m < splineY-1.5m (${(snap.splineY - 1.5).toFixed(2)}m)`;
        failurePosition = snap.position;
        await captureFailureShot();
        break;
      }
      if (Math.abs(snap.verticalVelocity) > 6.5 || snap.isFlipped) {
        failureReason = `Physics launch/flip: verticalVelocity=${snap.verticalVelocity.toFixed(2)} m/s, flipped=${snap.isFlipped}`;
        failurePosition = snap.position;
        await captureFailureShot();
        break;
      }
      const inPitService = snap.pitState === "servicing" || snap.pitState === "entering" || snap.pitState === "exiting";
      if (snap.speedKmh < 5.0 && !inPitService && !snap.qaComplete) {
        stuckSec += pollDtSec;
        if (stuckSec > 3.5) {
          failureReason = `Car stuck at ${snap.speedKmh.toFixed(1)} km/h for ${stuckSec.toFixed(1)}s (pitState=${snap.pitState})`;
          failurePosition = snap.position;
          await captureFailureShot();
          break;
        }
      } else {
        stuckSec = 0;
      }

      if (nowMs - lastLogMs > 5000) {
        lastLogMs = nowMs;
        console.log(
          `  [QA] lap=${snap.completedLaps}/${cfg.laps} sec=[${snap.passedSectors.join(",")}] ` +
            `spd=${snap.speedKmh.toFixed(0)}km/h pit=${snap.pitState}(done=${snap.pitCompleted}) fps=${snap.fps.toFixed(0)}` +
            (cfg.inspect ? ` frames=${framesWritten}` : "")
        );
      }

      if (snap.qaComplete) {
        if (snap.passedSectors.length < 3) {
          failureReason = `Broken sector triggers: completed lap with only sectors [${snap.passedSectors.join(",")}]`;
          failurePosition = snap.position;
          await captureFailureShot();
        }
        break;
      }
    }

    if (!failureReason && (!lastSnap || !lastSnap.qaComplete)) {
      failureReason = `Timeout after ${cfg.timeoutSec}s (ready=${Boolean(lastSnap?.ready)}, laps=${lastSnap?.completedLaps ?? 0}/${cfg.laps}, pitDone=${Boolean(lastSnap?.pitCompleted)})`;
      failurePosition = lastSnap?.position ?? null;
      await captureFailureShot();
    }

    // Close ffmpeg cleanly so lap_tour.webm flushes trailer
    if (ffmpegStdin) {
      try {
        await ffmpegStdin.end();
      } catch {}
      ffmpegStdin = null;
    }
    if (ffmpegProc) {
      try {
        await ffmpegProc.exited;
      } catch {}
      ffmpegProc = null;
    }

    // Capture up to 30 annotated close-up screenshots & write placement_report.html in --inspect mode
    if (cfg.inspect && cdp) {
      const repEval = await cdp.send("Runtime.evaluate", {
        expression: "window.__TRACK_INSPECTOR__ ? window.__TRACK_INSPECTOR__.getReport() : null",
        returnByValue: true,
      });
      placementReport = repEval?.result?.value ?? null;
      if (placementReport) {
        const issues: any[] = placementReport.issues || [];
        const pitResults: any[] = placementReport.pitPlaceResults || [];
        const failedPits = pitResults.filter((p) => p.status === "FAIL");
        const shotLimit = Math.min(25, issues.length);
        console.log(
          `[INSPECTOR] Pit Places: ${pitResults.length - failedPits.length}/${pitResults.length} PASS | ` +
            `Barriers: ${placementReport.barrierIssueCount} | Props: ${placementReport.propIssueCount} | ` +
            `CRITICAL=${placementReport.criticalCount}. Capturing close-ups...`
        );
        // Capture failed pit-place close-ups first as pit_XX_<type>.png
        for (let p = 0; p < Math.min(12, failedPits.length); p++) {
          const pit = failedPits[p];
          const pType = pit.issues?.[0]?.issueType || "PIT_FAIL";
          await cdp.send("Runtime.evaluate", {
            expression: `window.__TRACK_INSPECTOR__.jumpToPitPlace(${pit.pitIndex})`,
          });
          await Bun.sleep(220);
          try {
            const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
            if (shot?.data) {
              const fname = `pit_${String(pit.teamSlot).padStart(2, "0")}_${pType}.png`;
              fs.writeFileSync(path.join(issuesDir, fname), Buffer.from(shot.data, "base64"));
              issueShots.set(10000 + pit.pitIndex, `issues/${fname}`);
            }
          } catch {}
        }
        for (let i = 0; i < shotLimit; i++) {
          const iss = issues[i];
          await cdp.send("Runtime.evaluate", {
            expression: `window.__TRACK_INSPECTOR__.jumpToIssue(${i})`,
          });
          await Bun.sleep(220);
          try {
            const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
            if (shot?.data) {
              const fname = `issue_${String(i + 1).padStart(2, "0")}_${iss.issueType}.png`;
              fs.writeFileSync(path.join(issuesDir, fname), Buffer.from(shot.data, "base64"));
              issueShots.set(iss.id, `issues/${fname}`);
            }
          } catch {}
        }
        fs.writeFileSync(placementJsonPath, JSON.stringify(placementReport, null, 2) + "\n", "utf-8");
      }
    }
  } catch (err: any) {
    failureReason = failureReason || String(err?.message || err);
    await captureFailureShot();
  } finally {
    if (ffmpegStdin) {
      try { await ffmpegStdin.end(); } catch {}
    }
    if (ffmpegProc) {
      try { ffmpegProc.kill(); } catch {}
    }
    cdp?.close();
    try { chromeProc.kill(); } catch {}
    if (serverProc) {
      try { serverProc.kill(); } catch {}
    }
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  const durationSec = Math.round(((Date.now() - startTimeMs) / 1000) * 100) / 100;
  const criticalPlacementFail = cfg.inspect && (placementReport?.criticalCount ?? 0) > 0;
  const status = failureReason || criticalPlacementFail ? "FAIL" : "PASS";
  const report = {
    trackId: cfg.trackId,
    discipline: cfg.discipline,
    inspect: cfg.inspect,
    status,
    timestamp: new Date().toISOString(),
    lapsCompleted: lastSnap?.completedLaps ?? 0,
    targetLaps: cfg.laps,
    pitPassCompleted: Boolean(lastSnap?.pitCompleted),
    pitRequired: cfg.pitTest,
    passedSectors: lastSnap?.passedSectors ?? [],
    durationSec,
    avgFps: fpsSamples > 0 ? Math.round((fpsSum / fpsSamples) * 10) / 10 : 0,
    maxVerticalVelocity: Math.round(maxVertVel * 100) / 100,
    minGroundedWheels: minGrounded,
    headingErrorDeg: lastSnap?.headingErrorDeg ?? 0,
    pitPlaceCount: placementReport?.pitPlaceResults?.length ?? 0,
    pitPlaceIssueCount: placementReport?.pitPlaceIssueCount ?? 0,
    barrierIssueCount: placementReport?.barrierIssueCount ?? 0,
    propIssueCount: placementReport?.propIssueCount ?? 0,
    criticalPlacementIssues: placementReport?.criticalCount ?? 0,
    videoPath: cfg.inspect && fs.existsSync(videoPath) ? path.relative(ROOT, videoPath) : null,
    htmlReportPath: cfg.inspect ? path.relative(ROOT, htmlPath) : null,
    failureReason:
      failureReason ||
      (criticalPlacementFail ? `${placementReport.criticalCount} CRITICAL barrier/prop placement issue(s) found` : null),
    failurePosition,
    consoleErrors,
    network404s,
    screenshot: screenshotRel,
  };
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", "utf-8");

  if (cfg.inspect) {
    const hasVideo = fs.existsSync(videoPath) && fs.statSync(videoPath).size > 1000;
    const html = buildPlacementHtml(cfg.trackId, placementReport, report, issueShots, hasVideo);
    fs.writeFileSync(htmlPath, html, "utf-8");
    console.log(`[INSPECTOR HTML] ${path.relative(ROOT, htmlPath)} | video=${hasVideo ? `${(fs.statSync(videoPath).size / 1024).toFixed(0)}KB (${framesWritten} frames)` : "none"} | shots=${issueShots.size}`);
  }

  console.log(
    `[AI QA ${status}] ${cfg.trackId} | laps=${report.lapsCompleted}/${cfg.laps} | ` +
      `pit=${report.pitPassCompleted} | sectors=[${report.passedSectors.join(",")}] | ` +
      `fps=${report.avgFps} | ${durationSec}s -> ${path.relative(ROOT, reportPath)}`
  );
  if (status !== "PASS") {
    console.error(`  [FAIL] ${report.failureReason}${failurePosition ? ` @ (${failurePosition.x}, ${failurePosition.y}, ${failurePosition.z})` : ""}`);
    process.exit(1);
  }
}

main();
