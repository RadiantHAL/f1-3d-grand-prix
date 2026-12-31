import fs from 'node:fs';
import path from 'node:path';
import { NASCAR_TRACK_CATALOG, type NascarCategory } from "../game/NascarTrackCatalog";
import { TrackValidationSystem } from "./TrackValidationSystem";

export interface NascarCategorySummary {
  category: NascarCategory;
  label: string;
  total: number;
  passed: number;
  failed: number;
  errors: string[];
}

export interface NascarSuiteReport {
  total: number;
  passed: number;
  failed: number;
  status: "PASS" | "FAIL";
  categories: NascarCategorySummary[];
}

const CAT_LABELS: Record<NascarCategory, string> = {
  superspeedways: "Superspeedways",
  intermediate: "Intermediate",
  short_tracks: "Short Tracks",
  road_courses: "Road Courses",
  dirt_ovals: "Dirt Ovals",
};

export function runNascarValidation(nascarOutRoot: string): NascarSuiteReport {
  const validator = new TrackValidationSystem();
  const byCat = new Map<NascarCategory, NascarCategorySummary>();

  const ensureCat = (cat: NascarCategory): NascarCategorySummary => {
    let row = byCat.get(cat);
    if (!row) {
      row = { category: cat, label: CAT_LABELS[cat], total: 0, passed: 0, failed: 0, errors: [] };
      byCat.set(cat, row);
    }
    return row;
  };

  for (const entry of NASCAR_TRACK_CATALOG) {
    const row = ensureCat(entry.category);
    row.total++;
    const errs: string[] = [];

    // 1. Validate Blender GLB artifacts + independent re-import report
    const dir = path.join(nascarOutRoot, entry.category, entry.id);
    const vis = path.join(dir, `${entry.id}.glb`);
    const col = path.join(dir, `${entry.id}_collision.glb`);
    const meta = path.join(dir, `${entry.id}_meta.json`);
    const val = path.join(dir, `${entry.id}_validation.json`);
    for (const f of [vis, col, meta, val]) {
      if (!fs.existsSync(f) || fs.statSync(f).size < 100) {
        errs.push(`missing_artifact:${path.basename(f)}`);
      }
    }
    if (fs.existsSync(val)) {
      const vJson = JSON.parse(fs.readFileSync(val, "utf-8"));
      if (vJson.status !== "PASS") errs.push(`blender_validation:${vJson.status}`);
    }

    // 2. Validate playable Three.js Track instance (geometry, grounding, collisions, pit lane, nav, perf)
    const runtime = validator.validateTrack(entry.spec);
    if (runtime.status === "FAIL") {
      errs.push(`runtime_fail:${runtime.errors.join("; ")}`);
    }

    if (errs.length === 0) {
      row.passed++;
    } else {
      row.failed++;
      row.errors.push(`${entry.id}: ${errs.join(" | ")}`);
    }
  }

  const order: NascarCategory[] = ["superspeedways", "intermediate", "short_tracks", "road_courses", "dirt_ovals"];
  const categories = order.map((c) => byCat.get(c)).filter((r): r is NascarCategorySummary => Boolean(r));
  const total = categories.reduce((s, r) => s + r.total, 0);
  const passed = categories.reduce((s, r) => s + r.passed, 0);
  const failed = categories.reduce((s, r) => s + r.failed, 0);

  return {
    total,
    passed,
    failed,
    status: failed === 0 && total >= 36 && total === NASCAR_TRACK_CATALOG.length ? "PASS" : "FAIL",
    categories,
  };
}
