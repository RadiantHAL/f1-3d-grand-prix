import assert from "node:assert";
import { existsSync } from "node:fs";
import { CAR_CATALOG } from "../src/game/CarCatalog";
import { carNo, carSpecForSeat, gtCode, setRosterClass } from "../src/game/GtRoster";
import { HYPER_TEAMS } from "../src/game/HyperRoster";

const before = JSON.stringify(CAR_CATALOG);
setRosterClass("endurance");
const teams = CAR_CATALOG.map((c) => HYPER_TEAMS[c.id]);
const drivers = teams.flatMap((t) => t.drivers);
assert.equal(new Set(teams.map((t) => t.model)).size, 11);
assert.equal(new Set(drivers.map((d) => d.code)).size, 22);
for (const d of drivers) assert.equal(gtCode(d.name), d.code);
const numbers = CAR_CATALOG.flatMap((c) => [1, 2].map((s) => carNo(c, carSpecForSeat(c, s as 1 | 2).carNumber)));
assert.deepEqual(numbers.sort(), ["1", "15", "19", "2", "2", "20", "3", "35", "36", "5", "50", "51", "6", "60", "63", "7", "8", "93", "93", "94", "007", "009"].sort());
for (const t of teams) {
  assert.notEqual(t.seatAccents[0], t.seatAccents[1]);
  for (const part of ["lod0", "lod1", "lod2", "collision"])
    assert.ok(existsSync(`public/models/vehicles/endurance/${t.model}_${part}.glb`), `${t.model}_${part}`);
}
setRosterClass("f1");
assert.equal(JSON.stringify(CAR_CATALOG), before, "F1 roster restored");
console.log("Hypercar roster: 11 teams, 22 drivers, 44 GLBs OK");
