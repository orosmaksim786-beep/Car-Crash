import React from 'react';
import { Lock, Check, X } from 'lucide-react';
import { VehicleId, VehicleSpec } from '../game/types';
import { VEHICLE_LIST } from '../game/vehicles';

interface GarageModalProps {
  open: boolean;
  cash: number;
  activeVehicleId: VehicleId;
  unlockedVehicles: VehicleId[];
  onClose: () => void;
  onSelect: (id: VehicleId) => void;
  onBuy: (id: VehicleId) => boolean;
}

function CarSilhouette({ spec }: { spec: VehicleSpec }) {
  const accentHex = `#${spec.accentColor.toString(16).padStart(6, '0')}`;
  const bodyHex = `#${spec.bodyColor.toString(16).padStart(6, '0')}`;

  if (spec.id === 'vaz2107') {
    return (
      <svg viewBox="0 0 280 100" className="w-full h-24" aria-hidden="true">
        <defs>
          <linearGradient id="vazGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentHex} stopOpacity="0.18" />
            <stop offset="100%" stopColor={accentHex} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="16" y1="86" x2="264" y2="86" stroke={accentHex} strokeOpacity="0.35" strokeWidth="1.5" />
        <rect x="20" y="72" width="240" height="14" fill="url(#vazGrad)" />
        {/* Boxy classic sedan body */}
        <path
          d="M 38 72 L 42 52 L 88 50 L 106 30 L 178 30 L 198 50 L 242 52 L 246 72 Z"
          fill={bodyHex}
          stroke="#cbd5e1"
          strokeOpacity="0.55"
          strokeWidth="1.6"
        />
        <path d="M 110 34 L 174 34 L 190 50 L 96 50 Z" fill="#0f172a" stroke="#64748b" strokeWidth="1" />
        <line x1="142" y1="34" x2="142" y2="50" stroke="#94a3b8" strokeWidth="1.5" />
        <line x1="44" y1="64" x2="242" y2="64" stroke={accentHex} strokeWidth="2" />
        {/* Bumpers */}
        <rect x="30" y="66" width="12" height="7" rx="1" fill="#94a3b8" />
        <rect x="242" y="66" width="10" height="7" rx="1" fill="#94a3b8" />
        {/* Wheels */}
        <circle cx="84" cy="73" r="14" fill="#0f172a" stroke="#94a3b8" strokeWidth="2" />
        <circle cx="84" cy="73" r="7" fill="#334155" stroke={accentHex} strokeWidth="1.5" />
        <circle cx="204" cy="73" r="14" fill="#0f172a" stroke="#94a3b8" strokeWidth="2" />
        <circle cx="204" cy="73" r="7" fill="#334155" stroke={accentHex} strokeWidth="1.5" />
      </svg>
    );
  }

  if (spec.id === 'neon_gt') {
    return (
      <svg viewBox="0 0 280 100" className="w-full h-24" aria-hidden="true">
        <line x1="16" y1="86" x2="264" y2="86" stroke={accentHex} strokeOpacity="0.45" strokeWidth="1.5" />
        {/* Low wedge supercar + wing */}
        <path
          d="M 28 73 L 36 58 L 92 48 L 126 34 L 182 35 L 228 50 L 248 56 L 246 73 Z"
          fill={bodyHex}
          stroke={accentHex}
          strokeWidth="1.6"
        />
        <path d="M 102 48 L 129 38 L 176 39 L 204 50 Z" fill="#0c1526" stroke="#94a3b8" strokeOpacity="0.6" strokeWidth="1" />
        {/* Rear wing */}
        <path d="M 232 52 L 240 36 L 254 36 L 252 40 L 242 40 L 238 52 Z" fill={accentHex} />
        <line x1="40" y1="68" x2="242" y2="68" stroke={accentHex} strokeWidth="2.5" />
        {/* Wheels */}
        <circle cx="80" cy="73" r="15" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
        <circle cx="80" cy="73" r="8" fill="#1e293b" stroke={accentHex} strokeWidth="1.8" />
        <circle cx="206" cy="73" r="15" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
        <circle cx="206" cy="73" r="8" fill="#1e293b" stroke={accentHex} strokeWidth="1.8" />
      </svg>
    );
  }

  if (spec.id === 'titan_4x4') {
    return (
      <svg viewBox="0 0 280 100" className="w-full h-24" aria-hidden="true">
        <line x1="16" y1="88" x2="264" y2="88" stroke={accentHex} strokeOpacity="0.4" strokeWidth="1.5" />
        {/* Bullbar */}
        <path d="M 24 64 L 24 44 L 38 44" fill="none" stroke={accentHex} strokeWidth="3.2" strokeLinecap="square" />
        {/* Heavy armored SUV */}
        <path
          d="M 32 68 L 36 42 L 90 38 L 106 18 L 228 18 L 238 42 L 244 68 Z"
          fill={bodyHex}
          stroke="#94a3b8"
          strokeOpacity="0.6"
          strokeWidth="1.8"
        />
        <rect x="108" y="23" width="46" height="17" fill="#0f172a" stroke="#64748b" strokeWidth="1" />
        <rect x="160" y="23" width="58" height="17" fill="#0f172a" stroke="#64748b" strokeWidth="1" />
        <line x1="36" y1="56" x2="242" y2="56" stroke={accentHex} strokeWidth="2.5" />
        {/* Huge rugged wheels */}
        <circle cx="78" cy="70" r="18" fill="#0b0f17" stroke="#64748b" strokeWidth="3" />
        <circle cx="78" cy="70" r="9" fill="#334155" stroke={accentHex} strokeWidth="1.8" />
        <circle cx="204" cy="70" r="18" fill="#0b0f17" stroke="#64748b" strokeWidth="3" />
        <circle cx="204" cy="70" r="9" fill="#334155" stroke={accentHex} strokeWidth="1.8" />
      </svg>
    );
  }

  // Police Interceptor FLUX
  return (
    <svg viewBox="0 0 280 100" className="w-full h-24" aria-hidden="true">
      <line x1="16" y1="86" x2="264" y2="86" stroke={accentHex} strokeOpacity="0.45" strokeWidth="1.5" />
      {/* Lightbar */}
      <rect x="134" y="22" width="14" height="7" fill="#ff1e42" />
      <rect x="148" y="22" width="14" height="7" fill="#00d9ff" />
      {/* Push bar */}
      <path d="M 24 70 L 24 52 L 36 50" fill="none" stroke="#94a3b8" strokeWidth="3" />
      {/* Aggressive cruiser body */}
      <path
        d="M 32 72 L 38 52 L 94 48 L 116 30 L 184 30 L 210 48 L 246 52 L 248 72 Z"
        fill={bodyHex}
        stroke={accentHex}
        strokeWidth="1.5"
      />
      {/* White police door contrast */}
      <rect x="108" y="49" width="76" height="21" fill="#e2e8f0" fillOpacity="0.92" />
      <line x1="108" y1="64" x2="184" y2="64" stroke={accentHex} strokeWidth="3" />
      <path d="M 118 34 L 180 34 L 198 48 L 104 48 Z" fill="#0c1526" stroke="#64748b" strokeWidth="1" />
      {/* Spoiler */}
      <path d="M 234 51 L 240 42 L 250 42" fill="none" stroke={accentHex} strokeWidth="2.5" />
      {/* Wheels */}
      <circle cx="80" cy="73" r="14.5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
      <circle cx="80" cy="73" r="7.5" fill="#1e293b" stroke={accentHex} strokeWidth="1.8" />
      <circle cx="206" cy="73" r="14.5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
      <circle cx="206" cy="73" r="7.5" fill="#1e293b" stroke={accentHex} strokeWidth="1.8" />
    </svg>
  );
}

function StatBar({ label, value, colorClass }: { label: string; value: number; colorClass: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>{label}</span>
        <span className="font-mono-tech text-slate-200">{value}</span>
      </div>
      <div className="h-1.5 w-full bg-slate-800/90 overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${colorClass}`}
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

export const GarageModal: React.FC<GarageModalProps> = ({
  open,
  cash,
  activeVehicleId,
  unlockedVehicles,
  onClose,
  onSelect,
  onBuy,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Гараж FLUX"
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-[#080d18] border border-cyan-500/35 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-baseline gap-4 min-w-0">
            <h2 className="font-display text-2xl font-bold text-slate-100 tracking-wide whitespace-nowrap">
              Гараж
            </h2>
            <span className="text-xs text-slate-400 truncate">
              Выбор техники · Покупка за очки разрушений
            </span>
          </div>
          <div className="flex items-center gap-6 shrink-0">
            <div className="text-right">
              <div className="text-[11px] text-slate-400">Баланс</div>
              <div className="font-mono-tech text-xl font-bold text-orange-400">
                ${cash.toLocaleString('ru-RU')}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors cursor-pointer"
              aria-label="Закрыть гараж"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Vehicle Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-6 overflow-y-auto garage-scroll">
          {VEHICLE_LIST.map((spec) => {
            const unlocked = unlockedVehicles.includes(spec.id);
            const active = activeVehicleId === spec.id;
            const canAfford = cash >= spec.price;
            const accentHex = `#${spec.accentColor.toString(16).padStart(6, '0')}`;

            return (
              <div
                key={spec.id}
                className={`flex flex-col p-5 border transition-colors ${
                  active
                    ? 'bg-[#0e1729] border-cyan-400/80'
                    : 'bg-[#0b111e] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <div className="text-xs text-slate-400">{spec.category}</div>
                    <h3 className="font-display text-lg font-bold text-slate-100 leading-snug">
                      {spec.name}
                    </h3>
                  </div>
                  <div className="font-mono-tech text-sm font-bold shrink-0">
                    {active ? (
                      <span className="text-cyan-400 flex items-center gap-1">
                        <Check className="w-4 h-4" /> В игре
                      </span>
                    ) : unlocked ? (
                      <span className="text-emerald-400">Открыто</span>
                    ) : (
                      <span className={canAfford ? 'text-orange-400' : 'text-slate-500'}>
                        ${spec.price.toLocaleString('ru-RU')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Stylized Blueprint Preview */}
                <div
                  className="my-2 px-3 py-2 bg-[#060a12] border border-slate-800/80"
                  style={{ borderBottomColor: accentHex }}
                >
                  <CarSilhouette spec={spec} />
                </div>

                <p className="text-xs text-slate-400 leading-relaxed mb-4 min-h-[34px]">
                  {spec.description}
                </p>

                {/* Specs Bars */}
                <div className="grid grid-cols-2 gap-x-5 gap-y-2.5 mb-5">
                  <StatBar label="Скорость" value={spec.uiSpeed} colorClass="bg-cyan-400" />
                  <StatBar label="Прочность" value={spec.uiArmor} colorClass="bg-orange-400" />
                  <StatBar label="Деформация" value={spec.uiDeform} colorClass="bg-fuchsia-400" />
                  <StatBar label="Нитро" value={spec.uiNitro} colorClass="bg-sky-400" />
                </div>

                <div className="mt-auto">
                  {active ? (
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full py-2.5 px-4 text-sm font-semibold bg-cyan-500/20 text-cyan-300 border border-cyan-400/50 hover:bg-cyan-500/30 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Вернуться на полигон
                    </button>
                  ) : unlocked ? (
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(spec.id);
                        onClose();
                      }}
                      className="w-full py-2.5 px-4 text-sm font-semibold bg-slate-100 text-slate-950 hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Выбрать
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => {
                        if (onBuy(spec.id)) onClose();
                      }}
                      className={`w-full py-2.5 px-4 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                        canAfford
                          ? 'bg-orange-500 text-slate-950 hover:bg-orange-400 cursor-pointer'
                          : 'bg-slate-800/80 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {!canAfford && <Lock className="w-4 h-4" />}
                      <span>
                        {canAfford
                          ? `Купить за $${spec.price.toLocaleString('ru-RU')}`
                          : `Нужно $${spec.price.toLocaleString('ru-RU')}`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
