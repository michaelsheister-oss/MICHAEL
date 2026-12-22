import React, { useCallback, useEffect, useRef } from 'react';
import { retroAudio } from '../game/audio';
import { FIGHTER_MAP } from '../game/fighters';
import { FighterId } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

interface VsScreenProps {
  p1Id: FighterId;
  p2Id: FighterId;
  stageLabel?: string;
  bonusSpecialReady?: boolean;
  onComplete: () => void;
}

const VS_DURATION_MS = 2500;
const SKIP_GUARD_MS = 280;

export const VsScreen: React.FC<VsScreenProps> = ({
  p1Id,
  p2Id,
  stageLabel = 'STAGE 1: RUA LAMBARI',
  bonusSpecialReady = false,
  onComplete,
}) => {
  const p1 = FIGHTER_MAP[p1Id];
  const p2 = FIGHTER_MAP[p2Id];
  const completedRef = useRef(false);
  const canSkipRef = useRef(false);

  const finishOnce = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    retroAudio.stopSpeech();
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    completedRef.current = false;
    canSkipRef.current = false;

    retroAudio.unlock();
    retroAudio.stopBgm(true);
    retroAudio.setBgmTension(false);

    const impactTimer = window.setTimeout(() => {
      retroAudio.playVsImpact();
    }, 140);

    const voiceTimer = window.setTimeout(() => {
      retroAudio.speakVsAnnouncer(p1.name, p2.name);
    }, 190);

    const skipGuardTimer = window.setTimeout(() => {
      canSkipRef.current = true;
    }, SKIP_GUARD_MS);

    const doneTimer = window.setTimeout(() => {
      finishOnce();
    }, VS_DURATION_MS);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!canSkipRef.current) return;
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        finishOnce();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(impactTimer);
      window.clearTimeout(voiceTimer);
      window.clearTimeout(skipGuardTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [finishOnce, p1.name, p2.name]);

  const handleSkipTap = () => {
    if (!canSkipRef.current) return;
    finishOnce();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleSkipTap}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleSkipTap();
      }}
      aria-label={`${p1.name} versus ${p2.name}. Toque para pular.`}
      className="relative w-full h-full overflow-hidden bg-[#05070e] select-none cursor-pointer flex flex-col justify-between"
    >
      {/* Split Dramatic Fighter Glow Backdrop */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 22% 52%, ${p1.accentColor}44 0%, transparent 52%), radial-gradient(circle at 78% 52%, ${p2.accentColor}44 0%, transparent 52%), linear-gradient(180deg, #05070e 0%, #0d1224 50%, #05070e 100%)`,
        }}
      />

      {/* Animated Diagonal Arcade Speed Stripes */}
      <div className="pointer-events-none absolute -inset-x-32 inset-y-0 vs-stripes-bg opacity-85" />

      {/* Horizontal Dark Contrast Center Band */}
      <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[66%] sm:h-[62%] bg-black/55 border-y-4 border-amber-400/80 shadow-[0_0_32px_rgba(0,0,0,0.9)]" />

      {/* Center 8-bit Jagged Lightning Bolts (SVG pixel-crisp) */}
      <svg
        viewBox="0 0 120 320"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 h-full w-24 sm:w-36 vs-lightning z-10"
      >
        <polygon
          points="68,0 44,72 66,72 34,158 62,158 28,244 58,244 46,320 74,230 50,230 84,142 56,142 90,56 64,56"
          fill="#facc15"
          stroke="#000000"
          strokeWidth="4"
        />
        <polygon
          points="64,0 50,66 64,66 44,152 62,152 40,236 58,236 50,310 68,232 52,232 76,146 58,146 80,60 64,60"
          fill="#fef9c3"
        />
      </svg>

      {/* Main Screen-Shaking Arcade Content Wrapper */}
      <div className="vs-shake relative z-20 flex-1 flex flex-col justify-between px-3 sm:px-8 py-2.5 sm:py-5 min-h-0">
        {/* Top Arcade Header */}
        <header className="flex flex-wrap items-center justify-center gap-2 text-center shrink-0">
          <span className="font-pixel text-[9px] sm:text-xs text-amber-300 pixel-text-shadow tracking-widest">
            CAMPEONATO LAMBARI
          </span>
          <span className="text-slate-500 text-xs" aria-hidden="true">
            ·
          </span>
          <span className="font-pixel text-[8px] sm:text-[11px] text-white pixel-text-shadow tracking-wider">
            {stageLabel}
          </span>
          {bonusSpecialReady && (
            <>
              <span className="text-slate-500 text-xs" aria-hidden="true">
                ·
              </span>
              <span className="font-pixel text-[8px] sm:text-[10px] text-yellow-300 pixel-text-shadow animate-arcade-blink">
                BÔNUS: ESPECIAL 100%!
              </span>
            </>
          )}
        </header>

        {/* Center P1 vs P2 Clash Row */}
        <div className="flex-1 min-h-0 flex items-center justify-center max-w-6xl w-full mx-auto">
          <div className="w-full grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-6">
            {/* PLAYER 1 (LEFT SLIDE-IN) */}
            <div className="vs-slide-left flex flex-col items-center sm:items-end text-center sm:text-right min-w-0">
              <span className="font-pixel text-[9px] sm:text-xs text-amber-300 pixel-text-shadow mb-1 sm:mb-2 tracking-widest">
                PLAYER 1
              </span>
              <div
                className="landscape-compact-vs-portrait relative w-28 h-28 sm:w-44 sm:h-44 md:w-52 md:h-52 border-4 border-white outline outline-4 outline-black bg-slate-900 overflow-hidden shrink-0"
                style={{
                  boxShadow: `0 8px 0 #000, 0 0 28px ${p1.accentColor}88`,
                }}
              >
                <div
                  className="absolute inset-0 opacity-45"
                  style={{
                    background: `linear-gradient(135deg, ${p1.portraitBg} 0%, ${p1.accentColor} 100%)`,
                  }}
                />
                <FighterPortrait id={p1.id} className="relative z-10 w-full h-full" />
              </div>
              <h2 className="landscape-compact-vs-name mt-2 sm:mt-3 font-pixel text-base sm:text-2xl md:text-3xl text-white pixel-text-shadow-lg tracking-wider truncate max-w-full">
                {p1.name}
              </h2>
              <p className="font-pixel text-[7px] sm:text-[10px] text-amber-300 pixel-text-shadow mt-0.5 truncate max-w-full">
                {p1.specialName}
              </p>
            </div>

            {/* CENTER FLASHING GOLD / RED "VS" EMBLEM */}
            <div className="vs-slam relative flex flex-col items-center justify-center px-1 sm:px-4 shrink-0">
              <div className="landscape-compact-vs-badge vs-gold-red-blink font-pixel text-4xl sm:text-6xl md:text-7xl leading-none tracking-tight select-none">
                VS
              </div>
            </div>

            {/* PLAYER 2 / CPU (RIGHT SLIDE-IN) */}
            <div className="vs-slide-right flex flex-col items-center sm:items-start text-center sm:text-left min-w-0">
              <span className="font-pixel text-[9px] sm:text-xs text-sky-300 pixel-text-shadow mb-1 sm:mb-2 tracking-widest">
                CPU
              </span>
              <div
                className="landscape-compact-vs-portrait relative w-28 h-28 sm:w-44 sm:h-44 md:w-52 md:h-52 border-4 border-white outline outline-4 outline-black bg-slate-900 overflow-hidden shrink-0"
                style={{
                  boxShadow: `0 8px 0 #000, 0 0 28px ${p2.accentColor}88`,
                }}
              >
                <div
                  className="absolute inset-0 opacity-45"
                  style={{
                    background: `linear-gradient(225deg, ${p2.portraitBg} 0%, ${p2.accentColor} 100%)`,
                  }}
                />
                <FighterPortrait id={p2.id} className="relative z-10 w-full h-full" mirrored />
              </div>
              <h2 className="landscape-compact-vs-name mt-2 sm:mt-3 font-pixel text-base sm:text-2xl md:text-3xl text-white pixel-text-shadow-lg tracking-wider truncate max-w-full">
                {p2.name}
              </h2>
              <p className="font-pixel text-[7px] sm:text-[10px] text-sky-300 pixel-text-shadow mt-0.5 truncate max-w-full">
                {p2.specialName}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Skip Prompt */}
        <footer className="flex items-center justify-center shrink-0">
          <span className="font-pixel text-[7.5px] sm:text-[10px] text-slate-300/90 pixel-text-shadow tracking-widest animate-arcade-blink">
            TOQUE NA TELA PARA PULAR
          </span>
        </footer>
      </div>

      {/* Impact White Flash Overlay (fires right as VS slams!) */}
      <div className="pointer-events-none absolute inset-0 z-30 bg-white vs-flash" />

      {/* Subtle CRT Scanlines */}
      <div className="crt-scanlines absolute inset-0 z-30 opacity-30" />
    </div>
  );
};
