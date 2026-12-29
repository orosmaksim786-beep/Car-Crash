import * as THREE from 'three';
import { VehicleSpec } from './types';
import { ProceduralTextures } from './textures';

export type DetachZone = 'front' | 'rear' | 'left' | 'right' | 'top' | 'wheel';

export interface DetachablePart {
  id: string;
  label: string;
  mesh: THREE.Object3D;
  zone: DetachZone;
  detached: boolean;
  hp: number;
  maxHp: number;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  parent: THREE.Object3D;
  isWheel?: boolean;
  wheelIndex?: number;
}

export interface DeformableMesh {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  positions: Float32Array;
}

export interface BuiltCar {
  spec: VehicleSpec;
  root: THREE.Group;
  chassisGroup: THREE.Group;
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  accentMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  brakeDiscMat: THREE.MeshStandardMaterial;
  deformables: DeformableMesh[];
  detachables: DetachablePart[];
  wheelPivots: THREE.Group[];
  wheelMeshes: THREE.Object3D[];
  nitroFlames: THREE.Mesh[];
  headlightBeams: THREE.Mesh[];
  policeLights: {
    redMat: THREE.MeshStandardMaterial;
    blueMat: THREE.MeshStandardMaterial;
    leftLight: THREE.PointLight;
    rightLight: THREE.PointLight;
  } | null;
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  contactShadow: THREE.Mesh;
  underglowMesh: THREE.Mesh;
  hoodPivot: THREE.Object3D;
  originalBodyColor: THREE.Color;
  originalRoughness: number;
  windowsBroken: boolean;
  headlightsBroken: boolean;
  charLevel: number;
  totalDeformAmount: number;
  deform: (localPoint: THREE.Vector3, localDir: THREE.Vector3, strength: number, radius?: number) => number;
  breakWindows: () => boolean;
  breakHeadlights: () => boolean;
  applyChar: (amount: number) => void;
  setBrakeGlow: (amount: number) => void;
  setHoodDamageAngle: (angleRad: number) => void;
  resetVisuals: () => void;
  dispose: () => void;
}

const _v = new THREE.Vector3();

function createPlateTexture(text: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0c1220';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Exo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function sculptBodyGeometry(geo: THREE.BoxGeometry, spec: VehicleSpec): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hw = spec.width / 2;
  const hl = spec.length / 2;
  const hh = spec.bodyHeight / 2;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const zNorm = z / hl;
    const yNorm = y / hh;

    if (spec.id === 'neon_gt') {
      if (zNorm < -0.22 && yNorm > 0) {
        const t = (-zNorm - 0.22) / 0.78;
        y -= t * spec.bodyHeight * 0.4;
      }
      if (Math.abs(zNorm) > 0.76) x *= 0.91;
      if (zNorm > 0.15 && zNorm < 0.75 && Math.abs(x) > hw * 0.5) x *= 1.05;
    } else if (spec.id === 'vaz2107') {
      if (zNorm < -0.7 && yNorm > 0) y -= 0.04;
      if (zNorm > 0.75 && yNorm > 0) y -= 0.03;
    } else if (spec.id === 'titan_4x4') {
      if (yNorm > 0.5 && Math.abs(x) > hw * 0.7) x *= 0.95;
    } else if (spec.id === 'flux_police') {
      if (zNorm < -0.28 && yNorm > 0) {
        const t = (-zNorm - 0.28) / 0.72;
        y -= t * spec.bodyHeight * 0.22;
      }
      if (Math.abs(zNorm) > 0.84) x *= 0.93;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

function sculptCabinGeometry(geo: THREE.BoxGeometry, spec: VehicleSpec): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hl = spec.cabinLength / 2;
  const hh = spec.cabinHeight / 2;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const yNorm = (y + hh) / (hh * 2);
    if (yNorm > 0.05) {
      x *= 1 - yNorm * (spec.id === 'titan_4x4' ? 0.08 : 0.17);
      const frontSlope = spec.id === 'neon_gt' ? 0.5 : spec.id === 'titan_4x4' ? 0.22 : 0.34;
      const rearSlope = spec.id === 'neon_gt' ? 0.54 : spec.id === 'titan_4x4' ? 0.12 : 0.28;
      if (z < 0) z += yNorm * hl * frontSlope;
      else z -= yNorm * hl * rearSlope;
      if (spec.id === 'neon_gt' && yNorm > 0.8) y -= Math.abs(z / hl) * 0.05;
    }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

export function buildCar(spec: VehicleSpec, textures: ProceduralTextures): BuiltCar {
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  chassisGroup.position.y = spec.rideHeight;
  root.add(chassisGroup);

  const originalBodyColor = new THREE.Color(spec.bodyColor);
  const originalRoughness = spec.id === 'titan_4x4' ? 0.48 : spec.id === 'vaz2107' ? 0.34 : 0.18;
  const accentHex = `#${spec.accentColor.toString(16).padStart(6, '0')}`;

  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    color: originalBodyColor.clone(),
    metalness: spec.id === 'titan_4x4' ? 0.7 : spec.id === 'vaz2107' ? 0.42 : 0.82,
    roughness: originalRoughness,
    clearcoat: spec.id === 'titan_4x4' ? 0.25 : 1.0,
    clearcoatRoughness: 0.09,
    envMapIntensity: 1.35,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x141923,
    metalness: 0.6,
    roughness: 0.48,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x7c8aa0,
    metalness: 0.94,
    roughness: 0.22,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    emissive: spec.accentColor,
    emissiveIntensity: 2.4,
    metalness: 0.35,
    roughness: 0.2,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1a2d,
    metalness: 0.15,
    roughness: 0.06,
    transparent: true,
    opacity: 0.62,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xe8fbff,
    emissive: 0xbff4ff,
    emissiveIntensity: 3.4,
    roughness: 0.1,
    metalness: 0.1,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2244,
    emissive: 0xff1138,
    emissiveIntensity: 2.4,
    roughness: 0.18,
    metalness: 0.1,
  });

  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0xff4500,
    emissiveIntensity: 0.0,
    metalness: 0.9,
    roughness: 0.3,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    map: textures.tireTreadMap,
    color: 0x191d24,
    roughness: 0.86,
    metalness: 0.06,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: spec.id === 'titan_4x4' ? 0x475569 : 0xe2e8f0,
    metalness: 0.95,
    roughness: 0.16,
  });

  const plateTex = createPlateTexture(spec.plate, accentHex);
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });

  const deformables: DeformableMesh[] = [];
  const detachables: DetachablePart[] = [];

  const registerDeformable = (mesh: THREE.Mesh) => {
    const attr = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    deformables.push({
      mesh,
      basePositions: new Float32Array(arr),
      positions: arr,
    });
  };

  // --- 1. Main Lower Chassis Body (Higher subdivision for crisp crumples!) ---
  const bodyGeo = new THREE.BoxGeometry(spec.width, spec.bodyHeight, spec.length, 10, 4, 16);
  sculptBodyGeometry(bodyGeo, spec);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyPaintMat);
  bodyMesh.position.y = spec.bodyHeight / 2;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  chassisGroup.add(bodyMesh);
  registerDeformable(bodyMesh);

  // Dark aero splitter / undercarriage skirt
  const skirtMesh = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.98, 0.12, spec.length * 0.96),
    trimMat,
  );
  skirtMesh.position.y = 0.03;
  chassisGroup.add(skirtMesh);

  if (spec.id === 'neon_gt' || spec.id === 'flux_police') {
    const splitter = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 1.04, 0.06, 0.36),
      trimMat,
    );
    splitter.position.set(0, 0.02, -spec.length / 2 - 0.12);
    chassisGroup.add(splitter);
  }

  // Side glowing neon sill strips
  const sideStripGeo = new THREE.BoxGeometry(0.055, 0.06, spec.wheelBase * 1.02);
  const stripL = new THREE.Mesh(sideStripGeo, accentMat);
  stripL.position.set(-spec.width / 2 - 0.015, 0.13, 0);
  const stripR = new THREE.Mesh(sideStripGeo, accentMat);
  stripR.position.set(spec.width / 2 + 0.015, 0.13, 0);
  chassisGroup.add(stripL, stripR);

  // --- 2. Revealed Engine Bay Detail (under hood!) ---
  const hoodLength = spec.length * 0.3;
  const hoodZ = -spec.length / 2 + hoodLength * 0.52;
  const engineBay = new THREE.Group();
  engineBay.position.set(0, spec.bodyHeight * 0.72, hoodZ);
  const engBlock = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.44, 0.24, hoodLength * 0.62), metalMat);
  const valveCoverL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, hoodLength * 0.52), accentMat);
  valveCoverL.position.set(-0.18, 0.14, 0);
  const valveCoverR = valveCoverL.clone();
  valveCoverR.position.x = 0.18;
  const radiator = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.62, 0.22, 0.08), trimMat);
  radiator.position.set(0, 0.02, -hoodLength * 0.4);
  engineBay.add(engBlock, valveCoverL, valveCoverR, radiator);
  chassisGroup.add(engineBay);

  // --- 3. Cabin / Greenhouse (Deformable) ---
  const cabinW = spec.width * (spec.id === 'titan_4x4' ? 0.9 : 0.84);
  const cabinGeo = new THREE.BoxGeometry(cabinW, spec.cabinHeight, spec.cabinLength, 6, 4, 8);
  sculptCabinGeometry(cabinGeo, spec);
  const cabinMesh = new THREE.Mesh(cabinGeo, bodyPaintMat);
  cabinMesh.position.set(0, spec.bodyHeight + spec.cabinHeight / 2 - 0.04, spec.cabinOffsetZ);
  cabinMesh.castShadow = true;
  cabinMesh.receiveShadow = true;
  chassisGroup.add(cabinMesh);
  registerDeformable(cabinMesh);

  // Interior racing cabin glow & roll cage
  const dashGlow = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 0.68, 0.06, 0.08),
    new THREE.MeshBasicMaterial({ color: spec.accentColor }),
  );
  dashGlow.position.set(0, spec.bodyHeight + 0.18, spec.cabinOffsetZ - spec.cabinLength * 0.34);
  chassisGroup.add(dashGlow);

  if (spec.hasRollCage) {
    const cageMat = new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      emissive: spec.accentColor,
      emissiveIntensity: 0.9,
      metalness: 0.8,
      roughness: 0.25,
    });
    const barGeo = new THREE.CylinderGeometry(0.032, 0.032, spec.cabinHeight * 0.92, 8);
    const barL = new THREE.Mesh(barGeo, cageMat);
    barL.position.set(-cabinW * 0.36, spec.bodyHeight + spec.cabinHeight * 0.46, spec.cabinOffsetZ + 0.25);
    const barR = barL.clone();
    barR.position.x = cabinW * 0.36;
    chassisGroup.add(barL, barR);
  }

  // Glossy Windows
  const frontGlass = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 0.84, spec.cabinHeight * 0.72, 0.08),
    glassMat,
  );
  frontGlass.position.set(0, spec.bodyHeight + spec.cabinHeight * 0.45, spec.cabinOffsetZ - spec.cabinLength * 0.41);
  frontGlass.rotation.x = spec.id === 'neon_gt' ? -0.68 : spec.id === 'titan_4x4' ? -0.26 : -0.45;
  chassisGroup.add(frontGlass);

  const rearGlass = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 0.82, spec.cabinHeight * 0.68, 0.08),
    glassMat,
  );
  rearGlass.position.set(0, spec.bodyHeight + spec.cabinHeight * 0.45, spec.cabinOffsetZ + spec.cabinLength * 0.41);
  rearGlass.rotation.x = spec.id === 'neon_gt' ? 0.72 : spec.id === 'titan_4x4' ? 0.14 : 0.36;
  chassisGroup.add(rearGlass);

  const sideGlass = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW * 0.96, spec.cabinHeight * 0.56, spec.cabinLength * 0.62),
    glassMat,
  );
  sideGlass.position.set(0, spec.bodyHeight + spec.cabinHeight * 0.5, spec.cabinOffsetZ);
  chassisGroup.add(sideGlass);

  // --- 4. Detachable Hood (Капот) ---
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, spec.bodyHeight + 0.025, hoodZ + hoodLength / 2);
  chassisGroup.add(hoodPivot);

  const hoodMesh = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.88, 0.06, hoodLength),
    bodyPaintMat,
  );
  hoodMesh.position.set(0, 0, -hoodLength / 2);
  hoodMesh.castShadow = true;
  if (spec.id === 'neon_gt') {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.38, 0.045, hoodLength * 0.45), trimMat);
    vent.position.set(0, 0.04, -hoodLength * 0.42);
    const ventGlow = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.28, 0.015, 0.06), accentMat);
    ventGlow.position.set(0, 0.065, -hoodLength * 0.55);
    hoodMesh.add(vent, ventGlow);
  }
  if (spec.id === 'flux_police') {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.2, 0.018, hoodLength * 0.94), accentMat);
    stripe.position.set(0, 0.036, -hoodLength / 2);
    hoodMesh.add(stripe);
  }
  hoodPivot.add(hoodMesh);

  detachables.push({
    id: 'hood',
    label: 'Капот',
    mesh: hoodPivot,
    zone: 'front',
    detached: false,
    hp: 36 * spec.strength,
    maxHp: 36 * spec.strength,
    basePos: hoodPivot.position.clone(),
    baseRot: hoodPivot.rotation.clone(),
    parent: chassisGroup,
  });

  // --- 5. Detachable Doors ---
  const doorLength = spec.wheelBase * 0.54;
  const doorH = spec.bodyHeight * 0.82;
  const doorMat =
    spec.id === 'flux_police'
      ? new THREE.MeshPhysicalMaterial({
          map: textures.policeDoorMap,
          metalness: 0.45,
          roughness: 0.22,
          clearcoat: 0.9,
        })
      : bodyPaintMat;

  ([-1, 1] as const).forEach((side) => {
    const doorGroup = new THREE.Group();
    doorGroup.position.set(side * (spec.width / 2 + 0.025), spec.bodyHeight * 0.52, spec.cabinOffsetZ - 0.08);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, doorLength), doorMat);
    doorPanel.castShadow = true;
    doorGroup.add(doorPanel);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.18), metalMat);
    handle.position.set(side * 0.03, doorH * 0.22, doorLength * 0.25);
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), trimMat);
    mirrorArm.position.set(side * 0.09, doorH * 0.54, -doorLength * 0.36);
    const mirrorHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.12), bodyPaintMat);
    mirrorHead.position.set(side * 0.16, doorH * 0.55, -doorLength * 0.36);
    doorGroup.add(handle, mirrorArm, mirrorHead);

    chassisGroup.add(doorGroup);
    detachables.push({
      id: side < 0 ? 'leftDoor' : 'rightDoor',
      label: side < 0 ? 'Левая дверь' : 'Правая дверь',
      mesh: doorGroup,
      zone: side < 0 ? 'left' : 'right',
      detached: false,
      hp: 40 * spec.strength,
      maxHp: 40 * spec.strength,
      basePos: doorGroup.position.clone(),
      baseRot: doorGroup.rotation.clone(),
      parent: chassisGroup,
    });
  });

  // --- 6. Front & Rear Bumpers + License Plates ---
  const frontBumper = new THREE.Group();
  frontBumper.position.set(0, 0.18, -spec.length / 2 - 0.09);
  const fBumpBar = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 1.03, spec.id === 'titan_4x4' ? 0.34 : 0.22, 0.25),
    spec.id === 'vaz2107' ? metalMat : trimMat,
  );
  fBumpBar.castShadow = true;
  frontBumper.add(fBumpBar);

  if (spec.hasBullbar) {
    const bullColor = spec.id === 'titan_4x4' ? metalMat : trimMat;
    const bullW = spec.width * 0.88;
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(bullW, 0.11, 0.11), bullColor);
    barTop.position.set(0, 0.36, -0.15);
    const barMid = new THREE.Mesh(new THREE.BoxGeometry(bullW * 0.94, 0.1, 0.1), accentMat);
    barMid.position.set(0, 0.15, -0.17);
    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.15), bullColor);
    strutL.position.set(-bullW * 0.35, 0.18, -0.14);
    const strutR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.15), bullColor);
    strutR.position.set(bullW * 0.35, 0.18, -0.14);
    frontBumper.add(barTop, barMid, strutL, strutR);
  }
  chassisGroup.add(frontBumper);
  detachables.push({
    id: 'frontBumper',
    label: 'Передний бампер',
    mesh: frontBumper,
    zone: 'front',
    detached: false,
    hp: 26 * spec.strength,
    maxHp: 26 * spec.strength,
    basePos: frontBumper.position.clone(),
    baseRot: frontBumper.rotation.clone(),
    parent: chassisGroup,
  });

  const rearBumper = new THREE.Group();
  rearBumper.position.set(0, 0.2, spec.length / 2 + 0.09);
  const rBumpBar = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 1.02, 0.22, 0.24),
    spec.id === 'vaz2107' ? metalMat : trimMat,
  );
  rBumpBar.castShadow = true;
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.68, 0.08, 0.09), accentMat);
  diffuser.position.set(0, -0.07, 0.12);
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), plateMat);
  rearPlate.position.set(0, 0.02, 0.13);
  rearBumper.add(rBumpBar, diffuser, rearPlate);
  chassisGroup.add(rearBumper);
  detachables.push({
    id: 'rearBumper',
    label: 'Задний бампер',
    mesh: rearBumper,
    zone: 'rear',
    detached: false,
    hp: 28 * spec.strength,
    maxHp: 28 * spec.strength,
    basePos: rearBumper.position.clone(),
    baseRot: rearBumper.rotation.clone(),
    parent: chassisGroup,
  });

  // --- 7. Spoiler ---
  if (spec.hasSpoiler) {
    const spoiler = new THREE.Group();
    spoiler.position.set(0, spec.bodyHeight + 0.28, spec.length / 2 - 0.28);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.98, 0.06, 0.36), trimMat);
    wing.castShadow = true;
    const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 1.0, 0.035, 0.07), accentMat);
    wingEdge.position.set(0, 0.03, 0.16);
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.22), trimMat);
    postL.position.set(-spec.width * 0.32, -0.15, 0);
    const postR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.22), trimMat);
    postR.position.set(spec.width * 0.32, -0.15, 0);
    spoiler.add(wing, wingEdge, postL, postR);
    chassisGroup.add(spoiler);
    detachables.push({
      id: 'spoiler',
      label: 'Спойлер',
      mesh: spoiler,
      zone: 'rear',
      detached: false,
      hp: 24 * spec.strength,
      maxHp: 24 * spec.strength,
      basePos: spoiler.position.clone(),
      baseRot: spoiler.rotation.clone(),
      parent: chassisGroup,
    });
  }

  // --- 8. Police Lightbar ---
  let policeLights: BuiltCar['policeLights'] = null;
  if (spec.hasSiren) {
    const barGroup = new THREE.Group();
    barGroup.position.set(0, spec.bodyHeight + spec.cabinHeight + 0.04, spec.cabinOffsetZ - 0.05);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.07, 0.26), trimMat);
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xff1133,
      emissive: 0xff0033,
      emissiveIntensity: 4.5,
      roughness: 0.12,
    });
    const blueMat = new THREE.MeshStandardMaterial({
      color: 0x0088ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 4.5,
      roughness: 0.12,
    });
    const leftPod = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.13, 0.23), redMat);
    leftPod.position.set(-0.34, 0.06, 0);
    const rightPod = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.13, 0.23), blueMat);
    rightPod.position.set(0.34, 0.06, 0);

    const leftLight = new THREE.PointLight(0xff1133, 0, 20, 1.8);
    leftLight.position.set(-0.7, 0.5, 0);
    const rightLight = new THREE.PointLight(0x00f0ff, 0, 20, 1.8);
    rightLight.position.set(0.7, 0.5, 0);

    barGroup.add(base, leftPod, rightPod, leftLight, rightLight);
    chassisGroup.add(barGroup);
    policeLights = { redMat, blueMat, leftLight, rightLight };

    detachables.push({
      id: 'lightbar',
      label: 'Балка мигалок',
      mesh: barGroup,
      zone: 'top',
      detached: false,
      hp: 30 * spec.strength,
      maxHp: 30 * spec.strength,
      basePos: barGroup.position.clone(),
      baseRot: barGroup.rotation.clone(),
      parent: chassisGroup,
    });
  }

  // --- 9. Headlights, Volumetric Beams & Taillights ---
  const hlW = spec.id === 'vaz2107' ? 0.36 : 0.44;
  const hlH = spec.id === 'neon_gt' ? 0.1 : 0.16;
  const hlGeo = new THREE.BoxGeometry(hlW, hlH, 0.08);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-spec.width * 0.33, spec.bodyHeight * 0.56, -spec.length / 2 - 0.01);
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(spec.width * 0.33, spec.bodyHeight * 0.56, -spec.length / 2 - 0.01);
  chassisGroup.add(hlL, hlR);

  // Subtle translucent headlight cones for atmospheric night feel!
  const beamGeo = new THREE.ConeGeometry(1.45, 7.2, 16, 1, true);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, -3.6);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xbff4ff,
    transparent: true,
    opacity: 0.055,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamL = new THREE.Mesh(beamGeo, beamMat);
  beamL.position.set(-spec.width * 0.33, spec.bodyHeight * 0.52, -spec.length / 2 - 0.05);
  beamL.rotation.x = 0.05;
  const beamR = beamL.clone();
  beamR.position.x = spec.width * 0.33;
  chassisGroup.add(beamL, beamR);
  const headlightBeams = [beamL, beamR];

  // Grille
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.42, spec.bodyHeight * 0.36, 0.07),
    trimMat,
  );
  grille.position.set(0, spec.bodyHeight * 0.46, -spec.length / 2 - 0.01);
  chassisGroup.add(grille);

  // Taillights
  if (spec.id === 'neon_gt') {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.86, 0.14, 0.08), taillightMat);
    tl.position.set(0, spec.bodyHeight * 0.62, spec.length / 2 + 0.01);
    chassisGroup.add(tl);
  } else {
    const tlGeo = new THREE.BoxGeometry(0.46, 0.15, 0.08);
    const tlL = new THREE.Mesh(tlGeo, taillightMat);
    tlL.position.set(-spec.width * 0.33, spec.bodyHeight * 0.58, spec.length / 2 + 0.01);
    const tlR = new THREE.Mesh(tlGeo, taillightMat);
    tlR.position.set(spec.width * 0.33, spec.bodyHeight * 0.58, spec.length / 2 + 0.01);
    chassisGroup.add(tlL, tlR);
  }

  const headlightLeft = new THREE.SpotLight(0xd8f6ff, 58, 56, Math.PI / 5.2, 0.6, 1.4);
  headlightLeft.position.set(-spec.width * 0.32, spec.bodyHeight * 0.5, -spec.length / 2 - 0.1);
  headlightLeft.target.position.set(-spec.width * 0.32, 0.1, -spec.length / 2 - 22);
  chassisGroup.add(headlightLeft, headlightLeft.target);

  const headlightRight = new THREE.SpotLight(0xd8f6ff, 58, 56, Math.PI / 5.2, 0.6, 1.4);
  headlightRight.position.set(spec.width * 0.32, spec.bodyHeight * 0.5, -spec.length / 2 - 0.1);
  headlightRight.target.position.set(spec.width * 0.32, 0.1, -spec.length / 2 - 22);
  chassisGroup.add(headlightRight, headlightRight.target);

  // --- 10. Twin Nitro Exhausts & Multi-Layer Flame Cones ---
  const nitroFlames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.16, 1.65, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.8);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  ([-0.44, 0.44] as const).forEach((offsetX) => {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.085, 0.28, 12),
      metalMat,
    );
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(offsetX, 0.14, spec.length / 2 + 0.1);
    chassisGroup.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(offsetX, 0.14, spec.length / 2 + 0.16);
    flame.visible = false;
    chassisGroup.add(flame);
    nitroFlames.push(flame);
  });

  // --- 11. Detailed Wheels with Glowing Brake Discs ---
  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Object3D[] = [];
  const halfTrack = spec.trackWidth / 2;
  const halfBase = spec.wheelBase / 2;
  const wheelCoords: Array<[string, string, number, number]> = [
    ['wheelFL', 'Переднее левое колесо', -halfTrack, -halfBase],
    ['wheelFR', 'Переднее правое колесо', halfTrack, -halfBase],
    ['wheelRL', 'Заднее левое колесо', -halfTrack, halfBase],
    ['wheelRR', 'Заднее правое колесо', halfTrack, halfBase],
  ];

  const tireGeo = new THREE.CylinderGeometry(spec.wheelRadius, spec.wheelRadius, spec.wheelWidth, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(spec.wheelRadius * 0.64, spec.wheelRadius * 0.64, spec.wheelWidth + 0.02, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(spec.wheelRadius * 0.46, spec.wheelRadius * 0.46, spec.wheelWidth * 0.65, 16);
  discGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(spec.wheelWidth + 0.04, spec.wheelRadius * 1.15, spec.wheelRadius * 0.14);
  const hubRingGeo = new THREE.TorusGeometry(spec.wheelRadius * 0.58, 0.02, 6, 18);
  hubRingGeo.rotateY(Math.PI / 2);

  wheelCoords.forEach(([id, label, x, z], idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, spec.wheelRadius, z);

    const wheelSpinner = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    const disc = new THREE.Mesh(discGeo, brakeDiscMat);
    const spoke1 = new THREE.Mesh(spokeGeo, trimMat);
    const spoke2 = new THREE.Mesh(spokeGeo, trimMat);
    spoke2.rotation.x = Math.PI / 2;
    const spoke3 = new THREE.Mesh(spokeGeo, trimMat);
    spoke3.rotation.x = Math.PI / 4;
    const neonRing = new THREE.Mesh(hubRingGeo, accentMat);
    neonRing.position.x = x < 0 ? -spec.wheelWidth * 0.5 : spec.wheelWidth * 0.5;

    wheelSpinner.add(tire, rim, disc, spoke1, spoke2, spoke3, neonRing);
    pivot.add(wheelSpinner);
    root.add(pivot);

    wheelPivots.push(pivot);
    wheelMeshes.push(wheelSpinner);

    detachables.push({
      id,
      label,
      mesh: pivot,
      zone: 'wheel',
      detached: false,
      hp: 62 * spec.strength,
      maxHp: 62 * spec.strength,
      basePos: pivot.position.clone(),
      baseRot: pivot.rotation.clone(),
      parent: root,
      isWheel: true,
      wheelIndex: idx,
    });
  });

  // --- 12. Grounded Contact Shadow & Rich Neon Underglow ---
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width * 1.44, spec.length * 1.32),
    new THREE.MeshBasicMaterial({
      map: textures.shadowBlobMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  const underglowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width * 1.4, spec.length * 1.2),
    new THREE.MeshBasicMaterial({
      map: textures.particleSoftMap,
      color: spec.underglowColor,
      transparent: true,
      opacity: spec.id === 'vaz2107' ? 0.24 : 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.045;
  root.add(underglowMesh);

  let windowsBroken = false;
  let headlightsBroken = false;
  let charLevel = 0;
  let totalDeformAmount = 0;

  const deform = (
    localPoint: THREE.Vector3,
    localDir: THREE.Vector3,
    strength: number,
    radius = 1.75,
  ): number => {
    const pushFactor = strength * spec.deformability * 0.025;
    let movedTotal = 0;

    for (const def of deformables) {
      const meshOffset = def.mesh.position;
      const posAttr = def.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = def.positions;
      const base = def.basePositions;
      let changed = false;

      for (let i = 0; i < posAttr.count; i++) {
        const ix = i * 3;
        const vx = arr[ix];
        const vy = arr[ix + 1];
        const vz = arr[ix + 2];

        _v.set(vx + meshOffset.x, vy + meshOffset.y + chassisGroup.position.y, vz + meshOffset.z);
        const dist = _v.distanceTo(localPoint);
        if (dist < radius) {
          const falloff = Math.pow(1 - dist / radius, 1.4);
          const crinkle = 0.72 + 0.56 * Math.abs(Math.sin(i * 12.9898 + vz * 7.3));
          const mag = pushFactor * falloff * crinkle;

          let nx = vx + localDir.x * mag;
          let ny = vy + localDir.y * mag * 0.72 + (Math.sin(i * 3.7) * mag * 0.24);
          let nz = vz + localDir.z * mag;

          const bx = base[ix];
          const by = base[ix + 1];
          const bz = base[ix + 2];
          const dx = nx - bx;
          const dy = ny - by;
          const dz = nz - bz;
          const maxDisp = def.mesh === bodyMesh ? spec.length * 0.24 : 0.45;
          const dLen = Math.hypot(dx, dy, dz);
          if (dLen > maxDisp) {
            const s = maxDisp / dLen;
            nx = bx + dx * s;
            ny = by + dy * s;
            nz = bz + dz * s;
          }

          arr[ix] = nx;
          arr[ix + 1] = ny;
          arr[ix + 2] = nz;
          movedTotal += mag;
          changed = true;
        }
      }

      if (changed) {
        posAttr.needsUpdate = true;
        def.mesh.geometry.computeVertexNormals();
      }
    }

    totalDeformAmount += movedTotal;
    return movedTotal;
  };

  const breakWindows = (): boolean => {
    if (windowsBroken) return false;
    windowsBroken = true;
    glassMat.opacity = 0.14;
    glassMat.roughness = 0.85;
    glassMat.color.setHex(0x64748b);
    glassMat.needsUpdate = true;
    return true;
  };

  const breakHeadlights = (): boolean => {
    if (headlightsBroken) return false;
    headlightsBroken = true;
    headlightMat.emissiveIntensity = 0.08;
    headlightMat.color.setHex(0x334155);
    headlightLeft.intensity = 0;
    headlightRight.intensity = 0;
    headlightBeams.forEach((b) => { b.visible = false; });
    return true;
  };

  const applyChar = (amount: number): void => {
    charLevel = Math.min(1, Math.max(charLevel, amount));
    const charColor = new THREE.Color(0x0f1115);
    bodyPaintMat.color.copy(originalBodyColor).lerp(charColor, charLevel * 0.9);
    bodyPaintMat.roughness = THREE.MathUtils.lerp(originalRoughness, 0.94, charLevel);
    bodyPaintMat.clearcoat = THREE.MathUtils.lerp(spec.id === 'titan_4x4' ? 0.25 : 1.0, 0.0, charLevel);
    accentMat.emissiveIntensity = THREE.MathUtils.lerp(2.4, 0.1, charLevel);
    taillightMat.emissiveIntensity = THREE.MathUtils.lerp(2.4, 0.06, charLevel);
  };

  const setBrakeGlow = (amount: number): void => {
    const a = THREE.MathUtils.clamp(amount, 0, 1);
    brakeDiscMat.emissiveIntensity = a * 2.8;
    if (charLevel < 0.8) {
      taillightMat.emissiveIntensity = 1.9 + a * 3.8;
    }
  };

  const setHoodDamageAngle = (angleRad: number): void => {
    const hood = detachables.find((p) => p.id === 'hood');
    if (hood && !hood.detached) {
      hood.mesh.rotation.x = THREE.MathUtils.clamp(angleRad, 0, 0.85);
    }
  };

  const resetVisuals = (): void => {
    for (const def of deformables) {
      def.positions.set(def.basePositions);
      (def.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      def.mesh.geometry.computeVertexNormals();
    }
    for (const part of detachables) {
      part.detached = false;
      part.hp = part.maxHp;
      if (part.mesh.parent !== part.parent) {
        part.parent.add(part.mesh);
      }
      part.mesh.position.copy(part.basePos);
      part.mesh.rotation.copy(part.baseRot);
      part.mesh.visible = true;
    }
    windowsBroken = false;
    glassMat.opacity = 0.62;
    glassMat.roughness = 0.06;
    glassMat.color.setHex(0x0b1a2d);
    glassMat.needsUpdate = true;

    headlightsBroken = false;
    headlightMat.emissiveIntensity = 3.4;
    headlightMat.color.setHex(0xe8fbff);
    headlightLeft.intensity = 58;
    headlightRight.intensity = 58;
    headlightBeams.forEach((b) => { b.visible = true; });

    charLevel = 0;
    totalDeformAmount = 0;
    bodyPaintMat.color.copy(originalBodyColor);
    bodyPaintMat.roughness = originalRoughness;
    bodyPaintMat.clearcoat = spec.id === 'titan_4x4' ? 0.25 : 1.0;
    accentMat.emissiveIntensity = 2.4;
    taillightMat.emissiveIntensity = 2.4;
    brakeDiscMat.emissiveIntensity = 0;
    nitroFlames.forEach((f) => { f.visible = false; });
  };

  const dispose = (): void => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    [
      bodyPaintMat,
      trimMat,
      metalMat,
      accentMat,
      glassMat,
      headlightMat,
      taillightMat,
      brakeDiscMat,
      tireMat,
      rimMat,
      plateMat,
      plateTex,
      beamMat,
      flameMat,
    ].forEach((m) => m.dispose());
    (contactShadow.material as THREE.Material).dispose();
    (underglowMesh.material as THREE.Material).dispose();
    if (policeLights) {
      policeLights.redMat.dispose();
      policeLights.blueMat.dispose();
    }
  };

  return {
    spec,
    root,
    chassisGroup,
    bodyPaintMat,
    accentMat,
    glassMat,
    headlightMat,
    taillightMat,
    brakeDiscMat,
    deformables,
    detachables,
    wheelPivots,
    wheelMeshes,
    nitroFlames,
    headlightBeams,
    policeLights,
    headlightLeft,
    headlightRight,
    contactShadow,
    underglowMesh,
    hoodPivot,
    originalBodyColor,
    originalRoughness,
    windowsBroken,
    headlightsBroken,
    charLevel,
    totalDeformAmount,
    deform,
    breakWindows,
    breakHeadlights,
    applyChar,
    setBrakeGlow,
    setHoodDamageAngle,
    resetVisuals,
    dispose,
  };
}
