import {
  ENGINE_SUPPLIERS,
  type EngineSupplierId,
  type PendingUpgrade,
  type RdPartKey,
  type TeamUpgrades,
} from "./Car";

const TIER_COLORS = ["#334155", "#38bdf8", "#00d9ff", "#21d58b", "#fbbf24"] as const;

function tierColor(level: number): string {
  const idx = Math.max(0, Math.min(4, Math.round(level)));
  return TIER_COLORS[idx];
}

export function renderEngineBadgeSvg(color: string): string {
  return `
    <svg class="rd-pu-svg" viewBox="0 0 64 40" width="52" height="32" aria-hidden="true">
      <rect x="4" y="10" width="56" height="22" rx="5" fill="#0f172a" stroke="${color}" stroke-width="1.8" />
      <rect x="12" y="14" width="12" height="14" rx="2" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="1.2" />
      <rect x="26" y="14" width="12" height="14" rx="2" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="1.2" />
      <rect x="40" y="14" width="12" height="14" rx="2" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="1.2" />
      <path d="M10 10 L18 4 H46 L54 10" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" />
      <circle cx="18" cy="21" r="2.2" fill="${color}" />
      <circle cx="32" cy="21" r="2.2" fill="${color}" />
      <circle cx="46" cy="21" r="2.2" fill="${color}" />
      <path d="M18 32 V37 M32 32 V37 M46 32 V37" stroke="${color}" stroke-width="1.6" stroke-linecap="round" opacity="0.7" />
    </svg>
  `;
}

export function renderPartIconSvg(partKey: RdPartKey, level: number): string {
  const c = level > 0 ? tierColor(level) : "#64748b";
  switch (partKey) {
    case "frontWing":
      return `<svg class="rd-part-icon" viewBox="0 0 36 24" aria-hidden="true">
        <path d="M2 16 H34 V19 H2 Z" fill="${c}" fill-opacity="0.3" stroke="${c}" stroke-width="1.5"/>
        <path d="M4 11 H32 V14 H4 Z" fill="${c}" fill-opacity="0.55" stroke="${c}" stroke-width="1.4"/>
        <path d="M15 4 H21 L23 19 H13 Z" fill="#0f172a" stroke="${c}" stroke-width="1.4"/>
        <path d="M2 9 V20 M34 9 V20" stroke="${c}" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    case "rearWing":
      return `<svg class="rd-part-icon" viewBox="0 0 36 24" aria-hidden="true">
        <rect x="6" y="4" width="24" height="7" rx="1.5" fill="${c}" fill-opacity="0.45" stroke="${c}" stroke-width="1.5"/>
        <rect x="8" y="13" width="20" height="3" rx="1" fill="${c}" fill-opacity="0.3" stroke="${c}" stroke-width="1.3"/>
        <path d="M14 11 V21 M22 11 V21" stroke="${c}" stroke-width="1.6"/>
        <path d="M6 3 V20 M30 3 V20" stroke="${c}" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    case "floor":
      return `<svg class="rd-part-icon" viewBox="0 0 36 24" aria-hidden="true">
        <path d="M6 15 L10 7 H26 L30 15 L26 19 H10 Z" fill="${c}" fill-opacity="0.28" stroke="${c}" stroke-width="1.5"/>
        <path d="M12 10 V17 M18 8 V18 M24 10 V17" stroke="${c}" stroke-width="1.3" opacity="0.85"/>
        <path d="M3 16 L8 15 M33 16 L28 15" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case "ice":
      return `<svg class="rd-part-icon" viewBox="0 0 36 24" aria-hidden="true">
        <rect x="6" y="7" width="24" height="12" rx="2.5" fill="${c}" fill-opacity="0.25" stroke="${c}" stroke-width="1.5"/>
        <path d="M11 7 L14 4 H22 L25 7" fill="none" stroke="${c}" stroke-width="1.4"/>
        <circle cx="12" cy="13" r="2.2" fill="${c}"/>
        <circle cx="18" cy="13" r="2.2" fill="${c}"/>
        <circle cx="24" cy="13" r="2.2" fill="${c}"/>
      </svg>`;
    case "ersBattery":
      return `<svg class="rd-part-icon" viewBox="0 0 36 24" aria-hidden="true">
        <rect x="5" y="6" width="23" height="12" rx="2" fill="${c}" fill-opacity="0.22" stroke="${c}" stroke-width="1.5"/>
        <rect x="28" y="9" width="3" height="6" rx="1" fill="${c}"/>
        <path d="M18 8 L13 13 H17 L15 16 L21 11 H17 Z" fill="${c}"/>
      </svg>`;
    case "chassis":
      return `<svg class="rd-part-icon" viewBox="0 0 36 24" aria-hidden="true">
        <path d="M4 15 Q18 3 32 15 L29 19 H7 Z" fill="${c}" fill-opacity="0.26" stroke="${c}" stroke-width="1.5"/>
        <ellipse cx="18" cy="13" rx="6" ry="3" fill="#0f172a" stroke="${c}" stroke-width="1.3"/>
      </svg>`;
    case "cooling":
      return `<svg class="rd-part-icon" viewBox="0 0 36 24" aria-hidden="true">
        <circle cx="18" cy="12" r="8" fill="${c}" fill-opacity="0.18" stroke="${c}" stroke-width="1.5"/>
        <path d="M18 4 V20 M10 12 H26 M12.5 6.5 L23.5 17.5 M23.5 6.5 L12.5 17.5" stroke="${c}" stroke-width="1.2" opacity="0.8"/>
        <circle cx="18" cy="12" r="3" fill="#0f172a" stroke="${c}" stroke-width="1.4"/>
      </svg>`;
    case "pitCrew":
      return `<svg class="rd-part-icon" viewBox="0 0 36 24" aria-hidden="true">
        <path d="M6 9 H24 L27 13 H13 L11 20 H6 Z" fill="${c}" fill-opacity="0.32" stroke="${c}" stroke-width="1.5" stroke-linejoin="round"/>
        <rect x="25" y="10" width="6" height="2" rx="1" fill="${c}"/>
        <circle cx="10" cy="12" r="1.4" fill="#fff" opacity="0.8"/>
      </svg>`;
  }
}

export interface StatBarItem {
  label: string;
  ratio: number; // 0..1
  color: string;
}

export function renderStatBars(bars: StatBarItem[]): string {
  return `<div class="rd-stat-bars">${bars
    .map((b) => {
      const pct = Math.max(8, Math.min(100, Math.round(b.ratio * 100)));
      return `<div class="rd-bar-row">
        <span class="rd-bar-label">${b.label}</span>
        <div class="rd-bar-track">
          <div class="rd-bar-fill" style="width:${pct}%;background:${b.color};box-shadow:0 0 8px ${b.color}55;"></div>
        </div>
      </div>`;
    })
    .join("")}</div>`;
}

export function renderEngineStatBars(puId: EngineSupplierId): string {
  const pu = ENGINE_SUPPLIERS[puId];
  return renderStatBars([
    { label: "SPEED", ratio: (pu.speedBonus - 0.008) / 0.02, color: pu.color },
    { label: "ACCEL", ratio: (pu.accelBonus - 0.01) / 0.019, color: pu.color },
    { label: "ERS", ratio: (pu.ersHarvestBonus - 0.01) / 0.021, color: "#00d9ff" },
    { label: "RELIAB", ratio: (pu.reliabilityPct - 86) / 14, color: "#21d58b" },
  ]);
}

export function renderTierPips(level: number, inFlight: boolean): string {
  const pips: string[] = [];
  for (let i = 1; i <= 4; i++) {
    const filled = i <= level;
    const pendingNext = !filled && inFlight && i === level + 1;
    const bg = filled ? tierColor(level) : "transparent";
    const cls = filled ? "rd-pip filled" : pendingNext ? "rd-pip pending" : "rd-pip";
    pips.push(`<span class="${cls}" style="${filled ? `background:${bg};box-shadow:0 0 7px ${bg}88;border-color:${bg};` : ""}"></span>`);
  }
  return `<div class="rd-pips" aria-label="Tier ${level} of 4">${pips.join("")}</div>`;
}

export function renderCarBlueprintSvg(
  upgrades: TeamUpgrades,
  pending: PendingUpgrade[]
): string {
  const pendingSet = new Set(pending.map((p) => p.partKey));
  const pu = ENGINE_SUPPLIERS[upgrades.engineSupplier ?? "honda"];

  const zone = (key: RdPartKey) => {
    const lv = upgrades[key] ?? 0;
    const isP = pendingSet.has(key);
    const c = tierColor(lv);
    return {
      fill: c,
      stroke: isP ? "#fbbf24" : c,
      cls: isP ? "bp-zone pulse" : "bp-zone",
    };
  };

  const fw = zone("frontWing");
  const ch = zone("chassis");
  const fl = zone("floor");
  const co = zone("cooling");
  const ic = zone("ice");
  const er = zone("ersBattery");
  const rw = zone("rearWing");
  const pc = zone("pitCrew");

  return `
    <div class="rd-bp-top">
      <div class="rd-bp-title">
        <span class="rd-bp-dot"></span>
        <span>CHASSIS AERO &amp; POWER UNIT BLUEPRINT</span>
      </div>
      <div class="rd-bp-pu-pill" style="border-color:${pu.color};color:${pu.color};">
        <span class="rd-bp-pu-led" style="background:${pu.color};"></span>
        ${pu.name}
      </div>
    </div>
    <svg class="rd-bp-svg" viewBox="0 0 720 185" role="img" aria-label="Top-down F1 car upgrade blueprint">
      <!-- Center symmetry line -->
      <line x1="20" y1="92" x2="700" y2="92" stroke="rgba(255,255,255,0.08)" stroke-dasharray="6 6" />

      <!-- Pit Crew / Wheel Bay Halos -->
      <g class="${pc.cls}">
        <rect x="135" y="18" width="66" height="24" rx="6" fill="#0b1220" stroke="${pc.stroke}" stroke-width="2" />
        <rect x="135" y="142" width="66" height="24" rx="6" fill="#0b1220" stroke="${pc.stroke}" stroke-width="2" />
        <rect x="520" y="16" width="76" height="28" rx="6" fill="#0b1220" stroke="${pc.stroke}" stroke-width="2" />
        <rect x="520" y="140" width="76" height="28" rx="6" fill="#0b1220" stroke="${pc.stroke}" stroke-width="2" />
      </g>

      <!-- Suspension wishbones -->
      <path d="M168 42 L200 76 M168 142 L200 108 M555 44 L515 74 M555 140 L515 110" stroke="rgba(148,163,184,0.55)" stroke-width="3" />

      <!-- Venturi Floor & Sidepods -->
      <path class="${fl.cls}" d="M245 48 L475 48 L510 66 L510 118 L475 136 L245 136 L220 116 L220 68 Z"
        fill="${fl.fill}" fill-opacity="0.28" stroke="${fl.stroke}" stroke-width="2.2" />

      <!-- Cooling / Radiators -->
      <rect class="${co.cls}" x="268" y="54" width="90" height="16" rx="4" fill="${co.fill}" fill-opacity="0.52" stroke="${co.stroke}" stroke-width="1.8" />
      <rect class="${co.cls}" x="268" y="114" width="90" height="16" rx="4" fill="${co.fill}" fill-opacity="0.52" stroke="${co.stroke}" stroke-width="1.8" />

      <!-- Chassis Monocoque & Nose -->
      <path class="${ch.cls}" d="M80 83 L235 72 L345 72 L355 92 L345 112 L235 112 L80 101 Z"
        fill="${ch.fill}" fill-opacity="0.42" stroke="${ch.stroke}" stroke-width="2.2" />
      <ellipse cx="290" cy="92" rx="34" ry="13" fill="#090d16" stroke="${ch.stroke}" stroke-width="1.8" />

      <!-- Front Wing -->
      <path class="${fw.cls}" d="M46 28 L86 28 L98 58 L98 126 L86 156 L46 156 L58 122 L58 62 Z"
        fill="${fw.fill}" fill-opacity="0.45" stroke="${fw.stroke}" stroke-width="2.2" />
      <rect x="44" y="24" width="46" height="6" rx="2" fill="${fw.fill}" />
      <rect x="44" y="154" width="46" height="6" rx="2" fill="${fw.fill}" />

      <!-- ERS Battery Pack -->
      <rect class="${er.cls}" x="348" y="76" width="52" height="32" rx="5" fill="${er.fill}" fill-opacity="0.48" stroke="${er.stroke}" stroke-width="2" />
      <path d="M377 82 L367 93 H375 L371 102 L383 90 H375 Z" fill="#fff" opacity="0.9" />

      <!-- ICE Power Unit -->
      <path class="${ic.cls}" d="M408 72 L525 78 L538 92 L525 106 L408 112 Z"
        fill="${ic.fill}" fill-opacity="0.50" stroke="${ic.stroke}" stroke-width="2.2" />
      <circle cx="436" cy="92" r="5" fill="${pu.color}" />
      <circle cx="464" cy="92" r="5" fill="${pu.color}" />
      <circle cx="492" cy="92" r="5" fill="${pu.color}" />

      <!-- Rear Wing & Diffuser -->
      <path class="${rw.cls}" d="M604 34 L660 34 L666 150 L604 150 L612 118 L612 66 Z"
        fill="${rw.fill}" fill-opacity="0.48" stroke="${rw.stroke}" stroke-width="2.2" />
      <rect x="598" y="28" width="66" height="7" rx="2" fill="${rw.fill}" />
      <rect x="598" y="149" width="66" height="7" rx="2" fill="${rw.fill}" />

      <!-- Minimal clean labels -->
      <g class="bp-labels">
        <text x="68" y="16">FRONT WING</text>
        <text x="168" y="12">WHEEL GUN</text>
        <text x="290" y="176">COOLING &amp; FLOOR</text>
        <text x="374" y="64">ERS</text>
        <text x="466" y="64">ICE PU</text>
        <text x="215" y="62">CHASSIS</text>
        <text x="632" y="16">REAR WING</text>
      </g>
    </svg>
    <div class="rd-bp-legend">
      <span><i style="background:${TIER_COLORS[0]}"></i>BASE</span>
      <span><i style="background:${TIER_COLORS[1]}"></i>SPEC 1</span>
      <span><i style="background:${TIER_COLORS[2]}"></i>SPEC 2</span>
      <span><i style="background:${TIER_COLORS[3]}"></i>SPEC 3</span>
      <span><i style="background:${TIER_COLORS[4]}"></i>MAX</span>
      <span><i class="pulse-dot"></i>IN TRANSIT</span>
    </div>
  `;
}

export function renderDeliveryTimeline(
  pending: PendingUpgrade[],
  careerRound: number
): string {
  if (pending.length === 0) {
    return `<div class="rd-empty-pipe">All factory bays idle &mdash; select a department below to launch development.</div>`;
  }
  return pending
    .map((p) => {
      const left = Math.max(0, p.arrivesAtRound - careerRound);
      const isRush = p.rushed;
      const trackCls = isRush ? "rd-tl-line rush" : "rd-tl-line";
      const qaColor = isRush ? "#ffb020" : "#21d58b";
      const qaWidth = isRush ? 62 : 95;
      return `
        <div class="rd-timeline-card${isRush ? " rushed" : ""}">
          <div class="rd-tl-head">
            ${renderPartIconSvg(p.partKey, p.targetLevel)}
            <div class="rd-tl-title">
              <strong>${p.title}</strong>
              <span class="rd-tl-tag${isRush ? " rush" : ""}">${isRush ? "⚡ RUSHED" : "🛡 STANDARD"}</span>
            </div>
            <div class="rd-tl-qa">
              <span>QA CONFIDENCE</span>
              <div class="rd-bar-track"><div class="rd-bar-fill" style="width:${qaWidth}%;background:${qaColor};"></div></div>
            </div>
          </div>
          <div class="rd-tl-nodes">
            <div class="rd-tl-dot done"><span>NOW</span></div>
            <div class="${trackCls}"><div class="rd-tl-prog" style="width:${left <= 1 ? 62 : 34}%;background:${qaColor};"></div></div>
            ${left > 1 ? `<div class="rd-tl-dot mid"><span>R${careerRound + 2}</span></div><div class="${trackCls}"></div>` : ""}
            <div class="rd-tl-dot target" style="border-color:${qaColor};"><span>R${p.arrivesAtRound + 1}</span></div>
          </div>
        </div>
      `;
    })
    .join("");
}
