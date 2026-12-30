/**
 * 3D Visual Placement Highlighting & Compact Interactive Inspector Bar (`src/qa/inspectorOverlay.ts`).
 *
 * Rendered ONLY when `?inspect=1` is active so normal gameplay UI/FPS is completely untouched.
 */
import * as THREE from "three";
import { PIT_CFG } from "../game/PitLane";
import type { PitPlaceAuditResult, PlacementAuditReport, PlacementIssue } from "./placementAuditor";

export type InspectorFilter = "all" | "pit_places" | "barriers" | "props";
export type InspectorCameraMode = "chase" | "drone" | "topdown";

export interface InspectorCallbacks {
  onFilterChange: (filter: InspectorFilter) => void;
  onCameraModeChange: (mode: InspectorCameraMode) => void;
  onTogglePause: () => void;
  onSpeedChange: (speed: number) => void;
  onJumpIssue: (issueIndex: number) => void;
  onJumpPitPlace: (pitIndex: number) => void;
  onExportJson: () => void;
}

function issueColorHex(issue: PlacementIssue): number {
  switch (issue.issueType) {
    case "BARRIER_ON_TRACK_OR_PIT":
    case "BARRIER_GAP":
    case "ROAD_OR_PIT_INTRUSION":
    case "PIT_BOX_MISSING_OR_COUNT_MISMATCH":
    case "PIT_BOX_MISALIGNED_OR_OVERLAPPING":
    case "PIT_FAST_LANE_BLOCKED":
    case "PIT_ENTRY_EXIT_ERROR":
      return 0xff1e3c; // Neon Red
    case "BARRIER_FLOATING_OR_SUNKEN":
    case "BARRIER_MISALIGNED_OR_PROTRUDING":
    case "FLOATING_PROP":
    case "SUNKEN_PROP":
    case "PIT_GARAGE_MISMATCH":
    case "PIT_CREW_OR_EQUIP_MISPLACED":
      return 0xff9f0a; // Bright Orange / Amber
    case "BARRIER_COLLISION_MISMATCH":
    case "MISALIGNED_ROTATION":
    case "PROP_OVERLAP":
      return 0x00e5ff; // Magenta / Cyan
  }
}

function issueShortLabel(issue: PlacementIssue): string {
  const shortType = issue.issueType
    .replace("BARRIER_ON_TRACK_OR_PIT", "ON TRACK/PIT")
    .replace("BARRIER_GAP", "BARRIER GAP")
    .replace("BARRIER_FLOATING_OR_SUNKEN", "FLOAT/SUNK")
    .replace("BARRIER_MISALIGNED_OR_PROTRUDING", `SKEW ${issue.rotationDeg.toFixed(0)}°`)
    .replace("BARRIER_COLLISION_MISMATCH", "COL MISMATCH")
    .replace("ROAD_OR_PIT_INTRUSION", "ROAD INTRUSION")
    .replace("FLOATING_PROP", "FLOATING")
    .replace("SUNKEN_PROP", "SUNKEN")
    .replace("MISALIGNED_ROTATION", `ROT ${issue.rotationDeg.toFixed(0)}°`)
    .replace("PROP_OVERLAP", "OVERLAP")
    .replace("PIT_BOX_MISSING_OR_COUNT_MISMATCH", "PIT MISSING")
    .replace("PIT_BOX_MISALIGNED_OR_OVERLAPPING", "PIT MISALIGNED")
    .replace("PIT_GARAGE_MISMATCH", "GARAGE MISMATCH")
    .replace("PIT_CREW_OR_EQUIP_MISPLACED", "CREW/EQUIP")
    .replace("PIT_FAST_LANE_BLOCKED", "FAST LANE BLK")
    .replace("PIT_ENTRY_EXIT_ERROR", "PIT RAMP ERR");
  return `${issue.category} #${issue.id} • ${shortType}`;
}

function makeLabelSprite(text: string, hexColor: number): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 84;
  const ctx = canvas.getContext("2d")!;
  const colorStr = `#${hexColor.toString(16).padStart(6, "0")}`;

  ctx.fillStyle = "rgba(11, 14, 20, 0.92)";
  ctx.fillRect(6, 6, canvas.width - 12, canvas.height - 12);
  ctx.lineWidth = 4;
  ctx.strokeStyle = colorStr;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.slice(0, 34), canvas.width / 2, canvas.height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(11.0, 1.8, 1);
  sprite.renderOrder = 999;
  return sprite;
}

export class TrackInspectorOverlay {
  public readonly group = new THREE.Group();
  private pitGroup = new THREE.Group();
  private markers: Array<{ issue: PlacementIssue; obj: THREE.Group }> = [];
  private pitMarkers: Array<{ pit: PitPlaceAuditResult; obj: THREE.Group }> = [];
  private report: PlacementAuditReport | null = null;
  private filter: InspectorFilter = "all";
  private cameraMode: InspectorCameraMode = "drone";
  private paused = false;
  private speed = 1;
  private activeIssueIdx = -1;
  private activePitIdx = -1;
  private barEl: HTMLDivElement | null = null;
  private progressEl: HTMLElement | null = null;
  private countEl: HTMLElement | null = null;
  private issueLabelEl: HTMLElement | null = null;
  private pauseBtn: HTMLButtonElement | null = null;
  private filterBtns = new Map<InspectorFilter, HTMLButtonElement>();
  private camBtns = new Map<InspectorCameraMode, HTMLButtonElement>();
  private speedBtns = new Map<number, HTMLButtonElement>();
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private callbacks: InspectorCallbacks;

  constructor(scene: THREE.Scene, callbacks: InspectorCallbacks) {
    this.group.name = "qa_inspector_highlights";
    this.pitGroup.name = "qa_pit_place_highlights";
    this.group.add(this.pitGroup);
    scene.add(this.group);
    this.callbacks = callbacks;
    this.mountBar();
    this.bindKeys();
  }

  public setReport(report: PlacementAuditReport): void {
    this.report = report;
    // Clear previous 3D markers (keep pitGroup mounted)
    for (const m of this.markers) {
      this.group.remove(m.obj);
    }
    this.markers = [];
    while (this.pitGroup.children.length > 0) {
      this.pitGroup.remove(this.pitGroup.children.pop()!);
    }
    this.pitMarkers = [];

    // Dedicated floor rectangles + numbered floating tags for EVERY pit place (PIT #1 .. #N)
    for (const pit of report.pitPlaceResults || []) {
      const hasCrit = pit.issues.some((i) => i.severity === "CRITICAL");
      const hex = pit.status === "PASS" ? 0x22c55e : hasCrit ? 0xff1e3c : 0xff9f0a;
      const pHolder = new THREE.Group();
      pHolder.name = `qa_pit_stall_${pit.teamSlot}`;

      const rectGeo = new THREE.PlaneGeometry(PIT_CFG.boxLength, PIT_CFG.boxWidth);
      const rectEdges = new THREE.EdgesGeometry(rectGeo);
      const outline = new THREE.LineSegments(
        rectEdges,
        new THREE.LineBasicMaterial({ color: hex, depthTest: false, transparent: true, opacity: 0.96 })
      );
      outline.rotation.x = -Math.PI / 2;
      outline.rotation.z = pit.boxYawRad;
      outline.position.set(pit.boxPosition.x, pit.boxPosition.y + 0.08, pit.boxPosition.z);
      outline.renderOrder = 994;
      pHolder.add(outline);

      const fill = new THREE.Mesh(
        rectGeo,
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: pit.status === "PASS" ? 0.14 : 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.rotation.z = pit.boxYawRad;
      fill.position.set(pit.boxPosition.x, pit.boxPosition.y + 0.07, pit.boxPosition.z);
      pHolder.add(fill);

      if (pit.status === "FAIL") {
        const beacon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.36, 12, 8),
          new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.55, depthWrite: false })
        );
        beacon.position.set(pit.boxPosition.x, pit.boxPosition.y + 6.0, pit.boxPosition.z);
        pHolder.add(beacon);
      }

      const tagText =
        pit.status === "PASS"
          ? `PIT #${pit.teamSlot} • PASS`
          : `PIT #${pit.teamSlot} • ${pit.issues[0]?.issueType.replace("PIT_", "").replace(/_/g, " ") || "FAIL"}`;
      const tag = makeLabelSprite(tagText, hex);
      tag.scale.set(9.2, 1.5, 1);
      tag.position.set(pit.boxPosition.x, pit.boxPosition.y + (pit.status === "PASS" ? 5.2 : 12.6), pit.boxPosition.z);
      pHolder.add(tag);

      this.pitGroup.add(pHolder);
      this.pitMarkers.push({ pit, obj: pHolder });
    }

    for (const issue of report.issues) {
      const hex = issueColorHex(issue);
      const holder = new THREE.Group();
      holder.name = `qa_marker_${issue.id}`;

      const min = new THREE.Vector3(issue.bbox.min.x, issue.bbox.min.y, issue.bbox.min.z);
      const max = new THREE.Vector3(issue.bbox.max.x, issue.bbox.max.y, issue.bbox.max.z);
      const size = new THREE.Vector3().subVectors(max, min);
      const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
      size.x = Math.max(size.x, 1.4);
      size.y = Math.max(size.y, 1.2);
      size.z = Math.max(size.z, 1.4);

      const boxGeo = new THREE.BoxGeometry(size.x, size.y, size.z);
      const edges = new THREE.EdgesGeometry(boxGeo);
      const wire = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: hex, depthTest: false, transparent: true, opacity: 0.95 })
      );
      wire.position.copy(center);
      wire.renderOrder = 995;
      holder.add(wire);

      // Tall beacon pillar
      const beaconGeo = new THREE.CylinderGeometry(0.18, 0.42, 14, 8);
      const beaconMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(center.x, max.y + 7.0, center.z);
      beacon.renderOrder = 990;
      holder.add(beacon);

      const label = makeLabelSprite(issueShortLabel(issue), hex);
      label.position.set(center.x, max.y + 15.2, center.z);
      holder.add(label);

      this.group.add(holder);
      this.markers.push({ issue, obj: holder });
    }

    this.applyFilterVisibility();
    this.updateCounts();
  }

  public getFilteredIssues(): PlacementIssue[] {
    if (!this.report) return [];
    if (this.filter === "pit_places") return this.report.issues.filter((i) => i.category === "PIT_PLACE");
    if (this.filter === "barriers") return this.report.issues.filter((i) => i.category === "BARRIER");
    if (this.filter === "props") return this.report.issues.filter((i) => i.category === "PROP");
    return this.report.issues;
  }

  public setFilter(filter: InspectorFilter): void {
    this.filter = filter;
    this.activeIssueIdx = -1;
    this.activePitIdx = -1;
    this.applyFilterVisibility();
    for (const [k, btn] of this.filterBtns) {
      btn.style.background = k === filter ? "#E10600" : "rgba(255,255,255,0.06)";
      btn.style.color = k === filter ? "#fff" : "#cbd5e1";
    }
    this.updateCounts();
    this.callbacks.onFilterChange(filter);
  }

  public setCameraMode(mode: InspectorCameraMode): void {
    this.cameraMode = mode;
    for (const [k, btn] of this.camBtns) {
      btn.style.background = k === mode ? "#0284c7" : "rgba(255,255,255,0.06)";
      btn.style.color = k === mode ? "#fff" : "#cbd5e1";
    }
    this.callbacks.onCameraModeChange(mode);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (this.pauseBtn) {
      this.pauseBtn.textContent = paused ? "▶ PLAY" : "❚❚ PAUSE";
      this.pauseBtn.style.background = paused ? "#16a34a" : "rgba(255,255,255,0.08)";
    }
  }

  public setSpeed(speed: number): void {
    this.speed = speed;
    for (const [k, btn] of this.speedBtns) {
      btn.style.background = k === speed ? "#f59e0b" : "rgba(255,255,255,0.06)";
      btn.style.color = k === speed ? "#0b0e14" : "#cbd5e1";
    }
  }

  public updateProgress(progress01: number): void {
    if (this.progressEl) {
      const pct = Math.max(0, Math.min(100, progress01 * 100));
      this.progressEl.textContent = `${pct.toFixed(0)}%`;
    }
  }

  public setActiveIssueLabel(issue: PlacementIssue | null): void {
    if (!this.issueLabelEl) return;
    if (!issue) {
      this.issueLabelEl.textContent = "Touring";
      return;
    }
    this.issueLabelEl.textContent = `#${issue.id} ${issue.issueType} (${issue.position.x}, ${issue.position.y}, ${issue.position.z})`;
  }

  public stepIssue(delta: -1 | 1): PlacementIssue | null {
    // In PIT PLACES ONLY mode, P/N steps cleanly through EVERY pit stall (PIT #1 .. #N)
    if (this.filter === "pit_places" && this.report && this.report.pitPlaceResults.length > 0) {
      const pits = this.report.pitPlaceResults;
      if (this.activePitIdx < 0) {
        this.activePitIdx = delta > 0 ? 0 : pits.length - 1;
      } else {
        this.activePitIdx = (this.activePitIdx + delta + pits.length) % pits.length;
      }
      const pit = pits[this.activePitIdx];
      if (this.issueLabelEl) {
        this.issueLabelEl.textContent = `PIT #${pit.teamSlot} • ${pit.status} (${pit.boxPosition.x}, ${pit.boxPosition.y}, ${pit.boxPosition.z})`;
      }
      this.callbacks.onJumpPitPlace(pit.pitIndex);
      return pit.issues[0] ?? null;
    }

    const list = this.getFilteredIssues();
    if (list.length === 0) {
      this.setActiveIssueLabel(null);
      return null;
    }
    if (this.activeIssueIdx < 0) {
      this.activeIssueIdx = delta > 0 ? 0 : list.length - 1;
    } else {
      this.activeIssueIdx = (this.activeIssueIdx + delta + list.length) % list.length;
    }
    const issue = list[this.activeIssueIdx];
    const fullIdx = this.report ? this.report.issues.indexOf(issue) : -1;
    this.setActiveIssueLabel(issue);
    if (fullIdx >= 0) this.callbacks.onJumpIssue(fullIdx);
    return issue;
  }

  private applyFilterVisibility(): void {
    this.pitGroup.visible = this.filter === "all" || this.filter === "pit_places";
    for (const m of this.markers) {
      const show =
        (this.filter === "all" && m.issue.category !== "PIT_PLACE") ||
        (this.filter === "barriers" && m.issue.category === "BARRIER") ||
        (this.filter === "props" && m.issue.category === "PROP");
      m.obj.visible = show;
    }
  }

  private updateCounts(): void {
    if (!this.countEl) return;
    const b = this.report?.barrierIssueCount ?? 0;
    const p = this.report?.propIssueCount ?? 0;
    const pits = this.report?.pitPlaceResults ?? [];
    const pitPass = pits.filter((x) => x.status === "PASS").length;
    const pitText =
      this.report?.pitAuditStatus === "N/A_SERVICE_PARK"
        ? "Pit: N/A"
        : `Pits: ${pitPass}/${pits.length}`;
    this.countEl.innerHTML =
      `<span style="color:#4ade80;font-weight:700;">${pitText}</span>` +
      ` <span style="opacity:.4">|</span> ` +
      `<span style="color:#ff556c;font-weight:700;">Barriers: ${b}</span>` +
      ` <span style="opacity:.4">|</span> ` +
      `<span style="color:#fbbf24;font-weight:700;">Props: ${p}</span>`;
  }

  private mountBar(): void {
    if (typeof document === "undefined") return;
    const existing = document.getElementById("qa-inspector-bar");
    if (existing) existing.remove();

    const bar = document.createElement("div");
    bar.id = "qa-inspector-bar";
    bar.style.cssText = [
      "position:fixed",
      "top:10px",
      "left:50%",
      "transform:translateX(-50%)",
      "z-index:99999",
      "display:flex",
      "flex-wrap:wrap",
      "align-items:center",
      "gap:6px",
      "padding:6px 10px",
      "background:rgba(11,14,20,0.92)",
      "border:1px solid rgba(255,255,255,0.16)",
      "border-radius:8px",
      "color:#f8fafc",
      "font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace",
      "font-variant-numeric:tabular-nums",
      "box-shadow:0 8px 24px rgba(0,0,0,0.45)",
      "max-width:96vw",
    ].join(";");

    const mkBtn = (label: string, onClick: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText =
        "border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.06);color:#cbd5e1;padding:4px 7px;border-radius:4px;cursor:pointer;font:inherit;";
      b.onclick = onClick;
      return b;
    };

    const badge = document.createElement("span");
    badge.textContent = "INSPECTOR";
    badge.style.cssText = "color:#E10600;letter-spacing:.08em;padding-right:4px;";
    bar.appendChild(badge);

    this.progressEl = document.createElement("span");
    this.progressEl.textContent = "0%";
    this.progressEl.style.cssText = "min-width:34px;color:#38bdf8;";
    bar.appendChild(this.progressEl);

    this.countEl = document.createElement("span");
    this.countEl.textContent = "Barriers: 0 | Props: 0";
    bar.appendChild(this.countEl);

    // Filter buttons
    for (const [k, label] of [
      ["all", "ALL"],
      ["pit_places", "PIT PLACES ONLY"],
      ["barriers", "BARRIERS ONLY"],
      ["props", "PROPS ONLY"],
    ] as Array<[InspectorFilter, string]>) {
      const btn = mkBtn(label, () => this.setFilter(k));
      this.filterBtns.set(k, btn);
      bar.appendChild(btn);
    }

    // Camera buttons
    for (const [k, label] of [
      ["chase", "CHASE"],
      ["drone", "DRONE"],
      ["topdown", "TOP-DOWN"],
    ] as Array<[InspectorCameraMode, string]>) {
      const btn = mkBtn(label, () => this.setCameraMode(k));
      this.camBtns.set(k, btn);
      bar.appendChild(btn);
    }

    // Play/Pause & Speed
    this.pauseBtn = mkBtn("❚❚ PAUSE", () => {
      this.setPaused(!this.paused);
      this.callbacks.onTogglePause();
    });
    bar.appendChild(this.pauseBtn);

    for (const spd of [0.5, 1, 2, 4]) {
      const btn = mkBtn(`${spd}x`, () => {
        this.setSpeed(spd);
        this.callbacks.onSpeedChange(spd);
      });
      this.speedBtns.set(spd, btn);
      bar.appendChild(btn);
    }

    // Prev / Next Issue
    bar.appendChild(mkBtn("← P", () => this.stepIssue(-1)));
    bar.appendChild(mkBtn("N →", () => this.stepIssue(1)));
    bar.appendChild(mkBtn("EXPORT JSON", () => this.callbacks.onExportJson()));

    this.issueLabelEl = document.createElement("span");
    this.issueLabelEl.textContent = "Touring";
    this.issueLabelEl.style.cssText = "color:#94a3b8;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
    bar.appendChild(this.issueLabelEl);

    document.body.appendChild(bar);
    this.barEl = bar;
    this.setFilter(this.filter);
    this.setCameraMode(this.cameraMode);
    this.setSpeed(this.speed);
  }

  private bindKeys(): void {
    if (typeof window === "undefined") return;
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        this.setPaused(!this.paused);
        this.callbacks.onTogglePause();
      } else if (e.code === "KeyN") {
        e.preventDefault();
        this.stepIssue(1);
      } else if (e.code === "KeyP") {
        e.preventDefault();
        this.stepIssue(-1);
      }
    };
    window.addEventListener("keydown", this.keyHandler);
  }

  public dispose(): void {
    if (this.keyHandler && typeof window !== "undefined") {
      window.removeEventListener("keydown", this.keyHandler);
    }
    this.barEl?.remove();
    this.group.parent?.remove(this.group);
  }
}
