// The built-in driver must get round every circuit without leaving the road.
import "./domStub";

const { Track } = await import("../src/game/Track");
const { TRACK_PRESETS } = await import("../src/game/TrackPresets");
const { Car } = await import("../src/game/Car");
const { CAR_CATALOG } = await import("../src/game/CarCatalog");
const { MaterialLibrary } = await import("../src/engine3d");

const dt = 1 / 60;
let failures = 0;
for (const spec of TRACK_PRESETS) {
  const track = new Track(spec);
  const car = new Car("A", false, CAR_CATALOG[0], 0, track, new MaterialLibrary(), "soft");
  car.setRollingStart(0.02, 50, track);
  const start = car.totalProgress;
  let t = 0, steps = 0, off = 0, barrier = 0;
  const isOutAndBackRally = spec.id === "ouninpohja_finland";
  const maxT = Math.max(400, Math.ceil(track.totalLen / 28));
  const targetProgress = isOutAndBackRally ? 0.46 : 1;
  while (car.totalProgress - start < targetProgress && t < maxT) {
    car.update(dt, car.aiControls(track, [car], 0, "dry", 99), track, 99, t, [car], 0, "dry", false, false, false);
    t += dt;
    steps++;
    if (car.surface === "OffTrack" || car.surface === "Gravel") off++;
    if (car.surface === "Barrier") barrier++;
  }
  const lapped = car.totalProgress - start >= targetProgress;
  const ok = lapped && barrier === 0 && off / steps < 0.02;
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"}: ${spec.id}: ${lapped ? `${isOutAndBackRally ? "stage" : "lap"} in ${t.toFixed(1)} s` : "no lap"}, ` +
    `${((100 * off) / steps).toFixed(1)}% off the road, ${barrier} barrier frames`);
}
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
if (failures) process.exit(1);
