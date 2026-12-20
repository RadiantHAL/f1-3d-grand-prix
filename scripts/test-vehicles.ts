import path from "node:path";
import { runVehicleCollectionValidation } from "../src/testing/VehicleValidationSystem";

const dir = path.resolve(process.cwd(), "public", "models", "vehicles");
const report = runVehicleCollectionValidation(dir);

console.log("VEHICLE VALIDATION REPORT");
for (const c of report.classes) {
  console.log(`${c.specClass}:`);
  console.log(`Total: ${c.total}`);
  console.log(`Passed: ${c.passed}`);
  console.log(`Failed: ${c.failed}`);
  for (const e of c.errors) console.log(`  [ERROR] ${e}`);
}
console.log("Overall:");
console.log(`Total: ${report.total} | Passed: ${report.passed} | Failed: ${report.failed}`);
console.log(`Status: ${report.status}`);

if (report.status !== "PASS") {
  process.exit(1);
}
