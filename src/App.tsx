import { useCallback, useEffect, useRef, useState } from 'react';
import { CrashLabEngine } from './game/engine';
import { HudSnapshot, VehicleId } from './game/types';
import { HudOverlay } from './components/HudOverlay';
import { GarageModal } from './components/GarageModal';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpmNorm: 0.2,
  gear: '1',
  engineTemp: 68,
  engineState: 'normal',
  integrity: 100,
  nitro: 100,
  cash: 0,
  sessionDamage: 0,
  combo: 1,
  comboProgress: 0,
  cameraMode: 'chase',
  slowMo: false,
  muted: false,
  sirenOn: false,
  inAbyss: false,
  flipped: false,
  isNitroActive: false,
  impactFlash: 0,
  activeVehicleId: 'vaz2107',
  unlockedVehicles: ['vaz2107'],
  detachedCount: 0,
  lastToast: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CrashLabEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [garageOpen, setGarageOpen] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new CrashLabEngine(
      container,
      (snapshot) => setHud(snapshot),
      () => setWebglLost(true),
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setGaragePaused(garageOpen);
  }, [garageOpen]);

  const handleRepair = useCallback(() => engineRef.current?.repair(), []);
  const handleFlip = useCallback(() => engineRef.current?.flipUpright(), []);
  const handleTeleport = useCallback((idx: number) => engineRef.current?.teleportToZone(idx), []);
  const handleCycleCamera = useCallback(() => engineRef.current?.cycleCamera(), []);
  const handleToggleSlowMo = useCallback(() => engineRef.current?.toggleSlowMo(), []);
  const handleToggleMute = useCallback(() => engineRef.current?.toggleMute(), []);
  const handleToggleSiren = useCallback(() => engineRef.current?.toggleSiren(), []);
  const handleSelectVehicle = useCallback((id: VehicleId) => engineRef.current?.selectVehicle(id), []);
  const handleBuyVehicle = useCallback((id: VehicleId) => engineRef.current?.buyVehicle(id) ?? false, []);
  const handleVirtualInput = useCallback(
    (partial: Record<string, boolean>) => engineRef.current?.setVirtualInput(partial),
    [],
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#05070d]">
      <div ref={mountRef} className="w-full h-full" />

      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#05070d] p-6 text-center">
          <div className="max-w-md border border-slate-800 bg-[#080d18] p-6">
            <h2 className="font-display text-xl font-bold text-slate-100 mb-2">
              Контекст WebGL потерян
            </h2>
            <p className="text-sm text-slate-400 mb-4">
              Графический драйвер перезапустился. Обновите страницу, чтобы продолжить краш-тест.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-cyan-500 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              Перезагрузить
            </button>
          </div>
        </div>
      )}

      {!webglLost && (
        <HudOverlay
          hud={hud}
          garageOpen={garageOpen}
          onOpenGarage={() => setGarageOpen(true)}
          onRepair={handleRepair}
          onFlip={handleFlip}
          onTeleport={handleTeleport}
          onCycleCamera={handleCycleCamera}
          onToggleSlowMo={handleToggleSlowMo}
          onToggleMute={handleToggleMute}
          onToggleSiren={handleToggleSiren}
          onVirtualInput={handleVirtualInput}
        />
      )}

      <GarageModal
        open={garageOpen}
        cash={hud.cash}
        activeVehicleId={hud.activeVehicleId}
        unlockedVehicles={hud.unlockedVehicles}
        onClose={() => setGarageOpen(false)}
        onSelect={handleSelectVehicle}
        onBuy={handleBuyVehicle}
      />
    </div>
  );
}
