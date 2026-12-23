export type AutonomousCategory = "f1" | "gt" | "rally" | "nascar";

/** Bump both numbers together whenever ObservationBuilder's layout changes. */
export const AUTONOMOUS_SCHEMA_VERSION = 3;
export const AUTONOMOUS_OBS_DIM = 58;
/** steer, throttle, brake + 3 fuel-mode logits + 3 boost-mode logits */
export const AUTONOMOUS_ACTION_DIM = 9;
/** The policy picks new controls this often (3 frames); the game holds them in between. */
export const AUTONOMOUS_DECISION_SECS = 0.05;

export interface AutonomousLayerLinear {
  type: "linear";
  weight: ArrayLike<number>[];
  bias: ArrayLike<number>;
}

export interface AutonomousLayerTanh {
  type: "tanh";
}

/** tanh on the first `n` outputs; the rest (mode logits) pass through. */
export interface AutonomousLayerTanhHead {
  type: "tanh_head";
  n: number;
}

export type AutonomousLayer = AutonomousLayerLinear | AutonomousLayerTanh | AutonomousLayerTanhHead;

export interface AutonomousPolicyWeights {
  schemaVersion: number;
  category: AutonomousCategory;
  version: string;
  obsDim: number;
  actionDim: number;
  layers: AutonomousLayer[];
  /** Tracks where headless evaluation beat the built-in AI with < 5% DNF. */
  approvedTracks?: string[];
}
