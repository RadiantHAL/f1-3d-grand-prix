import type { Group } from "three";
import type {
  DamageComponent,
  TireCompound,
  VehicleLODLevel,
  VehicleMetadata,
} from "./VehicleConfig";
import { VehicleDamage } from "./VehicleDamage";
import { VehicleLighting } from "./VehicleLighting";
import { VehicleLOD } from "./VehicleLOD";
import { loadVehicleAssets, type LoadedVehicleAssets } from "./VehicleLoader";
import { VehicleMaterials } from "./VehicleMaterials";
import { resolveVehicleRig, type ResolvedVehicleRig } from "./VehicleRig";
import { VehicleSuspension } from "./VehicleSuspension";
import { VehicleWheels } from "./VehicleWheels";

/**
 * Unified Three.js runtime facade for a single 1:1 motorsport vehicle.
 * Drives wheels, steering, suspension, DRS flap, lighting, tyre compounds,
 * brake glow, rain wetness, damage states, and LOD switching across all LODs.
 */
export class VehicleManager {
  public readonly id: string;
  public readonly meta: VehicleMetadata;
  public readonly root: Group;

  private readonly rigs: ResolvedVehicleRig[];
  private readonly wheels: VehicleWheels;
  private readonly suspension: VehicleSuspension;
  private readonly lighting: VehicleLighting;
  private readonly materials: VehicleMaterials;
  private readonly damage: VehicleDamage;
  private readonly lod: VehicleLOD;
  private drsOpen = false;

  constructor(assets: LoadedVehicleAssets) {
    this.id = assets.id;
    this.meta = assets.meta;
    this.root = assets.root;

    const lodRoots: Group[] = [assets.lod0];
    if (assets.lod1) lodRoots.push(assets.lod1);
    if (assets.lod2) lodRoots.push(assets.lod2);

    this.rigs = lodRoots.map((g) => resolveVehicleRig(g));

    this.wheels = new VehicleWheels(this.rigs);
    this.suspension = new VehicleSuspension(this.rigs);
    this.lighting = new VehicleLighting({
      brakeLights: this.rigs.map((r) => r.brakeLights).filter((o): o is NonNullable<typeof o> => Boolean(o)),
      rainLights: this.rigs.map((r) => r.rainLight).filter((o): o is NonNullable<typeof o> => Boolean(o)),
      headlights: this.rigs.map((r) => r.headlights).filter((o): o is NonNullable<typeof o> => Boolean(o)),
    });
    this.materials = new VehicleMaterials(lodRoots);
    this.damage = new VehicleDamage(this.rigs);
    this.lod = new VehicleLOD(assets.lod0, assets.lod1, assets.lod2);

    // Enable crisp shadows on visible meshes
    for (const r of lodRoots) {
      r.traverse((obj) => {
        if ("isMesh" in obj && obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
    }
  }

  public static async loadById(
    vehicleId: string,
    category = "f1",
    options?: { dracoPath?: string; loadCollision?: boolean; loadLods?: boolean }
  ): Promise<VehicleManager> {
    const assets = await loadVehicleAssets(
      `/models/vehicles/${category}/${vehicleId}_meta.json`,
      options
    );
    return new VehicleManager(assets);
  }

  public setSteering(angle: number): void {
    this.wheels.setSteering(angle);
  }

  public setWheelRotation(fl: number, fr: number, rl: number, rr: number): void {
    this.wheels.setWheelRotation(fl, fr, rl, rr);
  }

  public setSuspension(fl: number, fr: number, rl: number, rr: number): void {
    this.suspension.setSuspension(fl, fr, rl, rr);
  }

  /**
   * Hinge DRS upper rear wing flap around its rear-hinge Z axis.
   * Positive Z rotation lifts the leading edge upward to open the slot gap.
   */
  public setDRS(open: boolean): void {
    this.drsOpen = open;
    const targetRad = open ? 0.42 : 0.0;
    for (const rig of this.rigs) {
      if (rig.drsFlap) rig.drsFlap.rotation.z = targetRad;
    }
  }

  public isDRSOpen(): boolean {
    return this.drsOpen;
  }

  public setBrakeLights(active: boolean): void {
    this.lighting.setBrakeLights(active);
  }

  public setHeadlights(active: boolean): void {
    this.lighting.setHeadlights(active);
  }

  public setRainLight(active: boolean): void {
    this.lighting.setRainLight(active);
  }

  public setLOD(level: VehicleLODLevel): void {
    this.lod.setLOD(level);
  }

  public updateLODFromDistance(distanceM: number): VehicleLODLevel {
    return this.lod.updateFromDistance(distanceM);
  }

  public setDamage(component: DamageComponent, amount: number): void {
    this.damage.setDamage(component, amount);
  }

  public setTireCompound(compound: TireCompound): void {
    this.materials.setTireCompound(compound);
  }

  public setBrakeHeat(heatNorm: number): void {
    this.materials.setBrakeHeat(heatNorm);
  }

  public setWetness(wetness: number): void {
    this.materials.setWetness(wetness);
  }

  public getExhaustAnchor() {
    return this.rigs[this.lod.getLOD()]?.exhaustAnchor ?? this.rigs[0]?.exhaustAnchor ?? null;
  }
}
