import type { Object3D } from "three";

export interface ResolvedVehicleRig {
  chassisRoot: Object3D | null;
  bodyShell: Object3D | null;
  aeroFrontWing: Object3D | null;
  aeroRearWing: Object3D | null;
  aeroDiffuser: Object3D | null;
  cockpitInterior: Object3D | null;
  glassCanopy: Object3D | null;
  drsFlap: Object3D | null;
  steeringWheel: Object3D | null;
  brakeLights: Object3D | null;
  headlights: Object3D | null;
  rainLight: Object3D | null;
  exhaustAnchor: Object3D | null;
  suspFL: Object3D | null;
  suspFR: Object3D | null;
  suspRL: Object3D | null;
  suspRR: Object3D | null;
  steerFL: Object3D | null;
  steerFR: Object3D | null;
  wheelFL: Object3D | null;
  wheelFR: Object3D | null;
  wheelRL: Object3D | null;
  wheelRR: Object3D | null;
  brakeCaliperFL: Object3D | null;
  brakeCaliperFR: Object3D | null;
  brakeCaliperRL: Object3D | null;
  brakeCaliperRR: Object3D | null;
}

/**
 * Resolves all canonical Blender rig nodes on a loaded GLTF scene root.
 */
export function resolveVehicleRig(root: Object3D): ResolvedVehicleRig {
  const byName = new Map<string, Object3D>();
  root.traverse((obj) => {
    if (obj.name && !byName.has(obj.name)) {
      byName.set(obj.name, obj);
    }
  });
  const get = (name: string): Object3D | null => byName.get(name) ?? null;

  return {
    chassisRoot: get("Chassis_Root"),
    bodyShell: get("Body_Shell"),
    aeroFrontWing: get("Aero_FrontWing"),
    aeroRearWing: get("Aero_RearWing"),
    aeroDiffuser: get("Aero_Diffuser"),
    cockpitInterior: get("Cockpit_Interior"),
    glassCanopy: get("Glass_Canopy"),
    drsFlap: get("DRS_Flap"),
    steeringWheel: get("Steering_Wheel"),
    brakeLights: get("Brake_Lights"),
    headlights: get("Headlights"),
    rainLight: get("Rain_Light"),
    exhaustAnchor: get("Exhaust_Anchor"),
    suspFL: get("Susp_FL"),
    suspFR: get("Susp_FR"),
    suspRL: get("Susp_RL"),
    suspRR: get("Susp_RR"),
    steerFL: get("Steer_FL"),
    steerFR: get("Steer_FR"),
    wheelFL: get("Wheel_FL"),
    wheelFR: get("Wheel_FR"),
    wheelRL: get("Wheel_RL"),
    wheelRR: get("Wheel_RR"),
    brakeCaliperFL: get("Brake_Caliper_FL"),
    brakeCaliperFR: get("Brake_Caliper_FR"),
    brakeCaliperRL: get("Brake_Caliper_RL"),
    brakeCaliperRR: get("Brake_Caliper_RR"),
  };
}
