import fs from "node:fs";
import path from "node:path";
import { getPhysicsProfile } from "../game/VehiclePhysicsProfiles";

export interface ClassValidationRow {
  specClass: string;
  total: number;
  passed: number;
  failed: number;
  errors: string[];
}

export interface VehicleCollectionReport {
  total: number;
  passed: number;
  failed: number;
  status: "PASS" | "FAIL";
  classes: ClassValidationRow[];
}

const REQUIRED_GATES = [
  "dimensions",
  "groundContact",
  "rigging",
  "materials",
  "performance",
  "threeJsCompatibility",
] as const;

export function runVehicleCollectionValidation(publicModelsVehiclesDir: string): VehicleCollectionReport {
  const manifestPath = path.join(publicModelsVehiclesDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8")) as {
    vehicles: Array<{
      id: string;
      category: string;
      specClass?: string;
      lod0: string;
      lod1: string;
      lod2: string;
      collision: string;
      meta: string;
      validation: string;
    }>;
  };

  const publicRoot = path.resolve(publicModelsVehiclesDir, "..", "..");
  const byClass = new Map<string, ClassValidationRow>();

  const ensureRow = (cls: string): ClassValidationRow => {
    let row = byClass.get(cls);
    if (!row) {
      row = { specClass: cls, total: 0, passed: 0, failed: 0, errors: [] };
      byClass.set(cls, row);
    }
    return row;
  };

  for (const v of manifest.vehicles) {
    const cls = v.specClass ?? (v.category === "f1" ? "F1" : v.category.toUpperCase());
    const row = ensureRow(cls);
    row.total++;

    const errs: string[] = [];

    // 1. Check GLBs + meta + validation exist and are non-empty
    for (const rel of [v.lod0, v.lod1, v.lod2, v.collision, v.meta, v.validation]) {
      const abs = path.join(publicRoot, rel.replace(/^\//, ""));
      if (!fs.existsSync(abs) || fs.statSync(abs).size < 100) {
        errs.push(`missing_or_empty:${rel}`);
      }
    }

    // 2. Verify metadata coordinate convention & finite dimensions
    const metaAbs = path.join(publicRoot, v.meta.replace(/^\//, ""));
    if (fs.existsSync(metaAbs)) {
      const meta = JSON.parse(fs.readFileSync(metaAbs, "utf-8"));
      if (meta.coordinates?.forward !== "+X" || meta.coordinates?.up !== "+Y") {
        errs.push("invalid_coordinate_system");
      }
      const dm = meta.dimensionsMeasured;
      if (!dm || dm.length_m <= 2.5 || dm.width_m <= 1.2 || Math.abs(dm.ground_min_y_gltf) > 0.01) {
        errs.push("invalid_measured_dimensions");
      }
    }

    // 3. Verify independent Blender 6-gate validation report passed
    const valAbs = path.join(publicRoot, v.validation.replace(/^\//, ""));
    if (fs.existsSync(valAbs)) {
      const val = JSON.parse(fs.readFileSync(valAbs, "utf-8"));
      const dimGate = val.gates?.dimensions;
      const otherGatesPass = REQUIRED_GATES.filter((g) => g !== "dimensions").every(
        (g) => val.gates?.[g]?.status === "PASS"
      );
      const aeroAllowed = dimGate?.aeroInclusiveBbox === true && otherGatesPass;
      if (val.status !== "PASS" && !aeroAllowed) {
        errs.push(`validation_status:${val.status}`);
      }
      for (const g of REQUIRED_GATES) {
        if (g === "dimensions" && aeroAllowed) continue;
        if (val.gates?.[g]?.status !== "PASS") {
          errs.push(`gate_fail:${g}`);
        }
      }
    }

    // 4. Verify physics profile initialization
    const prof = getPhysicsProfile(v.specClass, v.category);
    if (!prof || prof.horsepower <= 0 || !Number.isFinite(prof.downforceMult)) {
      errs.push("invalid_physics_profile");
    }

    if (errs.length === 0) {
      row.passed++;
    } else {
      row.failed++;
      row.errors.push(`${v.id}: ${errs.join(", ")}`);
    }
  }

  const orderedClasses = ["F1", "GT3", "GT4", "GT2", "GTE", "CUP", "Endurance", "Rally1", "Rally2", "Rally3", "Rally4", "Historic"];
  const classes: ClassValidationRow[] = [];
  for (const key of orderedClasses) {
    const r = byClass.get(key);
    if (r) classes.push(r);
  }
  for (const [key, r] of byClass.entries()) {
    if (!orderedClasses.includes(key)) classes.push(r);
  }

  const total = classes.reduce((s, r) => s + r.total, 0);
  const passed = classes.reduce((s, r) => s + r.passed, 0);
  const failed = classes.reduce((s, r) => s + r.failed, 0);

  return {
    total,
    passed,
    failed,
    status: failed === 0 && total > 0 ? "PASS" : "FAIL",
    classes,
  };
}
