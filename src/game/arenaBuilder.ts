import * as THREE from 'three';
import { ProceduralTextures } from './textures';

export interface SolidBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  label: string;
  bounce?: number;
}

export interface RampZone {
  cx: number;
  cz: number;
  width: number;
  length: number;
  height: number;
  climbAxis: 'x' | 'z';
  climbDir: 1 | -1;
}

export interface SpikeStripZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BoostPadZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  dirX: number;
  dirZ: number;
  cooldown: number;
}

export interface PendulumHammer {
  pivot: THREE.Group;
  headWorldPos: THREE.Vector3;
  radius: number;
  phase: number;
  speed: number;
  maxAngle: number;
  armLength: number;
  lastHitTime: number;
}

export interface HydraulicPress {
  cx: number;
  cz: number;
  width: number;
  depth: number;
  ramMesh: THREE.Group;
  ramBottomY: number;
  cycleTime: number;
  pistonL: THREE.Mesh;
  pistonR: THREE.Mesh;
  beaconGroup: THREE.Group;
  thudPlayed: boolean;
}

export interface DestructibleProp {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  radius: number;
  height: number;
  isGlass: boolean;
  shattered: boolean;
  active: boolean;
  hitCooldown: number;
}

export interface BuiltArena {
  group: THREE.Group;
  solidBoxes: SolidBox[];
  ramps: RampZone[];
  spikeStrips: SpikeStripZone[];
  boostPads: BoostPadZone[];
  pendulums: PendulumHammer[];
  press: HydraulicPress;
  props: DestructibleProp[];
  abyssRect: { minX: number; maxX: number; minZ: number; maxZ: number };
  arenaHalf: number;
  groundHeightAt: (x: number, z: number) => number | null;
  update: (dt: number, elapsed: number, onPressThud: () => void) => void;
  resetProps: () => void;
  dispose: () => void;
}

export function buildArena(textures: ProceduralTextures): BuiltArena {
  const group = new THREE.Group();
  const solidBoxes: SolidBox[] = [];
  const ramps: RampZone[] = [];
  const spikeStrips: SpikeStripZone[] = [];
  const boostPads: BoostPadZone[] = [];
  const pendulums: PendulumHammer[] = [];
  const props: DestructibleProp[] = [];
  const spinningRings: THREE.Mesh[] = [];

  const arenaHalf = 132;
  const abyssRect = { minX: -14, maxX: 14, minZ: -98, maxZ: -64 };

  // Wet Normal-Mapped Puddle Asphalt!
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.72,
    metalness: 0.42,
    envMapIntensity: 1.45,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.hazardConcreteMap,
    roughness: 0.78,
    metalness: 0.18,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x161d2b,
    roughness: 0.36,
    metalness: 0.88,
  });

  const brightSteelMat = new THREE.MeshStandardMaterial({
    color: 0xaab6c9,
    roughness: 0.22,
    metalness: 0.94,
  });

  // High-emissive bloom-ready neon materials
  const cyanNeonMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00f0ff,
    emissiveIntensity: 3.2,
    roughness: 0.18,
    metalness: 0.1,
  });

  const magentaNeonMat = new THREE.MeshStandardMaterial({
    color: 0xf0abfc,
    emissive: 0xd946ef,
    emissiveIntensity: 3.0,
    roughness: 0.18,
    metalness: 0.1,
  });

  const orangeNeonMat = new THREE.MeshStandardMaterial({
    color: 0xff8c1a,
    emissive: 0xff5a00,
    emissiveIntensity: 3.1,
    roughness: 0.18,
    metalness: 0.1,
  });

  const rampMat = new THREE.MeshStandardMaterial({
    map: textures.rampMap,
    emissiveMap: textures.rampMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.75,
    roughness: 0.38,
    metalness: 0.48,
  });

  const pressPlateMat = new THREE.MeshStandardMaterial({
    map: textures.pressPlateMap,
    roughness: 0.32,
    metalness: 0.68,
  });

  const boostMat = new THREE.MeshStandardMaterial({
    map: textures.boostPadMap,
    emissiveMap: textures.boostPadMap,
    emissive: 0xffffff,
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.3,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const signMat = new THREE.MeshBasicMaterial({ map: textures.runwaySignMap });

  // --- 0. Atmospheric Night-Tech Sky Dome ---
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(380, 32, 20),
    new THREE.MeshBasicMaterial({
      map: textures.skyDomeMap,
      side: THREE.BackSide,
      fog: false,
    }),
  );
  group.add(skyDome);

  // --- 1. Ground Slabs around the Abyss ---
  const addFloorSlab = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const geo = new THREE.PlaneGeometry(w, d);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (w / 128), uv.getY(i) * (d / 128));
    }
    const mesh = new THREE.Mesh(geo, asphaltMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  addFloorSlab(-arenaHalf, abyssRect.minX, -arenaHalf, arenaHalf);
  addFloorSlab(abyssRect.maxX, arenaHalf, -arenaHalf, arenaHalf);
  addFloorSlab(abyssRect.minX, abyssRect.maxX, abyssRect.maxZ, arenaHalf);
  addFloorSlab(abyssRect.minX, abyssRect.maxX, -arenaHalf, abyssRect.minZ);

  const horizonFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    new THREE.MeshStandardMaterial({ color: 0x050811, roughness: 0.9, metalness: 0.1 }),
  );
  horizonFloor.rotation.x = -Math.PI / 2;
  horizonFloor.position.y = -32;
  group.add(horizonFloor);

  // --- 2. Illuminated Abyss Chasm ---
  const abyssW = abyssRect.maxX - abyssRect.minX;
  const abyssD = abyssRect.maxZ - abyssRect.minZ;
  const abyssCx = (abyssRect.minX + abyssRect.maxX) / 2;
  const abyssCz = (abyssRect.minZ + abyssRect.maxZ) / 2;
  const abyssDepth = 26;

  const pitWallMat = new THREE.MeshStandardMaterial({
    color: 0x090f1d,
    roughness: 0.65,
    metalness: 0.45,
    side: THREE.DoubleSide,
  });

  const makePitWall = (w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), pitWallMat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    group.add(m);
  };
  makePitWall(abyssW, abyssDepth, abyssCx, -abyssDepth / 2, abyssRect.minZ, 0);
  makePitWall(abyssW, abyssDepth, abyssCx, -abyssDepth / 2, abyssRect.maxZ, Math.PI);
  makePitWall(abyssD, abyssDepth, abyssRect.minX, -abyssDepth / 2, abyssCz, Math.PI / 2);
  makePitWall(abyssD, abyssDepth, abyssRect.maxX, -abyssDepth / 2, abyssCz, -Math.PI / 2);

  // Glowing rim border
  const rimH = 0.14;
  const rimT = 0.72;
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(abyssW + rimT * 2, rimH, rimT), orangeNeonMat);
  r1.position.set(abyssCx, 0.05, abyssRect.maxZ + rimT / 2);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(abyssW + rimT * 2, rimH, rimT), orangeNeonMat);
  r2.position.set(abyssCx, 0.05, abyssRect.minZ - rimT / 2);
  const r3 = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, abyssD), orangeNeonMat);
  r3.position.set(abyssRect.minX - rimT / 2, 0.05, abyssCz);
  const r4 = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, abyssD), orangeNeonMat);
  r4.position.set(abyssRect.maxX + rimT / 2, 0.05, abyssCz);
  group.add(r1, r2, r3, r4);

  // Floating glowing jump rings soaring over the Abyss!
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.24, 10, 40),
      i === 1 ? magentaNeonMat : cyanNeonMat,
    );
    ring.position.set(0, 9.5 + (i === 1 ? 1.8 : 0), -70 - i * 11);
    group.add(ring);
    spinningRings.push(ring);
  }

  for (let d = 5; d <= 20; d += 5) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(abyssW, 0.16, 0.16), d % 10 === 0 ? magentaNeonMat : orangeNeonMat);
    beam.position.set(abyssCx, -d, abyssRect.minZ + 0.2);
    const beam2 = beam.clone();
    beam2.position.z = abyssRect.maxZ - 0.2;
    group.add(beam, beam2);
  }
  const pitBottomGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(abyssW, abyssD),
    new THREE.MeshBasicMaterial({ color: 0xff3d00, transparent: true, opacity: 0.3 }),
  );
  pitBottomGlow.rotation.x = -Math.PI / 2;
  pitBottomGlow.position.set(abyssCx, -abyssDepth + 0.2, abyssCz);
  group.add(pitBottomGlow);

  // --- 3. Perimeter Walls & Towering Neon Skyline Pylons ---
  const wallH = 3.4;
  const wallT = 2.4;
  const addPerimeterWall = (cx: number, cz: number, sx: number, sz: number, neonMat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, wallH, sz), concreteMat);
    m.position.set(cx, wallH / 2, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.1, 0.26, sz + 0.1), neonMat);
    rail.position.set(cx, wallH + 0.12, cz);
    group.add(rail);
    solidBoxes.push({
      minX: cx - sx / 2, maxX: cx + sx / 2,
      minY: 0, maxY: wallH + 2,
      minZ: cz - sz / 2, maxZ: cz + sz / 2,
      label: 'Барьер полигона', bounce: 0.28,
    });
  };
  addPerimeterWall(0, -arenaHalf + 1.2, arenaHalf * 2, wallT, cyanNeonMat);
  addPerimeterWall(0, arenaHalf - 1.2, arenaHalf * 2, wallT, magentaNeonMat);
  addPerimeterWall(-arenaHalf + 1.2, 0, wallT, arenaHalf * 2, cyanNeonMat);
  addPerimeterWall(arenaHalf - 1.2, 0, wallT, arenaHalf * 2, orangeNeonMat);

  // Tall glowing lab perimeter skyline towers
  const pylonGeo = new THREE.BoxGeometry(2.2, 28, 2.2);
  const pylonPositions: Array<[number, number]> = [];
  for (let i = -100; i <= 100; i += 40) {
    pylonPositions.push([i, -arenaHalf - 4], [i, arenaHalf + 4], [-arenaHalf - 4, i], [arenaHalf + 4, i]);
  }
  const pylons = new THREE.InstancedMesh(pylonGeo, darkSteelMat, pylonPositions.length);
  const pylonLights = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 1.8, 2.4), cyanNeonMat, pylonPositions.length);
  const dummy = new THREE.Object3D();
  pylonPositions.forEach(([px, pz], idx) => {
    const hScale = 0.8 + ((idx * 37) % 10) * 0.08;
    dummy.position.set(px, 14 * hScale, pz);
    dummy.scale.set(1, hScale, 1);
    dummy.updateMatrix();
    pylons.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(px, 27.6 * hScale, pz);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pylonLights.setMatrixAt(idx, dummy.matrix);
  });
  pylons.computeBoundingSphere();
  pylonLights.computeBoundingSphere();
  group.add(pylons, pylonLights);

  // --- 4. Crash Walls & Runways ---
  const addCrashWall = (cx: number, cz: number, w: number, h: number, d: number, label: string, accent: THREE.Material) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concreteMat);
    wall.position.set(cx, h / 2, cz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.34, d + 0.18), accent);
    topStrip.position.set(cx, h + 0.15, cz);
    group.add(topStrip);
    for (let s = -w * 0.35; s <= w * 0.35; s += w * 0.35) {
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.95, h * 0.9, 2.4), darkSteelMat);
      buttress.position.set(cx + s, h * 0.45, cz - d / 2 - 1.2);
      group.add(buttress);
    }
    solidBoxes.push({
      minX: cx - w / 2, maxX: cx + w / 2,
      minY: 0, maxY: h,
      minZ: cz - d / 2, maxZ: cz + d / 2,
      label, bounce: 0.24,
    });
  };
  addCrashWall(-42, -52, 20, 6.2, 4.2, 'Бетонная стена', orangeNeonMat);
  addCrashWall(-86, -12, 5.2, 6.5, 22, 'Краш-барьер', magentaNeonMat);
  addCrashWall(84, -44, 16, 5.4, 4.5, 'Тестовый блок', cyanNeonMat);
  addCrashWall(0, 82, 24, 5.8, 4.2, 'Лобовая стена', magentaNeonMat);

  const addLaneStrips = (cx: number, zStart: number, zEnd: number, width: number, mat: THREE.Material) => {
    const len = Math.abs(zEnd - zStart);
    const cz = (zStart + zEnd) / 2;
    const lStrip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, len), mat);
    lStrip.position.set(cx - width / 2, 0.025, cz);
    const rStrip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, len), mat);
    rStrip.position.set(cx + width / 2, 0.025, cz);
    group.add(lStrip, rStrip);
  };
  addLaneStrips(-42, 20, -48, 12, orangeNeonMat);
  addLaneStrips(0, 26, -44, 12, cyanNeonMat);
  addLaneStrips(46, 24, -52, 12, magentaNeonMat);

  // Speed Boost Pads!
  const addBoostPad = (cx: number, cz: number, w: number, d: number, dirX: number, dirZ: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), boostMat);
    mesh.rotation.x = -Math.PI / 2;
    if (dirZ > 0.5) mesh.rotation.z = Math.PI;
    mesh.position.set(cx, 0.03, cz);
    group.add(mesh);
    boostPads.push({
      minX: cx - w / 2, maxX: cx + w / 2,
      minZ: cz - d / 2, maxZ: cz + d / 2,
      dirX, dirZ, cooldown: 0,
    });
  };
  addBoostPad(0, -10, 6.2, 11.5, 0, -1); // Mega Jump launch boost!
  addBoostPad(-42, -16, 6.2, 11.5, 0, -1); // Crash wall boost!
  addBoostPad(46, 20, 6.0, 10.0, 0, -1); // Pendulum lane boost!

  // Overhead Gantries with Illuminated Signage
  const addGantryArch = (cx: number, cz: number, span: number, height: number, neonMat: THREE.Material, withSign = false) => {
    const legGeo = new THREE.BoxGeometry(1.15, height, 1.15);
    const legL = new THREE.Mesh(legGeo, darkSteelMat);
    legL.position.set(cx - span / 2, height / 2, cz);
    const legR = new THREE.Mesh(legGeo, darkSteelMat);
    legR.position.set(cx + span / 2, height / 2, cz);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 1.3, 1.5), darkSteelMat);
    beam.position.set(cx, height, cz);
    const light = new THREE.Mesh(new THREE.BoxGeometry(span - 0.5, 0.28, 1.58), neonMat);
    light.position.set(cx, height - 0.56, cz);
    legL.castShadow = true;
    legR.castShadow = true;
    group.add(legL, legR, beam, light);

    if (withSign) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 2.8), signMat);
      sign.position.set(cx, height + 1.9, cz + 0.2);
      const signBack = sign.clone();
      signBack.rotation.y = Math.PI;
      signBack.position.z = cz - 0.2;
      group.add(sign, signBack);
    }
  };
  addGantryArch(0, 6, 18, 10.8, cyanNeonMat, true);
  addGantryArch(0, -24, 18, 10.5, cyanNeonMat);
  addGantryArch(-42, -28, 18, 9.5, orangeNeonMat);
  addGantryArch(46, 12, 18, 10.5, magentaNeonMat);

  // --- 5. Ramps ---
  const addRamp = (zone: RampZone, accent: THREE.Material) => {
    ramps.push(zone);
    const { cx, cz, width, length, height, climbAxis, climbDir } = zone;
    const shape = new THREE.Shape();
    shape.moveTo(-length / 2, 0);
    shape.lineTo(length / 2, 0);
    shape.lineTo(length / 2, height);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    geo.translate(0, 0, -width / 2);
    if (climbAxis === 'z') {
      geo.rotateY(climbDir === -1 ? Math.PI / 2 : -Math.PI / 2);
    } else if (climbDir === -1) {
      geo.rotateY(Math.PI);
    }
    const rampMesh = new THREE.Mesh(geo, darkSteelMat);
    rampMesh.position.set(cx, 0, cz);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    group.add(rampMesh);

    const slopeLen = Math.hypot(length, height);
    const slopeAngle = Math.atan2(height, length);
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.3, slopeLen), rampMat);
    deck.position.set(cx, height / 2 + 0.04, cz);
    deck.rotation.x = -Math.PI / 2;
    if (climbAxis === 'z') {
      deck.rotation.x = -Math.PI / 2 + (climbDir === -1 ? slopeAngle : -slopeAngle);
      if (climbDir === 1) deck.rotation.z = Math.PI;
    } else {
      deck.rotation.order = 'YXZ';
      deck.rotation.y = climbDir === 1 ? -Math.PI / 2 : Math.PI / 2;
      deck.rotation.x = -Math.PI / 2 + slopeAngle;
    }
    group.add(deck);

    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(climbAxis === 'z' ? width : 0.4, 0.22, climbAxis === 'z' ? 0.4 : width),
      accent,
    );
    lip.position.set(
      cx + (climbAxis === 'x' ? climbDir * (length / 2 - 0.1) : 0),
      height + 0.06,
      cz + (climbAxis === 'z' ? climbDir * (length / 2 - 0.1) : 0),
    );
    group.add(lip);
  };
  addRamp({ cx: 0, cz: -52, width: 11.8, length: 20, height: 5.9, climbAxis: 'z', climbDir: -1 }, cyanNeonMat);
  addRamp({ cx: -64, cz: 18, width: 8.8, length: 14, height: 3.9, climbAxis: 'z', climbDir: -1 }, magentaNeonMat);
  addRamp({ cx: 68, cz: 26, width: 8.8, length: 11, height: 2.5, climbAxis: 'z', climbDir: -1 }, orangeNeonMat);
  addRamp({ cx: 0, cz: -108, width: 11.2, length: 16, height: 4.5, climbAxis: 'z', climbDir: 1 }, orangeNeonMat);

  // --- 6. Giant Hydraulic Press with Rotating Hazard Beacon ---
  const pressCx = -36;
  const pressCz = 40;
  const pressW = 14;
  const pressD = 9;
  const pressTopH = 11.5;

  const pGroup = new THREE.Group();
  pGroup.position.set(pressCx, 0, pressCz);
  group.add(pGroup);

  const pad = new THREE.Mesh(new THREE.BoxGeometry(pressW, 0.12, pressD), darkSteelMat);
  pad.position.y = 0.06;
  pad.receiveShadow = true;
  const padTrim = new THREE.Mesh(new THREE.BoxGeometry(pressW + 0.35, 0.1, pressD + 0.35), orangeNeonMat);
  padTrim.position.y = 0.02;
  pGroup.add(pad, padTrim);

  const colGeo = new THREE.BoxGeometry(1.5, pressTopH, 1.5);
  ([
    [-pressW / 2 + 0.8, -pressD / 2 + 0.8],
    [pressW / 2 - 0.8, -pressD / 2 + 0.8],
    [-pressW / 2 + 0.8, pressD / 2 - 0.8],
    [pressW / 2 - 0.8, pressD / 2 - 0.8],
  ] as Array<[number, number]>).forEach(([ox, oz]) => {
    const col = new THREE.Mesh(colGeo, darkSteelMat);
    col.position.set(ox, pressTopH / 2, oz);
    col.castShadow = true;
    pGroup.add(col);
  });

  const crown = new THREE.Mesh(new THREE.BoxGeometry(pressW + 1.2, 2.2, pressD + 0.8), darkSteelMat);
  crown.position.y = pressTopH + 0.8;
  crown.castShadow = true;
  pGroup.add(crown);

  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, pressTopH + 2.5, 0);
  const beaconBar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 0.6), orangeNeonMat);
  beaconGroup.add(beaconBar);
  pGroup.add(beaconGroup);

  const ramGroup = new THREE.Group();
  const ramH = 2.0;
  const ramPlate = new THREE.Mesh(new THREE.BoxGeometry(pressW - 3.0, ramH, pressD - 1.6), pressPlateMat);
  ramPlate.castShadow = true;
  ramPlate.receiveShadow = true;
  const ramBottomGlow = new THREE.Mesh(new THREE.BoxGeometry(pressW - 2.8, 0.16, pressD - 1.4), orangeNeonMat);
  ramBottomGlow.position.y = -ramH / 2 + 0.06;
  ramGroup.add(ramPlate, ramBottomGlow);
  ramGroup.position.y = 7.5;
  pGroup.add(ramGroup);

  const pistonGeo = new THREE.CylinderGeometry(0.68, 0.68, 8.0, 18);
  const pistonL = new THREE.Mesh(pistonGeo, brightSteelMat);
  const pistonR = new THREE.Mesh(pistonGeo, brightSteelMat);
  pistonL.position.set(-3.2, 8.5, 0);
  pistonR.position.set(3.2, 8.5, 0);
  pGroup.add(pistonL, pistonR);

  const press: HydraulicPress = {
    cx: pressCx, cz: pressCz, width: pressW - 3.0, depth: pressD - 1.6,
    ramMesh: ramGroup, ramBottomY: 6.5, cycleTime: 0,
    pistonL, pistonR, beaconGroup, thudPlayed: false,
  };

  // --- 7. Rotating Pendulum Hammers ---
  const pendLaneX = 46;
  [
    { z: 0, phase: 0, speed: 1.9, color: magentaNeonMat },
    { z: -22, phase: 2.1, speed: 2.2, color: orangeNeonMat },
    { z: -44, phase: 4.0, speed: 2.45, color: cyanNeonMat },
  ].forEach((cfg) => {
    addGantryArch(pendLaneX, cfg.z, 17, 11.2, cfg.color);
    const pivot = new THREE.Group();
    pivot.position.set(pendLaneX, 10.6, cfg.z);
    const armLength = 8.4;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, armLength, 12), brightSteelMat);
    arm.position.y = -armLength / 2;
    arm.castShadow = true;
    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.3, 2.3), darkSteelMat);
    hammerHead.position.y = -armLength;
    hammerHead.castShadow = true;
    const hammerBand = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.4, 2.45), cfg.color);
    hammerBand.position.y = -armLength;
    const capGeo = new THREE.ConeGeometry(0.68, 0.95, 8);
    capGeo.rotateZ(Math.PI / 2);
    const capL = new THREE.Mesh(capGeo, brightSteelMat);
    capL.position.set(-2.05, -armLength, 0);
    const capR = new THREE.Mesh(capGeo, brightSteelMat);
    capR.rotation.z = Math.PI;
    capR.position.set(2.05, -armLength, 0);
    pivot.add(arm, hammerHead, hammerBand, capL, capR);
    group.add(pivot);
    pendulums.push({
      pivot, headWorldPos: new THREE.Vector3(pendLaneX, 2.2, cfg.z),
      radius: 2.2, phase: cfg.phase, speed: cfg.speed,
      maxAngle: 1.1, armLength, lastHitTime: -10,
    });
  });

  // --- 8. Road Spike Strips ---
  const addSpikeStrip = (cx: number, cz: number, w: number, d: number) => {
    spikeStrips.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), darkSteelMat);
    base.position.set(cx, 0.04, cz);
    const warnL = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.07, 0.28), orangeNeonMat);
    warnL.position.set(cx, 0.04, cz - d / 2 - 0.14);
    const warnR = warnL.clone();
    warnR.position.z = cz + d / 2 + 0.14;
    group.add(base, warnL, warnR);

    const spikeGeo = new THREE.ConeGeometry(0.15, 0.56, 6);
    const cols = Math.floor(w / 0.72);
    const rows = 3;
    const spikes = new THREE.InstancedMesh(spikeGeo, brightSteelMat, cols * rows);
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        dummy.position.set(cx - w / 2 + 0.36 + c * 0.72, 0.32, cz - d / 2 + 0.4 + r * (d / rows));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        spikes.setMatrixAt(idx++, dummy.matrix);
      }
    }
    spikes.computeBoundingSphere();
    group.add(spikes);
  };
  addSpikeStrip(-42, -6, 11.5, 2.2);
  addSpikeStrip(24, 34, 10.5, 2.2);
  addSpikeStrip(0, 50, 13.0, 2.2);

  // --- 9. Destructible Props ---
  const barrelGeo = new THREE.CylinderGeometry(0.46, 0.46, 1.15, 14);
  const coneGeo = new THREE.ConeGeometry(0.32, 0.82, 10);
  const glassPaneGeo = new THREE.BoxGeometry(5.8, 3.0, 0.18);

  const barrelMatOrange = new THREE.MeshStandardMaterial({
    color: 0xff7a1a, emissive: 0x9a3412, emissiveIntensity: 0.75, roughness: 0.32, metalness: 0.32,
  });
  const barrelMatCyan = new THREE.MeshStandardMaterial({
    color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.75, roughness: 0.32, metalness: 0.32,
  });
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xe879f9, emissive: 0xa21caf, emissiveIntensity: 0.75, roughness: 0.38, metalness: 0.15,
  });
  const paneGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x67e8f9, emissive: 0x06b6d4, emissiveIntensity: 0.55,
    transparent: true, opacity: 0.46, roughness: 0.06, metalness: 0.12,
  });

  const addProp = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, radius: number, height: number, isGlass = false) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = !isGlass;
    group.add(mesh);
    props.push({
      mesh, basePos: new THREE.Vector3(x, y, z), pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(), rotVel: new THREE.Vector3(),
      radius, height, isGlass, shattered: false, active: false, hitCooldown: 0,
    });
  };

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col <= row; col++) {
      addProp(barrelGeo, (row + col) % 2 === 0 ? barrelMatOrange : barrelMatCyan, -42 + (col - row / 2) * 1.15, 0.575, -36 - row * 1.05, 0.5, 1.15);
    }
  }
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3 - row; col++) {
      addProp(barrelGeo, row % 2 === 0 ? barrelMatCyan : barrelMatOrange, 84 + (col - (2 - row) / 2) * 1.1, 0.575 + row * 1.15, -28, 0.5, 1.15);
    }
  }
  for (let i = 0; i < 6; i++) {
    const z = 12 - i * 8;
    addProp(coneGeo, coneMat, -6.5, 0.41, z, 0.35, 0.82);
    addProp(coneGeo, coneMat, 6.5, 0.41, z, 0.35, 0.82);
  }
  addProp(glassPaneGeo, paneGlassMat, 0, 1.5, -28, 2.9, 3.0, true);
  addProp(glassPaneGeo, paneGlassMat, -42, 1.5, -28, 2.9, 3.0, true);
  addProp(glassPaneGeo, paneGlassMat, 46, 1.5, 12, 2.9, 3.0, true);
  addProp(glassPaneGeo, paneGlassMat, 0, 1.5, 22, 2.9, 3.0, true);

  const groundHeightAt = (x: number, z: number): number | null => {
    for (const r of ramps) {
      const dx = x - r.cx;
      const dz = z - r.cz;
      if (Math.abs(dx) <= (r.climbAxis === 'x' ? r.length / 2 : r.width / 2) &&
          Math.abs(dz) <= (r.climbAxis === 'z' ? r.length / 2 : r.width / 2)) {
        const localAlong = r.climbAxis === 'z' ? dz : dx;
        const t = (localAlong * r.climbDir + r.length / 2) / r.length;
        return Math.max(0, Math.min(r.height, t * r.height));
      }
    }
    if (x > abyssRect.minX && x < abyssRect.maxX && z > abyssRect.minZ && z < abyssRect.maxZ) return null;
    if (Math.abs(x) > arenaHalf || Math.abs(z) > arenaHalf) return null;
    return 0;
  };

  const update = (dt: number, elapsed: number, onPressThud: () => void) => {
    // Animate speed boost scroll texture & abyss jump rings
    textures.boostPadMap.offset.y -= dt * 1.8;
    spinningRings.forEach((ring, i) => {
      ring.rotation.z = elapsed * (i % 2 === 0 ? 0.8 : -0.95);
    });

    for (const bp of boostPads) {
      if (bp.cooldown > 0) bp.cooldown -= dt;
    }

    for (const p of pendulums) {
      const angle = Math.sin(elapsed * p.speed + p.phase) * p.maxAngle;
      p.pivot.rotation.z = angle;
      p.headWorldPos.set(
        p.pivot.position.x + Math.sin(angle) * p.armLength,
        p.pivot.position.y - Math.cos(angle) * p.armLength,
        p.pivot.position.z,
      );
    }

    press.beaconGroup.rotation.y += dt * 4.5;
    press.cycleTime = (press.cycleTime + dt) % 5.2;
    const t = press.cycleTime;
    let bottomY = 6.2;
    if (t < 2.1) {
      bottomY = 6.2;
      press.thudPlayed = false;
    } else if (t < 2.75) {
      const p = (t - 2.1) / 0.65;
      bottomY = THREE.MathUtils.lerp(6.2, 0.35, p * p * p);
    } else if (t < 3.55) {
      bottomY = 0.35;
      if (!press.thudPlayed) {
        press.thudPlayed = true;
        onPressThud();
      }
    } else {
      bottomY = THREE.MathUtils.lerp(0.35, 6.2, (t - 3.55) / 1.65);
    }
    press.ramBottomY = bottomY;
    press.ramMesh.position.y = bottomY + 1.0;

    const pLen = Math.max(0.5, 11.2 - (press.ramMesh.position.y + 1.0));
    press.pistonL.scale.y = pLen / 8.0;
    press.pistonR.scale.y = pLen / 8.0;
    press.pistonL.position.y = press.ramMesh.position.y + 1.0 + pLen / 2;
    press.pistonR.position.y = press.ramMesh.position.y + 1.0 + pLen / 2;

    for (const pr of props) {
      if (pr.hitCooldown > 0) pr.hitCooldown -= dt;
      if (!pr.active || pr.shattered) continue;
      pr.vel.y -= 24 * dt;
      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);
      pr.mesh.rotation.x += pr.rotVel.x * dt;
      pr.mesh.rotation.y += pr.rotVel.y * dt;
      pr.mesh.rotation.z += pr.rotVel.z * dt;
      if (pr.pos.y < pr.height * 0.45) {
        pr.pos.y = pr.height * 0.45;
        pr.vel.y = Math.abs(pr.vel.y) > 2.0 ? pr.vel.y * -0.35 : 0;
        pr.vel.x *= Math.max(0, 1 - 3.5 * dt);
        pr.vel.z *= Math.max(0, 1 - 3.5 * dt);
        pr.rotVel.multiplyScalar(Math.max(0, 1 - 4.0 * dt));
      }
      if (pr.vel.lengthSq() < 0.04 && Math.abs(pr.pos.y - pr.height * 0.45) < 0.05) pr.active = false;
    }
  };

  const resetProps = () => {
    for (const pr of props) {
      pr.shattered = false;
      pr.active = false;
      pr.hitCooldown = 0;
      pr.pos.copy(pr.basePos);
      pr.vel.set(0, 0, 0);
      pr.rotVel.set(0, 0, 0);
      pr.mesh.position.copy(pr.basePos);
      pr.mesh.rotation.set(0, 0, 0);
      pr.mesh.visible = true;
    }
  };

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) (obj as THREE.Mesh).geometry?.dispose();
    });
    [
      asphaltMat, concreteMat, darkSteelMat, brightSteelMat,
      cyanNeonMat, magentaNeonMat, orangeNeonMat, rampMat,
      pressPlateMat, boostMat, signMat, pitWallMat,
      barrelMatOrange, barrelMatCyan, coneMat, paneGlassMat,
    ].forEach((m) => m.dispose());
  };

  return {
    group, solidBoxes, ramps, spikeStrips, boostPads, pendulums,
    press, props, abyssRect, arenaHalf, groundHeightAt, update, resetProps, dispose,
  };
}
