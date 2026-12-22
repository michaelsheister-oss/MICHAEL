import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Skull } from 'lucide-react';
import { retroAudio } from '../game/audio';
import { FighterPortrait } from './FighterPortrait';

interface BossWarningScreenProps {
  onComplete: () => void;
}

const TOTAL_DURATION_MS = 4300;
const REVEAL_AT_MS = 1750;
const SKIP_GUARD_MS = 1200;

export const BossWarningScreen: React.FC<BossWarningScreenProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<'warning' | 'reveal'>('warning');
  const doneRef = useRef(false);
  const canSkipRef = useRef(false);

  const finishOnce = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    doneRef.current = false;
    canSkipRef.current = false;

    retroAudio.unlock();
    retroAudio.stopBgm(true);
    retroAudio.setBgmTension(false);
    retroAudio.playWarningSiren();

    const secondSiren = window.setTimeout(() => {
      retroAudio.playWarningSiren();
    }, 1150);

    const skipGuard = window.setTimeout(() => {
      canSkipRef.current = true;
    }, SKIP_GUARD_MS);

    const revealTimer = window.setTimeout(() => {
      setPhase('reveal');
      retroAudio.playSoulWaveScream();
    }, REVEAL_AT_MS);

    const endTimer = window.setTimeout(() => {
      finishOnce();
    }, TOTAL_DURATION_MS);

    const handleKey = (e: KeyboardEvent) => {
      if (!canSkipRef.current) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        finishOnce();
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      window.clearTimeout(secondSiren);
      window.clearTimeout(skipGuard);
      window.clearTimeout(revealTimer);
      window.clearTimeout(endTimer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [finishOnce]);

  const handleTap = () => {
    if (!canSkipRef.current) return;
    finishOnce();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleTap}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleTap();
      }}
      aria-label="Aviso de Chefão Final: Loira do Bonfim"
      className="relative w-full h-full overflow-hidden bg-[#04060e] flex flex-col items-center justify-center p-4 sm:p-8 select-none cursor-pointer"
    >
      {/* Dramatic red/cyan haunted backdrop */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background:
            phase === 'warning'
              ? 'radial-gradient(circle at 50% 50%, rgba(220,38,38,0.34) 0%, rgba(10,4,12,0.96) 65%, #030208 100%)'
              : 'radial-gradient(circle at 50% 45%, rgba(34,211,238,0.32) 0%, rgba(4,12,28,0.96) 65%, #02050d 100%)',
        }}
      />

      {/* Top & bottom arcade caution stripes */}
      <div
        className="pointer-events-none absolute top-0 inset-x-0 h-5 sm:h-7 border-b-2 border-black"
        style={{
          backgroundImage:
            phase === 'warning'
              ? 'repeating-linear-gradient(-45deg, #dc2626 0px, #dc2626 16px, #0f172a 16px, #0f172a 32px)'
              : 'repeating-linear-gradient(-45deg, #06b6d4 0px, #06b6d4 16px, #081226 16px, #081226 32px)',
        }}
      />
      <div
        className="pointer-events-none absolute bottom-0 inset-x-0 h-5 sm:h-7 border-t-2 border-black"
        style={{
          backgroundImage:
            phase === 'warning'
              ? 'repeating-linear-gradient(-45deg, #dc2626 0px, #dc2626 16px, #0f172a 16px, #0f172a 32px)'
              : 'repeating-linear-gradient(-45deg, #06b6d4 0px, #06b6d4 16px, #081226 16px, #081226 32px)',
        }}
      />

      {phase === 'warning' ? (
        <div className="relative z-10 flex flex-col items-center text-center gap-3 sm:gap-5 vs-shake">
          <div className="flex items-center justify-center gap-3 text-red-500 animate-arcade-blink">
            <Skull className="w-8 h-8 sm:w-12 sm:h-12" />
            <span className="font-pixel text-2xl sm:text-5xl md:text-6xl tracking-widest pixel-text-shadow-lg">
              WARNING!
            </span>
            <Skull className="w-8 h-8 sm:w-12 sm:h-12" />
          </div>
          <div className="font-pixel text-xs sm:text-xl md:text-2xl text-amber-300 tracking-wider pixel-text-shadow">
            CHALLENGER APPROACHING!
          </div>
          <div className="font-pixel text-[8px] sm:text-xs text-red-200/80 tracking-widest mt-1">
            UMA PRESENÇA SOBRENATURAL INVADIU A RUA LAMBARI...
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex flex-col items-center text-center gap-3 sm:gap-4 max-w-2xl">
          <div className="font-pixel text-[9px] sm:text-sm text-cyan-300 tracking-widest pixel-text-shadow animate-arcade-blink">
            CHEFÃO FINAL SECRETO
          </div>

          <div
            className="relative w-28 h-28 sm:w-40 sm:h-40 border-4 border-cyan-300 outline outline-4 outline-black bg-[#041122] overflow-hidden"
            style={{
              boxShadow: '0 8px 0 #000, 0 0 42px rgba(34,211,238,0.75)',
            }}
          >
            <FighterPortrait id="loira" className="w-full h-full" />
          </div>

          <h1 className="font-pixel text-xl sm:text-4xl md:text-5xl text-white pixel-text-shadow-lg tracking-wider">
            LOIRA DO BONFIM!
          </h1>

          <div className="font-pixel text-[9px] sm:text-sm text-cyan-200 pixel-text-shadow tracking-wider">
            (O TERROR DO CEMITÉRIO)
          </div>

          <div className="mt-2 font-pixel text-[7.5px] sm:text-[10px] text-slate-300 tracking-widest animate-arcade-blink">
            TOQUE PARA ENFRENTAR
          </div>
        </div>
      )}

      <div className="crt-scanlines absolute inset-0 z-20 opacity-30" />
    </div>
  );
};
