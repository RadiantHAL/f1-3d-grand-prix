// Power unit pool, teammate contract and morale, driver market and the sister-team pipeline.
import { CAR_CATALOG } from "../game/CarCatalog";
import { isGtRoster } from "../game/GtRoster";
import type { Duo } from "./careerDuo";

export const PARTS = [
  ["ICE", 3, "Combustion engine. Wears with race distance."],
  ["MGU-K", 3, "Recovers braking energy and adds drive."],
  ["MGU-H", 3, "Recovers exhaust heat from the turbo."],
  ["Turbo", 3, "Compresses intake air for more power."],
  ["Energy Store", 2, "Battery holding recovered energy."],
  ["Electronics", 2, "Controls the whole power unit."],
  ["Gearbox", 4, "Puts power to the wheels."],
] as const;
interface Pool { wear: number[]; fit: number }
export interface Team { pu: Pool[][]; car: number; penalty: number[]; morale: number; left: number }
export const newTeam = (): Team => ({ pu: [0, 1].map(() => PARTS.map(() => ({ wear: [0], fit: 0 }))), car: 0, penalty: [0, 0], morale: 60, left: 6 });

/** Seconds added to a car's Grand Prix: extra units ordered, plus 5 per fitted unit over 80% worn. */
export const puPenalty = (t: Team, car: number) => t.penalty[car] + 5 * t.pu[car].filter((p) => p.wear[p.fit] > 80).length;

export function afterRace(t: Team, me: number, mate: number): void {
  for (const car of t.pu) for (const p of car) p.wear[p.fit] = Math.min(100, p.wear[p.fit] + 10 + Math.round(Math.random() * 8));
  t.penalty = [0, 0];
  t.morale = Math.max(0, Math.min(100, t.morale + (mate <= 10 ? 6 : -4) + (mate < me ? 3 : -3)));
  t.left = Math.max(0, t.left - 1);
}

// name, pace, salary per race ($M)
export const AGENTS = [["BEARMAN", 0.93, 0.4], ["LINDBLAD", 0.9, 0.2], ["DOOHAN", 0.89, 0.15], ["BOTTAS", 0.92, 0.35]] as const;
export type Roster = Record<string, string>; // team id -> second driver
const original = CAR_CATALOG.map((c) => ({ name: c.driver2Name, pace: c.aiPace }));

/** Writes a roster into the catalog; an empty roster restores the real line-up. */
export function applyRoster(r: Roster, myTeam = ""): void {
  if (isGtRoster()) return; // the driver market is F1 only
  CAR_CATALOG.forEach((c, i) => {
    c.driver2Name = r[c.id] ?? original[i].name;
    const agent = AGENTS.find((a) => a[0] === r[c.id]);
    c.aiPace = agent && c.id === myTeam ? agent[1] : original[i].pace;
  });
}

/** Off-season: sometimes Red Bull's second seat opens. About 82% of the time Racing Bulls fills it. */
export function offSeason(r: Roster, rng: () => number = Math.random): Roster {
  if (rng() > 0.4) return { ...r };
  const second = (id: string) => r[id] ?? original[CAR_CATALOG.findIndex((c) => c.id === id)].name;
  const taken = new Set([second("apex_rb"), second("faenza")]);
  const free = AGENTS.map((a) => a[0] as string).filter((n) => !taken.has(n));
  const pick = () => free.splice(Math.floor(rng() * free.length), 1)[0];
  if (rng() < 0.82) return { ...r, apex_rb: second("faenza"), faenza: pick() };
  return { ...r, apex_rb: pick() };
}

export function renderTeam(d: Duo, myTeam: string, budget: number, spend: (cost: number) => void): void {
  const el = document.getElementById("hub-market");
  const pu = document.getElementById("hub-pu");
  if (!el || !pu) return;
  const t = d.team;
  const mate = CAR_CATALOG.find((c) => c.id === myTeam)!.driver2Name;
  const agent = AGENTS.find((a) => a[0] === mate);
  const badge = t.morale >= 65 ? "Team Player" : t.morale >= 35 ? "Professional" : "Mutiny Risk";
  const btn = (act: string, label: string, off = false) => `<button type="button" class="btn-sm" data-act="${act}"${off ? " disabled" : ""}>${label}</button>`;
  el.innerHTML = isGtRoster() ? "" :
    `<h3>Teammate contract</h3><div class="deal"><div><strong>${mate}</strong> <small>${badge}, morale ${t.morale}</small>` +
    `<p>${t.left ? `${t.left} races left` : "Contract expired: salary doubles until renewed"}. $${agent?.[2] ?? 0.3}M per race</p></div>${btn("renew", "Renew $0.5M", t.left > 2 || budget < 0.5)}</div>` +
    `<h3>Driver market</h3>` +
    AGENTS.filter((a) => !Object.values(d.roster).includes(a[0])).map((a) =>
      `<div class="deal"><div><strong>${a[0]}</strong><p>Pace ${Math.round(a[1] * 100)}, $${a[2]}M per race</p></div>${btn("sign:" + a[0], "Sign $1.5M", budget < 1.5)}</div>`
    ).join("");
  pu.innerHTML =
    `<div class="rd-subhead">POWER UNIT AND GEARBOX</div><p>${btn("car:0", "Car 1 (you)" + (t.car === 0 ? " ✓" : ""), t.car === 0)} ${btn("car:1", "Car 2 (teammate)" + (t.car === 1 ? " ✓" : ""), t.car === 1)} Next race penalty: ${puPenalty(t, t.car)} s</p>` +
    PARTS.map(([name, max, what], i) => {
      const p = t.pu[t.car][i];
      const units = p.wear.map((w, n) => btn(`fit:${i}:${n}`, `${n + 1}: ${w}%${n === p.fit ? " fitted" : ""}`, n === p.fit)).join(" ");
      return `<div class="deal"><div><strong>${name}</strong> <small>${p.wear.length} of ${max} used</small><p>${what}</p></div><div>${units} ${btn("add:" + i, p.wear.length >= max ? "+ (10 s)" : "+ new")}</div></div>`;
    }).join("");
  const act = (e: Event) => {
    const [kind, a, b] = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act?.split(":") ?? [];
    if (!kind) return;
    let cost = 0;
    if (kind === "car") t.car = +a;
    if (kind === "fit") t.pu[t.car][+a].fit = +b;
    if (kind === "add") {
      const p = t.pu[t.car][+a];
      if (p.wear.length >= PARTS[+a][1]) t.penalty[t.car] += 10;
      p.fit = p.wear.push(0) - 1;
    }
    if (kind === "renew") { t.left = 8; t.morale = Math.min(100, t.morale + 8); cost = 0.5; }
    if (kind === "sign") { d.roster[myTeam] = a; t.left = 8; t.morale = 60; d.matePts = d.ahead = d.behind = d.mate = 0; cost = 1.5; applyRoster(d.roster, myTeam); }
    spend(cost);
  };
  el.onclick = pu.onclick = act;
}
