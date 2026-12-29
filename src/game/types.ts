export type VehicleId = 'vaz2107' | 'neon_gt' | 'titan_4x4' | 'flux_police';

export type CameraMode = 'chase' | 'hood' | 'orbit' | 'cinema';

export type EngineState = 'normal' | 'warm' | 'overheat' | 'fire' | 'exploded';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  shortName: string;
  category: string;
  description: string;
  plate: string;
  price: number;
  bodyColor: number;
  accentColor: number;
  underglowColor: number;
  length: number;
  width: number;
  bodyHeight: number;
  cabinHeight: number;
  cabinOffsetZ: number;
  cabinLength: number;
  wheelRadius: number;
  wheelWidth: number;
  wheelBase: number;
  trackWidth: number;
  rideHeight: number;
  maxSpeed: number;        // m/s
  accel: number;           // m/s^2
  brakeForce: number;      // m/s^2
  nitroPower: number;      // m/s^2 boost
  nitroMaxSpeedMult: number;
  turnSpeed: number;       // rad/s
  mass: number;
  strength: number;        // higher = resists damage/deformation more
  deformability: number;   // higher = crumples like accordion
  heatRate: number;        // heat buildup multiplier
  hasSiren: boolean;
  hasSpoiler: boolean;
  hasBullbar: boolean;
  hasRollCage: boolean;
  // UI 0-100 ratings for garage
  uiSpeed: number;
  uiArmor: number;
  uiDeform: number;
  uiNitro: number;
}

export interface CrashToast {
  id: number;
  label: string;
  amount: number;
  combo: number;
}

export interface HudSnapshot {
  speedKmh: number;
  rpmNorm: number;         // 0-1
  gear: string;            // 'R', '1'..'6'
  engineTemp: number;
  engineState: EngineState;
  integrity: number;       // 0-100
  nitro: number;           // 0-100
  cash: number;
  sessionDamage: number;
  combo: number;
  comboProgress: number;   // 0-1 remaining timer
  cameraMode: CameraMode;
  slowMo: boolean;
  muted: boolean;
  sirenOn: boolean;
  inAbyss: boolean;
  flipped: boolean;
  isNitroActive: boolean;
  impactFlash: number;     // 0-1
  activeVehicleId: VehicleId;
  unlockedVehicles: VehicleId[];
  detachedCount: number;
  lastToast: CrashToast | null;
}

export interface SavedProgress {
  cash: number;
  unlockedVehicles: VehicleId[];
  activeVehicleId: VehicleId;
}
