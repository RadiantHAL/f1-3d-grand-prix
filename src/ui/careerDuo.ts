import { newTeam, type Roster, type Team } from "./team";
// The player's two cars: points, last Grand Prix finish and head-to-head.
export interface Duo { matePts: number; round: number; me: number; mate: number; ahead: number; behind: number; deals: string[]; hits: Record<string, number>; notes: string[]; team: Team; roster: Roster }
export const newDuo = (): Duo => ({ matePts: 0, round: 0, me: 0, mate: 0, ahead: 0, behind: 0, deals: [], hits: {}, notes: [], team: newTeam(), roster: {} });

/** Positions are 0-based finishing order (-1 = not found). round is null for a Sprint. */
export function scoreDuo(d: Duo, me: number, mate: number, table: readonly number[], round: number | null): void {
  if (mate < 0) return;
  d.matePts += table[mate] ?? 0;
  if (round === null || me < 0) return;
  Object.assign(d, { round, me: me + 1, mate: mate + 1 });
  if (me < mate) d.ahead++;
  else d.behind++;
}

export function renderDuo(
  d: Duo,
  team: { driverName: string; driver2Name: string; carNumber: number; car2Number: number; teamName: string; primaryHex: number },
  seat: 1 | 2,
  myPts: number
): void {
  const el = document.getElementById("hub-duo");
  if (!el) return;
  const one = [team.driverName, team.carNumber] as const;
  const two = [team.driver2Name, team.car2Number] as const;
  const [me, mate] = seat === 2 ? [two, one] : [one, two];
  const card = (who: readonly [string, number], role: string, pts: number, pos: number) =>
    `<div class="duo-card"><b class="duo-num">${who[1]}</b><div><strong>${who[0]}</strong><small>${role}</small></div>` +
    `<dl><dt>Points</dt><dd>${pts}</dd><dt>Last race</dt><dd>${pos ? "P" + pos : "–"}</dd></dl></div>`;
  const total = d.ahead + d.behind;
  el.style.setProperty("--livery", "#" + team.primaryHex.toString(16).padStart(6, "0"));
  el.innerHTML =
    card(me, "You", myPts, d.me) +
    card(mate, "Teammate", d.matePts, d.mate) +
    `<div class="duo-h2h"><span>Head-to-head ${d.ahead}–${d.behind}</span><i style="--share:${total ? (d.ahead / total) * 100 : 50}%"></i>` +
    `<span>${team.teamName}: ${myPts + d.matePts} pts${d.round ? `, last scored in round ${d.round}` : ""}</span>${d.notes.length ? `<span>Last race sponsors: ${d.notes.join(", ")}</span>` : ""}</div>`;
}
