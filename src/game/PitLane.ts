import * as THREE from "three";
import { MeshBuilder, type MaterialLibrary, type RibbonQuad } from "../engine3d";
import { stampAsset, type PitAsset, type Stamp } from "./pitProps";
import { CAR_CATALOG } from "./CarCatalog";
import type { TrackPoint } from "./Track";

/**
 * PitLane - single source of truth for the pit road.
 *
 * Coordinates: `o` is metres measured outward from the track edge towards the
 * pit side (o = 0 is the white track-edge line, o = 3.2 the pit-lane inner edge,
 * o = 10.5 the garage-side edge).  World position of (progress, o) is
 *   p.xz - n.xz * (halfWidth + o)      (the pit side is the -normal side).
 *
 * Layout along the track (progress, wrapping through 0):
 *   entryStart ──[ entry road: S-curve branch off the track ]── entryEnd
 *      ── pit lane (boxes, wall, garages) ──
 *   exitStart ──[ exit road: S-curve merge back onto the track ]── exitEnd
 */
export const PIT_CFG = {
  // cross-section: dual-lane F1 pit complex (Fast Lane + Working Pit Lane)
  wallInnerO: 2.0,
  wallOuterO: 3.2,
  laneInnerO: 3.2,
  laneDividerO: 6.4, // FIA divider separating Fast Lane (3.2..6.4) from Working Lane (6.4..13.4)
  laneOuterO: 13.4,
  boxCenterO: 9.4, // working pit boxes (7.15..11.65) cleanly separated from Fast Lane
  boxLength: 9.0,
  boxWidth: 4.5,
  garageCenterO: 17.6, // building centre: front face sits just behind the widened working lane
  wallHeight: 1.15,
  speedLimitKmh: 60,
  // garage bays: one per team, plus race control / scrutineering at the exit end
  bayPitch: 14.0,
  teamBays: CAR_CATALOG.length,
  totalBays: CAR_CATALOG.length + 1,
  /** straight pit lane kept clear between each ramp and the outermost bay */
  bayLeadM: 14,
  // ramps
  entryLenM: 80,
  exitLenM: 70,
  fastLaneO: 4.8, // centre of the dedicated 3.2m Fast Lane (where drivers drive at 60 km/h)
  trackSideDriveO: -4.5, // where the pit drive line leaves/joins the racing surface
  rampInnerStartO: -6.6,
  rampOuterStartO: -2.4,
} as const;

/**
 * Where the pit complex sits on a lap of `totalLen` metres. The bays are centred on
 * the start line, so the zone has a fixed length in metres on every circuit.
 * `entryStartU` is negative: metres before the line, as a fraction of the lap.
 */
export function pitLayout(totalLen: number, exitM?: number): {
  entryStartU: number;
  exitEndU: number;
  /** the 60 km/h limit never runs past this, however long the exit road is */
  limitEndU: number;
  boxProgress: number[];
  raceControlProgress: number;
} {
  const half = (PIT_CFG.totalBays * PIT_CFG.bayPitch) / 2 + PIT_CFG.bayLeadM;
  const bays = Array.from({ length: PIT_CFG.totalBays }, (_, k) => {
    const m = (k - (PIT_CFG.totalBays - 1) / 2) * PIT_CFG.bayPitch;
    return (((m / totalLen) % 1) + 1) % 1;
  });
  return {
    entryStartU: -(half + PIT_CFG.entryLenM) / totalLen,
    exitEndU: (exitM ?? half + PIT_CFG.exitLenM) / totalLen,
    limitEndU: exitM ? (half + PIT_CFG.exitLenM / 2) / totalLen : 1,
    boxProgress: bays.slice(0, PIT_CFG.teamBays),
    raceControlProgress: bays[PIT_CFG.teamBays],
  };
}

export interface PitTrackLike {
  readonly halfWidth: number;
  readonly kerbWidth: number;
  readonly totalLen: number;
  readonly spec: { pitExitM?: number };
  readonly points: readonly TrackPoint[];
  pointAtProgress(p: number): TrackPoint;
}

export type PitKind = "none" | "lane" | "gore" | "apron" | "wall" | "void";
export interface PitClass {
  kind: PitKind;
  /** true once the 60 km/h limiter applies (past the pit-entry speed line, before the exit one) */
  limiter: boolean;
}
export interface PitEdges {
  phase: "none" | "entry" | "lane" | "exit";
  S: number;
  inner: number;
  outer: number;
  drive: number;
  wallThickness: number;
  wallInner: number;
}

/** The track asphalt ends 0.8 m inside halfWidth (kerb starts there). */
const ROAD_EDGE_O = -0.8;
/** Top of the pit-lane paving; floor props stand here. */
const FLOOR_Y = 0.026;
const APRON_OUTER_O = 24;
const GARAGE_HALF_M = 4.8;
const POD_LENGTH = 6;
/** The pod is as deep as the wall (2.0..3.2). */
const POD_CENTRE_O = 2.58;
/** The start gantry's inner pillar stands in the pit wall this far past the line. */
const GANTRY_PILLAR_M = 6;
/** file, metres along the bay, metres out from the track edge: inside the garage threshold, clear of the car's way out */
const EQUIPMENT: [PitAsset, number, number][] = [
  ["pit_equip_front_jack", 3.6, 14.6],
  ["pit_equip_rear_jack", -3.6, 14.6],
  ["pit_equip_tyre_trolley", -3.45, 16.2],
  ["pit_equip_wing_trolley", 3.3, 16.2],
];
const NONE: PitClass = { kind: "none", limiter: false };
const sstep = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10); // smootherstep: zero slope at both ends
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class PitLane {
  public readonly entryStart: number;
  public readonly entryEnd: number;
  public readonly exitStart: number;
  public readonly exitEnd: number;
  private readonly uE0: number;
  private readonly uE1: number;
  private readonly uX0: number;
  private readonly uX1: number;
  private readonly limitEndU: number;
  private exitLights: {
    red: THREE.MeshBasicMaterial[];
    green: THREE.MeshBasicMaterial[];
    blue: THREE.MeshBasicMaterial[];
  } = { red: [], green: [], blue: [] };
  private exitLightMode: "red" | "green" | "blue_flash" | "off" = "green";
  private bayLights: Array<{ red: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }> = [];
  private windsockSegments: THREE.Mesh[] = [];
  private animTime = 0;

  /** One pit box per team, in CAR_CATALOG order. */
  public readonly boxProgress: readonly number[];
  public readonly raceControlProgress: number;

  constructor(private readonly track: PitTrackLike) {
    const L = track.totalLen;
    const layout = pitLayout(L, track.spec.pitExitM);
    this.limitEndU = layout.limitEndU;
    this.boxProgress = layout.boxProgress;
    this.raceControlProgress = layout.raceControlProgress;
    this.uE0 = layout.entryStartU;
    this.uE1 = this.uE0 + PIT_CFG.entryLenM / L;
    this.uX1 = layout.exitEndU;
    this.uX0 = this.uX1 - PIT_CFG.exitLenM / L;
    const wrap = (u: number): number => ((u % 1) + 1) % 1;
    this.entryStart = wrap(this.uE0);
    this.entryEnd = wrap(this.uE1);
    this.exitStart = wrap(this.uX0);
    this.exitEnd = wrap(this.uX1);
  }

  // ---- progress helpers --------------------------------------------------
  public unwrap(p: number): number {
    const w = ((p % 1) + 1) % 1;
    return w >= 0.5 ? w - 1 : w;
  }
  public inZone(p: number): boolean {
    const u = this.unwrap(p);
    return u >= this.uE0 && u <= this.uX1;
  }
  /** On the approach road (up to 35 m before the branch, then through the entry ramp). */
  public inEntryApproach(p: number): boolean {
    const u = this.unwrap(p);
    return u >= this.uE0 - 35 / this.track.totalLen && u <= this.uE1;
  }
  public metresAhead(from: number, to: number): number {
    return ((((to - from) % 1) + 1) % 1) * this.track.totalLen;
  }

  // ---- cross-section at a given progress ----------------------------------
  public edges(p: number): PitEdges {
    const u = this.unwrap(p);
    let phase: PitEdges["phase"] = "lane";
    let S = 1;
    if (u < this.uE0 || u > this.uX1) {
      phase = "none";
      S = 0;
    } else if (u < this.uE1) {
      phase = "entry";
      S = sstep((u - this.uE0) / (this.uE1 - this.uE0));
    } else if (u > this.uX0) {
      phase = "exit";
      S = sstep(1 - (u - this.uX0) / (this.uX1 - this.uX0));
    }
    const inner = lerp(PIT_CFG.rampInnerStartO, PIT_CFG.laneInnerO, S);
    const outer = lerp(PIT_CFG.rampOuterStartO, PIT_CFG.laneOuterO, S);
    const drive = lerp(PIT_CFG.trackSideDriveO, PIT_CFG.fastLaneO, S);
    const full = PIT_CFG.wallOuterO - PIT_CFG.wallInnerO;
    const th = phase === "none" ? 0 : full * sstep((inner - 2.2) / (PIT_CFG.laneInnerO - 2.2));
    return { phase, S, inner, outer, drive, wallThickness: th, wallInner: inner - th };
  }

  /** Surface classification for a point `o` metres beyond the track edge on the pit side. */
  public classify(p: number, o: number): PitClass {
    if (o < ROAD_EDGE_O) return NONE;
    const e = this.edges(p);
    if (e.phase === "none") return NONE;
    const limiter = e.S >= 0.5 && this.unwrap(p) <= this.limitEndU;
    if (e.wallThickness > 0.05 && o >= e.wallInner && o <= e.inner) return { kind: "wall", limiter: false };
    if (o >= Math.max(ROAD_EDGE_O, e.inner) && o <= e.outer) return { kind: "lane", limiter };
    const apronEnd = e.wallThickness > 0.05 ? e.wallInner : e.inner;
    if (o < apronEnd) return { kind: e.inner < PIT_CFG.wallInnerO && e.wallThickness <= 0.05 ? "gore" : "apron", limiter: false };
    return { kind: "void", limiter: false };
  }

  // ---- driving line (used by AI entry / pit exit animation) ----------------
  public driveLateral(p: number): number {
    return -(this.track.halfWidth + this.edges(p).drive);
  }
  public driveTarget(p: number, aheadM: number): { x: number; z: number; progress: number } {
    const pr = (((p + aheadM / this.track.totalLen) % 1) + 1) % 1;
    const pt = this.track.pointAtProgress(pr);
    const lat = this.driveLateral(pr);
    return { x: pt.x + pt.nx * lat, z: pt.z + pt.nz * lat, progress: pr };
  }

  /** Switch the exit traffic light (red = pit exit closed, blue_flash = fast-lane traffic approaching). */
  public setExitLight(state: "red" | "green" | "blue_flash" | "off"): void {
    this.exitLightMode = state;
    const set = (mats: THREE.MeshBasicMaterial[], on: boolean, hex: number): void => {
      for (const m of mats) m.color.setHex(on ? hex : 0x1a1d22);
    };
    set(this.exitLights.red, state === "red", 0xff2020);
    set(this.exitLights.green, state === "green" || state === "blue_flash", 0x22ff55);
    set(this.exitLights.blue, state === "blue_flash", 0x0ea5e9);
  }

  /** Switch a single team bay's overhead gantry LED release traffic light. */
  public setBayLight(teamIdx: number, state: "red" | "green" | "off"): void {
    const bl = this.bayLights[teamIdx];
    if (!bl) return;
    bl.red.color.setHex(state === "red" ? 0xff2222 : 0x241416);
    bl.green.color.setHex(state === "green" ? 0x22ff55 : 0x122217);
  }

  /** Animate windsock ripple and flashing blue fast-lane pit-exit warning LEDs. */
  public update(dt: number): void {
    this.animTime += dt;
    if (this.exitLightMode === "blue_flash" && this.exitLights.blue.length > 0) {
      const on = Math.sin(this.animTime * 11) > 0;
      for (const m of this.exitLights.blue) m.color.setHex(on ? 0x38bdf8 : 0x0c2233);
    }
    if (this.windsockSegments.length > 0) {
      for (let i = 0; i < this.windsockSegments.length; i++) {
        const seg = this.windsockSegments[i];
        seg.rotation.y = Math.sin(this.animTime * 3.4 - i * 0.7) * (0.06 + i * 0.04);
        seg.rotation.z = -0.14 + Math.cos(this.animTime * 2.6 - i * 0.6) * (0.04 + i * 0.025);
      }
    }
  }

  // ======================================================================
  // Geometry
  // ======================================================================
  private P(pt: TrackPoint, o: number, y: number, a = 0): [number, number, number] {
    const d = this.track.halfWidth + o;
    return [pt.x + pt.tx * a - pt.nx * d, y, pt.z + pt.tz * a - pt.nz * d];
  }

  private band(out: RibbonQuad[], p0: TrackPoint, p1: TrackPoint, lo0: number, hi0: number, lo1: number, hi1: number,
    y: number, color: number): void {
    if (hi0 - lo0 < 0.005 && hi1 - lo1 < 0.005) return;
    out.push({
      p0Left: this.P(p0, hi0, y), p0Right: this.P(p0, lo0, y),
      p1Right: this.P(p1, lo1, y), p1Left: this.P(p1, hi1, y), color,
    });
  }

  /** Arbitrary flat quad given as world points; winding is fixed so it faces up. */
  private poly4(out: RibbonQuad[], v: [number, number, number][], color: number): void {
    const ux = v[1][0] - v[0][0], uz = v[1][2] - v[0][2];
    const wx = v[2][0] - v[0][0], wz = v[2][2] - v[0][2];
    // up-facing triangle (0,1,2) needs cross.y = uz*wx - ux*wz > 0 for the ribbon winding used by MeshBuilder
    const up = uz * wx - ux * wz > 0;
    const w = up ? v : [v[0], v[3], v[2], v[1]];
    out.push({ p0Left: w[0], p0Right: w[1], p1Right: w[2], p1Left: w[3], color });
  }

  /** Constant-o strip between two progress values (boxes, lines). */
  private stripP(out: RibbonQuad[], pa: number, pb: number, lo: number, hi: number, y: number, color: number): void {
    const L = this.track.totalLen;
    const span = (((pb - pa) % 1) + 1) % 1;
    const steps = Math.max(1, Math.ceil((span * L) / 2.5));
    let prev = this.track.pointAtProgress(pa);
    for (let s = 1; s <= steps; s++) {
      const cur = this.track.pointAtProgress(pa + (span * s) / steps);
      this.band(out, prev, cur, lo, hi, lo, hi, y, color);
      prev = cur;
    }
  }

  /** Narrow across-lane stripe centred on `prog` (width in metres along the road). */
  private across(out: RibbonQuad[], prog: number, lo: number, hi: number, widthM: number, y: number, color: number): void {
    const h = widthM / 2 / this.track.totalLen;
    this.stripP(out, prog - h, prog + h, lo, hi, y, color);
  }

  /** Ground decal (text / sign) lying on the road, text up = direction of travel. */
  private decal(pt: TrackPoint, o: number, a: number, w: number, h: number, y: number,
    draw: (g: CanvasRenderingContext2D, cw: number, ch: number) => void): THREE.Mesh {
    const tex = PitLane.canvasTex(256, Math.round((256 * h) / w), draw);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    const [x, , z] = this.P(pt, o, y, a);
    const nrm = new THREE.Vector3(pt.nx, 0, pt.nz); // driver's right = reading direction
    const fwd = new THREE.Vector3(pt.tx, 0, pt.tz);
    const up = new THREE.Vector3().crossVectors(nrm, fwd);
    mesh.matrix.makeBasis(nrm, fwd, up).setPosition(x, y, z);
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 2;
    return mesh;
  }

  public static canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  private ptAtU(u: number): TrackPoint {
    return this.track.pointAtProgress(u);
  }

  public build(mats: MaterialLibrary): THREE.Group {
    const group = new THREE.Group();
    group.name = "pit_complex";
    const apron: RibbonQuad[] = [];
    const lane: RibbonQuad[] = [];
    const paint: RibbonQuad[] = [];
    const wall: RibbonQuad[] = [];
    const pts = this.track.points;
    const n = pts.length;
    const H = PIT_CFG.wallHeight;
    const white = 0xf4f6f8;

    // ---------- continuous surfaces, edge lines, wall -----------------------
    for (let i = 0; i < n; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % n];
      if (!this.inZone(p0.progress) || !this.inZone(p1.progress)) continue;
      const e0 = this.edges(p0.progress);
      const e1 = this.edges(p1.progress);

      const ap0 = Math.max(ROAD_EDGE_O, e0.wallThickness > 0.02 ? e0.wallInner : e0.inner);
      const ap1 = Math.max(ROAD_EDGE_O, e1.wallThickness > 0.02 ? e1.wallInner : e1.inner);
      this.band(apron, p0, p1, ROAD_EDGE_O, ap0, ROAD_EDGE_O, ap1, 0.021, 0x4a5568);

      const lo0 = Math.max(ROAD_EDGE_O, e0.inner), lo1 = Math.max(ROAD_EDGE_O, e1.inner);
      const hi0 = Math.max(lo0, e0.outer), hi1 = Math.max(lo1, e1.outer);
      if (e0.phase === "lane" && e1.phase === "lane") {
        // Dual-lane pit complex: darker smooth Fast Lane + lighter concrete Working Pit Lane
        const div = PIT_CFG.laneDividerO;
        const fastTone = Math.floor(p0.arcLen / 7) % 2 === 0 ? 0x343b46 : 0x383f4b;
        const workTone = Math.floor(p0.arcLen / 7) % 2 === 0 ? 0x4b5362 : 0x4f5868;
        this.band(lane, p0, p1, lo0, div, lo1, div, 0.026, fastTone);
        this.band(lane, p0, p1, div, hi0, div, hi1, 0.025, workTone);
        // FIA dashed yellow/white divider line between Fast Lane & Working Pit Lane
        const divCol = Math.floor(p0.arcLen / 2.2) % 2 === 0 ? 0xfacc15 : white;
        this.band(paint, p0, p1, div - 0.13, div + 0.13, div - 0.13, div + 0.13, 0.034, divCol);
      } else {
        const tone = Math.floor(p0.arcLen / 7) % 2 === 0 ? 0x434a55 : 0x474e5a;
        this.band(lane, p0, p1, lo0, hi0, lo1, hi1, 0.026, tone);
      }

      // lane outer edge line, entry/gore line (lane inner edge), track-edge line
      if (e0.outer > 0.5 || e1.outer > 0.5)
        this.band(paint, p0, p1, Math.max(ROAD_EDGE_O, hi0 - 0.35), hi0, Math.max(ROAD_EDGE_O, hi1 - 0.35), hi1, 0.034, white);
      if (e0.inner > 0.1 || e1.inner > 0.1)
        this.band(paint, p0, p1, lo0, lo0 + 0.4, lo1, lo1 + 0.4, 0.034, white);
      const laneOpen = (e0.inner < 0.3 && e0.outer > ROAD_EDGE_O) || (e1.inner < 0.3 && e1.outer > ROAD_EDGE_O);
      if (!laneOpen) this.band(paint, p0, p1, ROAD_EDGE_O - 0.42, ROAD_EDGE_O, ROAD_EDGE_O - 0.42, ROAD_EDGE_O, 0.034, white);
      // faint drive-line guide (dashes) so drivers see the pit-lane racing line
      if (Math.floor(p0.arcLen / 3) % 2 === 0 && e0.phase !== "none" && e0.drive > -0.4 && e1.drive > -0.4)
        this.band(paint, p0, p1, e0.drive - 0.06, e0.drive + 0.06, e1.drive - 0.06, e1.drive + 0.06, 0.031, 0x6b7686);

      // concrete pit wall (tapered nose at entry, tapers away at exit)
      if (e0.wallThickness > 0.02 && e1.wallThickness > 0.02) {
        const phase = Math.floor(p0.arcLen / 4) % 2 === 0;
        const capCol = phase ? 0x262e3a : 0x2c3543;
        this.band(wall, p0, p1, e0.wallInner, e0.inner, e1.wallInner, e1.inner, H, capCol);
        // Slim FIA safety accent edge along the track-side top of the wall
        const edgePhase = Math.floor(p0.arcLen / 6) % 2 === 0;
        const edgeCol = edgePhase ? 0xe11d48 : 0xe2e8f0;
        this.band(paint, p0, p1, e0.wallInner, Math.min(e0.inner, e0.wallInner + 0.09),
          e1.wallInner, Math.min(e1.inner, e1.wallInner + 0.09), H + 0.012, edgeCol);
        wall.push(
          { p0Left: this.P(p0, e0.wallInner, 0), p0Right: this.P(p0, e0.wallInner, H),
            p1Right: this.P(p1, e1.wallInner, H), p1Left: this.P(p1, e1.wallInner, 0), color: 0x333c4a },
          { p0Left: this.P(p0, e0.inner, H), p0Right: this.P(p0, e0.inner, 0),
            p1Right: this.P(p1, e1.inner, 0), p1Left: this.P(p1, e1.inner, H), color: 0x2a3240 }
        );
      }

      // diagonal hatching on the gore wedge between the track and the entry/exit road
      if (e0.wallThickness <= 0.02 && e0.inner > 0.9 && Math.floor(p0.arcLen / 3) % 1 === 0) {
        const a = 0;
        const hi = Math.max(0.5, e0.inner - 0.45);
        this.poly4(paint, [this.P(p0, 0.45, 0.033, a), this.P(p0, 0.45, 0.033, a + 0.7),
          this.P(p0, hi, 0.033, a + 2.4), this.P(p0, hi, 0.033, a + 1.7)], 0xf4f6f8);
      }
    }
    if (apron.length) group.add(MeshBuilder.createRibbonMesh(apron, 0.9));
    if (lane.length) group.add(MeshBuilder.createRibbonMesh(lane, 0.82));
    if (paint.length) {
      const pm = MeshBuilder.createRibbonMesh(paint, 0.55);
      const pmat = pm.material as THREE.MeshStandardMaterial;
      pmat.polygonOffset = true;
      pmat.polygonOffsetFactor = -2;
      pmat.polygonOffsetUnits = -2;
      group.add(pm);
    }
    if (wall.length) {
      const m = MeshBuilder.createRibbonMesh(wall, 0.55);
      (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      m.castShadow = true;
      group.add(m);
    }

    group.add(...this.buildBoxes(mats));
    group.add(...this.buildFurniture(mats));
    group.add(...this.buildDressing());
    group.add(...this.buildF125PitProps());
    // Ground decals clearly labelling the dedicated Fast Lane
    for (const uPos of [this.uE1 + 0.008, (this.uE1 + this.uX0) / 2]) {
      const dpt = this.ptAtU(uPos);
      group.add(this.decal(dpt, PIT_CFG.fastLaneO, 0, 2.2, 5.2, 0.042, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = "rgba(0, 217, 255, 0.85)";
        g.beginPath();
        g.moveTo(w * 0.5, h * 0.08);
        g.lineTo(w * 0.82, h * 0.3);
        g.lineTo(w * 0.65, h * 0.3);
        g.lineTo(w * 0.5, h * 0.19);
        g.lineTo(w * 0.35, h * 0.3);
        g.lineTo(w * 0.18, h * 0.3);
        g.closePath();
        g.fill();
        g.save();
        g.translate(w / 2, h * 0.66);
        g.fillStyle = "rgba(244, 246, 248, 0.88)";
        g.font = `900 ${Math.round(w * 0.24)}px Arial Black, Arial, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("FAST", 0, -w * 0.14);
        g.fillText("LANE", 0, w * 0.14);
        g.restore();
      }));
    }
    return group;
  }

  // ======================================================================
  // Pit boxes (painted), per-team gantry / pit-wall pod (if the GLBs are loaded)
  // ======================================================================
  private buildBoxes(_mats: MaterialLibrary): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const L = this.track.totalLen;
    const hl = PIT_CFG.boxLength / 2 / L;
    const lo = PIT_CFG.boxCenterO - PIT_CFG.boxWidth / 2;
    const hi = PIT_CFG.boxCenterO + PIT_CFG.boxWidth / 2;
    const fill: RibbonQuad[] = [];
    const lines: RibbonQuad[] = [];
    const white = 0xf4f6f8;
    this.boxProgress.forEach((bp, k) => {
      const hex = CAR_CATALOG[k % CAR_CATALOG.length].primaryHex;
      const pt = this.track.pointAtProgress(bp);
      this.stripP(fill, bp - hl, bp + hl, lo, hi, 0.028, 0x20262f);
      this.stripP(lines, bp - hl, bp + hl, lo, lo + 0.15, 0.03, white);
      this.stripP(lines, bp - hl, bp + hl, hi - 0.15, hi, 0.03, white);
      this.across(lines, bp - hl, lo, hi, 0.15, 0.03, white);
      this.across(lines, bp + hl, lo, hi, 0.15, 0.03, white);
      this.across(lines, bp + 3.5 / L, lo + 0.3, hi - 0.3, 0.45, 0.031, hex); // team stop bar
      // Crisp L-shaped F1 25 front stop guides flanking the driver's front axle target
      for (const sgn of [-1, 1]) {
        const oc = PIT_CFG.boxCenterO + sgn * 1.15;
        this.across(lines, bp + 3.15 / L, oc - 0.45, oc + 0.45, 0.22, 0.032, 0xfacc15);
        this.stripP(lines, bp + 1.8 / L, bp + 3.25 / L, oc + sgn * 0.32, oc + sgn * 0.48, 0.032, 0xfacc15);
      }
      for (const a of [-1.75, 1.75]) {
        for (const s of [-1, 1]) {
          const oc = PIT_CFG.boxCenterO + s * 0.95;
          this.poly4(lines, [this.P(pt, oc - 0.25, 0.031, a - 0.4), this.P(pt, oc + 0.25, 0.031, a - 0.4),
            this.P(pt, oc + 0.25, 0.031, a + 0.4), this.P(pt, oc - 0.25, 0.031, a + 0.4)], 0x8b95a3);
        }
      }
      out.push(this.decal(pt, hi - 0.9, -3.2, 1.4, 1.4, 0.04, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = "#" + hex.toString(16).padStart(6, "0");
        g.font = `900 ${h * 0.85}px Arial Black, Arial, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(k + 1), w / 2, h / 2 + 4);
      }));

    });
    out.push(...this.buildBayProps());
    const fm = MeshBuilder.createRibbonMesh(fill, 0.8);
    const lm = MeshBuilder.createRibbonMesh(lines, 0.55);
    for (const [m, f] of [[fm, -1], [lm, -3]] as const) {
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = f;
      mat.polygonOffsetUnits = f;
    }
    out.push(fm, lm);
    return out;
  }

  /** Metres from the start line (negative before it). */
  private metres(p: number): number {
    return this.unwrap(p) * this.track.totalLen;
  }

  /** Where each team's pit-wall pod sits, in metres from the line: opposite its box, clear of the start gantry. */
  public podCentres(): number[] {
    return this.boxProgress.map((bp) => {
      const m = this.metres(bp);
      return Math.abs(m - GANTRY_PILLAR_M) < 4 ? GANTRY_PILLAR_M + 4 : m;
    });
  }

  /** Stretches of pit wall (metres from the line) where the catch screen is left out. */
  private wallBreaks(): [number, number][] {
    const breaks: [number, number][] = this.podCentres().map((m) => [m - POD_LENGTH / 2 - 0.15, m + POD_LENGTH / 2 + 0.15]);
    breaks.push([GANTRY_PILLAR_M - 0.7, GANTRY_PILLAR_M + 0.7]);
    return breaks.sort((a, b) => a[0] - b[0]);
  }

  /** Gantry, pit-wall pod and the four pieces of pit equipment for every team. */
  private buildBayProps(): THREE.Object3D[] {
    const stamps = new Map<PitAsset, Stamp[]>();
    const add = (key: PitAsset, m: number, o: number, y: number, hex: number): void => {
      const pt = this.track.pointAtProgress(m / this.track.totalLen);
      const [x, , z] = this.P(pt, o, y);
      let list = stamps.get(key);
      if (!list) stamps.set(key, (list = []));
      // local +Z -> +normal: towards the track, so equipment faces its box and engineers face the circuit
      list.push({ position: new THREE.Vector3(x, pt.y + y, z), rotationY: Math.atan2(-pt.tz, pt.tx), teamHex: hex });
    };
    // a pod is rigid and the wall may bend: lay it along the chord, centred between chord and arc
    const addPod = (m: number, hex: number): void => {
      const at = (d: number): THREE.Vector3 => {
        const pt = this.track.pointAtProgress((m + d) / this.track.totalLen);
        const [x, , z] = this.P(pt, POD_CENTRE_O, 0);
        return new THREE.Vector3(x, pt.y + PIT_CFG.wallHeight, z);
      };
      const a = at(-POD_LENGTH / 2), b = at(POD_LENGTH / 2), mid = at(0);
      let list = stamps.get("pit_wall_pod");
      if (!list) stamps.set("pit_wall_pod", (list = []));
      list.push({ position: mid.add(a.clone().add(b).multiplyScalar(0.5)).multiplyScalar(0.5),
        rotationY: Math.atan2(-(b.z - a.z), b.x - a.x), teamHex: hex });
    };
    const pods = this.podCentres();
    this.boxProgress.forEach((bp, k) => {
      const hex = CAR_CATALOG[k % CAR_CATALOG.length].primaryHex;
      const m = this.metres(bp);
      add("pit_gantry", m, PIT_CFG.boxCenterO, FLOOR_Y, hex);
      addPod(pods[k], hex);
      for (const [key, along, o] of EQUIPMENT) add(key, m + along, o, FLOOR_Y, hex);
    });
    const out: THREE.Object3D[] = [];
    for (const [key, list] of stamps) {
      const prop = stampAsset(key, list);
      if (prop) out.push(prop);
    }
    return out;
  }

  // ======================================================================
  // Pit-road dressing: ad boards on the pit wall, continuous pit-building
  // facade with roller doors, sponsor fascia and a roof canopy.
  // (fictional brands only)
  // ======================================================================
  private static adTexture(): THREE.CanvasTexture {
    const brands: Array<[string, string, string]> = [
      ["AEROLUX AIRWAYS", "#f1f5f9", "#e11d48"],
      ["VELOX LOGISTICS", "#e2e8f0", "#00d9ff"],
      ["NOVA ENERGY", "#ffffff", "#38bdf8"],
      ["TORQUE MOTOR OIL", "#cbd5e1", "#ff303b"],
    ];
    return PitLane.canvasTex(2048, 128, (g, w, h) => {
      const bw = w / brands.length;
      g.fillStyle = "#121721";
      g.fillRect(0, 0, w, h);
      // subtle top motorsport pinstripe (red -> cyan gradient)
      const stripe = g.createLinearGradient(0, 0, w, 0);
      stripe.addColorStop(0, "#e11d48");
      stripe.addColorStop(0.5, "#00d9ff");
      stripe.addColorStop(1, "#e11d48");
      g.fillStyle = stripe;
      g.fillRect(0, 0, w, 6);
      // subtle dark lower bevel
      g.fillStyle = "#0b0e14";
      g.fillRect(0, h - 10, w, 10);
      brands.forEach(([t, fg, accent], i) => {
        const x0 = i * bw;
        g.fillStyle = accent;
        g.fillRect(x0 + 22, h * 0.34, 8, h * 0.36);
        g.fillStyle = fg;
        g.font = `italic 800 ${h * 0.44}px "Rajdhani", "Arial Narrow", Arial, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(t, x0 + bw / 2 + 8, h / 2 + 3, bw * 0.84);
        // subtle vertical seam divider
        g.fillStyle = "rgba(148,163,184,0.22)";
        g.fillRect(x0, 12, 2, h - 26);
      });
    });
  }

  private static pitFenceTexture(): THREE.CanvasTexture {
    return PitLane.canvasTex(512, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      // faint tinted safety-glass wash
      g.fillStyle = "rgba(18, 25, 36, 0.24)";
      g.fillRect(0, 0, w, h);
      // subtle vertical & horizontal catch-fence mesh lines
      g.strokeStyle = "rgba(203, 213, 225, 0.22)";
      g.lineWidth = 2;
      for (let x = 0; x <= w; x += 24) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      // horizontal tension cables
      g.strokeStyle = "rgba(226, 232, 240, 0.38)";
      g.lineWidth = 3;
      for (const frac of [0.22, 0.45, 0.68, 0.88]) {
        const y = h * frac;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      // sleek dark top & bottom frame bars
      g.fillStyle = "rgba(22, 28, 38, 0.92)";
      g.fillRect(0, 0, w, 12);
      g.fillRect(0, h - 10, w, 10);
      // crisp slim cyan accent edge along upper rail
      g.fillStyle = "rgba(0, 217, 255, 0.45)";
      g.fillRect(0, 12, w, 3);
    });
  }

  private static doorTexture(): THREE.CanvasTexture {
    return PitLane.canvasTex(1024, 384, (g, w, h) => {
      // dark anthracite architectural cladding
      g.fillStyle = "#1d232e";
      g.fillRect(0, 0, w, h);
      // subtle horizontal cladding seams
      g.fillStyle = "rgba(255,255,255,0.035)";
      for (let y = 0; y < h; y += 48) {
        g.fillRect(0, y, w, 2);
      }
      // muted dark-slate base plinth
      g.fillStyle = "#141820";
      g.fillRect(0, h - 28, w, 28);
      g.fillStyle = "#334155";
      g.fillRect(0, h - 30, w, 2);
      // recessed dark aluminum frame around roller shutter
      const dx = w * 0.11, dw = w * 0.78, dy = 34, dh = h - 78;
      g.fillStyle = "#0e1218";
      g.fillRect(dx - 8, dy - 8, dw + 16, dh + 16);
      // brushed dark-steel roller door slats
      g.fillStyle = "#313946";
      g.fillRect(dx, dy, dw, dh);
      for (let y = dy; y < dy + dh; y += 14) {
        g.fillStyle = ((y - dy) / 14) % 2 === 0 ? "#2c3441" : "#3b4554";
        g.fillRect(dx, y, dw, 11);
        g.fillStyle = "rgba(255,255,255,0.04)";
        g.fillRect(dx, y, dw, 1);
      }
      // subtle vertical shadow along shutter edges
      const shL = g.createLinearGradient(dx, 0, dx + 26, 0);
      shL.addColorStop(0, "rgba(0,0,0,0.42)");
      shL.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = shL;
      g.fillRect(dx, dy, 26, dh);
      const shR = g.createLinearGradient(dx + dw - 26, 0, dx + dw, 0);
      shR.addColorStop(0, "rgba(0,0,0,0)");
      shR.addColorStop(1, "rgba(0,0,0,0.42)");
      g.fillStyle = shR;
      g.fillRect(dx + dw - 26, dy, 26, dh);
      // crisp frame outline & handle recess
      g.strokeStyle = "#141922";
      g.lineWidth = 6;
      g.strokeRect(dx, dy, dw, dh);
      g.fillStyle = "#151a23";
      g.fillRect(w / 2 - 42, dy + dh - 34, 84, 12);
      g.fillStyle = "#475569";
      g.fillRect(w / 2 - 36, dy + dh - 31, 72, 3);
    });
  }

  private static fasciaTexture(): THREE.CanvasTexture {
    const names = ["F1 PADDOCK CLUB", "VELOX LOGISTICS", "AEROLUX AIRWAYS", "NOVA ENERGY", "TORQUE MOTOR OIL"];
    return PitLane.canvasTex(2048, 96, (g, w, h) => {
      g.fillStyle = "#0f131b";
      g.fillRect(0, 0, w, h);
      // subtle carbon-slate upper highlight
      g.fillStyle = "#161c28";
      g.fillRect(0, 4, w, h * 0.44);
      // crisp motorsport LED trim: red top, cyan bottom
      g.fillStyle = "#e11d48";
      g.fillRect(0, 0, w, 4);
      g.fillStyle = "#00d9ff";
      g.fillRect(0, h - 5, w, 5);
      const bw = w / names.length;
      g.font = `700 ${h * 0.4}px "Rajdhani", "Arial Narrow", Arial, sans-serif`;
      g.textBaseline = "middle";
      g.textAlign = "center";
      names.forEach((t, i) => {
        const x0 = i * bw;
        g.fillStyle = "rgba(148,163,184,0.22)";
        g.fillRect(x0, 14, 2, h - 28);
        g.fillStyle = i === 0 ? "#ffffff" : i % 2 === 1 ? "#e2e8f0" : "#cbd5e1";
        g.fillText(t, x0 + bw * 0.5, h * 0.52, bw * 0.88);
      });
    });
  }

  private static paddockGlassTexture(): THREE.CanvasTexture {
    return PitLane.canvasTex(1024, 256, (g, w, h) => {
      // dark structural backdrop
      g.fillStyle = "#11161f";
      g.fillRect(0, 0, w, h);
      const panes = 6;
      const pw = w / panes;
      for (let i = 0; i < panes; i++) {
        const x = i * pw + 6;
        const innerW = pw - 12;
        // tinted panoramic glass gradient
        const grad = g.createLinearGradient(0, 10, 0, h - 14);
        grad.addColorStop(0, "#121d2d");
        grad.addColorStop(0.55, "#192a40");
        grad.addColorStop(1, "#1e3148");
        g.fillStyle = grad;
        g.fillRect(x, 12, innerW, h - 24);
        // subtle warm recessed VIP suite interior ceiling glow
        const glow = g.createLinearGradient(0, 12, 0, h * 0.52);
        glow.addColorStop(0, "rgba(255, 233, 196, 0.28)");
        glow.addColorStop(0.45, "rgba(255, 224, 178, 0.08)");
        glow.addColorStop(1, "rgba(255, 224, 178, 0)");
        g.fillStyle = glow;
        g.fillRect(x, 12, innerW, h * 0.45);
        // soft diagonal glass reflection sheen
        g.fillStyle = "rgba(186, 230, 253, 0.065)";
        g.beginPath();
        g.moveTo(x + innerW * 0.12, 12);
        g.lineTo(x + innerW * 0.42, 12);
        g.lineTo(x + innerW * 0.18, h - 12);
        g.lineTo(x, h - 12);
        g.closePath();
        g.fill();
        // sleek horizontal transom rail
        g.fillStyle = "#161c26";
        g.fillRect(x, h - 52, innerW, 5);
        // subtle warm recessed table lamp silhouette inside VIP suite
        g.fillStyle = "rgba(254, 240, 138, 0.16)";
        g.fillRect(x + innerW * 0.36, 22, innerW * 0.28, 5);
      }
      // crisp top & bottom mullion frames
      g.fillStyle = "#141922";
      g.fillRect(0, 0, w, 12);
      g.fillRect(0, h - 12, w, 12);
    });
  }

  /** Vertical textured strip following the road at constant o; faces the lane (towards +normal). */
  private vStrip(pa: number, span: number, o: number, y0: number, y1: number, tex: THREE.Texture, texLenM: number,
    uOffsetM: number, flip = false, matOverride?: THREE.Material): THREE.Mesh {
    const L = this.track.totalLen;
    const steps = Math.max(1, Math.ceil((span * L) / 2));
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const pt = this.track.pointAtProgress(pa + (span * i) / steps);
      const u = (flip ? 1 : 0) + (flip ? -1 : 1) * (uOffsetM + (span * L * i) / steps) / texLenM;
      const a = this.P(pt, o, y0), b = this.P(pt, o, y1);
      pos.push(...a, ...b);
      uv.push(u, 0, u, 1);
      if (i < steps) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    tex.wrapS = THREE.RepeatWrapping;
    const m = new THREE.Mesh(
      geo,
      matOverride ?? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide })
    );
    m.receiveShadow = !matOverride || !(matOverride as THREE.MeshStandardMaterial).transparent;
    return m;
  }

  private buildDressing(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const L = this.track.totalLen;
    // straight section where the wall / building exist: from end of entry ramp to start of exit ramp
    const pa = this.entryEnd + 6 / L;
    const span = (((this.exitStart - 6 / L - pa) % 1) + 1) % 1;
    if (span <= 0 || span > 0.5) return out;

    const ads = PitLane.adTexture();
    const fenceTex = PitLane.pitFenceTexture();
    const doors = PitLane.doorTexture();
    const fascia = PitLane.fasciaTexture();
    const paddockGlass = PitLane.paddockGlassTexture();

    // the paddock ends after the last bay, even where the exit road runs much further
    const bayEnd = (PIT_CFG.totalBays * PIT_CFG.bayPitch) / 2 + PIT_CFG.bayLeadM - 6;
    const built = Math.min(span, (((bayEnd / L - pa) % 1) + 1) % 1);

    // paving from the lane edge back under the garages, so no grass shows between bays
    const apron: RibbonQuad[] = [];
    const apronSteps = Math.ceil((built * L) / 4);
    let from = this.track.pointAtProgress(pa);
    for (let i = 1; i <= apronSteps; i++) {
      const to = this.track.pointAtProgress(pa + (built * i) / apronSteps);
      this.band(apron, from, to, PIT_CFG.laneOuterO, APRON_OUTER_O, PIT_CFG.laneOuterO, APRON_OUTER_O, 0.02, 0x3d4450);
      from = to;
    }
    out.push(MeshBuilder.createRibbonMesh(apron, 0.9));

    // 1) modern dark-charcoal sponsor ribbon on the lane side of the pit wall
    out.push(this.vStrip(pa, span, PIT_CFG.laneInnerO + 0.02, 0.1, 1.05, ads, 18, 0, true));

    // 1b) FIA pit-wall safety catch-screen / tinted glass barrier + steel stanchions + top rail
    const wallCenterO = (PIT_CFG.wallInnerO + PIT_CFG.laneInnerO) * 0.5;
    const fenceMat = new THREE.MeshStandardMaterial({
      map: fenceTex,
      transparent: true,
      opacity: 0.72,
      roughness: 0.25,
      metalness: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // the screen stops at each pit-wall pod and at the start gantry's pillar
    const startM = this.metres(pa);
    const runs: [number, number][] = [];
    let reached = startM;
    for (const [a, b] of this.wallBreaks()) {
      if (a > reached) runs.push([reached, Math.min(a, startM + span * L)]);
      reached = Math.max(reached, b);
    }
    if (reached < startM + span * L) runs.push([reached, startM + span * L]);
    for (const [a, b] of runs) {
      if (b - a < 0.3) continue;
      out.push(this.vStrip((a / L + 1) % 1, (b - a) / L, wallCenterO, PIT_CFG.wallHeight, 2.55, fenceTex, 8, a - startM, false, fenceMat));
    }
    const broken = (p: number): boolean => this.wallBreaks().some(([a, b]) => this.metres(p) > a && this.metres(p) < b);

    const stanchionMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.35, metalness: 0.65 });
    const stanchionGeo = new THREE.BoxGeometry(0.08, 1.55, 0.14);
    for (let a = 0; a <= span; a += 6 / L) {
      const pt = this.track.pointAtProgress(pa + a);
      if (broken(pt.progress)) continue;
      const [x, , z] = this.P(pt, wallCenterO, 1.82);
      const post = new THREE.Mesh(stanchionGeo, stanchionMat);
      post.position.set(x, 1.82, z);
      post.rotation.y = Math.atan2(-pt.tz, pt.tx);
      out.push(post);
    }
    {
      const rail: RibbonQuad[] = [];
      const rSteps = Math.ceil((span * L) / 4);
      let pv = this.track.pointAtProgress(pa);
      for (let i = 1; i <= rSteps; i++) {
        const cv = this.track.pointAtProgress(pa + (span * i) / rSteps);
        if (!broken(pv.progress) && !broken(cv.progress))
          this.band(rail, pv, cv, wallCenterO - 0.06, wallCenterO + 0.06, wallCenterO - 0.06, wallCenterO + 0.06, 2.56, 0x1c232e);
        pv = cv;
      }
      out.push(MeshBuilder.createRibbonMesh(rail, 0.45));
    }

    // 2) pit building: dark architectural anthracite cladding & brushed-steel roller shutters
    const garageHalf = GARAGE_HALF_M / L; // the facade closes the gaps between neighbouring garages
    const rel = (p: number): number => (((p - pa) % 1) + 1) % 1;
    const gaps = this.boxProgress.map((bp) => rel(bp)).filter((r) => r < built).sort((a, b) => a - b);
    let cursor = 0;
    const segs: Array<[number, number]> = [];
    for (const g of gaps) {
      if (g - garageHalf > cursor) segs.push([cursor, g - garageHalf]);
      cursor = Math.max(cursor, g + garageHalf);
    }
    if (cursor < built) segs.push([cursor, span]);
    const faceO = PIT_CFG.laneOuterO + 0.15;
    for (const [a, b] of segs) {
      if ((b - a) * L < 4) continue;
      out.push(this.vStrip(pa + a, b - a, faceO, 0, 4.4, doors, 12, 0));
    }

    // 3) sleek dark carbon fascia (y = 4.9..5.85) + lower canopy overhang
    out.push(this.vStrip(pa, built, faceO - 0.05, 4.9, 5.85, fascia, 28, 0));
    const canopy: RibbonQuad[] = [];
    const steps = Math.ceil((built * L) / 4);
    let prev = this.track.pointAtProgress(pa);
    for (let i = 1; i <= steps; i++) {
      const cur = this.track.pointAtProgress(pa + (built * i) / steps);
      this.band(canopy, prev, cur, faceO - 1.6, faceO + 0.1, faceO - 1.6, faceO + 0.1, 4.78, 0x181d26);
      prev = cur;
    }
    const cm = MeshBuilder.createRibbonMesh(canopy, 0.55);
    (cm.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    out.push(cm);

    // 3b) 2nd-story tinted panoramic VIP Paddock Club glass deck (y = 5.85..8.35)
    const glassMat = new THREE.MeshStandardMaterial({
      map: paddockGlass,
      roughness: 0.22,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    out.push(this.vStrip(pa, built, faceO - 0.02, 5.85, 8.35, paddockGlass, 18, 0, false, glassMat));

    // cantilevered dark architectural roof overhang + fascia edge + soffit LED strip
    {
      const roof: RibbonQuad[] = [];
      const soffitLed: RibbonQuad[] = [];
      let pv = this.track.pointAtProgress(pa);
      for (let i = 1; i <= steps; i++) {
        const cv = this.track.pointAtProgress(pa + (built * i) / steps);
        this.band(roof, pv, cv, faceO - 2.2, faceO + 0.4, faceO - 2.2, faceO + 0.4, 8.42, 0x161b24);
        this.band(soffitLed, pv, cv, faceO - 1.6, faceO - 1.45, faceO - 1.6, faceO - 1.45, 8.36, 0xdbeafe);
        pv = cv;
      }
      const rm = MeshBuilder.createRibbonMesh(roof, 0.5);
      (rm.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      out.push(rm);
      const lm = new THREE.MeshBasicMaterial({ color: 0xdbeafe, side: THREE.DoubleSide });
      const ledRibbon = MeshBuilder.createRibbonMesh(soffitLed, 0.1);
      ledRibbon.material = lm;
      out.push(ledRibbon);

      // slim dark outer fascia band at roof overhang edge (y = 8.35..8.75)
      const roofEdgeTex = PitLane.canvasTex(256, 32, (g, w, h) => {
        g.fillStyle = "#11151d";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#293241";
        g.fillRect(0, 0, w, 3);
      });
      out.push(this.vStrip(pa, built, faceO - 2.2, 8.35, 8.75, roofEdgeTex, 12, 0));
    }

    // 3c) structural pillars framing every garage bay, lintels, team-colored trim & cool-white LED bars
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1b212c, roughness: 0.48, metalness: 0.42 });
    const lintelMat = new THREE.MeshStandardMaterial({ color: 0x181d26, roughness: 0.45, metalness: 0.45 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    const pillarGeo = new THREE.BoxGeometry(0.5, 4.9, 0.85);
    const lintelGeo = new THREE.BoxGeometry(PIT_CFG.bayPitch, 0.42, 0.88);
    const teamBarGeo = new THREE.BoxGeometry(13.6, 0.14, 0.18);
    const lampGeo = new THREE.BoxGeometry(6.8, 0.1, 0.28);
    const placeAt = (prog: number, o: number, y: number, mesh: THREE.Mesh): void => {
      const pt = this.track.pointAtProgress(prog);
      const [x, , z] = this.P(pt, o, y);
      mesh.position.set(x, y, z);
      mesh.rotation.y = Math.atan2(-pt.tz, pt.tx);
      mesh.castShadow = true;
      out.push(mesh);
    };
    gaps.forEach((g, idx) => {
      for (const sgn of [-1, 1]) placeAt(pa + g + sgn * garageHalf, faceO + 0.5, 2.45, new THREE.Mesh(pillarGeo, pillarMat));
      placeAt(pa + g, faceO - 0.15, 4.58, new THREE.Mesh(lintelGeo, lintelMat));
      const teamMat = new THREE.MeshStandardMaterial({
        color: CAR_CATALOG[idx % CAR_CATALOG.length].primaryHex,
        roughness: 0.35,
        metalness: 0.25,
      });
      placeAt(pa + g, faceO - 0.56, 4.58, new THREE.Mesh(teamBarGeo, teamMat));
      placeAt(pa + g, faceO - 1.0, 4.52, new THREE.Mesh(lampGeo, lampMat));
    });
    return out;
  }

  // ======================================================================
  // Entry / exit furniture: gantries, speed signs, barrels, delineators, decals
  // ======================================================================
  private uAtS(entry: boolean, S: number): number {
    let a = 0, b = 1;
    for (let k = 0; k < 24; k++) {
      const m = (a + b) / 2;
      if (sstep(m) < S) a = m; else b = m;
    }
    const t = (a + b) / 2;
    return entry ? lerp(this.uE0, this.uE1, t) : lerp(this.uX1, this.uX0, t);
  }

  private static speedDisc(kmh: number, end = false): THREE.CanvasTexture {
    return PitLane.canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = "#ffffff";
      g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); g.fill();
      g.strokeStyle = end ? "#222" : "#cc1018";
      g.lineWidth = w * 0.085;
      g.beginPath(); g.arc(w / 2, h / 2, w / 2 - w * 0.07, 0, Math.PI * 2); g.stroke();
      g.fillStyle = end ? "#777" : "#101010";
      g.font = `900 ${h * 0.46}px Arial Black, Arial, sans-serif`;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(kmh), w / 2, h / 2 + 6);
      if (end) {
        g.strokeStyle = "#222"; g.lineWidth = 9;
        for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(w * 0.78 + k * 18, h * 0.18); g.lineTo(w * 0.22 + k * 18, h * 0.82); g.stroke(); }
      }
    });
  }

  private static headline(title: string, sub: string, hex: number): THREE.CanvasTexture {
    return PitLane.canvasTex(512, 128, (g, w, h) => {
      const css = "#" + hex.toString(16).padStart(6, "0");
      g.fillStyle = "#0b1118"; g.fillRect(0, 0, w, h);
      g.strokeStyle = css; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = css; g.font = "900 62px Arial Black, Arial, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(title, w / 2, h * 0.42);
      g.fillStyle = "#e2e8f0"; g.font = "bold 28px Arial, sans-serif";
      g.fillText(sub, w / 2, h * 0.82);
    });
  }

  private signPost(group: THREE.Group, pt: TrackPoint, o: number, y0: number, tex: THREE.Texture, towardTrack: boolean): void {
    const [x, , z] = this.P(pt, o, y0);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 8), new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.7, roughness: 0.4 }));
    pole.position.set(x, y0 + 1.05, z);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.46, 32), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    const lateral = towardTrack ? 0.38 : -0.38;
    const dir = new THREE.Vector3(-pt.tx * 0.92 + pt.nx * lateral, 0, -pt.tz * 0.92 + pt.nz * lateral).normalize();
    face.position.set(x + dir.x * 0.05, y0 + 2.0, z + dir.z * 0.05);
    face.lookAt(face.position.clone().add(dir));
    const back = new THREE.Mesh(face.geometry, new THREE.MeshStandardMaterial({ color: 0x4b5563, side: THREE.BackSide }));
    back.quaternion.copy(face.quaternion);
    back.position.set(x - dir.x * 0.01, y0 + 2.0, z - dir.z * 0.01);
    group.add(pole, face, back);
  }

  private portal(group: THREE.Group, u: number, tex: THREE.Texture, hex: number, withLights: boolean): void {
    const pt = this.ptAtU(u);
    const e = this.edges(u);
    const o0 = Math.max(e.wallInner, 2.4) + 0.1;
    const o1 = PIT_CFG.laneOuterO + 0.25;
    const colMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.4 });
    const beamMat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35, metalness: 0.2 });
    const g = new THREE.Group();
    const [cx, , cz] = this.P(pt, (o0 + o1) / 2, 0);
    g.position.set(cx, 0, cz);
    g.rotation.y = Math.atan2(-pt.tz, pt.tx); // local +Z = +normal; the span lies along Z
    const span = o1 - o0;
    const top = 5.9;
    g.add(
      MeshBuilder.createBox(0.4, top - PIT_CFG.wallHeight, 0.4, colMat, [0, (top + PIT_CFG.wallHeight) / 2, span / 2]),
      MeshBuilder.createBox(0.4, top, 0.4, colMat, [0, top / 2, -span / 2]),
      MeshBuilder.createBox(0.6, 0.5, span + 0.6, beamMat, [0, top + 0.1, 0])
    );
    // panel facing oncoming traffic (-tangent), mirrored on the back
    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(span - 1.2, 6.4), 1.6), new THREE.MeshBasicMaterial({ map: tex }));
      panel.position.set(s * 0.32, top - 0.95, 0);
      panel.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(panel);
    }
    if (withLights) {
      const house = MeshBuilder.createBox(0.3, 0.9, 1.7, new THREE.MeshStandardMaterial({ color: 0x0e1014, roughness: 0.5 }), [0, top - 2.45, 0]);
      g.add(house);
      for (const s of [-1, 1]) {
        [-0.5, 0.5].forEach((zz, k) => {
          for (const [row, kind] of [[0.28, "red"], [0.0, "blue"], [-0.28, "green"]] as const) {
            const m = new THREE.MeshBasicMaterial({ color: 0x1a1d22 });
            (kind === "red" ? this.exitLights.red : kind === "blue" ? this.exitLights.blue : this.exitLights.green).push(m);
            const d = new THREE.Mesh(new THREE.CircleGeometry(0.13, 18), m);
            d.position.set(s * 0.155, top - 2.45 + row, zz * 1.0 + (k ? 0 : 0));
            d.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
            g.add(d);
          }
        });
      }
      this.setExitLight("green");
    }
    group.add(g);
  }

  private buildFurniture(_mats: MaterialLibrary): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const g = new THREE.Group();
    const L = this.track.totalLen;
    const H = PIT_CFG.wallHeight;
    const discs = { s60: PitLane.speedDisc(PIT_CFG.speedLimitKmh), end: PitLane.speedDisc(PIT_CFG.speedLimitKmh, true) };

    // gantries
    this.portal(g, this.uE1 + 5 / L, PitLane.headline("PIT ENTRY", `PIT LANE  ${PIT_CFG.speedLimitKmh} KM/H`, 0x22d3ee), 0x0e7490, false);
    this.portal(g, this.uX0 - 8 / L, PitLane.headline("PIT EXIT", "RED LIGHT = STOP", 0x22c55e), 0x15803d, true);

    // speed-limit signs: both sides at the entry line, every ~90 m on the wall, end sign on the exit road
    const uEntryLine = this.uAtS(true, 0.5);
    this.signPost(g, this.ptAtU(uEntryLine), this.edges(uEntryLine).outer + 0.9, 0, discs.s60, true);
    // wall signs stand between bays, never inside a pod
    const between = (u: number): number => (Math.round((u * L) / PIT_CFG.bayPitch) * PIT_CFG.bayPitch) / L;
    this.signPost(g, this.ptAtU(between(this.uE1 + 3 / L)), 2.6, H, discs.s60, false);
    for (let u = this.uE1 + 90 / L; u < this.uX0 - 60 / L; u += 90 / L)
      this.signPost(g, this.ptAtU(between(u)), 2.6, H, discs.s60, false);
    const uExitLine = this.uAtS(false, 0.5);
    this.signPost(g, this.ptAtU(uExitLine), this.edges(uExitLine).outer + 0.9, 0, discs.end, true);

    // road decals
    const uPE = this.uAtS(true, 0.62);
    const ePE = this.edges(uPE);
    out.push(this.decal(this.ptAtU(uPE), (Math.max(ROAD_EDGE_O, ePE.inner) + ePE.outer) / 2, 0, 6.0, 7.2, 0.04, (c, w, h) => {
      c.fillStyle = "#f4f6f8"; c.font = `900 ${w * 0.2}px Arial Black, Arial, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("PIT", w / 2, h * 0.5); c.fillText("ENTRY", w / 2, h * 0.8);
      c.beginPath(); c.moveTo(w * 0.5, h * 0.01); c.lineTo(w * 0.3, h * 0.18); c.lineTo(w * 0.7, h * 0.18); c.fill();
    }));
    const uPX = this.uAtS(false, 0.62);
    const ePX = this.edges(uPX);
    out.push(this.decal(this.ptAtU(uPX), (Math.max(ROAD_EDGE_O, ePX.inner) + ePX.outer) / 2, 0, 6.0, 7.2, 0.04, (c, w, h) => {
      c.fillStyle = "#f4f6f8"; c.font = `900 ${w * 0.2}px Arial Black, Arial, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("PIT", w / 2, h * 0.3); c.fillText("EXIT", w / 2, h * 0.62);
    }));
    for (const u of [this.uE1 + 14 / L]) {
      out.push(this.decal(this.ptAtU(u), PIT_CFG.boxCenterO + 0.35, 0, 3.0, 3.0, 0.04, (c, w, h) => {
        c.drawImage(discs.s60.image as CanvasImageSource, 0, 0, w, h);
      }));
    }

    // speed-limit lines across the lane (red/white checker) at S = 0.5 on both ramps
    const quads: RibbonQuad[] = [];
    for (const u of [uEntryLine, uExitLine]) {
      const e = this.edges(u);
      const lo = Math.max(ROAD_EDGE_O, e.inner), hi = e.outer;
      const blocks = Math.max(2, Math.round((hi - lo) / 0.6));
      for (let b = 0; b < blocks; b++) {
        const o0 = lo + ((hi - lo) * b) / blocks, o1 = lo + ((hi - lo) * (b + 1)) / blocks;
        this.across(quads, u - 0.0, o0, o1, 0.5, 0.036, b % 2 === 0 ? 0xdc2626 : 0xf8fafc);
      }
    }
    const lineMesh = MeshBuilder.createRibbonMesh(quads, 0.55);
    (lineMesh.material as THREE.MeshStandardMaterial).polygonOffset = true;
    (lineMesh.material as THREE.MeshStandardMaterial).polygonOffsetFactor = -4;
    out.push(lineMesh);

    // crash-barrel cluster in front of the wall nose (entry) + a few at the exit wall tail
    const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.95, 14);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
    const spots: Array<[number, number, number]> = []; // [u, o, a]
    const uNose = this.uAtS(true, 0.9);
    for (const [da, o] of [[-3.0, 0.7], [-3.0, 1.55], [-4.6, 0.7], [-4.6, 1.55], [-6.2, 1.1]] as const) spots.push([uNose, o, da]);
    const uTail = this.uAtS(false, 0.9);
    for (const [da, o] of [[3.0, 0.8], [4.4, 1.2]] as const) spots.push([uTail, o, da]);
    // barrels stand on the closed wedge only: pull each one inside it, or leave it out
    const placed = spots.flatMap(([u, o, along]) => {
      const inner = this.edges(u + along / L).inner;
      const clamped = Math.min(o, inner - 0.65);
      return clamped > 0.3 ? [[u, clamped, along] as [number, number, number]] : [];
    });
    const barrels = new THREE.InstancedMesh(barrelGeo, barrelMat, placed.length);
    const m4 = new THREE.Matrix4();
    placed.forEach(([u, o, a], i) => {
      const pt = this.ptAtU(u);
      const [x, , z] = this.P(pt, o, 0.48, a);
      barrels.setMatrixAt(i, m4.makeTranslation(x, 0.5, z));
    });
    barrels.castShadow = true;
    out.push(barrels);

    // delineator posts along the entry / exit road inner edge
    const posts: Array<[number, number, number]> = [];
    const pts = this.track.points;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!this.inZone(p.progress) || i % 2 !== 0) continue;
      const e = this.edges(p.progress);
      if (e.phase === "lane" || e.wallThickness > 0.02 || e.inner < 0.5) continue;
      const [x, , z] = this.P(p, e.inner - 0.1, 0);
      posts.push([x, z, e.inner]);
    }
    if (posts.length) {
      const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 0.9, 8),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }), posts.length);
      posts.forEach(([x, z], i) => pm.setMatrixAt(i, m4.makeTranslation(x, 0.475, z)));
      out.push(pm);
    }
    out.push(g);
    return out;
  }

  // ======================================================================
  // F1 25 Grand Pit Complex Props (InstancedMesh everywhere for locked 60 FPS)
  // ======================================================================
  private buildF125PitProps(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const L = this.track.totalLen;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const makeInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      count: number,
      name: string,
      cast = false
    ): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
      m.name = name;
      m.castShadow = cast;
      m.receiveShadow = true;
      return m;
    };

    const setAt = (
      mesh: THREE.InstancedMesh,
      i: number,
      pt: TrackPoint,
      o: number,
      y: number,
      along = 0,
      extraYaw = 0,
      sx = 1,
      sy = 1,
      sz = 1,
      hex?: number
    ): void => {
      const [x, , z] = this.P(pt, o, y, along);
      dummy.position.set(x, pt.y + y, z);
      dummy.rotation.set(0, Math.atan2(-pt.tz, pt.tx) + extraYaw, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (hex !== undefined) mesh.setColorAt(i, color.setHex(hex));
    };

    const nBays = this.boxProgress.length;
    const pods = this.podCentres();
    const faceO = PIT_CFG.laneOuterO + 0.15;

    // 1. Open illuminated garage interiors: epoxy floor pad, telemetry screens, LED strip, tool cabinets, idle mechanics
    const teleTex = PitLane.canvasTex(512, 128, (g, w, h) => {
      g.fillStyle = "#070e18";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#00d9ff";
      g.lineWidth = 4;
      g.strokeRect(4, 4, w - 8, h - 8);
      for (let p = 0; p < 3; p++) {
        const px = 20 + p * 162;
        g.fillStyle = p === 0 ? "#22c55e" : p === 1 ? "#facc15" : "#38bdf8";
        g.fillRect(px, 18, 120, 10);
        g.fillStyle = "rgba(148,163,184,0.28)";
        for (let r = 0; r < 5; r++) g.fillRect(px, 40 + r * 15, 130 - (r % 2) * 32, 8);
      }
    });
    const bayBackMat = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.72, metalness: 0.2 });
    const bayLedMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
    const teleMat = new THREE.MeshBasicMaterial({ map: teleTex });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0x1f2633, roughness: 0.45, metalness: 0.55 });
    const warmerMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.85, metalness: 0.1 });
    const ledGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const hoseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 });
    const matGripMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.95 });
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.65 });
    const extMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.3 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.38, metalness: 0.72 });
    const crewBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.15 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.3 });

    const bayScreens = makeInst(new THREE.BoxGeometry(5.6, 1.5, 0.12), teleMat, nBays, "pit_inst_tele_screens");
    const bayStrips = makeInst(new THREE.BoxGeometry(8.2, 0.1, 0.35), bayLedMat, nBays * 2, "pit_inst_bay_leds");
    const bayBacks = makeInst(new THREE.BoxGeometry(9.4, 4.3, 0.35), bayBackMat, nBays, "pit_inst_bay_backs");
    const cabinets = makeInst(new THREE.BoxGeometry(1.6, 1.05, 0.65), cabMat, nBays * 2, "pit_inst_cabinets");
    const warmerRacks = makeInst(new THREE.BoxGeometry(1.4, 1.55, 0.85), warmerMat, nBays * 2, "pit_inst_tyre_warmers");
    const warmerLeds = makeInst(new THREE.BoxGeometry(0.18, 0.12, 0.08), ledGreenMat, nBays * 2, "pit_inst_warmer_leds");
    const gripMats = makeInst(new THREE.BoxGeometry(4.2, 0.03, 1.25), matGripMat, nBays * 2, "pit_inst_grip_mats");
    const cableRamps = makeInst(new THREE.BoxGeometry(5.2, 0.06, 0.34), rampMat, nBays, "pit_inst_cable_ramps");
    const flightCases = makeInst(new THREE.BoxGeometry(1.25, 0.95, 0.8), cabMat, nBays * 2, "pit_inst_flight_cases");
    const blowers = makeInst(new THREE.CylinderGeometry(0.24, 0.28, 0.72, 10), metalMat, nBays, "pit_inst_cooling_blowers");
    const extinguishers = makeInst(new THREE.CylinderGeometry(0.1, 0.1, 0.65, 8), extMat, nBays * 2, "pit_inst_extinguishers");
    const gunHoses = makeInst(new THREE.CylinderGeometry(0.028, 0.028, 2.25, 6), hoseMat, nBays * 4, "pit_inst_air_hoses");
    const idleBodies = makeInst(new THREE.CylinderGeometry(0.18, 0.22, 1.25, 8), crewBodyMat, nBays * 2, "pit_inst_idle_crew");
    const idleHeads = makeInst(new THREE.SphereGeometry(0.15, 8, 8), helmetMat, nBays * 2, "pit_inst_idle_heads");

    // 2. Pit-wall pods: antennas, GPS masts, mini satellite dishes, seated engineers & TV cameras
    const antennas = makeInst(new THREE.CylinderGeometry(0.02, 0.035, 2.4, 6), metalMat, pods.length * 2, "pit_inst_antennas");
    const dishes = makeInst(new THREE.SphereGeometry(0.32, 10, 6, 0, Math.PI * 2, 0, 1.15), metalMat, pods.length, "pit_inst_dishes");
    const podEngBodies = makeInst(new THREE.BoxGeometry(0.42, 0.65, 0.4), crewBodyMat, pods.length * 2, "pit_inst_pod_engineers");
    const podEngHeads = makeInst(new THREE.SphereGeometry(0.14, 8, 8), helmetMat, pods.length * 2, "pit_inst_pod_heads");
    const tvTripods = makeInst(new THREE.CylinderGeometry(0.04, 0.28, 1.45, 6), cabMat, Math.max(1, Math.ceil(nBays / 3)), "pit_inst_tv_tripods");
    const tvHeads = makeInst(new THREE.BoxGeometry(0.45, 0.28, 0.65), cabMat, Math.max(1, Math.ceil(nBays / 3)), "pit_inst_tv_cameras");

    // Manual pit boards (P1 / BOX / +1.2s)
    const boardTex = PitLane.canvasTex(256, 384, (g, w, h) => {
      g.fillStyle = "#0e1218";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#facc15";
      g.lineWidth = 8;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = "#22c55e";
      g.font = "900 84px Arial Black, Arial, sans-serif";
      g.textAlign = "center";
      g.fillText("P1", w / 2, 108);
      g.fillStyle = "#facc15";
      g.font = "900 62px Arial Black, Arial, sans-serif";
      g.fillText("BOX", w / 2, 224);
      g.fillStyle = "#f8fafc";
      g.font = "bold 54px Arial, sans-serif";
      g.fillText("+1.2s", w / 2, 330);
    });
    const boardMat = new THREE.MeshBasicMaterial({ map: boardTex, side: THREE.DoubleSide });
    const pitBoards = makeInst(new THREE.PlaneGeometry(0.75, 1.1), boardMat, Math.max(1, Math.floor(nBays / 2)), "pit_inst_pitboards");

    // Per-bay overhead Red/Green LED release light housing (controlled via setBayLight)
    const lightHouseGeo = new THREE.BoxGeometry(0.32, 0.56, 0.26);
    const lightBulbGeo = new THREE.SphereGeometry(0.085, 10, 8);
    const houseMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.4, metalness: 0.5 });
    this.bayLights = [];

    let tvIdx = 0;
    let boardIdx = 0;
    this.boxProgress.forEach((bp, k) => {
      const pt = this.track.pointAtProgress(bp);
      const hex = CAR_CATALOG[k % CAR_CATALOG.length].primaryHex;

      // Open illuminated bay interior
      setAt(bayBacks, k, pt, faceO + 5.2, 2.15);
      setAt(bayScreens, k, pt, faceO + 4.95, 2.45);
      setAt(bayStrips, k * 2, pt, faceO + 1.8, 4.22);
      setAt(bayStrips, k * 2 + 1, pt, faceO + 3.6, 4.22);

      // Garage mouth props: cabinets, tyre blanket racks w/ green LED, flight cases, cooling blower
      setAt(cabinets, k * 2, pt, faceO + 1.2, 0.55, -3.7, 0);
      setAt(cabinets, k * 2 + 1, pt, faceO + 1.2, 0.55, 3.7, 0);
      setAt(warmerRacks, k * 2, pt, faceO - 0.55, 0.80, -4.6, 0);
      setAt(warmerRacks, k * 2 + 1, pt, faceO - 0.55, 0.80, 4.6, 0);
      setAt(warmerLeds, k * 2, pt, faceO - 0.99, 1.38, -4.6, 0);
      setAt(warmerLeds, k * 2 + 1, pt, faceO - 0.99, 1.38, 4.6, 0);
      setAt(flightCases, k * 2, pt, faceO + 0.55, 0.50, -5.2, 0.15);
      setAt(flightCases, k * 2 + 1, pt, faceO + 0.55, 0.50, 5.2, -0.15);
      setAt(blowers, k, pt, faceO - 0.65, 0.38, 2.4, 0);
      setAt(extinguishers, k * 2, pt, PIT_CFG.laneInnerO + 0.45, 0.35, -5.4, 0);
      setAt(extinguishers, k * 2 + 1, pt, faceO - 0.35, 0.35, -5.8, 0);

      // Crew grip mats & yellow floor cable ramps flanking the pit box
      setAt(gripMats, k * 2, pt, PIT_CFG.boxCenterO - 1.65, 0.04, 0, 0);
      setAt(gripMats, k * 2 + 1, pt, PIT_CFG.boxCenterO + 1.65, 0.04, 0, 0);
      setAt(cableRamps, k, pt, PIT_CFG.boxCenterO + 3.05, 0.04, 0, 0);

      // Overhead coiled air-gun hoses hanging from gantry
      const hoseOffsets: Array<[number, number]> = [[-1.6, -1.6], [-1.6, 1.6], [1.6, -1.6], [1.6, 1.6]];
      hoseOffsets.forEach(([ha, ho], hIdx) => {
        setAt(gunHoses, k * 4 + hIdx, pt, PIT_CFG.boxCenterO + ho, 2.68, ha, 0);
      });

      // 2 idle mechanics positioned inside/near each illuminated bay mouth
      setAt(idleBodies, k * 2, pt, faceO + 0.75, 0.72, -1.8, 0, 1, 1, 1, hex);
      setAt(idleHeads, k * 2, pt, faceO + 0.75, 1.52, -1.8, 0);
      setAt(idleBodies, k * 2 + 1, pt, faceO + 1.25, 0.72, 1.9, 0.3, 1, 1, 1, hex);
      setAt(idleHeads, k * 2 + 1, pt, faceO + 1.25, 1.52, 1.9, 0.3);

      // Per-bay overhead Red/Green LED release light facing driver (-X) right in eyeline
      const lGroup = new THREE.Group();
      const [lx, , lz] = this.P(pt, PIT_CFG.boxCenterO, 0, 3.85);
      lGroup.position.set(lx, pt.y + 3.35, lz);
      lGroup.rotation.y = Math.atan2(-pt.tz, pt.tx);
      const redMat = new THREE.MeshBasicMaterial({ color: 0x241416 });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x122217 });
      const box = new THREE.Mesh(lightHouseGeo, houseMat);
      const rBulb = new THREE.Mesh(lightBulbGeo, redMat);
      rBulb.position.set(-0.17, 0.13, 0);
      const gBulb = new THREE.Mesh(lightBulbGeo, greenMat);
      gBulb.position.set(-0.17, -0.13, 0);
      lGroup.add(box, rBulb, gBulb);
      out.push(lGroup);
      this.bayLights.push({ red: redMat, green: greenMat });

      // Pit wall pod antennas, mini satellite dish & seated engineers
      const ppt = this.track.pointAtProgress(pods[k] / L);
      setAt(antennas, k * 2, ppt, POD_CENTRE_O, PIT_CFG.wallHeight + 3.25, -2.1, 0);
      setAt(antennas, k * 2 + 1, ppt, POD_CENTRE_O, PIT_CFG.wallHeight + 3.25, 2.1, 0);
      setAt(dishes, k, ppt, POD_CENTRE_O, PIT_CFG.wallHeight + 2.55, 0, Math.PI * 0.25);
      setAt(podEngBodies, k * 2, ppt, POD_CENTRE_O - 0.1, PIT_CFG.wallHeight + 1.05, -0.9, 0, 1, 1, 1, hex);
      setAt(podEngHeads, k * 2, ppt, POD_CENTRE_O - 0.1, PIT_CFG.wallHeight + 1.52, -0.9, 0);
      setAt(podEngBodies, k * 2 + 1, ppt, POD_CENTRE_O - 0.1, PIT_CFG.wallHeight + 1.05, 0.9, 0, 1, 1, 1, hex);
      setAt(podEngHeads, k * 2 + 1, ppt, POD_CENTRE_O - 0.1, PIT_CFG.wallHeight + 1.52, 0.9, 0);

      // Every 3rd bay: tripod-mounted F1 TV broadcast camera along pit wall
      if (k % 3 === 0 && tvIdx < tvTripods.count) {
        setAt(tvTripods, tvIdx, pt, PIT_CFG.wallInnerO + 0.55, PIT_CFG.wallHeight + 0.72, 5.2, 0);
        setAt(tvHeads, tvIdx, pt, PIT_CFG.wallInnerO + 0.55, PIT_CFG.wallHeight + 1.55, 5.2, -0.35);
        tvIdx++;
      }
      // Every 2nd bay: manual pit-board stand overhanging track wall
      if (k % 2 === 0 && boardIdx < pitBoards.count) {
        setAt(pitBoards, boardIdx, pt, PIT_CFG.wallInnerO - 0.25, PIT_CFG.wallHeight + 1.25, -4.4, Math.PI * 0.5);
        boardIdx++;
      }
    });

    for (const im of [
      bayBacks, bayScreens, bayStrips, cabinets, warmerRacks, warmerLeds, gripMats,
      cableRamps, flightCases, blowers, extinguishers, gunHoses, idleBodies, idleHeads,
      antennas, dishes, podEngBodies, podEngHeads, tvTripods, tvHeads, pitBoards,
    ]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      out.push(im);
    }

    // 3. FIA Weighbridge Bay (past pit entry speed line)
    {
      const wbPt = this.ptAtU(this.uE1 + 20 / L);
      const scaleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.78 });
      const scalePad = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.05, 3.0), scaleMat);
      const [sx, , sz] = this.P(wbPt, PIT_CFG.laneOuterO - 1.65, 0.032);
      scalePad.position.set(sx, wbPt.y + 0.032, sz);
      scalePad.rotation.y = Math.atan2(-wbPt.tz, wbPt.tx);
      const fiaMast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.1, 8), metalMat);
      const [mx, , mz] = this.P(wbPt, PIT_CFG.laneOuterO + 0.15, 1.55);
      fiaMast.position.set(mx, wbPt.y + 1.55, mz);
      const fiaSignal = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.28), houseMat);
      fiaSignal.position.set(mx, wbPt.y + 3.15, mz);
      const fiaRed = new THREE.Mesh(lightBulbGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      fiaRed.position.set(mx - 0.12, wbPt.y + 3.28, mz);
      const fiaGrn = new THREE.Mesh(lightBulbGeo, new THREE.MeshBasicMaterial({ color: 0x22c55e }));
      fiaGrn.position.set(mx - 0.12, wbPt.y + 3.02, mz);
      out.push(scalePad, fiaMast, fiaSignal, fiaRed, fiaGrn);
    }

    // 4. Weather Sensor Mast + animated orange-white Windsock (near pit exit)
    {
      const wsPt = this.ptAtU(this.uX0 - 12 / L);
      const [wx, , wz] = this.P(wsPt, PIT_CFG.laneOuterO + 0.65, 0);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 6.2, 8), metalMat);
      mast.position.set(wx, wsPt.y + 3.1, wz);
      out.push(mast);
      const sockRoot = new THREE.Group();
      sockRoot.position.set(wx, wsPt.y + 6.0, wz);
      sockRoot.rotation.y = Math.atan2(-wsPt.tz, wsPt.tx) + 0.6;
      this.windsockSegments = [];
      let parentObj: THREE.Object3D = sockRoot;
      for (let i = 0; i < 4; i++) {
        const r0 = 0.28 - i * 0.045;
        const r1 = 0.235 - i * 0.045;
        const geo = new THREE.CylinderGeometry(r1, r0, 0.42, 10, 1, true);
        geo.rotateZ(-Math.PI / 2);
        geo.translate(0.21, 0, 0);
        const seg = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xf97316 : 0xf8fafc, side: THREE.DoubleSide })
        );
        seg.position.set(i === 0 ? 0.12 : 0.40, 0, 0);
        parentObj.add(seg);
        this.windsockSegments.push(seg);
        parentObj = seg;
      }
      out.push(sockRoot);
    }

    // 5. Parked FIA Safety Car & Medical Car Bay alongside pit exit
    {
      const buildParkedCar = (pt: TrackPoint, o: number, bodyHex: number, barHex: number): THREE.Group => {
        const cg = new THREE.Group();
        const [cx, , cz] = this.P(pt, o, 0.03);
        cg.position.set(cx, pt.y + 0.03, cz);
        cg.rotation.y = Math.atan2(-pt.tz, pt.tx);
        const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.24, metalness: 0.55 });
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 });
        const tireMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.9 });
        const barMat = new THREE.MeshBasicMaterial({ color: barHex });
        cg.add(
          MeshBuilder.createBox(4.45, 0.62, 1.92, bodyMat, [0, 0.52, 0]),
          MeshBuilder.createBox(2.05, 0.46, 1.54, glassMat, [-0.18, 1.02, 0]),
          MeshBuilder.createBox(0.28, 0.12, 1.05, barMat, [-0.12, 1.31, 0])
        );
        for (const [tx, tz] of [[1.35, -0.92], [1.35, 0.92], [-1.35, -0.92], [-1.35, 0.92]]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12), tireMat);
          w.rotation.x = Math.PI / 2;
          w.position.set(tx, 0.34, tz);
          cg.add(w);
        }
        return cg;
      };
      const scPt = this.ptAtU(this.uX0 - 4 / L);
      out.push(buildParkedCar(scPt, PIT_CFG.laneOuterO + 2.4, 0x0f766e, 0xfbbf24)); // Emerald FIA Safety Car + amber bar
      const mcPt = this.ptAtU(this.uX0 + 6 / L);
      out.push(buildParkedCar(mcPt, PIT_CFG.laneOuterO + 2.4, 0xb91c1c, 0x38bdf8)); // Crimson Medical Car + blue/white bar
    }

    return out;
  }
}
