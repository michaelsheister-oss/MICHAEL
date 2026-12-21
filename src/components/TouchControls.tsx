import React, { useCallback, useEffect, useRef, useState } from 'react';
import { InputState } from '../game/types';

type ControlAction = keyof InputState;

interface TouchControlsProps {
  onInputChange: (action: ControlAction, pressed: boolean) => void;
  specialReady: boolean;
  specialPercent: number;
  disabled?: boolean;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  onInputChange,
  specialReady,
  specialPercent,
  disabled = false,
}) => {
  const pointerMapRef = useRef<Map<number, ControlAction>>(new Map());
  const [activeSet, setActiveSet] = useState<Record<ControlAction, boolean>>({
    left: false,
    right: false,
    up: false,
    down: false,
    punch: false,
    kick: false,
    jump: false,
    special: false,
  });

  const recomputeActive = useCallback(() => {
    const next: Record<ControlAction, boolean> = {
      left: false,
      right: false,
      up: false,
      down: false,
      punch: false,
      kick: false,
      jump: false,
      special: false,
    };
    for (const act of pointerMapRef.current.values()) {
      next[act] = true;
    }
    setActiveSet((prev) => {
      (Object.keys(next) as ControlAction[]).forEach((k) => {
        if (prev[k] !== next[k]) {
          onInputChange(k, next[k]);
        }
      });
      return next;
    });
  }, [onInputChange]);

  useEffect(() => {
    if (disabled && pointerMapRef.current.size > 0) {
      pointerMapRef.current.clear();
      recomputeActive();
    }
  }, [disabled, recomputeActive]);

  useEffect(() => {
    const handleGlobalUp = (e: PointerEvent) => {
      if (pointerMapRef.current.has(e.pointerId)) {
        pointerMapRef.current.delete(e.pointerId);
        recomputeActive();
      }
    };
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('pointercancel', handleGlobalUp);
    return () => {
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('pointercancel', handleGlobalUp);
    };
  }, [recomputeActive]);

  const bindTouch = (action: ControlAction) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (disabled) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      pointerMapRef.current.set(e.pointerId, action);
      recomputeActive();
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      if (pointerMapRef.current.has(e.pointerId)) {
        pointerMapRef.current.delete(e.pointerId);
        recomputeActive();
      }
    },
    onPointerCancel: (e: React.PointerEvent) => {
      if (pointerMapRef.current.has(e.pointerId)) {
        pointerMapRef.current.delete(e.pointerId);
        recomputeActive();
      }
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  // Metallic slate-blue double-bevelled pixel button matching the reference images
  const dpadStyle = (pressed: boolean): React.CSSProperties => ({
    background: pressed
      ? 'linear-gradient(180deg, #94a3b8 0%, #64748b 100%)'
      : 'linear-gradient(180deg, rgba(100,121,143,0.92) 0%, rgba(56,71,89,0.94) 100%)',
    boxShadow: pressed
      ? 'inset 2px 2px 0 rgba(0,0,0,0.45), 0 0 0 2px #0f172a'
      : 'inset 2px 2px 0 rgba(226,232,240,0.75), inset -2px -2px 0 rgba(15,23,42,0.7), 0 0 0 2px #090d14, 0 3px 0 #000',
  });

  const dpadBtnBase =
    'flex flex-col items-center justify-center rounded-[8px] border-2 border-slate-200/80 select-none touch-none transition-transform duration-75 cursor-pointer';

  return (
    <div
      className="landscape-compact-controls pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between px-3 pb-3 sm:px-6 sm:pb-4"
      style={{
        paddingLeft: 'max(12px, env(safe-area-inset-left))',
        paddingRight: 'max(12px, env(safe-area-inset-right))',
        paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
      }}
    >
      {/* LEFT SIDE: 4-WAY METALLIC PIXEL D-PAD (exact layout from reference images) */}
      <div
        className="landscape-compact-dpad pointer-events-auto relative w-[156px] h-[146px] sm:w-[192px] sm:h-[180px]"
        aria-label="Controles direcionais"
      >
        {/* CIMA */}
        <button
          type="button"
          {...bindTouch('up')}
          style={dpadStyle(activeSet.up)}
          className={`${dpadBtnBase} absolute left-1/2 top-0 -translate-x-1/2 w-[54px] h-[50px] sm:w-[66px] sm:h-[62px] ${
            activeSet.up ? 'scale-95' : ''
          }`}
        >
          <svg width="20" height="14" viewBox="0 0 20 14" className="mb-1">
            <polygon points="10,1 18,12 2,12" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          </svg>
          <span className="font-pixel text-[7px] sm:text-[9px] text-white leading-none pixel-text-shadow">
            CIMA
          </span>
        </button>

        {/* TRÁS (ESQUERDA) */}
        <button
          type="button"
          {...bindTouch('left')}
          style={dpadStyle(activeSet.left)}
          className={`${dpadBtnBase} absolute left-0 top-1/2 -translate-y-1/2 w-[54px] h-[52px] sm:w-[66px] sm:h-[64px] ${
            activeSet.left ? 'scale-95' : ''
          }`}
        >
          <svg width="15" height="18" viewBox="0 0 15 18" className="mb-1">
            <polygon points="2,9 13,2 13,16" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          </svg>
          <span className="font-pixel text-[7px] sm:text-[9px] text-white leading-none pixel-text-shadow">
            TRÁS
          </span>
        </button>

        {/* FRENTE (DIREITA) */}
        <button
          type="button"
          {...bindTouch('right')}
          style={dpadStyle(activeSet.right)}
          className={`${dpadBtnBase} absolute right-0 top-1/2 -translate-y-1/2 w-[56px] h-[52px] sm:w-[68px] sm:h-[64px] ${
            activeSet.right ? 'scale-95' : ''
          }`}
        >
          <svg width="15" height="18" viewBox="0 0 15 18" className="mb-1">
            <polygon points="13,9 2,2 2,16" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          </svg>
          <span className="font-pixel text-[6.5px] sm:text-[8.5px] text-white leading-none pixel-text-shadow">
            FRENTE
          </span>
        </button>

        {/* BAIXO */}
        <button
          type="button"
          {...bindTouch('down')}
          style={dpadStyle(activeSet.down)}
          className={`${dpadBtnBase} absolute left-1/2 bottom-0 -translate-x-1/2 w-[54px] h-[50px] sm:w-[66px] sm:h-[62px] ${
            activeSet.down ? 'scale-95' : ''
          }`}
        >
          <svg width="20" height="14" viewBox="0 0 20 14" className="mb-1">
            <polygon points="10,13 18,2 2,2" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          </svg>
          <span className="font-pixel text-[7px] sm:text-[9px] text-white leading-none pixel-text-shadow">
            BAIXO
          </span>
        </button>
      </div>

      {/* RIGHT SIDE: 4 CIRCULAR PIXEL ACTION BUTTONS WITH OVERLAPPING BOLD LABELS */}
      <div
        className="landscape-compact-actions pointer-events-auto relative w-[174px] h-[152px] sm:w-[214px] sm:h-[188px]"
        aria-label="Botões de ação"
      >
        {/* PULO (Blue circle top-center) */}
        <button
          type="button"
          {...bindTouch('jump')}
          className={`absolute left-[50%] top-0 -translate-x-1/2 flex flex-col items-center justify-center w-[56px] h-[56px] sm:w-[70px] sm:h-[70px] rounded-full border-[3px] border-black touch-none select-none cursor-pointer transition-transform duration-75 ${
            activeSet.jump
              ? 'bg-sky-300 scale-95'
              : 'bg-gradient-to-b from-sky-300 via-blue-500 to-blue-800 hover:brightness-110'
          }`}
          style={{
            boxShadow:
              'inset 0 0 0 2px rgba(186,230,253,0.8), inset -2px -3px 0 rgba(0,0,0,0.4), 0 3px 0 #000',
          }}
        >
          <svg width="28" height="28" viewBox="0 0 28 28" className="-mt-1">
            <path
              d="M14 4L6 13h5v8h6v-8h5L14 4z"
              fill="#e0f2fe"
              stroke="#0f172a"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path
              d="M6 19v4h16v-4"
              fill="none"
              stroke="#0f172a"
              strokeWidth="2.4"
              strokeLinecap="square"
            />
          </svg>
          <span className="absolute -bottom-2 font-pixel text-[8px] sm:text-[10px] text-sky-100 leading-none pixel-text-shadow">
            PULO
          </span>
        </button>

        {/* SOCO (Red circle mid-left) */}
        <button
          type="button"
          {...bindTouch('punch')}
          className={`absolute left-0 top-[47%] -translate-y-1/2 flex flex-col items-center justify-center w-[58px] h-[58px] sm:w-[72px] sm:h-[72px] rounded-full border-[3px] border-black touch-none select-none cursor-pointer transition-transform duration-75 ${
            activeSet.punch
              ? 'bg-red-400 scale-95'
              : 'bg-gradient-to-b from-rose-400 via-red-600 to-red-800 hover:brightness-110'
          }`}
          style={{
            boxShadow:
              'inset 0 0 0 2px rgba(254,202,202,0.75), inset -2px -3px 0 rgba(0,0,0,0.45), 0 3px 0 #000',
          }}
        >
          {/* Chunky Pixel Fist */}
          <svg width="30" height="26" viewBox="0 0 30 26" className="-mt-1">
            <rect
              x="5"
              y="5"
              width="20"
              height="14"
              rx="3"
              fill="#fed7aa"
              stroke="#0f172a"
              strokeWidth="2.2"
            />
            <line x1="11" y1="5" x2="11" y2="12" stroke="#0f172a" strokeWidth="2" />
            <line x1="16" y1="5" x2="16" y2="12" stroke="#0f172a" strokeWidth="2" />
            <line x1="21" y1="5" x2="21" y2="12" stroke="#0f172a" strokeWidth="2" />
            <rect
              x="3"
              y="12"
              width="12"
              height="7"
              rx="2"
              fill="#fdba74"
              stroke="#0f172a"
              strokeWidth="2.2"
            />
          </svg>
          <span className="absolute -bottom-2 font-pixel text-[8px] sm:text-[10px] text-red-200 leading-none pixel-text-shadow">
            SOCO
          </span>
        </button>

        {/* CHUTE (Gold/Yellow circle mid-right) */}
        <button
          type="button"
          {...bindTouch('kick')}
          className={`absolute right-0 top-[47%] -translate-y-1/2 flex flex-col items-center justify-center w-[58px] h-[58px] sm:w-[72px] sm:h-[72px] rounded-full border-[3px] border-black touch-none select-none cursor-pointer transition-transform duration-75 ${
            activeSet.kick
              ? 'bg-amber-300 scale-95'
              : 'bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-600 hover:brightness-110'
          }`}
          style={{
            boxShadow:
              'inset 0 0 0 2px rgba(254,249,195,0.85), inset -2px -3px 0 rgba(0,0,0,0.4), 0 3px 0 #000',
          }}
        >
          {/* Chunky Kicking Boot Icon */}
          <svg width="30" height="26" viewBox="0 0 30 26" className="-mt-1">
            <path
              d="M9 4h8v9l8 2v6H7V4z"
              fill="#fef08a"
              stroke="#0f172a"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <line x1="3" y1="14" x2="6" y2="14" stroke="#78350f" strokeWidth="2" />
            <line x1="2" y1="18" x2="5" y2="18" stroke="#78350f" strokeWidth="2" />
          </svg>
          <span className="absolute -bottom-2 font-pixel text-[8px] sm:text-[10px] text-amber-200 leading-none pixel-text-shadow">
            CHUTE
          </span>
        </button>

        {/* ESPECIAL (Glowing Star Button bottom-center matching reference mockups!) */}
        <button
          type="button"
          {...bindTouch('special')}
          disabled={!specialReady && !disabled}
          className={`absolute left-[50%] bottom-0 -translate-x-1/2 flex flex-col items-center justify-center w-[62px] h-[62px] sm:w-[76px] sm:h-[76px] rounded-full border-[3px] touch-none select-none transition-transform duration-75 ${
            specialReady
              ? `border-yellow-200 bg-gradient-to-b from-yellow-300 via-red-600 to-purple-800 cursor-pointer animate-special-ready ${
                  activeSet.special ? 'scale-95' : ''
                }`
              : 'border-purple-400/50 bg-gradient-to-b from-slate-700/90 to-slate-900/90 opacity-75 cursor-not-allowed'
          }`}
          style={
            !specialReady
              ? {
                  boxShadow: 'inset 0 0 0 2px rgba(148,163,184,0.3), 0 3px 0 #000',
                }
              : undefined
          }
        >
          <svg width="30" height="30" viewBox="0 0 28 28" className="-mt-1">
            <polygon
              points="14,2 17.5,10 26,10.8 19.5,16.5 21.5,25 14,20.5 6.5,25 8.5,16.5 2,10.8 10.5,10"
              fill={specialReady ? '#fef08a' : '#94a3b8'}
              stroke="#0f172a"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
          <span
            className={`absolute -bottom-2 font-pixel text-[7.5px] sm:text-[9.5px] leading-none pixel-text-shadow whitespace-nowrap ${
              specialReady ? 'text-yellow-200' : 'text-slate-300'
            }`}
          >
            {specialReady ? 'ESPECIAL' : `${Math.floor(specialPercent)}%`}
          </span>
        </button>
      </div>
    </div>
  );
};
