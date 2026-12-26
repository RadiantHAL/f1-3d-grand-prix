import assert from "node:assert";
import { existsSync } from "node:fs";
import { CAR_CATALOG } from "../src/game/CarCatalog";
import { GT_TEAMS, carSpecForSeat, gtCode, setRosterClass } from "../src/game/GtRoster";

const before = JSON.stringify(CAR_CATALOG);
setRosterClass("gt");
const teams = CAR_CATALOG.map((c) => GT_TEAMS[c.id]);
const drivers = teams.flatMap((t) => t.drivers);
assert.equal(teams.length, 11);
assert.equal(new Set(drivers.map((d) => d.number)).size, 22);
assert.equal(new Set(drivers.map((d) => d.code)).size, 22);
for (const d of drivers) assert.equal(gtCode(d.name), d.code);
for (const t of teams) {
  assert.ok(Math.abs(t.bop[0] + t.bop[1] + t.bop[2] - 3) < 1e-9, `BoP ${t.teamName}`);
  assert.notEqual(t.seatAccents[0], t.seatAccents[1]);
  for (const lod of ["lod0", "lod1"]) assert.ok(existsSync(`public/models/vehicles/gt/${t.model}_${lod}.glb`), t.model);
}
for (const c of CAR_CATALOG) assert.equal(carSpecForSeat(c, 2).carNumber, c.car2Number);
setRosterClass("f1");
assert.equal(JSON.stringify(CAR_CATALOG), before, "F1 roster restored");
console.log("GT roster: 11 teams, 22 drivers OK");
