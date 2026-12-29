import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CameraMode,
  CrashToast,
  EngineState,
  HudSnapshot,
  SavedProgress,
  VehicleId,
} from './types';
import { VEHICLE_MAP } from './vehicles';
import { createProceduralTextures, ProceduralTextures } from './textures';
import { buildCar, BuiltCar, DetachablePart } from './carBuilder';
import { buildArena, BuiltArena } from './arenaBuilder';
import { SoundEngine } from './audio';

const STORAGE_KEY = 'flux_car_crash_lab_v1';

const ImpactChromaShader = {
  uniforms: {
    tDiffuse: { value: null },
    amount: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float amount;
    varying vec2 vUv;
    void main() {
      if (amount < 0.0002) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 dir = vUv - 0.5;
      float d = length(dir);
      float r = texture2D(tDiffuse, vUv - dir * amount * d).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv + dir * amount * d).b;
      gl_FragColor = vec4(r, g, b, 1.0);
    }
  `,
};

export interface TeleportPreset {
  key: string;
  label: string;
  x: number;
  z: number;
  yaw: number;
}

export const TELEPORT_PRESETS: TeleportPreset[] = [
  { key: '1', label: 'Старт', x: 0, z: 32, yaw: 0 },
  { key: '2', label: 'Стена', x: -42, z: 16, yaw: 0 },
  { key: '3', label: 'Пресс', x: -36, z: 54, yaw: 0 },
  { key: '4', label: 'Молоты', x: 46, z: 34, yaw: 0 },
  { key: '5', label: 'Трамплин', x: 0, z: 4, yaw: 0 },
];

interface Particle {
  sprite: THREE.Sprite;
  active: boolean;
  life: number;
  maxLife: number;
  vel: THREE.Vector3;
  startScale: number;
  endScale: number;
  gravity: number;
  kind: 'smoke' | 'fire' | 'spark';
}

interface Shard3D {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
}

interface DetachedDebris {
  obj: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  radius: number;
  partRef: DetachablePart;
}

interface VirtualInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _hoodWorld = new THREE.Vector3();
const _rearWorld = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function loadProgress(): SavedProgress {
  const fallback: SavedProgress = {
    cash: 0,
    unlockedVehicles: ['vaz2107'],
    activeVehicleId: 'vaz2107',
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    const unlocked: VehicleId[] = Array.isArray(parsed.unlockedVehicles) && parsed.unlockedVehicles.length > 0
      ? parsed.unlockedVehicles.filter((id): id is VehicleId => id in VEHICLE_MAP)
      : ['vaz2107'];
    if (!unlocked.includes('vaz2107')) unlocked.unshift('vaz2107');
    const active: VehicleId = parsed.activeVehicleId && unlocked.includes(parsed.activeVehicleId)
      ? parsed.activeVehicleId
      : unlocked[0];
    return {
      cash: typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) ? Math.max(0, Math.floor(parsed.cash)) : 0,
      unlockedVehicles: unlocked,
      activeVehicleId: active,
    };
  } catch {
    return fallback;
  }
}

function saveProgress(progress: SavedProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage errors
  }
}

export class CrashLabEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private chromaPass: ShaderPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private keyLight: THREE.DirectionalLight;
  private textures: ProceduralTextures;
  private arena: BuiltArena;
  private car!: BuiltCar;
  private sound: SoundEngine;
  private isSoftwareGl: boolean;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onContextLost: () => void;

  // Progression & combo
  private progress: SavedProgress;
  private sessionDamage = 0;
  private combo = 1;
  private comboTimer = 0;
  private lastToast: CrashToast | null = null;
  private toastSeq = 1;
  private toastTimer = 0;

  // Simulation
  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private elapsed = 0;
  private hitstopTimer = 0;
  private slowMo = false;
  private cameraMode: CameraMode = 'chase';
  private sirenOn = false;
  private hudThrottle = 0;
  private garagePaused = false;
  private impactFlash = 0;
  private chromaAmount = 0;
  private fovPunch = 0;

  // Car physics state
  private carPos = new THREE.Vector3(0, 0, 32);
  private carVel = new THREE.Vector3();
  private carYaw = 0;
  private carPitch = 0;
  private carRoll = 0;
  private carPitchVel = 0;
  private carRollVel = 0;
  private carAngVelYaw = 0;
  private susY = 0;
  private susVel = 0;
  private steerAngle = 0;
  private wheelSpin = 0;
  private grounded = true;
  private inAbyss = false;
  private flipped = false;
  private airTime = 0;
  private abyssJumpAwarded = false;
  private integrity = 100;
  private frontDamage = 0;
  private engineTemp = 68;
  private engineState: EngineState = 'normal';
  private exploded = false;
  private nitro = 100;
  private isNitroActive = false;
  private currentRpmNorm = 0.2;
  private currentGear = '1';
  private shakeIntensity = 0;
  private camDutch = 0;
  private collisionCooldown = 0;
  private spikeCooldown = 0;
  private pressCrushCooldown = 0;
  private smokeTimer = 0;
  private fireTimer = 0;
  private skidTimer = 0;
  private policeFlashPhase = 0;

  // Input state
  private keys: Record<string, boolean> = {};
  private virtualInput: VirtualInput = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  };

  // Pooled FX
  private particles: Particle[] = [];
  private particleCursor = 0;
  private shards: Shard3D[] = [];
  private shardCursor = 0;
  private shardGeo: THREE.TetrahedronGeometry;
  private shardGlassMat: THREE.MeshBasicMaterial;
  private shardMetalMat: THREE.MeshStandardMaterial;
  private debrisList: DetachedDebris[] = [];
  private skidMarks: THREE.Mesh[] = [];
  private skidCursor = 0;
  private skidGeo: THREE.PlaneGeometry;
  private skidMat: THREE.MeshBasicMaterial;
  private explosionLight: THREE.PointLight;
  private pressPosHelper = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onContextLost: () => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onContextLost = onContextLost;
    this.progress = loadProgress();
    this.sound = new SoundEngine();
    this.isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

    // Scene & Atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050812);
    this.scene.fog = new THREE.FogExp2(0x060a16, 0.0048);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.15, 560);
    this.camera.position.set(0, 5.2, 41.5);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 28;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.enabled = false;

    // Post-Processing Bloom + Impact Chromatic Aberration (GPUs only!)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width / 2), Math.floor(height / 2)),
        0.58, // crisp neon glow without washing out cars
        0.48,
        0.72,
      );
      this.composer.addPass(this.bloomPass);
      this.chromaPass = new ShaderPass(ImpactChromaShader);
      this.composer.addPass(this.chromaPass);
      this.composer.addPass(new OutputPass());
    }

    // Lighting Rig
    const hemi = new THREE.HemisphereLight(0x5c9be0, 0x0d1220, 1.0);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    this.keyLight.position.set(38, 66, 44);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 190;
    const d = 58;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rimLight.position.set(-48, 30, -52);
    this.scene.add(rimLight);

    // Rich Landmark Accent Lights
    const pressLight = new THREE.PointLight(0xff6b00, 62, 46, 1.4);
    pressLight.position.set(-36, 9.5, 40);
    const abyssLight = new THREE.PointLight(0xe879f9, 72, 54, 1.35);
    abyssLight.position.set(0, -4, -82);
    const pendLight = new THREE.PointLight(0x00f0ff, 58, 52, 1.4);
    pendLight.position.set(46, 8, -22);
    const spawnLight = new THREE.PointLight(0x00f0ff, 26, 32, 1.6);
    spawnLight.position.set(0, 7, 14);
    this.scene.add(pressLight, abyssLight, pendLight, spawnLight);

    this.explosionLight = new THREE.PointLight(0xff7a1a, 0, 44, 1.3);
    this.scene.add(this.explosionLight);

    // Procedural Textures & Arena
    this.textures = createProceduralTextures(this.renderer);
    this.arena = buildArena(this.textures);
    this.scene.add(this.arena.group);

    // Soft Sprite Particle Pool
    for (let i = 0; i < 210; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.particleSoftMap,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.particles.push({
        sprite, active: false, life: 0, maxLife: 1,
        vel: new THREE.Vector3(), startScale: 1, endScale: 2,
        gravity: 0, kind: 'smoke',
      });
    }

    // 3D Flying Glass & Metal Shards Pool
    this.shardGeo = new THREE.TetrahedronGeometry(0.16, 0);
    this.shardGlassMat = new THREE.MeshBasicMaterial({
      color: 0x99f6e4, transparent: true, opacity: 0.85,
    });
    this.shardMetalMat = new THREE.MeshStandardMaterial({
      color: 0xf97316, metalness: 0.9, roughness: 0.25, emissive: 0x7c2d12, emissiveIntensity: 0.6,
    });
    for (let i = 0; i < 90; i++) {
      const mesh = new THREE.Mesh(this.shardGeo, i % 2 === 0 ? this.shardGlassMat : this.shardMetalMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shards.push({
        mesh, active: false, life: 0,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), rotVel: new THREE.Vector3(),
      });
    }

    // Skid Mark Pool
    this.skidGeo = new THREE.PlaneGeometry(0.34, 1.0);
    this.skidGeo.rotateX(-Math.PI / 2);
    this.skidMat = new THREE.MeshBasicMaterial({
      color: 0x050608, transparent: true, opacity: 0.58,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    for (let i = 0; i < 280; i++) {
      const m = new THREE.Mesh(this.skidGeo, this.skidMat);
      m.visible = false;
      this.scene.add(m);
      this.skidMarks.push(m);
    }

    this.spawnCar(this.progress.activeVehicleId, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointerdown', this.handleUnlockAudio, { passive: true });

    this.emitHud();
    this.lastFrameMs = performance.now();
    this.tick();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onContextLost();
  };

  private handleUnlockAudio = (): void => {
    this.sound.unlock();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
    if (this.bloomPass) this.bloomPass.resolution.set(Math.floor(w / 2), Math.floor(h / 2));
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.sound.unlock();
    const code = e.code;
    if (
      code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' ||
      code === 'ArrowLeft' || code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    const alreadyDown = this.keys[code];
    this.keys[code] = true;

    if (!alreadyDown && !this.garagePaused) {
      if (code === 'KeyR') this.repair();
      else if (code === 'KeyF') this.flipUpright();
      else if (code === 'KeyC') this.cycleCamera();
      else if (code === 'KeyT') this.toggleSlowMo();
      else if (code === 'KeyE') this.toggleSiren();
      else if (code === 'Digit1') this.teleportToZone(0);
      else if (code === 'Digit2') this.teleportToZone(1);
      else if (code === 'Digit3') this.teleportToZone(2);
      else if (code === 'Digit4') this.teleportToZone(3);
      else if (code === 'Digit5') this.teleportToZone(4);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  public setGaragePaused(paused: boolean): void {
    this.garagePaused = paused;
    if (paused) Object.keys(this.keys).forEach((k) => { this.keys[k] = false; });
  }

  public setVirtualInput(partial: Partial<VirtualInput>): void {
    this.sound.unlock();
    this.virtualInput = { ...this.virtualInput, ...partial };
  }

  public teleportToZone(index: number): void {
    const preset = TELEPORT_PRESETS[index];
    if (!preset) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.carPos.set(preset.x, 0.25, preset.z);
    this.carVel.set(0, 0, 0);
    this.carYaw = preset.yaw;
    this.carPitch = 0;
    this.carRoll = 0;
    this.carPitchVel = 0;
    this.carRollVel = 0;
    this.carAngVelYaw = 0;
    this.flipped = false;
    this.inAbyss = false;
    this.grounded = true;
    this.pushToast(`Зона: ${preset.label}`, 0, 1);
    this.emitHud();
  }

  public flipUpright(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.carPos.y += 1.6;
    this.carVel.y = 4.2;
    this.carPitch = 0;
    this.carRoll = 0;
    this.carPitchVel = 0;
    this.carRollVel = 0;
    this.flipped = false;
    this.emitHud();
  }

  public cycleCamera(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    if (this.cameraMode === 'chase') this.cameraMode = 'hood';
    else if (this.cameraMode === 'hood') this.cameraMode = 'cinema';
    else if (this.cameraMode === 'cinema') {
      this.cameraMode = 'orbit';
      this.controls.enabled = true;
      this.controls.target.copy(this.carPos).add(_vecA.set(0, 1.1, 0));
      this.camera.position.set(this.carPos.x + 6.5, this.carPos.y + 3.6, this.carPos.z + 7.2);
      this.controls.update();
    } else {
      this.cameraMode = 'chase';
      this.controls.enabled = false;
    }
    this.emitHud();
  }

  public toggleSlowMo(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.slowMo = !this.slowMo;
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHud();
  }

  public toggleSiren(): void {
    if (!this.car.spec.hasSiren) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.sirenOn = !this.sirenOn;
    this.emitHud();
  }

  public selectVehicle(id: VehicleId): void {
    if (!this.progress.unlockedVehicles.includes(id)) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.progress.activeVehicleId = id;
    saveProgress(this.progress);
    this.spawnCar(id, true);
    this.emitHud();
  }

  public buyVehicle(id: VehicleId): boolean {
    const spec = VEHICLE_MAP[id];
    if (!spec) return false;
    if (this.progress.unlockedVehicles.includes(id)) {
      this.selectVehicle(id);
      return true;
    }
    if (this.progress.cash < spec.price) return false;
    this.sound.unlock();
    this.sound.playUiClick();
    this.progress.cash -= spec.price;
    this.progress.unlockedVehicles.push(id);
    this.progress.activeVehicleId = id;
    saveProgress(this.progress);
    this.spawnCar(id, true);
    this.pushToast(`Куплено: ${spec.shortName}`, 0, 1);
    this.emitHud();
    return true;
  }

  public repair(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.clearDebris();
    this.car.resetVisuals();
    this.arena.resetProps();
    this.resetCarPhysics();
    this.emitHud();
  }

  private clearDebris(): void {
    for (const d of this.debrisList) {
      d.partRef.parent.add(d.obj);
      d.obj.position.copy(d.partRef.basePos);
      d.obj.rotation.copy(d.partRef.baseRot);
    }
    this.debrisList = [];
  }

  private spawnCar(id: VehicleId, resetPos: boolean): void {
    if (this.car) {
      this.clearDebris();
      this.scene.remove(this.car.root);
      this.car.dispose();
    }
    const spec = VEHICLE_MAP[id];
    this.car = buildCar(spec, this.textures);
    this.scene.add(this.car.root);
    this.sirenOn = spec.hasSiren;
    if (resetPos) this.resetCarPhysics();
  }

  private resetCarPhysics(): void {
    this.carPos.set(0, 0, 32);
    this.carVel.set(0, 0, 0);
    this.carYaw = 0;
    this.carPitch = 0;
    this.carRoll = 0;
    this.carPitchVel = 0;
    this.carRollVel = 0;
    this.carAngVelYaw = 0;
    this.susY = 0;
    this.susVel = 0;
    this.steerAngle = 0;
    this.grounded = true;
    this.inAbyss = false;
    this.flipped = false;
    this.airTime = 0;
    this.abyssJumpAwarded = false;
    this.integrity = 100;
    this.frontDamage = 0;
    this.engineTemp = 68;
    this.engineState = 'normal';
    this.exploded = false;
    this.nitro = 100;
    this.combo = 1;
    this.comboTimer = 0;
    this.sessionDamage = 0;
    this.shakeIntensity = 0;
    this.impactFlash = 0;
    this.chromaAmount = 0;
    this.fovPunch = 0;
    this.hitstopTimer = 0;
    this.explosionLight.intensity = 0;
    this.car.root.position.copy(this.carPos);
    this.car.root.rotation.set(0, this.carYaw, 0);
  }

  private awardDamage(baseAmount: number, label: string, bumpCombo = true): void {
    if (baseAmount <= 0) return;
    if (bumpCombo) {
      if (this.comboTimer > 0) {
        this.combo = Math.min(5, this.combo + 1);
      } else {
        this.combo = 1;
      }
      this.comboTimer = 4.2;
      if (this.combo >= 2) this.sound.playComboChime(this.combo);
    }
    const total = Math.round(baseAmount * (bumpCombo ? this.combo : 1));
    this.progress.cash += total;
    this.sessionDamage += total;
    saveProgress(this.progress);
    this.pushToast(label, total, bumpCombo ? this.combo : 1);
  }

  private pushToast(label: string, amount: number, combo = 1): void {
    this.lastToast = { id: this.toastSeq++, label, amount, combo };
    this.toastTimer = 2.6;
  }

  private spawnParticle(
    kind: Particle['kind'],
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    startScale: number,
    endScale: number,
    maxLife: number,
    gravity = 0,
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.kind = kind;
    p.life = 0;
    p.maxLife = maxLife;
    p.vel.copy(vel);
    p.startScale = startScale;
    p.endScale = endScale;
    p.gravity = gravity;

    const mat = p.sprite.material as THREE.SpriteMaterial;
    mat.map = kind === 'spark' ? this.textures.sparkMap : this.textures.particleSoftMap;
    mat.color.setHex(colorHex);
    mat.blending = kind === 'fire' || kind === 'spark' ? THREE.AdditiveBlending : THREE.NormalBlending;
    mat.opacity = kind === 'smoke' ? 0.54 : 0.98;
    p.sprite.position.copy(pos);
    p.sprite.scale.setScalar(startScale);
    p.sprite.visible = true;
  }

  private emitSparkBurst(worldPos: THREE.Vector3, count: number, power = 1): void {
    for (let i = 0; i < count; i++) {
      _vecA.set(
        (Math.random() - 0.5) * 16 * power,
        (2.5 + Math.random() * 10) * power,
        (Math.random() - 0.5) * 16 * power,
      );
      const col = Math.random() > 0.25 ? 0xffae34 : 0xfff8d6;
      this.spawnParticle('spark', worldPos, _vecA, col, 0.28 + Math.random() * 0.26, 0.04, 0.32 + Math.random() * 0.38, -24);
    }
  }

  private emitShards3D(worldPos: THREE.Vector3, count: number, isGlass: boolean): void {
    for (let i = 0; i < count; i++) {
      const sh = this.shards[this.shardCursor];
      this.shardCursor = (this.shardCursor + 1) % this.shards.length;
      sh.active = true;
      sh.life = 2.6 + Math.random() * 1.4;
      sh.pos.copy(worldPos);
      sh.vel.set(
        (Math.random() - 0.5) * 16,
        3.5 + Math.random() * 9,
        (Math.random() - 0.5) * 16,
      );
      sh.rotVel.set(
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 20,
      );
      sh.mesh.material = isGlass ? this.shardGlassMat : this.shardMetalMat;
      sh.mesh.position.copy(sh.pos);
      sh.mesh.scale.setScalar(0.7 + Math.random() * 1.15);
      sh.mesh.visible = true;
    }
  }

  private addSkidMark(worldPos: THREE.Vector3, yaw: number): void {
    const m = this.skidMarks[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % this.skidMarks.length;
    m.position.set(worldPos.x, 0.028, worldPos.z);
    m.rotation.set(0, yaw, 0);
    m.visible = true;
  }

  private detachPart(part: DetachablePart, impulseDir: THREE.Vector3, speed: number): void {
    if (part.detached) return;
    part.detached = true;

    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    part.mesh.getWorldPosition(worldPos);
    part.mesh.getWorldQuaternion(worldQuat);

    this.scene.add(part.mesh);
    part.mesh.position.copy(worldPos);
    part.mesh.quaternion.copy(worldQuat);

    const vel = this.carVel.clone().multiplyScalar(0.58);
    vel.addScaledVector(impulseDir, 6 + Math.min(16, speed * 0.42));
    vel.y += 5.2 + Math.random() * 5;
    vel.x += (Math.random() - 0.5) * 6;
    vel.z += (Math.random() - 0.5) * 6;

    this.debrisList.push({
      obj: part.mesh,
      pos: worldPos,
      vel,
      rotVel: new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      ),
      life: 18,
      radius: part.isWheel ? this.car.spec.wheelRadius : 0.32,
      partRef: part,
    });

    this.awardDamage(240 + Math.round(speed * 7), `Оторвано: ${part.label}`, true);
  }

  private applyImpact(
    worldPoint: THREE.Vector3,
    worldNormal: THREE.Vector3,
    impactSpeed: number,
    label: string,
    damageMultiplier = 1.0,
    isPress = false,
  ): void {
    if (impactSpeed < 2.2) return;

    const spec = this.car.spec;
    const rawDamage = (impactSpeed * 1.15 * damageMultiplier) / spec.strength;
    const clampedDamage = Math.min(68, Math.max(2, rawDamage));
    this.integrity = Math.max(0, this.integrity - clampedDamage);

    _invQuat.copy(this.car.root.quaternion).invert();
    const localPoint = worldPoint.clone().sub(this.carPos).applyQuaternion(_invQuat);
    const localDir = worldNormal.clone().applyQuaternion(_invQuat).normalize();
    const deformMoved = this.car.deform(localPoint, localDir, impactSpeed * damageMultiplier, isPress ? 2.5 : 1.85);

    if (localPoint.z < -spec.length * 0.15) {
      this.frontDamage += clampedDamage * 1.15;
      this.engineTemp += clampedDamage * 0.85 * spec.heatRate;
    }

    // Suspension slam + dramatic pitch/roll kick!
    this.susVel -= Math.min(6.5, impactSpeed * 0.16);
    if (impactSpeed > 14 && !isPress) {
      this.carPitchVel += localPoint.z < 0 ? 1.8 : -1.8;
      this.carRollVel += localPoint.x < 0 ? -2.4 : 2.4;
    }

    const timeScale = this.slowMo ? 0.25 : 1.0;
    const intensityNorm = Math.min(1, impactSpeed / 36);
    this.shakeIntensity = Math.min(1.6, this.shakeIntensity + intensityNorm * 0.85);
    this.impactFlash = Math.min(0.85, this.impactFlash + intensityNorm * 0.65);
    this.chromaAmount = Math.min(0.018, this.chromaAmount + intensityNorm * 0.014);
    this.fovPunch = Math.min(11, this.fovPunch + intensityNorm * 8.5);

    // Hitstop freeze frame on juicy heavy hits!
    if (impactSpeed > 22 && !this.slowMo) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
    }

    this.sound.playCrash(intensityNorm, timeScale);
    this.emitSparkBurst(worldPoint, Math.min(34, 8 + Math.floor(impactSpeed * 0.7)), 0.8 + intensityNorm * 1.0);
    this.emitShards3D(worldPoint, Math.min(14, 4 + Math.floor(impactSpeed * 0.25)), false);

    if (localPoint.z < -spec.length * 0.25 && impactSpeed > 10) {
      if (this.car.breakHeadlights()) {
        this.emitShards3D(worldPoint, 10, true);
        this.sound.playGlassShatter(timeScale);
      }
    }

    if (impactSpeed > 17 || isPress || this.integrity < 45) {
      if (this.car.breakWindows()) {
        _vecA.copy(this.carPos).add(_vecB.set(0, 1.4, 0));
        this.emitShards3D(_vecA, 18, true);
        this.sound.playGlassShatter(timeScale);
        this.awardDamage(200, 'Разбиты стекла!', true);
      }
    }

    for (const part of this.car.detachables) {
      if (part.detached) continue;
      let zoneMatch = false;
      if (isPress) zoneMatch = part.zone === 'top' || part.zone === 'left' || part.zone === 'right' || part.id === 'hood';
      else if (part.zone === 'front' && localPoint.z < -spec.length * 0.12) zoneMatch = true;
      else if (part.zone === 'rear' && localPoint.z > spec.length * 0.12) zoneMatch = true;
      else if (part.zone === 'left' && localPoint.x < -spec.width * 0.2) zoneMatch = true;
      else if (part.zone === 'right' && localPoint.x > spec.width * 0.2) zoneMatch = true;
      else if (part.zone === 'top' && impactSpeed > 16) zoneMatch = true;
      else if (part.zone === 'wheel' && impactSpeed > 20) {
        if (localPoint.distanceTo(part.basePos) < 2.0) zoneMatch = true;
      }
      if (zoneMatch) {
        part.hp -= clampedDamage * 1.18;
        if (part.hp <= 0) this.detachPart(part, worldNormal, impactSpeed);
      }
    }

    const cashEarned = Math.round(impactSpeed * 16 * damageMultiplier + deformMoved * 280);
    if (cashEarned > 45) this.awardDamage(cashEarned, label, true);
    if (this.integrity <= 0 && !this.exploded) this.triggerExplosion();
  }

  private triggerExplosion(): void {
    if (this.exploded) return;
    this.exploded = true;
    this.integrity = 0;
    this.engineState = 'exploded';
    this.engineTemp = Math.max(this.engineTemp, 165);
    this.sirenOn = false;

    const timeScale = this.slowMo ? 0.25 : 1.0;
    this.sound.playExplosion(timeScale);
    this.shakeIntensity = 2.0;
    this.impactFlash = 0.95;
    this.chromaAmount = 0.025;
    this.fovPunch = 14;
    if (!this.slowMo) this.hitstopTimer = 0.085;
    this.car.applyChar(1.0);
    this.car.breakWindows();
    this.car.breakHeadlights();

    this.carVel.y = Math.max(this.carVel.y, 14.5);
    this.carVel.x += (Math.random() - 0.5) * 11;
    this.carVel.z += (Math.random() - 0.5) * 11;
    this.carAngVelYaw += (Math.random() - 0.5) * 7;
    this.carPitchVel += (Math.random() - 0.5) * 10;
    this.carRollVel += (Math.random() > 0.5 ? 1 : -1) * 9;
    this.grounded = false;

    for (const part of this.car.detachables) {
      if (!part.detached && Math.random() < 0.78) {
        _vecA.set(Math.random() - 0.5, 0.85, Math.random() - 0.5).normalize();
        this.detachPart(part, _vecA, 42);
      }
    }

    this.explosionLight.position.copy(this.carPos).add(_vecA.set(0, 2.4, 0));
    this.explosionLight.intensity = 160;

    for (let i = 0; i < 42; i++) {
      _vecA.set((Math.random() - 0.5) * 20, 3.5 + Math.random() * 15, (Math.random() - 0.5) * 20);
      const isFire = i < 24;
      this.spawnParticle(
        isFire ? 'fire' : 'smoke',
        this.carPos.clone().add(_vecB.set((Math.random() - 0.5) * 1.8, 1.0, (Math.random() - 0.5) * 2.0)),
        _vecA,
        isFire ? (i % 2 === 0 ? 0xff7a1a : 0xffe066) : 0x161920,
        isFire ? 1.6 : 1.8,
        isFire ? 5.0 : 6.8,
        isFire ? 0.65 + Math.random() * 0.45 : 1.7 + Math.random() * 1.3,
        isFire ? 3.5 : 1.8,
      );
    }
    this.emitSparkBurst(this.carPos.clone().add(_vecA.set(0, 1.2, 0)), 42, 1.6);
    this.emitShards3D(this.carPos.clone().add(_vecA.set(0, 1.2, 0)), 22, false);
    this.awardDamage(1400, 'ВЗРЫВ ДВИГАТЕЛЯ!', true);
    this.emitHud();
  }

  private updatePhysics(dt: number): void {
    const spec = this.car.spec;
    const throttle = !this.exploded && !this.garagePaused && (this.keys['KeyW'] || this.keys['ArrowUp'] || this.virtualInput.throttle);
    const brake = !this.exploded && !this.garagePaused && (this.keys['KeyS'] || this.keys['ArrowDown'] || this.virtualInput.brake);
    const left = !this.exploded && !this.garagePaused && (this.keys['KeyA'] || this.keys['ArrowLeft'] || this.virtualInput.left);
    const right = !this.exploded && !this.garagePaused && (this.keys['KeyD'] || this.keys['ArrowRight'] || this.virtualInput.right);
    const handbrake = !this.garagePaused && (this.keys['Space'] || this.virtualInput.handbrake);
    const wantNitro = !this.exploded && !this.garagePaused && (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.virtualInput.nitro);

    const isNitro = wantNitro && this.nitro > 1.5 && (throttle || Math.hypot(this.carVel.x, this.carVel.z) > 2);
    this.isNitroActive = isNitro;
    if (isNitro) {
      this.nitro = Math.max(0, this.nitro - 25 * dt);
      this.engineTemp += 9.0 * spec.heatRate * dt;
      this.chromaAmount = Math.max(this.chromaAmount, 0.0045);
    } else {
      this.nitro = Math.min(100, this.nitro + 13 * dt);
    }

    const missingWheels = this.car.detachables.filter((p) => p.isWheel && p.detached).length;
    const wheelGripFactor = Math.max(0.32, 1 - missingWheels * 0.22);

    _fwd.set(-Math.sin(this.carYaw), 0, -Math.cos(this.carYaw));
    _right.set(Math.cos(this.carYaw), 0, -Math.sin(this.carYaw));
    let fwdSpeed = this.carVel.x * _fwd.x + this.carVel.z * _fwd.z;
    let latSpeed = this.carVel.x * _right.x + this.carVel.z * _right.z;
    const horizSpeed = Math.hypot(this.carVel.x, this.carVel.z);

    // Gear & RPM telemetry
    if (fwdSpeed < -0.8) {
      this.currentGear = 'R';
      this.currentRpmNorm = Math.min(1, 0.28 + Math.abs(fwdSpeed) / 18);
    } else {
      const ratio = Math.min(1.05, Math.max(0, horizSpeed / spec.maxSpeed));
      const g = Math.min(6, Math.max(1, Math.floor(ratio * 5.8) + 1));
      this.currentGear = String(g);
      const gearBand = (ratio * 5.8) % 1;
      this.currentRpmNorm = Math.min(1, 0.24 + gearBand * 0.68 + (throttle ? 0.14 : 0) + (isNitro ? 0.16 : 0));
    }

    const targetSteer = (left ? 1 : 0) - (right ? 1 : 0);
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer * 0.56, 11, dt);

    if (this.grounded && !this.flipped) {
      const topSpeed = spec.maxSpeed * (isNitro ? spec.nitroMaxSpeedMult : 1.0) * (missingWheels > 1 ? 0.65 : 1.0);
      const accel = spec.accel + (isNitro ? spec.nitroPower : 0);
      if (throttle) {
        if (fwdSpeed < topSpeed) fwdSpeed += accel * wheelGripFactor * dt;
        if (horizSpeed > spec.maxSpeed * 0.72) this.engineTemp += (3.8 + (this.frontDamage / 30) * 5.0) * spec.heatRate * dt;
      } else if (brake) {
        if (fwdSpeed > 1.2) fwdSpeed = Math.max(0, fwdSpeed - spec.brakeForce * dt);
        else if (fwdSpeed > -20) fwdSpeed -= spec.accel * 0.72 * dt;
      } else {
        fwdSpeed *= Math.max(0, 1 - 0.85 * dt);
      }

      if (handbrake) fwdSpeed *= Math.max(0, 1 - 3.6 * dt);

      const speedFactor = Math.min(1, Math.abs(fwdSpeed) / 7.2);
      const reverseDir = fwdSpeed >= -0.2 ? 1 : -1;
      const desiredYawRate = targetSteer * spec.turnSpeed * speedFactor * reverseDir * (handbrake ? 1.52 : 1.0);
      this.carAngVelYaw = THREE.MathUtils.damp(this.carAngVelYaw, desiredYawRate, 9.0, dt);
      this.carYaw += this.carAngVelYaw * dt;

      latSpeed *= Math.max(0, 1 - (handbrake ? 1.9 : 7.8 * wheelGripFactor) * dt);

      _fwd.set(-Math.sin(this.carYaw), 0, -Math.cos(this.carYaw));
      _right.set(Math.cos(this.carYaw), 0, -Math.sin(this.carYaw));
      this.carVel.x = _fwd.x * fwdSpeed + _right.x * latSpeed;
      this.carVel.z = _fwd.z * fwdSpeed + _right.z * latSpeed;

      // Sparks if dragging with missing wheel!
      if (missingWheels > 0 && horizSpeed > 8 && Math.random() < 0.35) {
        _vecA.set(this.carPos.x, this.carPos.y + 0.14, this.carPos.z);
        this.emitSparkBurst(_vecA, 2, 0.45);
      }
    } else if (this.flipped && this.grounded) {
      // Scraping upside-down across asphalt!
      this.carVel.x *= Math.max(0, 1 - 2.4 * dt);
      this.carVel.z *= Math.max(0, 1 - 2.4 * dt);
      if (horizSpeed > 3 && Math.random() < 0.55) {
        _vecA.set(this.carPos.x, this.carPos.y + 0.2, this.carPos.z);
        this.emitSparkBurst(_vecA, 4, 0.6);
      }
    } else {
      // Airborne drag + tumbling physics!
      this.carVel.x *= Math.max(0, 1 - 0.12 * dt);
      this.carVel.z *= Math.max(0, 1 - 0.12 * dt);
      this.carYaw += this.carAngVelYaw * dt;
      this.carAngVelYaw *= Math.max(0, 1 - 1.1 * dt);
      this.carPitch += this.carPitchVel * dt;
      this.carRoll += this.carRollVel * dt;
      this.carPitchVel *= Math.max(0, 1 - 0.65 * dt);
      this.carRollVel *= Math.max(0, 1 - 0.65 * dt);
    }

    // Gravity
    this.carVel.y -= 24.5 * dt;
    this.carPos.addScaledVector(this.carVel, dt);

    // Check Abyss Jump Stunt Bonus!
    if (
      !this.grounded && !this.abyssJumpAwarded &&
      this.carPos.y > 4.2 &&
      this.carPos.z < this.arena.abyssRect.maxZ &&
      this.carPos.z > this.arena.abyssRect.minZ &&
      Math.abs(this.carPos.x) < 12
    ) {
      this.abyssJumpAwarded = true;
      this.awardDamage(550, 'Прыжок через пропасть!', true);
    }

    // Ground & Ramp Height Query
    const groundY = this.arena.groundHeightAt(this.carPos.x, this.carPos.z);
    if (groundY !== null) {
      if (this.carPos.y <= groundY + 0.08 && this.carVel.y <= 1.2) {
        if (!this.grounded && this.airTime > 0.3) {
          const dropSpeed = Math.abs(this.carVel.y);
          this.susVel -= Math.min(8, dropSpeed * 0.48);
          if (dropSpeed > 8.5) {
            _vecA.set(this.carPos.x, groundY + 0.35, this.carPos.z);
            this.applyImpact(_vecA, _up, dropSpeed * 1.15, 'Жесткое приземление', 0.72);
          }
          // Detect upside-down landing
          const normRoll = Math.abs(((this.carRoll + Math.PI) % (Math.PI * 2)) - Math.PI);
          const normPitch = Math.abs(((this.carPitch + Math.PI) % (Math.PI * 2)) - Math.PI);
          this.flipped = normRoll > 1.85 || normPitch > 1.85;
          if (this.flipped) {
            this.carRoll = Math.PI * Math.sign(this.carRoll || 1);
            this.carRollVel = 0;
            this.carPitchVel = 0;
          }
          this.abyssJumpAwarded = false;
        }
        this.carPos.y = groundY;
        if (this.grounded && groundY > 0.1 && horizSpeed > 6 && !this.flipped) {
          const nextG = this.arena.groundHeightAt(this.carPos.x + this.carVel.x * 0.06, this.carPos.z + this.carVel.z * 0.06);
          if (nextG !== null && nextG > groundY) {
            const rampSlope = (nextG - groundY) / (horizSpeed * 0.06);
            this.carVel.y = Math.max(this.carVel.y, Math.min(22, horizSpeed * rampSlope));
          } else if (nextG === null || nextG < groundY - 0.8) {
            this.carVel.y = Math.max(this.carVel.y, Math.min(20, horizSpeed * 0.36 + 3.8));
            this.grounded = false;
            this.airTime = 0;
          }
        }
        if (this.carVel.y < 0 || groundY <= 0.1) {
          this.carVel.y = 0;
          this.grounded = true;
          this.airTime = 0;
        }
      } else {
        this.grounded = false;
        this.airTime += dt;
      }
    } else {
      this.grounded = false;
      this.airTime += dt;
      if (this.carPos.y < -12 && !this.inAbyss) {
        this.inAbyss = true;
        this.awardDamage(700, 'Падение в пропасть!', true);
      }
      if (this.carPos.y < -25.2) {
        this.carPos.y = -25.2;
        if (Math.abs(this.carVel.y) > 6) {
          this.applyImpact(this.carPos.clone(), _up, Math.abs(this.carVel.y) * 1.6, 'Дно пропасти!', 1.4);
          this.carVel.y = Math.abs(this.carVel.y) * 0.28;
        } else {
          this.carVel.y = 0;
        }
        this.carVel.x *= Math.max(0, 1 - 4.5 * dt);
        this.carVel.z *= Math.max(0, 1 - 4.5 * dt);
      }
    }

    // Spring-Damper Vertical Suspension
    const springK = 140;
    const dampC = 14;
    const accSus = -springK * this.susY - dampC * this.susVel;
    this.susVel += accSus * dt;
    this.susY = THREE.MathUtils.clamp(this.susY + this.susVel * dt, -0.22, 0.22);
    this.car.chassisGroup.position.y = spec.rideHeight + this.susY;

    // Suspension pitch/roll while upright & grounded
    if (this.grounded && !this.flipped) {
      let targetPitch = 0;
      if (throttle || isNitro) targetPitch = isNitro ? 0.068 : 0.036;
      else if (brake) targetPitch = -0.065;
      const aheadG = this.arena.groundHeightAt(this.carPos.x + _fwd.x * 1.6, this.carPos.z + _fwd.z * 1.6);
      const behindG = this.arena.groundHeightAt(this.carPos.x - _fwd.x * 1.6, this.carPos.z - _fwd.z * 1.6);
      if (aheadG !== null && behindG !== null && Math.abs(aheadG - behindG) > 0.05) {
        targetPitch += Math.atan2(aheadG - behindG, 3.2);
      }
      const targetRoll = THREE.MathUtils.clamp(-latSpeed * 0.016 - this.carAngVelYaw * 0.05, -0.2, 0.2);
      this.carPitch = THREE.MathUtils.damp(this.carPitch, targetPitch, 9.5, dt);
      this.carRoll = THREE.MathUtils.damp(this.carRoll, targetRoll, 9.5, dt);
      this.carPitchVel *= 0.85;
      this.carRollVel *= 0.85;
      this.camDutch = THREE.MathUtils.damp(this.camDutch, -this.carAngVelYaw * 0.025, 6, dt);
    } else {
      this.camDutch = THREE.MathUtils.damp(this.camDutch, 0, 5, dt);
    }

    // Dynamic hood hinge lift when front damaged!
    if (this.frontDamage > 8) {
      const targetLift = Math.min(0.68, ((this.frontDamage - 8) / 55) * 0.68);
      const wobble = Math.sin(this.elapsed * 22) * Math.min(0.05, horizSpeed * 0.002);
      this.car.setHoodDamageAngle(targetLift + Math.abs(wobble));
    }

    // Brake disc molten glow & bright taillights!
    this.car.setBrakeGlow((brake && fwdSpeed > 2) || (handbrake && horizSpeed > 4) ? 1 : 0);

    // Apply Transform
    this.car.root.position.copy(this.carPos);
    this.car.root.rotation.order = 'YXZ';
    this.car.root.rotation.set(this.carPitch, this.carYaw, this.carRoll);

    // Wheels
    this.wheelSpin += (fwdSpeed / Math.max(0.2, spec.wheelRadius)) * dt;
    this.car.wheelPivots.forEach((pivot, i) => {
      if (this.car.detachables.find((p) => p.wheelIndex === i && p.detached)) return;
      if (i < 2) pivot.rotation.y = this.steerAngle;
      this.car.wheelMeshes[i].rotation.x = -this.wheelSpin;
    });

    // Nitro flames
    this.car.nitroFlames.forEach((flame) => {
      flame.visible = isNitro;
      if (isNitro) {
        flame.scale.set(0.9 + Math.random() * 0.3, 0.9 + Math.random() * 0.3, 0.85 + Math.random() * 0.78);
      }
    });

    // Tire skid marks & drift smoke
    const skidIntensity = this.grounded && !this.flipped
      ? Math.min(1, (Math.abs(latSpeed) > 3.0 ? (Math.abs(latSpeed) - 3.0) / 8.5 : 0) + (handbrake && horizSpeed > 4 ? 0.9 : 0))
      : 0;
    this.skidTimer -= dt;
    if (skidIntensity > 0.2 && this.skidTimer <= 0) {
      this.skidTimer = 0.04;
      const rearZ = spec.wheelBase / 2;
      const halfT = spec.trackWidth / 2;
      ([-halfT, halfT] as const).forEach((ox) => {
        _rearWorld.set(ox, 0, rearZ).applyAxisAngle(_up, this.carYaw).add(this.carPos);
        this.addSkidMark(_rearWorld, this.carYaw);
      });
      if (Math.random() < 0.78) {
        _rearWorld.set((Math.random() - 0.5) * spec.trackWidth, 0.22, rearZ).applyAxisAngle(_up, this.carYaw).add(this.carPos);
        this.spawnParticle('smoke', _rearWorld, _vecA.set((Math.random() - 0.5) * 1.2, 1.8, (Math.random() - 0.5) * 1.2), 0xa8b5c8, 0.45, 1.65, 0.62);
      }
    }

    // Engine Heat / Smoke / Fire
    const ambientTemp = 68 + this.frontDamage * 0.55;
    if (!this.exploded) {
      if (this.engineTemp > ambientTemp) this.engineTemp = Math.max(ambientTemp, this.engineTemp - 3.0 * dt);
      else this.engineTemp = Math.min(ambientTemp, this.engineTemp + 1.5 * dt);
      if (this.engineTemp >= 122) {
        this.engineTemp += 2.3 * dt;
        this.integrity = Math.max(0, this.integrity - 3.4 * dt);
      }
      if (this.engineTemp >= 150 || this.integrity <= 0) this.triggerExplosion();
    }

    if (this.exploded) this.engineState = 'exploded';
    else if (this.engineTemp >= 122) this.engineState = 'fire';
    else if (this.engineTemp >= 98) this.engineState = 'overheat';
    else if (this.engineTemp >= 84) this.engineState = 'warm';
    else this.engineState = 'normal';

    _hoodWorld.set(0, spec.rideHeight + spec.bodyHeight + 0.14, -spec.length * 0.34)
      .applyQuaternion(this.car.root.quaternion)
      .add(this.carPos);

    this.smokeTimer -= dt;
    if ((this.engineState === 'overheat' || this.engineState === 'fire' || this.engineState === 'exploded') && this.smokeTimer <= 0) {
      this.smokeTimer = this.engineState === 'fire' ? 0.05 : 0.085;
      const isDark = this.engineState === 'fire' || this.engineState === 'exploded';
      this.spawnParticle(
        'smoke',
        _hoodWorld.clone().add(_vecA.set((Math.random() - 0.5) * 0.55, 0, (Math.random() - 0.5) * 0.45)),
        _vecB.set((Math.random() - 0.5) * 1.6, 3.0 + Math.random() * 2.4, (Math.random() - 0.5) * 1.6),
        isDark ? 0x1a1d24 : 0xdbe4ee, 0.6, 2.5, 1.2 + Math.random() * 0.6, 1.2,
      );
    }

    this.fireTimer -= dt;
    if ((this.engineState === 'fire' || this.engineState === 'exploded') && this.fireTimer <= 0) {
      this.fireTimer = this.exploded ? 0.075 : 0.04;
      this.spawnParticle(
        'fire',
        _hoodWorld.clone().add(_vecA.set((Math.random() - 0.5) * 0.65, 0, (Math.random() - 0.5) * 0.55)),
        _vecB.set((Math.random() - 0.5) * 1.4, 3.4 + Math.random() * 2.2, (Math.random() - 0.5) * 1.4),
        Math.random() > 0.35 ? 0xff6b00 : 0xffe055, 0.6, 1.7, 0.42 + Math.random() * 0.2, 2.4,
      );
    }

    // Police lightbar flashing
    if (this.car.policeLights) {
      this.policeFlashPhase += dt * 12;
      const active = this.sirenOn && !this.exploded;
      const flashA = active && Math.sin(this.policeFlashPhase) > 0;
      const flashB = active && Math.sin(this.policeFlashPhase) <= 0;
      this.car.policeLights.redMat.emissiveIntensity = flashA ? 7.0 : 0.3;
      this.car.policeLights.blueMat.emissiveIntensity = flashB ? 7.0 : 0.3;
      this.car.policeLights.leftLight.intensity = flashA ? 36 : 0;
      this.car.policeLights.rightLight.intensity = flashB ? 36 : 0;
    }

    this.checkCollisions(dt);

    const engineBase = spec.id === 'titan_4x4' ? 42 : spec.id === 'neon_gt' ? 68 : spec.id === 'flux_police' ? 58 : 50;
    this.sound.update(
      dt,
      horizSpeed / spec.maxSpeed,
      this.currentRpmNorm,
      parseInt(this.currentGear, 10) || 1,
      throttle,
      isNitro,
      skidIntensity,
      this.slowMo ? 0.25 : 1.0,
      engineBase,
      !this.exploded,
      this.sirenOn && spec.hasSiren,
    );
  }

  private checkCollisions(dt: number): void {
    const spec = this.car.spec;
    const carRadius = Math.max(spec.width * 0.52, spec.length * 0.42);
    if (this.collisionCooldown > 0) this.collisionCooldown -= dt;
    if (this.spikeCooldown > 0) this.spikeCooldown -= dt;
    if (this.pressCrushCooldown > 0) this.pressCrushCooldown -= dt;

    // 0. Speed Boost Pads!
    if (this.grounded) {
      for (const bp of this.arena.boostPads) {
        if (bp.cooldown > 0) continue;
        if (this.carPos.x > bp.minX && this.carPos.x < bp.maxX && this.carPos.z > bp.minZ && this.carPos.z < bp.maxZ) {
          bp.cooldown = 1.4;
          this.carVel.x += bp.dirX * 26;
          this.carVel.z += bp.dirZ * 26;
          this.nitro = Math.min(100, this.nitro + 35);
          this.fovPunch = Math.max(this.fovPunch, 9.5);
          this.chromaAmount = Math.max(this.chromaAmount, 0.01);
          this.sound.playBoostPad();
          this.awardDamage(120, 'Ускоритель FLUX!', true);
        }
      }
    }

    // 1. Solid Walls
    for (const box of this.arena.solidBoxes) {
      if (this.carPos.y > box.maxY || this.carPos.y + 1.5 < box.minY) continue;
      const closestX = THREE.MathUtils.clamp(this.carPos.x, box.minX, box.maxX);
      const closestZ = THREE.MathUtils.clamp(this.carPos.z, box.minZ, box.maxZ);
      const dx = this.carPos.x - closestX;
      const dz = this.carPos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < carRadius * carRadius) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        this.carPos.x += nx * (carRadius - dist);
        this.carPos.z += nz * (carRadius - dist);
        const vn = this.carVel.x * nx + this.carVel.z * nz;
        if (vn < 0) {
          const impactSpeed = -vn;
          const bounce = box.bounce ?? 0.25;
          this.carVel.x -= (1 + bounce) * vn * nx;
          this.carVel.z -= (1 + bounce) * vn * nz;
          this.carVel.x *= 0.7;
          this.carVel.z *= 0.7;
          if (impactSpeed > 2.8 && this.collisionCooldown <= 0) {
            this.collisionCooldown = 0.14;
            _vecA.set(closestX, this.carPos.y + 0.75, closestZ);
            _vecB.set(nx, 0, nz);
            this.applyImpact(_vecA, _vecB, impactSpeed, `Удар: ${box.label}`, 1.0);
          }
        }
      }
    }

    // 2. Giant Hydraulic Press Crush!
    const p = this.arena.press;
    if (
      Math.abs(this.carPos.x - p.cx) < p.width / 2 + spec.width * 0.2 &&
      Math.abs(this.carPos.z - p.cz) < p.depth / 2 + spec.length * 0.2
    ) {
      const carTopY = this.carPos.y + spec.rideHeight + spec.bodyHeight + spec.cabinHeight;
      if (p.ramBottomY < carTopY && this.pressCrushCooldown <= 0) {
        this.pressCrushCooldown = 0.26;
        _vecA.set(this.carPos.x, carTopY - 0.1, this.carPos.z);
        _vecB.set(0, -1, 0);
        this.applyImpact(_vecA, _vecB, 30, 'Гидравлический пресс!', 1.15, true);
        this.carVel.multiplyScalar(0.3);
        this.carPos.y = Math.max(0, Math.min(this.carPos.y, p.ramBottomY - 0.35));
      }
    }

    // 3. Rotating Pendulum Hammers (Can flip & barrel-roll the car!)
    for (const pend of this.arena.pendulums) {
      const dist = this.carPos.distanceTo(pend.headWorldPos);
      if (dist < carRadius + pend.radius * 0.85 && this.elapsed - pend.lastHitTime > 0.45) {
        pend.lastHitTime = this.elapsed;
        _vecB.copy(this.carPos).sub(pend.headWorldPos);
        _vecB.y = 0.35;
        _vecB.normalize();
        const knock = 28 / (spec.mass / 1200);
        this.carVel.addScaledVector(_vecB, knock);
        this.carVel.y = Math.max(this.carVel.y, 7.2);
        this.grounded = false;
        this.carAngVelYaw += (Math.random() > 0.5 ? 1 : -1) * 5.2;
        this.carRollVel += (Math.random() > 0.5 ? 1 : -1) * 7.8;
        this.carPitchVel += (Math.random() - 0.5) * 4.5;
        _vecA.copy(pend.headWorldPos).lerp(this.carPos, 0.5);
        this.applyImpact(_vecA, _vecB, 38, 'Удар молотом-маятником!', 1.4);
      }
    }

    // 4. Spike Strips
    const speed = Math.hypot(this.carVel.x, this.carVel.z);
    if (this.grounded && speed > 4 && this.spikeCooldown <= 0) {
      for (const s of this.arena.spikeStrips) {
        if (this.carPos.x > s.minX && this.carPos.x < s.maxX && this.carPos.z > s.minZ && this.carPos.z < s.maxZ) {
          this.spikeCooldown = 0.36;
          this.carVel.x *= 0.8;
          this.carVel.z *= 0.8;
          _vecA.set(this.carPos.x, 0.22, this.carPos.z);
          this.emitSparkBurst(_vecA, 18, 0.9);
          this.integrity = Math.max(0, this.integrity - 6 / spec.strength);
          this.sound.playCrash(0.45, this.slowMo ? 0.25 : 1.0);
          this.awardDamage(150, 'Шипы на дороге!', true);
          const intactWheel = this.car.detachables.find((w) => w.isWheel && !w.detached);
          if (intactWheel) {
            intactWheel.hp -= 24;
            if (intactWheel.hp <= 0) this.detachPart(intactWheel, _up, speed);
          }
          if (this.integrity <= 0) this.triggerExplosion();
          break;
        }
      }
    }

    // 5. Destructible Props
    for (const pr of this.arena.props) {
      if (pr.shattered || pr.hitCooldown > 0) continue;
      if (this.carPos.y > pr.pos.y + pr.height + 0.6 || this.carPos.y + 1.8 < pr.pos.y - pr.height) continue;
      const dx = pr.pos.x - this.carPos.x;
      const dz = pr.pos.z - this.carPos.z;
      const minD = carRadius + pr.radius * 0.72;
      if (dx * dx + dz * dz < minD * minD) {
        pr.hitCooldown = 0.35;
        if (pr.isGlass) {
          pr.shattered = true;
          pr.mesh.visible = false;
          this.emitShards3D(pr.pos, 24, true);
          this.sound.playGlassShatter(this.slowMo ? 0.25 : 1.0);
          this.awardDamage(180 + Math.round(speed * 3), 'Разбита стеклянная стена!', true);
        } else {
          pr.active = true;
          const dist = Math.hypot(dx, dz) || 0.001;
          pr.vel.set(
            this.carVel.x * 1.18 + (dx / dist) * (7 + speed * 0.38),
            5.0 + Math.random() * 6.0,
            this.carVel.z * 1.18 + (dz / dist) * (7 + speed * 0.38),
          );
          pr.rotVel.set((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16);
          if (speed > 7) {
            this.sound.playCrash(Math.min(0.45, speed / 52), this.slowMo ? 0.25 : 1.0);
            this.awardDamage(55 + Math.round(speed * 1.6), 'Сбито препятствие', true);
          }
        }
      }
    }
  }

  private updateFx(dt: number, realDt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      p.vel.y += p.gravity * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.sprite.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, t));
      (p.sprite.material as THREE.SpriteMaterial).opacity = (p.kind === 'smoke' ? 0.52 : 0.96) * (1 - t);
    }

    for (const sh of this.shards) {
      if (!sh.active) continue;
      sh.life -= dt;
      sh.vel.y -= 24 * dt;
      sh.pos.addScaledVector(sh.vel, dt);
      sh.mesh.position.copy(sh.pos);
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      sh.mesh.rotation.z += sh.rotVel.z * dt;
      if (sh.pos.y < 0.08) {
        sh.pos.y = 0.08;
        sh.vel.y = Math.abs(sh.vel.y) > 1.5 ? sh.vel.y * -0.45 : 0;
        sh.vel.x *= Math.max(0, 1 - 4.0 * dt);
        sh.vel.z *= Math.max(0, 1 - 4.0 * dt);
      }
      if (sh.life <= 0) {
        sh.active = false;
        sh.mesh.visible = false;
      }
    }

    for (let i = this.debrisList.length - 1; i >= 0; i--) {
      const d = this.debrisList[i];
      d.life -= dt;
      d.vel.y -= 23.5 * dt;
      d.pos.addScaledVector(d.vel, dt);
      d.obj.position.copy(d.pos);
      d.obj.rotation.x += d.rotVel.x * dt;
      d.obj.rotation.y += d.rotVel.y * dt;
      d.obj.rotation.z += d.rotVel.z * dt;
      if (d.pos.y < d.radius) {
        d.pos.y = d.radius;
        if (Math.abs(d.vel.y) > 2.2) {
          d.vel.y *= -0.42;
          this.emitSparkBurst(d.pos, 3, 0.35);
        } else {
          d.vel.y = 0;
        }
        d.vel.x *= Math.max(0, 1 - 2.8 * dt);
        d.vel.z *= Math.max(0, 1 - 2.8 * dt);
        d.rotVel.multiplyScalar(Math.max(0, 1 - 3.0 * dt));
      }
      if (d.life <= 0) {
        d.obj.visible = false;
        this.debrisList.splice(i, 1);
      }
    }

    if (this.explosionLight.intensity > 0) this.explosionLight.intensity = Math.max(0, this.explosionLight.intensity - 115 * realDt);
    if (this.comboTimer > 0) {
      this.comboTimer -= realDt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.combo = 1;
      }
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= realDt;
      if (this.toastTimer <= 0) this.lastToast = null;
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - 2.8 * realDt);
    this.impactFlash = Math.max(0, this.impactFlash - 2.6 * realDt);
    this.chromaAmount = Math.max(0, this.chromaAmount - 0.032 * realDt);
    this.fovPunch = Math.max(0, this.fovPunch - 18 * realDt);

    if (this.chromaPass) {
      this.chromaPass.uniforms['amount'].value = this.chromaAmount;
    }
  }

  private updateCamera(realDt: number): void {
    const horizSpeed = Math.hypot(this.carVel.x, this.carVel.z);
    const targetFov =
      (this.cameraMode === 'hood' ? (this.isNitroActive ? 84 : 74)
        : this.cameraMode === 'cinema' ? 52
        : this.isNitroActive ? 76
        : 60 + Math.min(9, horizSpeed * 0.15)) + this.fovPunch;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, realDt);
    this.camera.updateProjectionMatrix();

    if (this.cameraMode === 'chase') {
      const airPull = this.grounded ? 0 : 2.2;
      const dist = 8.4 + Math.min(3.2, horizSpeed * 0.05) + airPull + (this.isNitroActive ? 1.1 : 0);
      const height = 3.5 + Math.min(1.0, this.car.spec.bodyHeight * 0.78) + airPull * 0.45;
      _camTargetPos.set(
        this.carPos.x + Math.sin(this.carYaw) * dist,
        this.carPos.y + height,
        this.carPos.z + Math.cos(this.carYaw) * dist,
      );
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, 7.2, realDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, 6.8, realDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, 7.2, realDt);
      _camLookAt.set(
        this.carPos.x - Math.sin(this.carYaw) * 3.4,
        this.carPos.y + 1.2,
        this.carPos.z - Math.cos(this.carYaw) * 3.4,
      );
      this.camera.lookAt(_camLookAt);
      this.camera.rotation.z += this.camDutch;
    } else if (this.cameraMode === 'hood') {
      _vecA.set(0, this.car.spec.rideHeight + this.car.spec.bodyHeight + 0.56, -0.35)
        .applyQuaternion(this.car.root.quaternion)
        .add(this.carPos);
      this.camera.position.copy(_vecA);
      _vecB.set(0, this.car.spec.rideHeight + this.car.spec.bodyHeight + 0.35, -18)
        .applyQuaternion(this.car.root.quaternion)
        .add(this.carPos);
      this.camera.lookAt(_vecB);
    } else if (this.cameraMode === 'cinema') {
      // Dramatic low action tracking shot from front-side!
      const sideAngle = this.carYaw + Math.PI * 0.72 + Math.sin(this.elapsed * 0.45) * 0.25;
      _camTargetPos.set(
        this.carPos.x + Math.sin(sideAngle) * 7.8,
        Math.max(1.25, this.carPos.y + 1.75),
        this.carPos.z + Math.cos(sideAngle) * 7.8,
      );
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, 4.5, realDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, 4.5, realDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, 4.5, realDt);
      _camLookAt.copy(this.carPos).add(_vecA.set(0, 0.9, 0));
      this.camera.lookAt(_camLookAt);
    } else {
      _vecC.copy(this.carPos).add(_vecA.set(0, 1.1, 0));
      const deltaTarget = _vecB.copy(_vecC).sub(this.controls.target);
      this.controls.target.addScaledVector(deltaTarget, Math.min(1, 8 * realDt));
      this.camera.position.addScaledVector(deltaTarget, Math.min(1, 8 * realDt));
      this.controls.update();
    }

    if (this.shakeIntensity > 0.005) {
      const s = this.shakeIntensity * 0.42;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }

    this.keyLight.position.set(this.carPos.x + 38, this.carPos.y + 66, this.carPos.z + 44);
    this.keyLight.target.position.copy(this.carPos);
  }

  private emitHud(): void {
    const speedKmh = Math.round(Math.hypot(this.carVel.x, this.carVel.z) * 3.6);
    const detachedCount = this.car.detachables.filter((p) => p.detached).length;
    this.onHudUpdate({
      speedKmh,
      rpmNorm: this.currentRpmNorm,
      gear: this.currentGear,
      engineTemp: Math.round(this.engineTemp),
      engineState: this.engineState,
      integrity: Math.round(this.integrity),
      nitro: Math.round(this.nitro),
      cash: this.progress.cash,
      sessionDamage: this.sessionDamage,
      combo: this.combo,
      comboProgress: Math.min(1, this.comboTimer / 4.2),
      cameraMode: this.cameraMode,
      slowMo: this.slowMo,
      muted: this.sound.isMuted(),
      sirenOn: this.sirenOn && this.car.spec.hasSiren,
      inAbyss: this.inAbyss,
      flipped: this.flipped,
      isNitroActive: this.isNitroActive,
      impactFlash: this.impactFlash,
      activeVehicleId: this.car.spec.id,
      unlockedVehicles: [...this.progress.unlockedVehicles],
      detachedCount,
      lastToast: this.lastToast ? { ...this.lastToast } : null,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const realDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    // Brief dramatic hitstop freeze-frame on massive impacts!
    let timeScale = this.slowMo ? 0.25 : 1.0;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= realDt;
      timeScale = 0.06;
    }
    const simDt = realDt * timeScale;
    this.elapsed += simDt;

    this.arena.update(simDt, this.elapsed, () => {
      this.pressPosHelper.set(this.arena.press.cx, 0, this.arena.press.cz);
      if (this.carPos.distanceTo(this.pressPosHelper) < 40) {
        this.sound.playPressThud();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.34);
      }
    });
    this.updatePhysics(simDt);
    this.updateFx(simDt, realDt);
    this.updateCamera(realDt);

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudThrottle += realDt;
    if (this.hudThrottle >= 0.065) {
      this.hudThrottle = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerdown', this.handleUnlockAudio);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.controls.dispose();
    this.sound.dispose();
    this.car.dispose();
    this.arena.dispose();
    this.textures.dispose();
    this.shardGeo.dispose();
    this.shardGlassMat.dispose();
    this.shardMetalMat.dispose();
    this.skidGeo.dispose();
    this.skidMat.dispose();
    this.particles.forEach((p) => (p.sprite.material as THREE.Material).dispose());
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
