import * as THREE from "three";
import { MaterialLibrary, MeshBuilder } from "../engine3d";
import { cloneBlenderAsset } from "./BlenderAssets";
import { type Car, TIRE_SPECS } from "./Car";
import { CAR_CATALOG } from "./CarCatalog";
import { type Track } from "./Track";
import { PIT_LIFT_M, WHEEL_OPS } from "./PitStopSession";

type CrewRole = "gunner" | "carrier" | "jack" | "lollipop" | "fire" | "stabiliser" | "wing";

interface CrewMember {
  group: THREE.Group;
  arm: THREE.Group;
  role: CrewRole;
  wheelIdx: number;
  idle: THREE.Vector2;
  work: THREE.Vector2;
  face: number;
  tyre?: THREE.Group;
  tyreRingMat?: THREE.MeshStandardMaterial;
  flash?: THREE.Mesh;
  signMat?: THREE.MeshBasicMaterial;
}

interface TeamPit {
  root: THREE.Group;
  members: CrewMember[];
  jackFront: THREE.Mesh;
  jackRear: THREE.Mesh;
  blend: number;
}

interface DustPuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

// Wheel positions in the pit-box local frame (x = car forward, z = toward the track)
const WHEELS: ReadonlyArray<[number, number]> = [
  [1.65, -0.96], // front-left
  [1.65, 0.96], // front-right
  [-1.45, -0.96], // rear-left
  [-1.45, 0.96], // rear-right
];

const IDLE_Z = -2.65;
const IDLE_X = [-4.4, -3.6, -2.8, -2.0, -1.2, -0.4, 0.4, 1.2, 2.0, 2.8, 3.6];

function makeFigure(
  teamPrimaryHex: number,
  suitMat: THREE.Material,
  mats: MaterialLibrary
): { group: THREE.Group; arm: THREE.Group } {
  const group = new THREE.Group();
  const glb = cloneBlenderAsset("pit_crew_figure", teamPrimaryHex);
  const arm = new THREE.Group();
  arm.position.set(0.02, 1.28, 0.27);
  if (glb) {
    glb.rotation.y = Math.PI / 2;
    group.add(glb);
    group.add(arm);
    return { group, arm };
  }

  const darkMat = mats.standard(0x14161c, 0.7, 0.1);
  const helmetMat = mats.standard(0xf8fafc, 0.25, 0.3);
  const visorMat = mats.standard(0x0f172a, 0.1, 0.9);

  group.add(
    MeshBuilder.createBox(0.3, 0.8, 0.34, darkMat, [0, 0.4, 0], false),
    MeshBuilder.createBox(0.34, 0.56, 0.46, suitMat, [0, 1.08, 0], false),
    MeshBuilder.createSphere(0.17, helmetMat, [0, 1.56, 0], false),
    MeshBuilder.createBox(0.1, 0.07, 0.2, visorMat, [0.12, 1.58, 0], false)
  );

  arm.add(MeshBuilder.createBox(0.12, 0.5, 0.12, suitMat, [0, -0.25, 0], false));
  group.add(arm);

  // Mirror arm (static)
  const arm2 = MeshBuilder.createBox(0.12, 0.5, 0.12, suitMat, [0.02, 1.03, -0.27], false);
  group.add(arm2);

  return { group, arm };
}

const ease = (v: number): number => v * v * (3 - 2 * v);
/** Smooth 0→1→0 pulse: rises from a to b, falls from b to c. */
const bump = (v: number, a: number, b: number, c: number): number =>
  v <= a || v >= c ? 0 : v < b ? ease((v - a) / (b - a)) : 1 - ease((v - b) / (c - b));

export class PitCrewManager {
  public readonly group = new THREE.Group();
  private readonly teams: TeamPit[] = [];
  private readonly puffs: DustPuff[] = [];
  private puffCursor = 0;
  private puffCooldown = 0;
  private time = 0;

  constructor(
    private readonly track: Track,
    mats: MaterialLibrary
  ) {
    const jackMat = mats.standard(0xfacc15, 0.4, 0.5);
    const signStickMat = mats.standard(0x94a3b8, 0.4, 0.6);
    const fireMat = mats.standard(0xdc2626, 0.4, 0.3);
    const gunMat = mats.standard(0x475569, 0.3, 0.7);

    // Compact pooled brake-dust puffs for wheel-gun bursts (zero runtime allocs, 60 FPS safe)
    const puffGeo = new THREE.SphereGeometry(0.11, 6, 5);
    for (let i = 0; i < 20; i++) {
      const pMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.45, depthWrite: false });
      const mesh = new THREE.Mesh(puffGeo, pMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.puffs.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 0.45 });
    }

    for (let t = 0; t < CAR_CATALOG.length; t++) {
      const pose = track.getPitBoxPose(t);
      const boxY = track.pointAtProgress(pose.progress).y;
      const root = new THREE.Group();
      root.position.set(pose.x, boxY + 0.04, pose.z);
      root.rotation.y = pose.yaw;

      const teamHex = CAR_CATALOG[t].primaryHex;
      const suitMat = mats.standard(teamHex, 0.55, 0.15);
      const members: CrewMember[] = [];
      let idleSlot = 0;
      const nextIdle = (): THREE.Vector2 =>
        new THREE.Vector2(IDLE_X[idleSlot++ % IDLE_X.length], IDLE_Z);

      const add = (m: CrewMember): void => {
        root.add(m.group);
        members.push(m);
      };

      // 4 wheel-gun operators + 4 tyre carriers
      for (let w = 0; w < 4; w++) {
        const [wx, wz] = WHEELS[w];
        const side = wz < 0 ? -1 : 1;

        const g = makeFigure(teamHex, suitMat, mats);
        g.arm.add(MeshBuilder.createBox(0.3, 0.13, 0.13, gunMat, [0.12, -0.52, 0], false));
        const flash = new THREE.Mesh(
          new THREE.SphereGeometry(0.1, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0xffb02e })
        );
        flash.position.set(wx, 0.4, side * 1.22);
        flash.visible = false;
        root.add(flash);
        add({
          group: g.group,
          arm: g.arm,
          role: "gunner",
          wheelIdx: w,
          idle: nextIdle(),
          work: new THREE.Vector2(wx, side * 1.92),
          face: side < 0 ? -Math.PI / 2 : Math.PI / 2,
          flash,
        });

        const c = makeFigure(teamHex, suitMat, mats);
        const tyre = new THREE.Group();
        const tyreRingMat = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          roughness: 0.4,
          metalness: 0.1,
        });
        tyre.add(
          MeshBuilder.createCylinder(0.38, 0.38, 0.32, 14, mats.standard(0x16171b, 0.9, 0.05), [0, 0, 0], Math.PI / 2, false),
          MeshBuilder.createTorus(0.3, 0.025, 6, 16, Math.PI * 2, tyreRingMat, [0, 0, 0.17], [0, 0, 0], false)
        );
        tyre.position.set(0.34, 1.0, 0);
        c.group.add(tyre);
        c.arm.rotation.z = 1.0;
        add({
          group: c.group,
          arm: c.arm,
          role: "carrier",
          wheelIdx: w,
          idle: nextIdle(),
          work: new THREE.Vector2(wx + 0.85, side * 2.65),
          face: side < 0 ? -Math.PI / 2 : Math.PI / 2,
          tyre,
          tyreRingMat,
        });
      }

      // Front & rear jack operators
      for (const front of [true, false]) {
        const j = makeFigure(teamHex, suitMat, mats);
        add({
          group: j.group,
          arm: j.arm,
          role: "jack",
          wheelIdx: front ? 0 : 2,
          idle: nextIdle(),
          work: new THREE.Vector2(front ? 3.65 : -3.35, 0),
          face: front ? Math.PI : 0,
        });
      }

      // Lollipop man (stop board: red while servicing, green on release)
      {
        const l = makeFigure(teamHex, suitMat, mats);
        const signMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
        l.group.add(
          MeshBuilder.createBox(0.04, 1.7, 0.04, signStickMat, [0.38, 0.95, 0], false),
          MeshBuilder.createBox(0.04, 0.5, 0.78, signMat, [0.38, 1.9, 0], false)
        );
        add({
          group: l.group,
          arm: l.arm,
          role: "lollipop",
          wheelIdx: -1,
          idle: nextIdle(),
          work: new THREE.Vector2(4.3, 0.9),
          face: Math.PI,
          signMat,
        });
      }

      // Two fire-safety crew with extinguishers
      for (const sign of [-1, 1]) {
        const f = makeFigure(teamHex, suitMat, mats);
        f.group.add(MeshBuilder.createCylinder(0.07, 0.07, 0.42, 8, fireMat, [0.28, 0.75, 0.1], 0, false));
        add({
          group: f.group,
          arm: f.arm,
          role: "fire",
          wheelIdx: -1,
          idle: nextIdle(),
          work: new THREE.Vector2(sign < 0 ? 0.2 : -0.9, sign < 0 ? -2.95 : 2.95),
          face: sign < 0 ? -Math.PI / 2 : Math.PI / 2,
        });
      }

      // Two side stabilisers steadying the sidepods during jack lift/service
      for (const sign of [-1, 1]) {
        const st = makeFigure(teamHex, suitMat, mats);
        add({
          group: st.group,
          arm: st.arm,
          role: "stabiliser",
          wheelIdx: -1,
          idle: nextIdle(),
          work: new THREE.Vector2(0.0, sign * 1.48),
          face: sign < 0 ? -Math.PI / 2 : Math.PI / 2,
        });
      }

      // Two front-wing mechanics ready for nosecone swap / flap adjustment
      for (const sign of [-1, 1]) {
        const wm = makeFigure(teamHex, suitMat, mats);
        add({
          group: wm.group,
          arm: wm.arm,
          role: "wing",
          wheelIdx: -1,
          idle: nextIdle(),
          work: new THREE.Vector2(2.85, sign * 1.25),
          face: Math.PI,
        });
      }

      // Hydraulic jacks under nose and rear
      const jackFront = MeshBuilder.createBox(0.4, 0.2, 0.7, jackMat, [2.15, 0.1, 0], false);
      const jackRear = MeshBuilder.createBox(0.4, 0.2, 0.7, jackMat, [-2.0, 0.1, 0], false);
      jackFront.visible = false;
      jackRear.visible = false;
      root.add(jackFront, jackRear);

      for (const m of members) {
        m.group.position.set(m.idle.x, 0, m.idle.y);
        m.group.rotation.y = m.face;
      }

      this.group.add(root);
      this.teams.push({ root, members, jackFront, jackRear, blend: 0 });
    }
  }

  public update(cars: readonly Car[], dt: number): void {
    this.time += dt;
    this.puffCooldown = Math.max(0, this.puffCooldown - dt);

    // Update pooled brake-dust puff particles
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      const k = p.life / p.maxLife;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(0.8 + (1 - k) * 1.8);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = k * 0.42;
    }

    for (let t = 0; t < this.teams.length; t++) {
      const team = this.teams[t];
      let active: Car | null = null;
      for (const c of cars) {
        if (
          c.pitting &&
          (c.pitStage === "entering" || c.pitStage === "servicing" || c.pitStage === "exiting") &&
          this.track.getTeamSlotIndex(c.team.id) === t
        ) {
          active = c;
          break;
        }
      }

      const stage = active?.pitStage ?? "none";
      const target = stage === "servicing" ? 1 : stage === "entering" ? 0.55 : 0;
      const step = dt * 2.4;
      team.blend += Math.max(-step, Math.min(step, target - team.blend));

      const servicing = stage === "servicing" && active !== null;
      const sess = servicing && active ? active.pitSession : null;
      const moving = team.blend > 0.02 && team.blend < 0.98;
      const lift = sess ? sess.lift : 0;
      const releasing = sess ? sess.phase === "release" || sess.phase === "done" : stage === "exiting";

      // Sync per-bay overhead gantry LED release traffic light with real stop state
      this.track.pit.setBayLight(
        t,
        !active ? "off" : releasing && (!sess || sess.releaseSafe) ? "green" : "red"
      );

      team.jackFront.visible = !!sess && (sess.jackExtension("jackFront") > 0.001 || lift > 0);
      team.jackRear.visible = !!sess && (sess.jackExtension("jackRear") > 0.001 || lift > 0);

      // Jack height IS the car's lift (same PIT_LIFT_M the car uses), so crew and car can't drift apart
      team.jackFront.position.y = 0.1 + (sess ? sess.jackExtension("jackFront") : 0) * PIT_LIFT_M;
      team.jackRear.position.y = 0.1 + (sess ? sess.jackExtension("jackRear") : 0) * PIT_LIFT_M;
      const jackLift = lift;

      const eb = ease(team.blend);
      for (let i = 0; i < team.members.length; i++) {
        const m = team.members[i];
        let x = m.idle.x + (m.work.x - m.idle.x) * eb;
        let z = m.idle.y + (m.work.y - m.idle.y) * eb;

        // Carriers step in to the wheel to swap tyres (old off ~p 0.12, new on ~p 0.52)
        let reach = 0;
        const wOp = sess && m.wheelIdx >= 0 ? sess.ops[WHEEL_OPS[m.wheelIdx]] : null;
        if (m.role === "carrier" && wOp) {
          const side = m.work.y < 0 ? -1 : 1;
          const split = 0.476; // share of a wheel's work that is removal
          const sub =
            wOp.stage === "removing"
              ? wOp.progress / split
              : wOp.stage === "fitting"
                ? (wOp.progress - split) / (1 - split)
                : -1;
          reach = sub >= 0 ? bump(sub, 0, 0.5, 1.0001) : 0;
          z -= side * reach * 0.85;
          x -= reach * 0.8;
        }

        const speed = moving ? 1 : 0;
        const walkPhase = this.time * 11 + i * 0.9;
        const bob = speed * Math.abs(Math.sin(walkPhase)) * 0.07;
        const breathe = speed ? 0 : Math.sin(this.time * 1.6 + i * 1.7) * 0.012;
        const sway = speed * Math.sin(walkPhase) * 0.06;
        m.group.position.set(x, bob + breathe, z);
        m.group.rotation.set(speed * 0.1, m.face, sway); // lean forward while running, side-to-side roll
        m.group.scale.y = 1;

        if (m.role === "gunner") {
          const gunActive = !!wOp && wOp.status === "working" && (wOp.stage === "removing" || wOp.stage === "fitting");
          if (gunActive) {
            // Athletic kneeling posture with pneumatic wheel-gun recoil vibration
            m.group.position.y -= 0.24;
            m.group.scale.y = 0.84;
            m.group.rotation.x += 0.26;
            m.arm.rotation.z = 1.2 + Math.sin(this.time * 42 + i) * 0.16;
            if (m.flash) m.flash.visible = Math.sin(this.time * 55 + i * 2) > 0.1;
            if (this.puffCooldown <= 0 && m.flash) {
              this.puffCooldown = 0.085;
              const pf = this.puffs[this.puffCursor++ % this.puffs.length];
              m.flash.getWorldPosition(pf.mesh.position);
              pf.vel.set((Math.random() - 0.5) * 0.6, 0.45 + Math.random() * 0.45, (Math.random() - 0.5) * 0.6);
              pf.life = pf.maxLife;
              pf.mesh.visible = true;
            }
          } else {
            m.arm.rotation.z = 0.12;
            if (m.flash) m.flash.visible = false;
          }
        } else if (m.role === "carrier") {
          if (reach > 0.05) {
            // Lean forward into the wheel hub while swapping tyres
            m.group.rotation.x += reach * 0.28;
            m.group.position.y -= reach * 0.14;
          }
          if (m.tyre) {
            // carried at chest height; lowers toward the hub while stepping in
            m.tyre.position.set(0.34 + reach * 0.35, 1.0 - reach * 0.55, 0);
            m.tyre.rotation.z = this.time * (moving ? 6 : 0) + reach * 2;
          }
          m.arm.rotation.z = 1.0 + (moving ? Math.sin(this.time * 11 + i) * 0.15 : 0);
          if (m.tyreRingMat) {
            const newC = sess ? sess.plan.compound : active?.nextTireCompound;
            const color =
              active && servicing && wOp && wOp.stage !== "removing" && wOp.stage !== "mounted_old"
                ? TIRE_SPECS[active.tireCompound].colorHex
                : newC
                  ? TIRE_SPECS[newC].colorHex
                  : 0xcbd5e1;
            m.tyreRingMat.color.setHex(color);
          }
        } else if (m.role === "jack") {
          const crouch = jackLift;
          m.group.scale.y = 1 - crouch * 0.18;
          m.arm.rotation.z = 0.12 + crouch * 0.8 + (crouch > 0.5 ? Math.sin(this.time * 6) * 0.08 : 0);
        } else if (m.role === "stabiliser") {
          m.arm.rotation.z = servicing ? 1.15 : 0.14;
          if (servicing) m.group.position.y -= 0.12;
        } else if (m.role === "wing") {
          const wingWorking = !!sess && sess.ops.frontWing.status === "working";
          if (wingWorking) {
            m.group.position.x -= 0.65;
            m.group.position.y -= 0.18;
            m.arm.rotation.z = 1.1 + Math.sin(this.time * 16 + i) * 0.22;
          } else {
            m.arm.rotation.z = 0.15;
          }
        } else if (m.role === "lollipop") {
          // raise the board at the stop, drop it as the car is released
          m.arm.rotation.z = 0.12 + (servicing && !releasing ? 1.2 : 0) + (releasing && active ? 0.4 : 0);
          if (m.signMat) {
            m.signMat.color.setHex(
              servicing && !releasing ? 0xef4444 : active && releasing ? 0x22c55e : 0xf59e0b
            );
          }
        }
      }
    }
  }
}
