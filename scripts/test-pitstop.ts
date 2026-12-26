import { PitStopSession, WHEEL_OPS, type PitEvent } from "../src/game/PitStopSession";

let fails = 0;
const ok = (c: boolean, m: string): void => {
  if (!c) { fails++; console.error("FAIL:", m); } else console.log("ok  :", m);
};
const run = (s: PitStopSession, safe: (t: number) => boolean = () => true, max = 30): number => {
  let t = 0;
  while (!s.finished && t < max) { s.update(1 / 60, { safeRelease: safe(t) }); t += 1 / 60; }
  return t;
};
const mk = (o: Partial<{ wing: number | null; cur: number; dmg: number; rate: number; fault: number; seed: number; rep: "Auto"|"Yes"|"No" }> = {}, ev?: PitEvent[]) =>
  new PitStopSession({
    plan: { compound: "soft", wingTarget: o.wing ?? null, repairWing: o.rep ?? "Auto" },
    wingCurrent: o.cur ?? 5, frontWingDamage: o.dmg ?? 0, crewRate: o.rate ?? 1,
    faultChance: o.fault ?? 0, seed: o.seed ?? 1, onEvent: (e) => ev?.push(e),
  });

// 1 clean stop
{
  const ev: PitEvent[] = []; const s = mk({}, ev); const t = run(s);
  ok(s.phase === "done", "clean stop completes");
  ok(s.finalStopTime! > 1.6 && s.finalStopTime! < 3.0, `stop time plausible (${s.finalStopTime?.toFixed(2)}s)`);
  const idx = (type: string, op?: string) => ev.findIndex((e) => e.type === type && (!op || (e as any).op === op));
  ok(idx("jack_up", "jackFront") < idx("wheel_off", "wheelFL"), "wheels only come off after jacks are up");
  ok(ev.filter((e) => e.type === "wheel_off").length === 4 && ev.filter((e) => e.type === "wheel_on").length === 4, "4 wheels off + 4 on");
  ok(ev.filter((e) => e.type === "wheel_on").every((e) => ev.findIndex((x) => x === e) > ev.findIndex((x) => x.type === "wheel_off")), "off before on");
  ok(idx("jack_down", "jackFront") > ev.map((e) => e.type).lastIndexOf("wheel_on"), "jacks lower only after last wheel on");
  ok(idx("released") === ev.length - 1, "release is the last event");
  ok(ev.some((e) => e.type === "compound_fitted"), "compound fitted event");
  ok(s.lift === 0, "car fully lowered on release");
  ok(!s.ops.frontWing.required, "wing op not required when nothing to change");
}
// 2 crew rate monotonic
{
  const a = mk({ rate: 1 }); run(a); const b = mk({ rate: 2 }); run(b);
  ok(b.finalStopTime! < a.finalStopTime! * 0.6, `better crew is faster (${a.finalStopTime?.toFixed(2)} -> ${b.finalStopTime?.toFixed(2)})`);
}
// 3 wing change drives real setup + locks
{
  const ev: PitEvent[] = []; const s = mk({ wing: 8 }, ev);
  ok(s.wingRequired, "wing op required when target != current");
  run(s);
  const steps = ev.filter((e) => e.type === "wing_step").map((e: any) => e.value);
  ok(JSON.stringify(steps) === "[6,7,8]", `wing steps 6,7,8 (${steps})`);
  ok(s.wingValue === 8, "final wing value = target");
}
// 4 wing repair
{
  const ev: PitEvent[] = []; const s = mk({ dmg: 0.5 }, ev); run(s);
  ok(ev.some((e) => e.type === "wing_repaired") && s.frontWingDamage === 0, "damage repaired in Auto");
  const n = mk({ dmg: 0.5, rep: "No" }); run(n);
  ok(n.frontWingDamage === 0.5 && !n.wingRequired, "repair 'No' leaves damage");
}
// 5 unsafe release is held
{
  const s = mk({}); const t = run(s, (t) => t > 6, 20);
  ok(s.phase === "done" && s.finalStopTime! > 6 && s.holdTime > 3, `held until safe (stop ${s.finalStopTime?.toFixed(2)}, hold ${s.holdTime.toFixed(2)})`);
  const u = mk({}); run(u, () => false, 10);
  ok(!u.finished && u.phase === "release", "never releases while unsafe");
}
// 6 faults
{
  let anyFault = false, slower = true;
  for (let seed = 1; seed < 40; seed++) {
    const f = mk({ fault: 1, seed }); const ev: PitEvent[] = [];
    const f2 = new PitStopSession({ plan: { compound: "soft", wingTarget: null, repairWing: "Auto" }, wingCurrent: 5, frontWingDamage: 0, crewRate: 1, faultChance: 1, seed, onEvent: (e) => ev.push(e) });
    run(f2); const c = mk({ seed }); run(c);
    if (ev.some((e) => e.type === "wheel_fault")) anyFault = true;
    if (!(f2.finalStopTime! > c.finalStopTime!)) slower = false;
    if (f2.phase !== "done") { ok(false, "fault stop still completes"); }
  }
  ok(anyFault && slower, "wheel faults happen, add real time, and stop still completes");
}
// 7 abort legality
{
  const s = mk({}); for (let i = 0; i < 20; i++) s.update(1 / 60, { safeRelease: true });
  ok(s.abort("test") === true, "abort allowed before tyres come off");
  run(s); ok(s.phase === "aborted" && s.lift === 0 && WHEEL_OPS.every((w) => s.ops[w].stage === "mounted_old"), "aborted stop leaves car lowered, wheels untouched");
  const t = mk({}); let n = 0; while (!t.compoundLocked && n++ < 2000) t.update(1 / 60, { safeRelease: true });
  ok(t.abort("late") === false, "abort refused once a tyre is off");
  ok(t.setCompound("wet") === false, "compound locked once tyres come off");
}
// 8 crew gate holds work
{
  const s = mk({}); let t = 0;
  while (t < 3) { s.update(1 / 60, { safeRelease: true, crewReady: (op) => op !== "wheelRR" }); t += 1 / 60; }
  ok(!s.finished && s.ops.wheelRR.status === "preparing", "crew gate: op waits for its mechanic");
}
// 9 plan edits
{
  const s = mk({}); ok(s.setCompound("inter") && s.plan.compound === "inter", "compound editable before commit");
  ok(s.setWingTarget(9) && s.wingRequired, "wing target editable before commit");
}
// 10 FIA 5s time penalty hold locks mechanics, then performs full tyre service
{
  const ev: PitEvent[] = [];
  const s = new PitStopSession({
    plan: { compound: "medium", wingTarget: null, repairWing: "Auto" },
    wingCurrent: 5, frontWingDamage: 0, crewRate: 1, faultChance: 0, seed: 7,
    penaltyHoldSecs: 5.0, stopAndGo: false, onEvent: (e) => ev.push(e),
  });
  ok(s.phase === "penalty_hold", "5s time penalty starts in penalty_hold");
  ok(s.currentOperation.startsWith("SERVING PENALTY:"), `HUD shows SERVING PENALTY (${s.currentOperation})`);
  for (let i = 0; i < 60 * 3; i++) s.update(1 / 60, { safeRelease: true });
  ok(s.phase === "penalty_hold" && WHEEL_OPS.every((w) => s.ops[w].status === "waiting"), "mechanics locked during 5s penalty hold");
  run(s, () => true, 20);
  ok(s.phase === "done", "5s penalty stop completes");
  ok(ev.some((e) => e.type === "penalty_served" && e.seconds === 5 && !e.stopAndGo), "penalty_served event emitted");
  const penIdx = ev.findIndex((e) => e.type === "penalty_served");
  const jackIdx = ev.findIndex((e) => e.type === "jack_up");
  ok(penIdx >= 0 && penIdx < jackIdx, "jacks only engage after penalty hold expires");
  ok(s.finalStopTime! >= 6.8, `total stop includes 5s penalty + tyre service (${s.finalStopTime?.toFixed(2)}s)`);
}
// 11 FIA 10s Stop-and-Go holds 10s with ZERO work on the car, then releases immediately
{
  const ev: PitEvent[] = [];
  const s = new PitStopSession({
    plan: { compound: "hard", wingTarget: 9, repairWing: "Yes" },
    wingCurrent: 5, frontWingDamage: 0.4, crewRate: 1, faultChance: 0, seed: 11,
    penaltyHoldSecs: 10.0, stopAndGo: true, onEvent: (e) => ev.push(e),
  });
  ok(s.phase === "penalty_hold" && s.stopAndGo, "10s Stop-and-Go starts in penalty_hold");
  run(s, () => true, 20);
  ok(s.phase === "done", "10s Stop-and-Go releases cleanly");
  ok(ev.some((e) => e.type === "penalty_served" && e.seconds === 10 && e.stopAndGo), "stopAndGo penalty_served emitted");
  ok(!ev.some((e) => e.type === "wheel_off" || e.type === "wing_repaired"), "NO work performed on car during 10s Stop-and-Go");
  ok(s.finalStopTime! >= 9.9 && s.finalStopTime! < 10.5, `10s Stop-and-Go duration ~10.0s (${s.finalStopTime?.toFixed(2)}s)`);
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED"); process.exit(fails ? 1 : 0);
