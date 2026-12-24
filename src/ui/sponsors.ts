// One title and two secondary sponsor deals, paid after each career Grand Prix. Money is in $M.
import type { Duo } from "./careerDuo";

export interface Result { me: number; mate: number; fastest: boolean }
interface Offer { id: string; title?: boolean; name: string; goal: string; signing: number; base: number; pay: number; need: number; met: (r: Result) => boolean }

const podium = (r: Result) => r.me <= 3 || r.mate <= 3;
export const OFFERS: Offer[] = [
  { id: "safe", title: true, name: "Meridian Bank", goal: "Guaranteed cash, no target", signing: 1, base: 0.5, pay: 0, need: 0, met: () => false },
  { id: "bold", title: true, name: "Nova Energy", goal: "$4M once after 4 races with a podium", signing: 2, base: 0.2, pay: 4, need: 4, met: podium },
  { id: "points", name: "Kestrel Tyres", goal: "Both cars finish top 10", signing: 0, base: 0, pay: 0.5, need: 0, met: (r) => r.me <= 10 && r.mate <= 10 },
  { id: "rival", name: "Helix Watches", goal: "You finish ahead of your teammate", signing: 0, base: 0, pay: 0.4, need: 0, met: (r) => r.me < r.mate },
  { id: "podium", name: "Summit Air", goal: "Either car on the podium", signing: 0, base: 0, pay: 1, need: 0, met: podium },
  { id: "lap", name: "Vector Data", goal: "You set the fastest lap", signing: 0, base: 0, pay: 0.6, need: 0, met: (r) => r.fastest },
];

/** Returns the money earned and records the lines shown in the debrief. */
export function paySponsors(d: Duo, r: Result): number {
  let total = 0;
  d.notes = [];
  for (const o of OFFERS.filter((x) => d.deals.includes(x.id))) {
    let cash = o.base;
    if (o.met(r)) {
      const hits = (d.hits[o.id] = (d.hits[o.id] ?? 0) + 1);
      if (!o.need || hits === o.need) cash += o.pay;
    }
    if (cash) d.notes.push(`${o.name} paid $${cash.toFixed(1)}M`);
    total += cash;
  }
  return total;
}

export function renderSponsors(d: Duo, onSign: (bonus: number) => void): void {
  const el = document.getElementById("hub-sponsors");
  if (!el) return;
  const signed = OFFERS.filter((o) => d.deals.includes(o.id));
  const titleTaken = signed.some((o) => o.title);
  const secondTaken = signed.filter((o) => !o.title).length;
  el.innerHTML =
    `<h3>Sponsors</h3><p class="hint">Pick 1 title and 2 secondary deals. A signed deal lasts the season.</p>` +
    OFFERS.map((o) => {
      const on = d.deals.includes(o.id);
      const full = o.title ? titleTaken : secondTaken >= 2;
      const terms = [o.signing && `$${o.signing}M on signing`, o.base && `$${o.base}M per race`, !o.need && o.pay && `$${o.pay}M each time`].filter(Boolean).join(", ");
      const progress = on && o.need ? ` (${Math.min(d.hits[o.id] ?? 0, o.need)}/${o.need})` : "";
      return `<div class="deal${on ? " on" : ""}"><div><strong>${o.name}</strong> <small>${o.title ? "Title" : "Secondary"}</small>` +
        `<p>${o.goal}${progress}. ${terms}</p></div>` +
        `<button type="button" class="btn-sm" data-deal="${o.id}"${on || full ? " disabled" : ""}>${on ? "Signed" : "Sign"}</button></div>`;
    }).join("");
  el.onclick = (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-deal]")?.dataset.deal;
    const offer = OFFERS.find((o) => o.id === id);
    if (!offer || d.deals.includes(offer.id)) return;
    d.deals.push(offer.id);
    onSign(offer.signing);
  };
}
