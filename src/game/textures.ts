import * as THREE from 'three';

export interface ProceduralTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  hazardConcreteMap: THREE.CanvasTexture;
  rampMap: THREE.CanvasTexture;
  pressPlateMap: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  particleSoftMap: THREE.CanvasTexture;
  sparkMap: THREE.CanvasTexture;
  shadowBlobMap: THREE.CanvasTexture;
  policeDoorMap: THREE.CanvasTexture;
  boostPadMap: THREE.CanvasTexture;
  runwaySignMap: THREE.CanvasTexture;
  skyDomeMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Convert a grayscale height canvas into a tangent-space normal map DataTexture
function createNormalFromHeight(heightCanvas: HTMLCanvasElement, strength = 2.0): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const [nCanvas, nCtx] = makeCanvas(w, h);
  const out = nCtx.createImageData(w, h);
  const d = out.data;

  const sample = (x: number, y: number) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz);
      const i = (y * w + x) * 4;
      d[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  nCtx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(nCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextures {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const configureTex = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    return tex;
  };

  // 1. Rich Wet FLUX Neon Asphalt Grid
  const [asphC, asphCtx] = makeCanvas(512, 512);
  const [hC, hCtx] = makeCanvas(256, 256);
  asphCtx.fillStyle = '#0b101b';
  asphCtx.fillRect(0, 0, 512, 512);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 256, 256);

  // Subtle asphalt aggregate grain + height noise
  for (let i = 0; i < 20000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 12 + Math.floor(Math.random() * 26);
    asphCtx.fillStyle = `rgb(${v},${v + 4},${v + 12})`;
    asphCtx.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const hv = 100 + Math.floor(Math.random() * 90);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  // Lab concrete panel seams (grooved into height map!)
  asphCtx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  asphCtx.lineWidth = 3;
  asphCtx.strokeRect(1.5, 1.5, 509, 509);
  hCtx.strokeStyle = '#181818';
  hCtx.lineWidth = 3;
  hCtx.strokeRect(1, 1, 254, 254);

  asphCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  asphCtx.lineWidth = 1;
  for (let g = 128; g < 512; g += 128) {
    asphCtx.beginPath();
    asphCtx.moveTo(g, 0);
    asphCtx.lineTo(g, 512);
    asphCtx.stroke();
    asphCtx.beginPath();
    asphCtx.moveTo(0, g);
    asphCtx.lineTo(512, g);
    asphCtx.stroke();
  }

  // Bright cyan crosshair corners & micro-dots
  asphCtx.strokeStyle = 'rgba(0, 240, 255, 0.52)';
  asphCtx.lineWidth = 3;
  asphCtx.beginPath();
  asphCtx.moveTo(0, 0); asphCtx.lineTo(28, 0);
  asphCtx.moveTo(0, 0); asphCtx.lineTo(0, 28);
  asphCtx.moveTo(512, 0); asphCtx.lineTo(484, 0);
  asphCtx.moveTo(0, 512); asphCtx.lineTo(0, 484);
  asphCtx.stroke();

  asphCtx.fillStyle = 'rgba(232, 121, 249, 0.35)';
  asphCtx.fillRect(252, 252, 8, 8);

  const asphaltMap = configureTex(asphC, true, 32, 32);
  const asphaltNormal = createNormalFromHeight(hC, 1.8);
  asphaltNormal.repeat.set(32, 32);
  asphaltNormal.anisotropy = maxAniso;

  // Wet puddle roughness map (dark patches = glossy mirror-like puddles!)
  const [arC, arCtx] = makeCanvas(512, 512);
  arCtx.fillStyle = '#9c9c9c';
  arCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const r = 45 + Math.random() * 110;
    const g = arCtx.createRadialGradient(px, py, 8, px, py, r);
    g.addColorStop(0, 'rgba(24,24,24,0.88)');
    g.addColorStop(0.6, 'rgba(48,48,48,0.55)');
    g.addColorStop(1, 'rgba(156,156,156,0)');
    arCtx.fillStyle = g;
    arCtx.beginPath();
    arCtx.arc(px, py, r, 0, Math.PI * 2);
    arCtx.fill();
  }
  for (let i = 0; i < 7000; i++) {
    const v = 100 + Math.floor(Math.random() * 110);
    arCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    arCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const asphaltRoughness = configureTex(arC, false, 16, 16);

  // 2. Concrete Hazard Crash Wall
  const [hcC, hcCtx] = makeCanvas(512, 256);
  hcCtx.fillStyle = '#222a3a';
  hcCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 8000; i++) {
    const v = 28 + Math.floor(Math.random() * 34);
    hcCtx.fillStyle = `rgba(${v},${v + 5},${v + 14},0.55)`;
    hcCtx.fillRect(Math.random() * 512, Math.random() * 256, 3, 3);
  }
  // Scuff & panel lines
  hcCtx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
  hcCtx.lineWidth = 4;
  hcCtx.strokeRect(2, 2, 508, 252);
  hcCtx.beginPath();
  hcCtx.moveTo(256, 0);
  hcCtx.lineTo(256, 256);
  hcCtx.stroke();

  // Hazard stripe band
  hcCtx.save();
  hcCtx.beginPath();
  hcCtx.rect(0, 174, 512, 82);
  hcCtx.clip();
  hcCtx.fillStyle = '#0f172a';
  hcCtx.fillRect(0, 174, 512, 82);
  hcCtx.fillStyle = '#ff6b00';
  for (let x = -128; x < 640; x += 64) {
    hcCtx.beginPath();
    hcCtx.moveTo(x, 256);
    hcCtx.lineTo(x + 32, 256);
    hcCtx.lineTo(x + 76, 174);
    hcCtx.lineTo(x + 44, 174);
    hcCtx.closePath();
    hcCtx.fill();
  }
  hcCtx.restore();

  // Cyan telemetry strip & crosshair target
  hcCtx.fillStyle = '#00f0ff';
  hcCtx.fillRect(0, 14, 512, 8);
  for (let x = 0; x < 512; x += 64) {
    hcCtx.fillStyle = 'rgba(226, 232, 240, 0.65)';
    hcCtx.fillRect(x, 66, 4, 62);
  }
  hcCtx.strokeStyle = '#e879f9';
  hcCtx.lineWidth = 5;
  hcCtx.beginPath();
  hcCtx.arc(256, 98, 38, 0, Math.PI * 2);
  hcCtx.stroke();
  hcCtx.beginPath();
  hcCtx.moveTo(210, 98); hcCtx.lineTo(302, 98);
  hcCtx.moveTo(256, 52); hcCtx.lineTo(256, 144);
  hcCtx.stroke();
  const hazardConcreteMap = configureTex(hcC, true, 1, 1);

  // 3. Glowing Ramp Chevron Surface
  const [rpC, rpCtx] = makeCanvas(256, 512);
  rpCtx.fillStyle = '#101725';
  rpCtx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 14) {
    rpCtx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    rpCtx.fillRect(0, y, 256, 4);
  }
  for (let y = 36; y < 512; y += 104) {
    rpCtx.strokeStyle = y < 180 ? '#ff6b00' : '#00f0ff';
    rpCtx.lineWidth = 22;
    rpCtx.lineCap = 'square';
    rpCtx.beginPath();
    rpCtx.moveTo(30, y + 52);
    rpCtx.lineTo(128, y);
    rpCtx.lineTo(226, y + 52);
    rpCtx.stroke();
  }
  rpCtx.fillStyle = '#e879f9';
  rpCtx.fillRect(0, 0, 14, 512);
  rpCtx.fillRect(242, 0, 14, 512);
  const rampMap = configureTex(rpC, true, 1, 1);

  // 4. Hydraulic Press Steel Plate
  const [ppC, ppCtx] = makeCanvas(512, 256);
  ppCtx.fillStyle = '#1e2430';
  ppCtx.fillRect(0, 0, 512, 256);
  for (let x = -128; x < 640; x += 48) {
    ppCtx.fillStyle = '#ff6b00';
    ppCtx.beginPath();
    ppCtx.moveTo(x, 256);
    ppCtx.lineTo(x + 24, 256);
    ppCtx.lineTo(x + 64, 192);
    ppCtx.lineTo(x + 40, 192);
    ppCtx.closePath();
    ppCtx.fill();
  }
  ppCtx.fillStyle = '#0b1220';
  ppCtx.fillRect(0, 0, 512, 192);
  ppCtx.strokeStyle = '#00f0ff';
  ppCtx.lineWidth = 8;
  ppCtx.strokeRect(12, 12, 488, 168);
  ppCtx.fillStyle = '#f8fafc';
  ppCtx.font = 'bold 52px "Exo 2", sans-serif';
  ppCtx.textAlign = 'center';
  ppCtx.textBaseline = 'middle';
  ppCtx.fillText('FLUX PRESS', 256, 98);
  const pressPlateMap = configureTex(ppC, true, 1, 1);

  // 5. Tire Tread
  const [ttC, ttCtx] = makeCanvas(128, 128);
  ttCtx.fillStyle = '#16191f';
  ttCtx.fillRect(0, 0, 128, 128);
  ttCtx.strokeStyle = '#060709';
  ttCtx.lineWidth = 8;
  for (let y = 0; y < 128; y += 22) {
    ttCtx.beginPath();
    ttCtx.moveTo(0, y + 10);
    ttCtx.lineTo(64, y);
    ttCtx.lineTo(128, y + 10);
    ttCtx.stroke();
  }
  const tireTreadMap = configureTex(ttC, true, 1, 4);

  // 6. Soft Smoke/Fire Sprite
  const [psC, psCtx] = makeCanvas(128, 128);
  const grad = psCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.32, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.2)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  psCtx.fillStyle = grad;
  psCtx.fillRect(0, 0, 128, 128);
  const particleSoftMap = new THREE.CanvasTexture(psC);
  particleSoftMap.colorSpace = THREE.SRGBColorSpace;

  // 7. Spark Streak Sprite
  const [spC, spCtx] = makeCanvas(64, 64);
  const sGrad = spCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
  sGrad.addColorStop(0, 'rgba(255,255,255,1)');
  sGrad.addColorStop(0.28, 'rgba(255,230,150,0.95)');
  sGrad.addColorStop(1, 'rgba(255,110,15,0)');
  spCtx.fillStyle = sGrad;
  spCtx.fillRect(0, 0, 64, 64);
  const sparkMap = new THREE.CanvasTexture(spC);
  sparkMap.colorSpace = THREE.SRGBColorSpace;

  // 8. Grounded Contact Shadow Blob
  const [shC, shCtx] = makeCanvas(128, 128);
  const shGrad = shCtx.createRadialGradient(64, 64, 14, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.82)');
  shGrad.addColorStop(0.58, 'rgba(0,0,0,0.38)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const shadowBlobMap = new THREE.CanvasTexture(shC);
  shadowBlobMap.colorSpace = THREE.SRGBColorSpace;

  // 9. Police Interceptor Door Decal
  const [pdC, pdCtx] = makeCanvas(256, 128);
  pdCtx.fillStyle = '#e2e8f0';
  pdCtx.fillRect(0, 0, 256, 128);
  pdCtx.fillStyle = '#00f0ff';
  pdCtx.fillRect(0, 86, 256, 16);
  pdCtx.fillStyle = '#0b1220';
  pdCtx.font = 'bold 58px "Exo 2", sans-serif';
  pdCtx.textAlign = 'center';
  pdCtx.textBaseline = 'middle';
  pdCtx.fillText('FLUX', 128, 46);
  const policeDoorMap = new THREE.CanvasTexture(pdC);
  policeDoorMap.colorSpace = THREE.SRGBColorSpace;
  policeDoorMap.anisotropy = maxAniso;

  // 10. Speed Boost Pad Texture
  const [bpC, bpCtx] = makeCanvas(256, 512);
  bpCtx.fillStyle = '#061321';
  bpCtx.fillRect(0, 0, 256, 512);
  bpCtx.strokeStyle = '#00f0ff';
  bpCtx.lineWidth = 28;
  for (let y = 48; y < 512; y += 120) {
    bpCtx.beginPath();
    bpCtx.moveTo(28, y + 72);
    bpCtx.lineTo(128, y);
    bpCtx.lineTo(228, y + 72);
    bpCtx.stroke();
  }
  bpCtx.strokeStyle = '#e879f9';
  bpCtx.lineWidth = 10;
  bpCtx.strokeRect(5, 5, 246, 502);
  const boostPadMap = configureTex(bpC, true, 1, 1);

  // 11. Overhead / Runway FLUX Sign
  const [rsC, rsCtx] = makeCanvas(512, 128);
  rsCtx.fillStyle = '#090e1a';
  rsCtx.fillRect(0, 0, 512, 128);
  rsCtx.strokeStyle = '#00f0ff';
  rsCtx.lineWidth = 6;
  rsCtx.strokeRect(6, 6, 500, 116);
  rsCtx.fillStyle = '#00f0ff';
  rsCtx.font = 'bold 56px "Exo 2", sans-serif';
  rsCtx.textAlign = 'center';
  rsCtx.textBaseline = 'middle';
  rsCtx.fillText('FLUX CRASH LAB', 256, 66);
  const runwaySignMap = new THREE.CanvasTexture(rsC);
  runwaySignMap.colorSpace = THREE.SRGBColorSpace;
  runwaySignMap.anisotropy = maxAniso;

  // 12. Atmospheric Horizon Sky Dome Gradient Texture
  const [skC, skCtx] = makeCanvas(512, 256);
  const skyGrad = skCtx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0.0, '#02040a');
  skyGrad.addColorStop(0.38, '#060c1d');
  skyGrad.addColorStop(0.55, '#121536');
  skyGrad.addColorStop(0.66, '#0d263e');
  skyGrad.addColorStop(0.75, '#060913');
  skyGrad.addColorStop(1.0, '#03050a');
  skCtx.fillStyle = skyGrad;
  skCtx.fillRect(0, 0, 512, 256);
  // Subtle stars in upper dome
  for (let i = 0; i < 320; i++) {
    const sx = Math.random() * 512;
    const sy = Math.random() * 115;
    const a = 0.25 + Math.random() * 0.7;
    skCtx.fillStyle = i % 7 === 0 ? `rgba(0,240,255,${a})` : `rgba(226,232,240,${a})`;
    skCtx.fillRect(sx, sy, i % 11 === 0 ? 2 : 1, i % 11 === 0 ? 2 : 1);
  }
  // Subtle horizon neon glow bands
  const g1 = skCtx.createRadialGradient(140, 152, 8, 140, 152, 110);
  g1.addColorStop(0, 'rgba(232,121,249,0.22)');
  g1.addColorStop(1, 'rgba(232,121,249,0)');
  skCtx.fillStyle = g1;
  skCtx.fillRect(0, 0, 512, 256);
  const g2 = skCtx.createRadialGradient(380, 155, 10, 380, 155, 130);
  g2.addColorStop(0, 'rgba(0,240,255,0.2)');
  g2.addColorStop(1, 'rgba(0,240,255,0)');
  skCtx.fillStyle = g2;
  skCtx.fillRect(0, 0, 512, 256);
  const skyDomeMap = new THREE.CanvasTexture(skC);
  skyDomeMap.colorSpace = THREE.SRGBColorSpace;

  const allTex = [
    asphaltMap,
    asphaltRoughness,
    asphaltNormal,
    hazardConcreteMap,
    rampMap,
    pressPlateMap,
    tireTreadMap,
    particleSoftMap,
    sparkMap,
    shadowBlobMap,
    policeDoorMap,
    boostPadMap,
    runwaySignMap,
    skyDomeMap,
  ];

  return {
    asphaltMap,
    asphaltRoughness,
    asphaltNormal,
    hazardConcreteMap,
    rampMap,
    pressPlateMap,
    tireTreadMap,
    particleSoftMap,
    sparkMap,
    shadowBlobMap,
    policeDoorMap,
    boostPadMap,
    runwaySignMap,
    skyDomeMap,
    dispose: () => {
      allTex.forEach((t) => t.dispose());
    },
  };
}
