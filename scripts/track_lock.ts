#!/usr/bin/env bun
/**
 * Track Lock CLI (`blender/track_locks.json`)
 *
 * Commands:
 *   bun scripts/track_lock.ts --init
 *   bun scripts/track_lock.ts --lock <trackId> [--require-qa]
 *   bun scripts/track_lock.ts --unlock <trackId>
 *   bun scripts/track_lock.ts --status
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";

interface TrackLockEntry {
  trackId: string;
  path: string;
  locked: boolean;
  sha256: string;
  verifiedAt: string;
  qaStatus: "PASS" | "PRE_VERIFIED" | "UNLOCKED" | "FAIL";
}

interface TrackLocksFile {
  version: number;
  tracks: Record<string, TrackLockEntry>;
}

const ROOT = path.resolve(import.meta.dir, "..");
const TRACKS_ROOT = path.join(ROOT, "public", "models", "tracks");
const LOCKS_PATH = path.join(ROOT, "blender", "track_locks.json");
const QA_REPORTS_ROOT = path.join(ROOT, "qa_reports");

const TRACK_ALIASES: Record<string, string> = {
  monza_park: "monza",
  monte_azur: "monaco",
  sakura_alps: "suzuka",
  silver_moor: "silverstone",
  inter_hills: "interlagos",
  cota_austin: "cota",
  zandvoort_dunes: "zandvoort",
  marina_night: "marina_bay",
  yas_twilight: "yas_marina",
  styria_ring: "red_bull_ring",
  ardennes_spa: "spa_francorchamps",
  spa: "spa_francorchamps",
  le_mans_sarthe: "le_mans",
  bathurst_panorama: "bathurst",
  laguna_corkscrew: "laguna_seca",
  fuji_speedway: "fuji",
  bahrain_desert: "bahrain",
  col_de_turini_tarmac: "col_de_turini",
  varmland_snow: "varmland",
  fafe_gravel: "fafe",
};

function resolveCanonicalId(raw: string): string {
  const clean = raw.trim().toLowerCase();
  return TRACK_ALIASES[clean] ?? clean;
}

function loadLocks(): TrackLocksFile {
  if (!fs.existsSync(LOCKS_PATH)) {
    return { version: 1, tracks: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCKS_PATH, "utf-8"));
    if (parsed && typeof parsed === "object" && parsed.tracks && typeof parsed.tracks === "object") {
      return parsed as TrackLocksFile;
    }
  } catch (err) {
    console.warn(`[WARN] Failed parsing ${LOCKS_PATH}:`, err);
  }
  return { version: 1, tracks: {} };
}

function saveLocks(data: TrackLocksFile): void {
  const sortedTracks: Record<string, TrackLockEntry> = {};
  for (const key of Object.keys(data.tracks).sort()) {
    sortedTracks[key] = data.tracks[key];
  }
  fs.mkdirSync(path.dirname(LOCKS_PATH), { recursive: true });
  fs.writeFileSync(LOCKS_PATH, JSON.stringify({ version: 1, tracks: sortedTracks }, null, 2) + "\n", "utf-8");
}

function computeTrackHash(trackDir: string, trackId: string): string {
  const mainGlb = path.join(trackDir, `${trackId}.glb`);
  const chunks = fs.existsSync(trackDir)
    ? fs.readdirSync(trackDir).filter((f) => /^chunk_.*\.glb$/.test(f)).sort().map((f) => path.join(trackDir, f))
    : [];
  const files = [
    ...(fs.existsSync(mainGlb) ? [mainGlb] : chunks),
    path.join(trackDir, `${trackId}_collision.glb`),
    path.join(trackDir, `${trackId}_meta.json`),
  ];
  const hash = crypto.createHash("sha256");
  for (const file of files) {
    hash.update(path.basename(file));
    hash.update("\0");
    if (fs.existsSync(file)) {
      hash.update(fs.readFileSync(file));
    }
    hash.update("\0");
  }
  return hash.digest("hex");
}

function scanValidTracks(): Array<{ trackId: string; dir: string; relPath: string }> {
  const results: Array<{ trackId: string; dir: string; relPath: string }> = [];
  if (!fs.existsSync(TRACKS_ROOT)) return results;

  function walk(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      const id = entry.name;
      const vis = path.join(full, `${id}.glb`);
      const hasChunks = fs.readdirSync(full).some((f) => /^chunk_.*\.glb$/.test(f));
      const col = path.join(full, `${id}_collision.glb`);
      const meta = path.join(full, `${id}_meta.json`);
      if ((fs.existsSync(vis) || hasChunks) && fs.existsSync(col) && fs.existsSync(meta)) {
        const relPath = path.relative(ROOT, full).replace(/\\/g, "/");
        results.push({ trackId: id, dir: full, relPath });
      }
      walk(full);
    }
  }
  walk(TRACKS_ROOT);
  return results;
}

function findTrackById(rawId: string): { trackId: string; dir: string; relPath: string } | null {
  const target = resolveCanonicalId(rawId);
  const all = scanValidTracks();
  return all.find((t) => t.trackId === target) ?? null;
}

function checkQaPassed(trackId: string): { ok: boolean; reason?: string } {
  const reportDir = path.join(QA_REPORTS_ROOT, trackId);
  const sweepPath = path.join(reportDir, "blender_sweep.json");
  const lapPath = path.join(reportDir, "ai_lap_report.json");
  if (!fs.existsSync(sweepPath)) {
    return { ok: false, reason: `Missing ${path.relative(ROOT, sweepPath)} — run bun run qa:track -- ${trackId} first` };
  }
  if (!fs.existsSync(lapPath)) {
    return { ok: false, reason: `Missing ${path.relative(ROOT, lapPath)} — run bun run qa:track -- ${trackId} first` };
  }
  const sweep = JSON.parse(fs.readFileSync(sweepPath, "utf-8"));
  const lap = JSON.parse(fs.readFileSync(lapPath, "utf-8"));
  if (sweep.status !== "PASS") {
    return { ok: false, reason: `Blender sweep status is ${sweep.status} (must be PASS)` };
  }
  if (lap.status !== "PASS") {
    return { ok: false, reason: `AI lap report status is ${lap.status} (must be PASS)` };
  }
  return { ok: true };
}

function main() {
  const args = process.argv.slice(2);
  const requireQa = args.includes("--require-qa");

  if (args.includes("--init")) {
    const locks = loadLocks();
    const found = scanValidTracks();
    const now = new Date().toISOString();
    let added = 0;
    let preserved = 0;
    for (const t of found) {
      const existing = locks.tracks[t.trackId];
      if (existing && existing.qaStatus === "PASS") {
        preserved++;
        continue;
      }
      const sha256 = computeTrackHash(t.dir, t.trackId);
      locks.tracks[t.trackId] = {
        trackId: t.trackId,
        path: t.relPath,
        locked: existing ? existing.locked : true,
        sha256,
        verifiedAt: existing?.verifiedAt ?? now,
        qaStatus: existing?.qaStatus === "PASS" ? "PASS" : "PRE_VERIFIED",
      };
      added++;
    }
    saveLocks(locks);
    console.log(`[TRACK LOCK] Initialized ${LOCK_COUNT(locks)} tracks (${added} updated, ${preserved} PASS preserved) -> ${path.relative(ROOT, LOCKS_PATH)}`);
    return;
  }

  if (args.includes("--status")) {
    const locks = loadLocks();
    const entries = Object.values(locks.tracks);
    const lockedCount = entries.filter((e) => e.locked).length;
    const passCount = entries.filter((e) => e.qaStatus === "PASS").length;
    console.log(`Track Locks (${entries.length} total | ${lockedCount} locked | ${passCount} QA PASS):`);
    for (const e of entries) {
      const badge = e.locked ? "LOCKED  " : "UNLOCKED";
      console.log(`  [${badge}] ${e.trackId.padEnd(28)} qa=${e.qaStatus.padEnd(12)} ${e.path}`);
    }
    return;
  }

  const lockIdx = args.indexOf("--lock");
  if (lockIdx !== -1) {
    const rawId = args[lockIdx + 1];
    if (!rawId) {
      console.error("Usage: bun scripts/track_lock.ts --lock <trackId> [--require-qa]");
      process.exit(1);
    }
    const found = findTrackById(rawId);
    if (!found) {
      console.error(`[ERROR] Track '${rawId}' not found with (.glb, _collision.glb, _meta.json) under public/models/tracks/`);
      process.exit(1);
    }
    if (requireQa) {
      const qa = checkQaPassed(found.trackId);
      if (!qa.ok) {
        console.error(`[LOCK REFUSED] ${found.trackId}: ${qa.reason}`);
        process.exit(1);
      }
    }
    const locks = loadLocks();
    const qaPassed = checkQaPassed(found.trackId).ok;
    const sha256 = computeTrackHash(found.dir, found.trackId);
    locks.tracks[found.trackId] = {
      trackId: found.trackId,
      path: found.relPath,
      locked: true,
      sha256,
      verifiedAt: new Date().toISOString(),
      qaStatus: qaPassed ? "PASS" : "PRE_VERIFIED",
    };
    saveLocks(locks);
    console.log(`[LOCKED] ${found.trackId} | qaStatus=${locks.tracks[found.trackId].qaStatus} | sha256=${sha256.slice(0, 16)}...`);
    return;
  }

  const unlockIdx = args.indexOf("--unlock");
  if (unlockIdx !== -1) {
    const rawId = args[unlockIdx + 1];
    if (!rawId) {
      console.error("Usage: bun scripts/track_lock.ts --unlock <trackId>");
      process.exit(1);
    }
    const target = resolveCanonicalId(rawId);
    const locks = loadLocks();
    if (!locks.tracks[target]) {
      console.error(`[ERROR] Track '${target}' not found in blender/track_locks.json`);
      process.exit(1);
    }
    locks.tracks[target].locked = false;
    locks.tracks[target].qaStatus = "UNLOCKED";
    saveLocks(locks);
    console.log(`[UNLOCKED] ${target}`);
    return;
  }

  console.log("Usage: bun scripts/track_lock.ts [--init | --status | --lock <id> [--require-qa] | --unlock <id>]");
  process.exit(1);
}

function LOCK_COUNT(locks: TrackLocksFile): number {
  return Object.keys(locks.tracks).length;
}

main();
