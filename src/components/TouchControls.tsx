import React, { useCallback, useEffect, useRef, useState } from 'react';
import { InputState } from '../game/types';

type ControlAction = keyof InputState;
type DpadDir = 'left' | 'right' | 'up' | 'down';
type ActionBtn = 'punch' | 'kick' | 'jump' | 'special';

interface TouchControlsProps {
  onInputChange: (action: ControlAction, pressed: boolean) => void;
  specialReady: boolean;
  specialPercent: number;
  disabled?: boolean;
}

const EMPTY_ACTIVE: Record<ControlAction, boolean> = {
  left: false,
  right: false,
  up: false,
  down: false,
  punch: false,
  kick: false,
  jump: false,
  special: false,
};

export const TouchControls: React.FC<TouchControlsProps> = ({
  onInputChange,
  specialReady,
  specialPercent,
  disabled = false,
}) => {
  const dpadAreaRef = useRef<HTMLDivElement | null>(null);
  const dpadCrossRef = useRef<HTMLDivElement | null>(null);

  // Separate tracking so left-thumb slide D-pad NEVER conflicts with right-thumb action buttons!
  const dpadTouchIdRef = useRef<number | null>(null);
  const dpadMouseDownRef = useRef<boolean>(false);
  const dpadDirsRef = useRef<Record<DpadDir, boolean>>({
    left: false,
    right: false,
    up: false,
    down: false,
  });

  // Right-side multi-touch map (touch identifier -> ActionBtn) + mouse active button
  const actionTouchesRef = useRef<Map<number, ActionBtn>>(new Map());
  const actionMouseRef = useRef<ActionBtn | null>(null);
  const lastTouchTimeRef = useRef<number>(0);

  const [activeSet, setActiveSet] = useState<Record<ControlAction, boolean>>(EMPTY_ACTIVE);
  const [thumbOffset, setThumbOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const activeSetRef = useRef<Record<ControlAction, boolean>>(EMPTY_ACTIVE);

  const syncAllInputs = useCallback(() => {
    const next: Record<ControlAction, boolean> = {
      left: dpadDirsRef.current.left,
      right: dpadDirsRef.current.right,
      up: dpadDirsRef.current.up,
      down: dpadDirsRef.current.down,
      punch: false,
      kick: false,
      jump: false,
      special: false,
    };

    for (const act of actionTouchesRef.current.values()) {
      next[act] = true;
    }
    if (actionMouseRef.current) {
      next[actionMouseRef.current] = true;
    }

    const prev = activeSetRef.current;
    let changed = false;
    (Object.keys(next) as ControlAction[]).forEach((k) => {
      if (prev[k] !== next[k]) {
        changed = true;
        onInputChange(k, next[k]);
      }
    });

    if (changed) {
      activeSetRef.current = next;
      setActiveSet(next);
    }
  }, [onInputChange]);

  const clearDpad = useCallback(() => {
    dpadTouchIdRef.current = null;
    dpadMouseDownRef.current = false;
    dpadDirsRef.current = { left: false, right: false, up: false, down: false };
    setThumbOffset({ x: 0, y: 0 });
    syncAllInputs();
  }, [syncAllInputs]);

  const updateDpadFromPoint = useCallback(
    (clientX: number, clientY: number) => {
      const crossEl = dpadCrossRef.current || dpadAreaRef.current;
      if (!crossEl) return;

      const rect = crossEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const radius = Math.max(40, Math.min(rect.width, rect.height) * 0.5);

      // Visual clamped pivot indicator
      const maxOffset = 14;
      const ratio = dist > 0 ? Math.min(1, dist / radius) : 0;
      setThumbOffset({
        x: dist > 0 ? (dx / dist) * maxOffset * ratio : 0,
        y: dist > 0 ? (dy / dist) * maxOffset * ratio : 0,
      });

      const deadzone = radius * 0.14;
      if (dist < deadzone) {
        dpadDirsRef.current = { left: false, right: false, up: false, down: false };
        syncAllInputs();
        return;
      }

      // 8-way fighting game D-pad angle sectors (50° pure cardinals, 40° smooth diagonals)
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      dpadDirsRef.current = {
        right: Math.abs(deg) <= 65,
        left: Math.abs(deg) >= 115,
        up: deg <= -25 && deg >= -155,
        down: deg >= 25 && deg <= 155,
      };
      syncAllInputs();
    },
    [syncAllInputs]
  );

  // Reset everything whenever disabled (pause, K.O., intro)
  useEffect(() => {
    if (disabled) {
      dpadTouchIdRef.current = null;
      dpadMouseDownRef.current = false;
      dpadDirsRef.current = { left: false, right: false, up: false, down: false };
      actionTouchesRef.current.clear();
      actionMouseRef.current = null;
      setThumbOffset({ x: 0, y: 0 });
      syncAllInputs();
    }
  }, [disabled, syncAllInputs]);

  // Native non-passive touch listeners for silky-smooth slideable D-pad (zero scroll/zoom conflict!)
  useEffect(() => {
    const el = dpadAreaRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (disabled) return;
      lastTouchTimeRef.current = performance.now();
      e.preventDefault();
      if (dpadTouchIdRef.current === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        dpadTouchIdRef.current = t.identifier;
        updateDpadFromPoint(t.clientX, t.clientY);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (disabled || dpadTouchIdRef.current === null) return;
      e.preventDefault();
      for (let i = 0; i < e.touches.length; i++) {
        const t = e.touches[i];
        if (t.identifier === dpadTouchIdRef.current) {
          updateDpadFromPoint(t.clientX, t.clientY);
          break;
        }
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      if (dpadTouchIdRef.current === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === dpadTouchIdRef.current) {
          e.preventDefault();
          clearDpad();
          break;
        }
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    el.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEndOrCancel);
      el.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, [disabled, updateDpadFromPoint, clearDpad]);

  // Global mouse & stray-touch cleanup so inputs can never get stuck
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!disabled && dpadMouseDownRef.current) {
        updateDpadFromPoint(e.clientX, e.clientY);
      }
    };
    const onMouseUp = () => {
      if (dpadMouseDownRef.current) {
        clearDpad();
      }
      if (actionMouseRef.current !== null) {
        actionMouseRef.current = null;
        syncAllInputs();
      }
    };
    const onGlobalTouchEnd = (e: TouchEvent) => {
      let changed = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const id = e.changedTouches[i].identifier;
        if (actionTouchesRef.current.has(id)) {
          actionTouchesRef.current.delete(id);
          changed = true;
        }
      }
      if (changed) syncAllInputs();
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchend', onGlobalTouchEnd);
    window.addEventListener('touchcancel', onGlobalTouchEnd);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchend', onGlobalTouchEnd);
      window.removeEventListener('touchcancel', onGlobalTouchEnd);
    };
  }, [disabled, updateDpadFromPoint, clearDpad, syncAllInputs]);

  // Multi-touch + mouse handlers for right-side action buttons (SOCO, CHUTE, PULO, ESPECIAL)
  const bindActionBtn = (action: ActionBtn) => ({
    onTouchStart: (e: React.TouchEvent) => {
      if (disabled) return;
      if (action === 'special' && !specialReady) return;
      lastTouchTimeRef.current = performance.now();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        actionTouchesRef.current.set(e.changedTouches[i].identifier, action);
      }
      syncAllInputs();
    },
    onTouchEnd: (e: React.TouchEvent) => {
      lastTouchTimeRef.current = performance.now();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        actionTouchesRef.current.delete(e.changedTouches[i].identifier);
      }
      syncAllInputs();
    },
    onTouchCancel: (e: React.TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        actionTouchesRef.current.delete(e.changedTouches[i].identifier);
      }
      syncAllInputs();
    },
    onMouseDown: (e: React.MouseEvent) => {
      if (disabled) return;
      if (performance.now() - lastTouchTimeRef.current < 500) return;
      if (action === 'special' && !specialReady) return;
      e.preventDefault();
      e.stopPropagation();
      actionMouseRef.current = action;
      syncAllInputs();
    },
    onMouseUp: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (actionMouseRef.current === action) {
        actionMouseRef.current = null;
        syncAllInputs();
      }
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const anyDpadActive = activeSet.up || activeSet.down || activeSet.left || activeSet.right;

  const armStyle = (pressed: boolean): React.CSSProperties => ({
    background: pressed
      ? 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)'
      : 'linear-gradient(180deg, rgba(84,104,128,0.92) 0%, rgba(45,58,74,0.95) 100%)',
    boxShadow: pressed
      ? 'inset 0 0 10px rgba(224,242,254,0.85), 0 0 12px rgba(56,189,248,0.85)'
      : 'inset 2px 2px 0 rgba(226,232,240,0.45), inset -2px -2px 0 rgba(15,23,42,0.75)',
  });

  return (
    <div className="pointer-events-none absolute inset-0 z-30 select-none touch-none overflow-hidden">
      {/* ===================================================================
          LEFT SIDE: CONTINUOUS SLIDEABLE 8-WAY D-PAD (ZERO CENTER GAP!)
         =================================================================== */}
      <div
        ref={dpadAreaRef}
        onMouseDown={(e) => {
          if (disabled) return;
          if (performance.now() - lastTouchTimeRef.current < 500) return;
          e.preventDefault();
          dpadMouseDownRef.current = true;
          updateDpadFromPoint(e.clientX, e.clientY);
        }}
        onContextMenu={(e) => e.preventDefault()}
        className="landscape-compact-dpad pointer-events-auto absolute touch-none select-none cursor-pointer p-5 -ml-3 -mb-3"
        style={{
          left: 'max(10px, env(safe-area-inset-left))',
          bottom: 'max(22px, 5vh, calc(env(safe-area-inset-bottom) + 16px))',
        }}
        aria-label="Direcional deslizável de 8 direções"
      >
        {/* Subtle outer circular guide ring for comfortable thumb sliding */}
        <div
          ref={dpadCrossRef}
          className={`relative w-[148px] h-[148px] sm:w-[178px] sm:h-[178px] rounded-full border-2 transition-colors duration-75 ${
            anyDpadActive
              ? 'bg-slate-900/55 border-sky-400/70 shadow-[0_0_18px_rgba(56,189,248,0.35)]'
              : 'bg-slate-950/40 border-slate-300/25'
          }`}
        >
          {/* Solid black outer cross backing for crisp NES silhouette (zero dead gaps!) */}
          <div className="pointer-events-none absolute left-1/2 top-[6px] bottom-[6px] -translate-x-1/2 w-[52px] sm:w-[62px] rounded-[10px] bg-[#0b101b] shadow-[0_4px_0_#000]" />
          <div className="pointer-events-none absolute top-1/2 left-[6px] right-[6px] -translate-y-1/2 h-[52px] sm:h-[62px] rounded-[10px] bg-[#0b101b] shadow-[0_4px_0_#000]" />

          {/* CIMA (UP) ARM */}
          <div
            style={armStyle(activeSet.up)}
            className={`pointer-events-none absolute left-1/2 top-[9px] -translate-x-1/2 w-[46px] h-[52px] sm:w-[56px] sm:h-[62px] rounded-t-[8px] border-t-2 border-x-2 flex flex-col items-center justify-start pt-1.5 transition-transform duration-75 ${
              activeSet.up ? 'border-yellow-200 scale-[1.04] z-20' : 'border-slate-200/70 z-10'
            }`}
          >
            <svg width="18" height="12" viewBox="0 0 20 14" className="mb-0.5">
              <polygon
                points="10,1 18,12 2,12"
                fill={activeSet.up ? '#fef08a' : '#f8fafc'}
                stroke="#0f172a"
                strokeWidth="2"
              />
            </svg>
            <span
              className={`font-pixel text-[6.5px] sm:text-[8px] leading-none pixel-text-shadow ${
                activeSet.up ? 'text-yellow-200' : 'text-white'
              }`}
            >
              CIMA
            </span>
          </div>

          {/* BAIXO (DOWN) ARM */}
          <div
            style={armStyle(activeSet.down)}
            className={`pointer-events-none absolute left-1/2 bottom-[9px] -translate-x-1/2 w-[46px] h-[52px] sm:w-[56px] sm:h-[62px] rounded-b-[8px] border-b-2 border-x-2 flex flex-col items-center justify-end pb-1.5 transition-transform duration-75 ${
              activeSet.down ? 'border-yellow-200 scale-[1.04] z-20' : 'border-slate-200/70 z-10'
            }`}
          >
            <span
              className={`font-pixel text-[6.5px] sm:text-[8px] leading-none pixel-text-shadow mb-0.5 ${
                activeSet.down ? 'text-yellow-200' : 'text-white'
              }`}
            >
              BAIXO
            </span>
            <svg width="18" height="12" viewBox="0 0 20 14">
              <polygon
                points="10,13 18,2 2,2"
                fill={activeSet.down ? '#fef08a' : '#f8fafc'}
                stroke="#0f172a"
                strokeWidth="2"
              />
            </svg>
          </div>

          {/* TRÁS (LEFT) ARM */}
          <div
            style={armStyle(activeSet.left)}
            className={`pointer-events-none absolute left-[9px] top-1/2 -translate-y-1/2 w-[52px] h-[46px] sm:w-[62px] sm:h-[56px] rounded-l-[8px] border-l-2 border-y-2 flex flex-col items-center justify-center pr-1.5 transition-transform duration-75 ${
              activeSet.left ? 'border-yellow-200 scale-[1.04] z-20' : 'border-slate-200/70 z-10'
            }`}
          >
            <svg width="13" height="16" viewBox="0 0 15 18" className="mb-0.5">
              <polygon
                points="2,9 13,2 13,16"
                fill={activeSet.left ? '#fef08a' : '#f8fafc'}
                stroke="#0f172a"
                strokeWidth="2"
              />
            </svg>
            <span
              className={`font-pixel text-[6.5px] sm:text-[8px] leading-none pixel-text-shadow ${
                activeSet.left ? 'text-yellow-200' : 'text-white'
              }`}
            >
              TRÁS
            </span>
          </div>

          {/* FRENTE (RIGHT) ARM */}
          <div
            style={armStyle(activeSet.right)}
            className={`pointer-events-none absolute right-[9px] top-1/2 -translate-y-1/2 w-[52px] h-[46px] sm:w-[62px] sm:h-[56px] rounded-r-[8px] border-r-2 border-y-2 flex flex-col items-center justify-center pl-1.5 transition-transform duration-75 ${
              activeSet.right ? 'border-yellow-200 scale-[1.04] z-20' : 'border-slate-200/70 z-10'
            }`}
          >
            <svg width="13" height="16" viewBox="0 0 15 18" className="mb-0.5">
              <polygon
                points="13,9 2,2 2,16"
                fill={activeSet.right ? '#fef08a' : '#f8fafc'}
                stroke="#0f172a"
                strokeWidth="2"
              />
            </svg>
            <span
              className={`font-pixel text-[6px] sm:text-[7.5px] leading-none pixel-text-shadow ${
                activeSet.right ? 'text-yellow-200' : 'text-white'
              }`}
            >
              FRENTE
            </span>
          </div>

          {/* SEAMLESS CENTER BRIDGE + LIVE THUMB-SLIDE PIVOT NUB */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[46px] h-[46px] sm:w-[56px] sm:h-[56px] bg-[#364659] flex items-center justify-center z-[15]">
            <div className="w-[30px] h-[30px] sm:w-[36px] sm:h-[36px] rounded-full bg-slate-900/80 border border-slate-500/50 flex items-center justify-center shadow-[inset_0_2px_4px_rgba(0,0,0,0.75)]">
              <div
                className={`w-[16px] h-[16px] sm:w-[20px] sm:h-[20px] rounded-full border border-black transition-colors duration-75 ${
                  anyDpadActive
                    ? 'bg-gradient-to-b from-yellow-200 to-sky-400 shadow-[0_0_8px_rgba(250,204,21,0.9)]'
                    : 'bg-gradient-to-b from-slate-400 to-slate-600'
                }`}
                style={{
                  transform: `translate(${thumbOffset.x}px, ${thumbOffset.y}px)`,
                }}
              />
            </div>
          </div>

          {/* Diagonal subtle corner glow dots when jumping diagonally (CIMA+FRENTE / CIMA+TRÁS) */}
          {activeSet.up && activeSet.right && (
            <span className="pointer-events-none absolute top-[18px] right-[18px] w-3 h-3 rounded-full bg-yellow-300 shadow-[0_0_10px_#facc15] z-20" />
          )}
          {activeSet.up && activeSet.left && (
            <span className="pointer-events-none absolute top-[18px] left-[18px] w-3 h-3 rounded-full bg-yellow-300 shadow-[0_0_10px_#facc15] z-20" />
          )}
        </div>
      </div>

      {/* ===================================================================
          RIGHT SIDE: COMPACT ERGONOMIC DIAMOND ACTION BUTTONS
          Lifted >= 78px / 16vh above bottom edge to completely clear Netlify badge!
         =================================================================== */}
      <div
        className="landscape-compact-actions pointer-events-auto absolute z-30 touch-none select-none w-[160px] h-[156px] sm:w-[196px] sm:h-[190px]"
        style={{
          right: 'max(12px, env(safe-area-inset-right))',
          bottom: 'max(78px, 16vh, calc(env(safe-area-inset-bottom) + 74px))',
        }}
        aria-label="Botões de ação"
      >
        {/* PULO (Blue circle top-center) */}
        <button
          type="button"
          {...bindActionBtn('jump')}
          className={`absolute left-1/2 top-0 -translate-x-1/2 flex flex-col items-center justify-center w-[50px] h-[50px] sm:w-[62px] sm:h-[62px] rounded-full border-[3px] border-black touch-none select-none cursor-pointer transition-transform duration-75 ${
            activeSet.jump
              ? 'bg-sky-300 scale-95 brightness-125'
              : 'bg-gradient-to-b from-sky-300 via-blue-500 to-blue-800 hover:brightness-110'
          }`}
          style={{
            boxShadow:
              'inset 0 0 0 2px rgba(186,230,253,0.8), inset -2px -3px 0 rgba(0,0,0,0.4), 0 3px 0 #000',
          }}
        >
          <svg width="24" height="24" viewBox="0 0 28 28" className="-mt-0.5">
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
          <span className="pointer-events-none absolute -bottom-3 font-pixel text-[7.5px] sm:text-[9px] text-sky-100 leading-none pixel-text-shadow whitespace-nowrap">
            PULO
          </span>
        </button>

        {/* SOCO (Red circle mid-left) */}
        <button
          type="button"
          {...bindActionBtn('punch')}
          className={`absolute left-0 top-[44%] -translate-y-1/2 flex flex-col items-center justify-center w-[54px] h-[54px] sm:w-[66px] sm:h-[66px] rounded-full border-[3px] border-black touch-none select-none cursor-pointer transition-transform duration-75 ${
            activeSet.punch
              ? 'bg-red-400 scale-95 brightness-125'
              : 'bg-gradient-to-b from-rose-400 via-red-600 to-red-800 hover:brightness-110'
          }`}
          style={{
            boxShadow:
              'inset 0 0 0 2px rgba(254,202,202,0.75), inset -2px -3px 0 rgba(0,0,0,0.45), 0 3px 0 #000',
          }}
        >
          <svg width="26" height="22" viewBox="0 0 30 26" className="-mt-0.5">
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
          <span className="pointer-events-none absolute -bottom-3 font-pixel text-[7.5px] sm:text-[9px] text-red-200 leading-none pixel-text-shadow whitespace-nowrap">
            SOCO
          </span>
        </button>

        {/* CHUTE (Gold/Yellow circle mid-right) */}
        <button
          type="button"
          {...bindActionBtn('kick')}
          className={`absolute right-0 top-[44%] -translate-y-1/2 flex flex-col items-center justify-center w-[54px] h-[54px] sm:w-[66px] sm:h-[66px] rounded-full border-[3px] border-black touch-none select-none cursor-pointer transition-transform duration-75 ${
            activeSet.kick
              ? 'bg-amber-300 scale-95 brightness-125'
              : 'bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-600 hover:brightness-110'
          }`}
          style={{
            boxShadow:
              'inset 0 0 0 2px rgba(254,249,195,0.85), inset -2px -3px 0 rgba(0,0,0,0.4), 0 3px 0 #000',
          }}
        >
          <svg width="26" height="22" viewBox="0 0 30 26" className="-mt-0.5">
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
          <span className="pointer-events-none absolute -bottom-3 font-pixel text-[7.5px] sm:text-[9px] text-amber-200 leading-none pixel-text-shadow whitespace-nowrap">
            CHUTE
          </span>
        </button>

        {/* ESPECIAL (Glowing Star Button bottom-center — label sits cleanly inside container above Netlify badge!) */}
        <button
          type="button"
          {...bindActionBtn('special')}
          disabled={!specialReady && !disabled}
          className={`absolute left-1/2 bottom-[14px] -translate-x-1/2 flex flex-col items-center justify-center w-[56px] h-[56px] sm:w-[68px] sm:h-[68px] rounded-full border-[3px] touch-none select-none transition-transform duration-75 ${
            specialReady
              ? `border-yellow-200 bg-gradient-to-b from-yellow-300 via-red-600 to-purple-800 cursor-pointer animate-special-ready ${
                  activeSet.special ? 'scale-95' : ''
                }`
              : 'border-purple-400/50 bg-gradient-to-b from-slate-700/90 to-slate-900/90 opacity-85 cursor-not-allowed'
          }`}
          style={
            !specialReady
              ? {
                  boxShadow: 'inset 0 0 0 2px rgba(148,163,184,0.3), 0 3px 0 #000',
                }
              : undefined
          }
        >
          <svg width="26" height="26" viewBox="0 0 28 28" className="-mt-0.5">
            <polygon
              points="14,2 17.5,10 26,10.8 19.5,16.5 21.5,25 14,20.5 6.5,25 8.5,16.5 2,10.8 10.5,10"
              fill={specialReady ? '#fef08a' : '#94a3b8'}
              stroke="#0f172a"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
          <span
            className={`pointer-events-none absolute -bottom-3.5 font-pixel text-[7.5px] sm:text-[9px] leading-none pixel-text-shadow whitespace-nowrap ${
              specialReady ? 'text-yellow-200' : 'text-slate-200'
            }`}
          >
            {specialReady ? 'ESPECIAL' : `${Math.floor(specialPercent)}%`}
          </span>
        </button>
      </div>
    </div>
  );
};
