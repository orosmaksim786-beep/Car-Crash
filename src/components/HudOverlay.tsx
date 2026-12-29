import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Gauge,
  RotateCcw,
  Siren,
  Timer,
  Volume2,
  VolumeX,
  Warehouse,
} from 'lucide-react';
import { EngineState, HudSnapshot } from '../game/types';
import { VEHICLE_MAP } from '../game/vehicles';
import { TELEPORT_PRESETS } from '../game/engine';

interface HudOverlayProps {
  hud: HudSnapshot;
  garageOpen: boolean;
  onOpenGarage: () => void;
  onRepair: () => void;
  onFlip: () => void;
  onTeleport: (index: number) => void;
  onCycleCamera: () => void;
  onToggleSlowMo: () => void;
  onToggleMute: () => void;
  onToggleSiren: () => void;
  onVirtualInput: (partial: Record<string, boolean>) => void;
}

const CAMERA_LABELS: Record<HudSnapshot['cameraMode'], string> = {
  chase: '3-е лицо',
  hood: 'С капота',
  cinema: 'Кино',
  orbit: 'Свободная',
};

const ENGINE_STATE_INFO: Record<EngineState, { text: string; colorClass: string }> = {
  normal: { text: 'Норма', colorClass: 'text-cyan-400' },
  warm: { text: 'Нагрев', colorClass: 'text-amber-300' },
  overheat: { text: 'Перегрев', colorClass: 'text-orange-400' },
  fire: { text: 'Пожар', colorClass: 'text-rose-400' },
  exploded: { text: 'Взрыв', colorClass: 'text-rose-500' },
};

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  garageOpen,
  onOpenGarage,
  onRepair,
  onFlip,
  onTeleport,
  onCycleCamera,
  onToggleSlowMo,
  onToggleMute,
  onToggleSiren,
  onVirtualInput,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH' && !garageOpen) setDockCollapsed((prev) => !prev);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [garageOpen]);

  const activeSpec = VEHICLE_MAP[hud.activeVehicleId];
  const engineInfo = ENGINE_STATE_INFO[hud.engineState];
  const integrityColor =
    hud.integrity > 65 ? 'text-emerald-400' : hud.integrity > 30 ? 'text-amber-400' : 'text-rose-400';
  const integrityBarColor =
    hud.integrity > 65 ? 'bg-emerald-400' : hud.integrity > 30 ? 'bg-amber-400' : 'bg-rose-500';
  const tempColor =
    hud.engineTemp < 95 ? 'text-slate-100' : hud.engineTemp < 122 ? 'text-orange-400' : 'text-rose-400';

  const bindTouch = (key: string) => ({
    onPointerDown: () => onVirtualInput({ [key]: true }),
    onPointerUp: () => onVirtualInput({ [key]: false }),
    onPointerLeave: () => onVirtualInput({ [key]: false }),
    onPointerCancel: () => onVirtualInput({ [key]: false }),
  });

  const rpmBarColor = hud.rpmNorm > 0.85 ? 'bg-rose-500' : hud.rpmNorm > 0.65 ? 'bg-orange-400' : 'bg-cyan-400';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Lightweight Screen-Space Impact / Nitro Vignette (pure opacity, zero backdrop-filter) */}
      <div
        className="pointer-events-none fixed inset-0 transition-opacity duration-75"
        style={{
          opacity: hud.impactFlash * 0.72,
          boxShadow: 'inset 0 0 130px 42px rgba(255, 72, 24, 0.75)',
        }}
      />
      <div
        className="pointer-events-none fixed inset-0 transition-opacity duration-150"
        style={{
          opacity: hud.isNitroActive ? 0.52 : 0,
          boxShadow: 'inset 0 0 110px 28px rgba(0, 240, 255, 0.45)',
        }}
      />

      {/* Top Bar */}
      <div className="flex items-start justify-between gap-4 p-4 sm:p-5">
        <div className="bg-[#080d18]/90 border border-slate-800/90 px-4 py-2.5 pointer-events-auto">
          <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-wide text-slate-100 leading-none whitespace-nowrap">
            Car Crash Lab <span className="text-cyan-400">3D</span>
          </h1>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400 whitespace-nowrap">
            <span>Полигон FLUX</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-300">{activeSpec.shortName}</span>
          </div>
        </div>

        <div className="flex items-stretch gap-px bg-slate-800/90 border border-slate-800/90 pointer-events-auto">
          <div className="bg-[#080d18]/92 px-3.5 py-2 text-right min-w-[96px]">
            <div className="text-[11px] text-slate-400 whitespace-nowrap">Разрушения</div>
            <div className="font-mono-tech text-base sm:text-lg font-bold text-orange-400 leading-tight whitespace-nowrap">
              ${hud.cash.toLocaleString('ru-RU')}
            </div>
          </div>

          <div className="bg-[#080d18]/92 px-3.5 py-2 min-w-[92px]">
            <div className="text-[11px] text-slate-400 whitespace-nowrap">Целостность</div>
            <div className={`font-mono-tech text-base sm:text-lg font-bold leading-tight ${integrityColor}`}>
              {hud.integrity}%
            </div>
            <div className="mt-1 h-1 w-full bg-slate-800 overflow-hidden">
              <div className={`h-full transition-all duration-150 ${integrityBarColor}`} style={{ width: `${hud.integrity}%` }} />
            </div>
          </div>

          <div className="bg-[#080d18]/92 px-3.5 py-2 min-w-[104px] hidden sm:block">
            <div className="flex items-center justify-between gap-2 text-[11px] whitespace-nowrap">
              <span className="text-slate-400">Двигатель</span>
              <span className={`font-medium ${engineInfo.colorClass}`}>{engineInfo.text}</span>
            </div>
            <div className={`font-mono-tech text-base sm:text-lg font-bold leading-tight ${tempColor}`}>
              {hud.engineTemp}°C
            </div>
          </div>
        </div>
      </div>

      {/* Transient Crash Toast, Combo Multiplier & Recovery Prompts */}
      <div className="flex flex-col items-center gap-2 px-4 mb-auto mt-1">
        {hud.combo >= 2 && (
          <div className="bg-[#080d18]/92 border border-orange-400/60 px-3.5 py-1 min-w-[132px]">
            <div className="flex items-center justify-between gap-3 text-xs font-mono-tech">
              <span className="text-slate-300">Комбо</span>
              <span className="text-orange-400 font-bold text-sm">×{hud.combo}</span>
            </div>
            <div className="mt-1 h-1 w-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-orange-400" style={{ width: `${hud.comboProgress * 100}%` }} />
            </div>
          </div>
        )}

        {hud.lastToast && (
          <div
            key={hud.lastToast.id}
            className="bg-[#080d18]/92 border border-fuchsia-500/55 px-4 py-1.5 flex items-center gap-3 text-sm"
          >
            <span className="text-slate-100 font-medium whitespace-nowrap">{hud.lastToast.label}</span>
            {hud.lastToast.amount > 0 && (
              <span className="font-mono-tech font-bold text-orange-400 whitespace-nowrap">
                +${hud.lastToast.amount}
              </span>
            )}
          </div>
        )}

        {hud.flipped && hud.engineState !== 'exploded' && (
          <button
            type="button"
            onClick={onFlip}
            className="pointer-events-auto mt-1 px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Машина перевернулась — Поставить на колеса (F)</span>
          </button>
        )}

        {(hud.engineState === 'exploded' || hud.inAbyss) && (
          <button
            type="button"
            onClick={onRepair}
            className="pointer-events-auto mt-1 px-5 py-2 bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>
              {hud.engineState === 'exploded'
                ? 'Машина взорвана — Починить (R)'
                : 'Вы в пропасти — Вернуться (R)'}
            </span>
          </button>
        )}

        {hud.slowMo && (
          <div className="text-xs font-mono-tech text-cyan-300 tracking-wide bg-[#080d18]/88 px-3 py-1 border border-cyan-500/45">
            Замедление времени ×0.25
          </div>
        )}
      </div>

      {/* Mobile Touch Controls */}
      <div className="md:hidden flex items-end justify-between px-4 pb-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button type="button" {...bindTouch('left')} className="w-12 h-12 bg-[#080d18]/88 border border-slate-700 text-slate-100 font-bold text-lg active:bg-cyan-500/30" aria-label="Влево">◀</button>
          <button type="button" {...bindTouch('right')} className="w-12 h-12 bg-[#080d18]/88 border border-slate-700 text-slate-100 font-bold text-lg active:bg-cyan-500/30" aria-label="Вправо">▶</button>
        </div>
        <div className="flex items-center gap-2 pointer-events-auto">
          <button type="button" {...bindTouch('nitro')} className="h-12 px-3 bg-[#080d18]/88 border border-fuchsia-500/60 text-fuchsia-300 font-semibold text-xs active:bg-fuchsia-500/30">Нитро</button>
          <button type="button" {...bindTouch('brake')} className="h-12 px-3 bg-[#080d18]/88 border border-slate-700 text-slate-200 font-semibold text-xs active:bg-orange-500/30">Тормоз</button>
          <button type="button" {...bindTouch('throttle')} className="h-12 px-4 bg-[#080d18]/88 border border-cyan-500/70 text-cyan-300 font-bold text-xs active:bg-cyan-500/30">Газ</button>
        </div>
      </div>

      {/* Collapsible Bottom Control Dock */}
      <div className="flex flex-col items-center pb-3 sm:pb-4 px-3">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 bg-[#080d18]/90 border border-slate-800 border-b-0 text-[11px] text-slate-400 hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          title="Скрыть / показать панель (H)"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'Показать панель (H)' : 'Скрыть панель'}</span>
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-[1000px] bg-[#080d18]/94 border border-slate-800/95 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
              {/* Speedometer, Gear, RPM & Nitro */}
              <div className="flex items-center gap-3.5 pr-3 border-r border-slate-800 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 flex items-center justify-center bg-slate-900 border border-cyan-500/50 font-mono-tech text-sm font-bold text-cyan-300">
                    {hud.gear}
                  </div>
                  <div className="min-w-[78px]">
                    <div className="flex items-baseline gap-1">
                      <Gauge className="w-3.5 h-3.5 text-cyan-400 self-center" />
                      <span className="font-mono-tech text-2xl font-bold text-slate-100 leading-none">
                        {hud.speedKmh}
                      </span>
                      <span className="text-[10px] text-slate-400">км/ч</span>
                    </div>
                    <div className="mt-1 h-1 w-full bg-slate-800 overflow-hidden">
                      <div className={`h-full transition-all duration-75 ${rpmBarColor}`} style={{ width: `${Math.round(hud.rpmNorm * 100)}%` }} />
                    </div>
                  </div>
                </div>
                <div className="w-16 sm:w-20">
                  <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                    <span>Нитро</span>
                    <span className="font-mono-tech text-cyan-300">{hud.nitro}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-cyan-400 transition-all duration-100" style={{ width: `${hud.nitro}%` }} />
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={onCycleCamera}
                  className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-slate-900 border border-slate-700/80 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Camera className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{CAMERA_LABELS[hud.cameraMode]} (C)</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleSlowMo}
                  className={`flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    hud.slowMo
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-slate-900 border-slate-700/80 text-slate-200 hover:border-cyan-400/70'
                  }`}
                >
                  <Timer className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Замедление (T)</span>
                </button>

                {activeSpec.hasSiren && (
                  <button
                    type="button"
                    onClick={onToggleSiren}
                    className={`flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      hud.sirenOn
                        ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                        : 'bg-slate-900 border-slate-700/80 text-slate-200 hover:border-rose-400/70'
                    }`}
                  >
                    <Siren className="w-3.5 h-3.5 text-rose-400" />
                    <span>Сирена (E)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onRepair}
                  className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-slate-900 border border-slate-700/80 text-slate-200 hover:border-orange-400/70 hover:text-orange-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
                  <span>Починить (R)</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenGarage}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-orange-500 text-slate-950 hover:bg-orange-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Warehouse className="w-3.5 h-3.5" />
                  <span>Гараж</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleMute}
                  className="p-2 bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-slate-100 hover:border-slate-500 transition-colors cursor-pointer shrink-0"
                  aria-label={hud.muted ? 'Включить звук' : 'Выключить звук'}
                >
                  {hud.muted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
                </button>
              </div>
            </div>

            {/* Bottom Strip: Quick Zone Teleports + Controls Legend */}
            <div className="hidden md:flex items-center justify-between gap-4 px-3.5 py-1.5 border-t border-slate-800/80 text-[11px] text-slate-400">
              <div className="flex items-center gap-1">
                <span className="mr-1.5 text-slate-500">Зоны:</span>
                {TELEPORT_PRESETS.map((z, idx) => (
                  <button
                    key={z.key}
                    type="button"
                    onClick={() => onTeleport(idx)}
                    className="px-2 py-0.5 bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-cyan-300 border border-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span className="font-mono-tech text-cyan-400 mr-1">{z.key}</span>
                    {z.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3 whitespace-nowrap">
                <span>W/A/S/D — езда</span>
                <span aria-hidden="true">·</span>
                <span>Пробел — ручник</span>
                <span aria-hidden="true">·</span>
                <span>Shift — нитро</span>
                <span aria-hidden="true">·</span>
                <span>F — перевернуть</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
