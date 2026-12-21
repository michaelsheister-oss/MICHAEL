import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Shuffle, Volume2, VolumeX } from 'lucide-react';
import { retroAudio } from '../game/audio';
import { createFighterRuntime } from '../game/engine';
import { FIGHTERS, FIGHTER_MAP, loadCareerWins } from '../game/fighters';
import { drawFighterSprite } from '../game/pixelArt';
import { spriteManager } from '../game/spriteManager';
import { FighterId } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

interface SelectScreenProps {
  initialP1: FighterId;
  initialP2: FighterId;
  muted: boolean;
  onToggleMute: () => void;
  onStartMatch: (p1: FighterId, p2: FighterId) => void;
}

const StatRow: React.FC<{
  label: string;
  value: number;
  emptyBorder: string;
}> = ({ label, value, emptyBorder }) => (
  <div className="flex items-center gap-1.5 sm:gap-2">
    <span className="font-pixel text-[8px] sm:text-[11px] text-white w-8 sm:w-11 shrink-0 pixel-text-shadow">
      {label}
    </span>
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`inline-block w-2.5 h-2.5 sm:w-4 sm:h-4 border-[1.5px] sm:border-2 ${
            i <= value
              ? 'bg-gradient-to-b from-yellow-200 via-amber-400 to-amber-500 border-black shadow-[inset_1px_1px_0_rgba(255,255,255,0.6)]'
              : `bg-black/30 ${emptyBorder}`
          }`}
        />
      ))}
    </div>
  </div>
);

const GirderBeam: React.FC = () => (
  <div className="hidden sm:flex flex-1 h-4 bg-[#27364a] border-y-2 border-black overflow-hidden items-center">
    <svg className="w-full h-full" preserveAspectRatio="none" viewBox="0 0 200 16">
      <line x1="0" y1="2" x2="200" y2="2" stroke="#64748b" strokeWidth="2" />
      <line x1="0" y1="14" x2="200" y2="14" stroke="#0f172a" strokeWidth="2" />
      <polyline
        points="0,14 12,2 24,14 36,2 48,14 60,2 72,14 84,2 96,14 108,2 120,14 132,2 144,14 156,2 168,14 180,2 192,14 204,2"
        fill="none"
        stroke="#475569"
        strokeWidth="2.5"
      />
    </svg>
  </div>
);

export const SelectScreen: React.FC<SelectScreenProps> = ({
  initialP1,
  initialP2,
  muted,
  onToggleMute,
  onStartMatch,
}) => {
  const [p1Id, setP1Id] = useState<FighterId>(initialP1);
  const [p2Id, setP2Id] = useState<FighterId>(initialP2);
  const [careerWins] = useState<Record<FighterId, number>>(() => loadCareerWins());
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const p1Config = FIGHTER_MAP[p1Id];
  const p2Config = FIGHTER_MAP[p2Id];

  // Start "SELECT YOUR FIGHTER" 130 BPM arcade loop (auto-starts on first user touch on mobile!)
  useEffect(() => {
    retroAudio.startBgm('select');
    return () => {
      retroAudio.stopBgm(false);
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const idx = FIGHTERS.findIndex((f) => f.id === p1Id);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        retroAudio.unlock();
        retroAudio.playMenuMove();
        setP1Id(FIGHTERS[(idx + 1) % FIGHTERS.length].id);
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        retroAudio.unlock();
        retroAudio.playMenuMove();
        setP1Id(FIGHTERS[(idx - 1 + FIGHTERS.length) % FIGHTERS.length].id);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        retroAudio.unlock();
        retroAudio.playMenuConfirm();
        onStartMatch(p1Id, p2Id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [p1Id, p2Id, onStartMatch]);

  // Unified Full-Width Street Stage Preview Canvas matching Reference Mockup #4!
  useEffect(() => {
    let raf = 0;
    let lastTime = performance.now();
    const f1 = createFighterRuntime(1, p1Id);
    const f2 = createFighterRuntime(2, p2Id);
    f1.x = 154;
    f1.y = 156;
    f1.facing = 1;
    f2.x = 326;
    f2.y = 156;
    f2.facing = -1;

    const loop = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;
      f1.animTime += dt;
      f2.animTime += dt;

      const canvas = stageCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          const W = canvas.width;
          const H = canvas.height;

          const stageBg = spriteManager.getStageBackground();
          if (stageBg && stageBg.complete && stageBg.naturalWidth > 0) {
            // Show lower portion of Rua Lambari so fighters stand squarely on the real asphalt strip
            const srcY = Math.round(stageBg.naturalHeight * 0.34);
            const srcH = stageBg.naturalHeight - srcY;
            ctx.drawImage(stageBg, 0, srcY, stageBg.naturalWidth, srcH, 0, 0, W, H);
            // Subtle dark top vignette so the header and stat banners pop cleanly
            const grad = ctx.createLinearGradient(0, 0, 0, 56);
            grad.addColorStop(0, 'rgba(6, 8, 14, 0.78)');
            grad.addColorStop(1, 'rgba(6, 8, 14, 0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, W, 56);
          } else {
            ctx.fillStyle = '#05070c';
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#696d70';
            ctx.fillRect(0, 126, W, H - 126);
          }

          // Draw both fighters LARGE and heroic standing right on the Rua Lambari asphalt!
          drawFighterSprite(ctx, f1, true, f1.y, 108);
          drawFighterSprite(ctx, f2, true, f2.y, 108);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [p1Id, p2Id]);

  const handleSelectP1 = (id: FighterId) => {
    retroAudio.unlock();
    retroAudio.playMenuMove();
    setP1Id(id);
    if (id === p2Id) {
      const alt = FIGHTERS.find((f) => f.id !== id)!.id;
      setP2Id(alt);
    }
  };

  const cycleCpu = (dir: 1 | -1) => {
    retroAudio.unlock();
    retroAudio.playMenuMove();
    const idx = FIGHTERS.findIndex((f) => f.id === p2Id);
    setP2Id(FIGHTERS[(idx + dir + FIGHTERS.length) % FIGHTERS.length].id);
  };

  const randomCpu = () => {
    retroAudio.unlock();
    retroAudio.playMenuMove();
    const pool = FIGHTERS.filter((f) => f.id !== p1Id);
    setP2Id(pool[Math.floor(Math.random() * pool.length)].id);
  };

  return (
    <div className="relative w-full h-full flex flex-col justify-between bg-[#06080e] text-white overflow-hidden">
      {/* LEFT & RIGHT BRICK WALL PILLARS (matching mockup #4!) */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-3 sm:w-9 z-10"
        style={{
          backgroundColor: '#7a4532',
          backgroundImage:
            'repeating-linear-gradient(0deg, transparent 0px, transparent 10px, #1a0f0c 10px, #1a0f0c 12px), repeating-linear-gradient(90deg, transparent 0px, transparent 18px, #1a0f0c 18px, #1a0f0c 20px)',
          borderRight: '3px solid #000',
        }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-3 sm:w-9 z-10"
        style={{
          backgroundColor: '#7a4532',
          backgroundImage:
            'repeating-linear-gradient(0deg, transparent 0px, transparent 10px, #1a0f0c 10px, #1a0f0c 12px), repeating-linear-gradient(90deg, transparent 0px, transparent 18px, #1a0f0c 18px, #1a0f0c 20px)',
          borderLeft: '3px solid #000',
        }}
      />

      {/* TOP HEADER: GIRDERS + NES FIGHTING CHAMPIONSHIP + SELECT YOUR FIGHTER */}
      <header className="landscape-compact-select-header relative z-20 px-4 sm:px-12 pt-1.5 sm:pt-3 pb-0.5 shrink-0">
        {/* Girder bar row */}
        <div className="flex items-center justify-center gap-3 mb-0.5 sm:mb-1">
          <GirderBeam />
          <span className="font-pixel text-[8px] sm:text-xs md:text-sm text-white tracking-wider pixel-text-shadow whitespace-nowrap">
            NES FIGHTING CHAMPIONSHIP
          </span>
          <GirderBeam />
        </div>

        {/* Giant Gold Beveled Title */}
        <div className="text-center relative">
          <h1 className="landscape-compact-select-title font-pixel text-base sm:text-3xl md:text-4xl text-transparent bg-clip-text bg-gradient-to-b from-yellow-100 via-amber-400 to-orange-600 drop-shadow-[0_3px_0_#000] tracking-wide leading-tight">
            LAMBARI FIGHTERS
          </h1>
          {/* Subtle sound toggle tucked cleanly top-right */}
          <button
            type="button"
            onClick={() => {
              retroAudio.unlock();
              onToggleMute();
            }}
            className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 sm:w-8 sm:h-8 bg-slate-900/90 border-2 border-slate-500 text-amber-300 hover:bg-slate-800 cursor-pointer"
            title={muted ? 'Ativar som 8-bit' : 'Silenciar som 8-bit'}
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>
        </div>

        {/* PRESS START  ---  SELECT YOUR FIGHTER  ---  CREDIT 01 */}
        <div className="max-w-5xl mx-auto flex items-center justify-between px-1 sm:px-4 mt-0.5">
          <span className="font-pixel text-[7px] sm:text-xs text-amber-300 animate-arcade-blink pixel-text-shadow whitespace-nowrap">
            PRESS START
          </span>
          <span className="font-pixel text-[8px] sm:text-sm text-white tracking-widest pixel-text-shadow whitespace-nowrap">
            SELECT YOUR FIGHTER
          </span>
          <span className="font-pixel text-[7px] sm:text-xs text-amber-300 pixel-text-shadow whitespace-nowrap">
            CREDIT 01
          </span>
        </div>
      </header>

      {/* 5 FIGHTER PORTRAITS ROW (matching mockup #4 corner brackets!) */}
      <section className="relative z-20 px-4 sm:px-14 py-1 shrink-0" aria-label="Escolha seu lutador">
        <div className="max-w-5xl mx-auto grid grid-cols-5 gap-2 sm:gap-4">
          {FIGHTERS.map((fighter) => {
            const isP1 = fighter.id === p1Id;
            const isP2 = fighter.id === p2Id;
            const wins = careerWins[fighter.id] || 0;
            return (
              <button
                key={fighter.id}
                type="button"
                onClick={() => handleSelectP1(fighter.id)}
                className="group relative flex flex-col items-center cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
              >
                {/* Portrait Box with 1P Red / 2P Blue Arcade Selection Brackets */}
                <div
                  className={`landscape-compact-portrait relative w-full aspect-[192/208] max-w-[82px] sm:max-w-[136px] bg-slate-900 border-[3px] transition-transform duration-100 ${
                    isP1
                      ? 'border-red-500 scale-[1.03] shadow-[0_0_16px_rgba(239,68,68,0.65)]'
                      : isP2
                        ? 'border-sky-400 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                        : 'border-white hover:border-amber-300'
                  }`}
                >
                  {/* White inner corner brackets like mockup */}
                  {(isP1 || isP2) && (
                    <>
                      <span className="pointer-events-none absolute -top-1 -left-1 w-3 h-3 border-t-[3px] border-l-[3px] border-white z-10" />
                      <span className="pointer-events-none absolute -top-1 -right-1 w-3 h-3 border-t-[3px] border-r-[3px] border-white z-10" />
                      <span className="pointer-events-none absolute -bottom-1 -left-1 w-3 h-3 border-b-[3px] border-l-[3px] border-white z-10" />
                      <span className="pointer-events-none absolute -bottom-1 -right-1 w-3 h-3 border-b-[3px] border-r-[3px] border-white z-10" />
                    </>
                  )}

                  {/* 1P Badge (top-right like Lucas in mockup!) */}
                  {isP1 && (
                    <span className="absolute -top-2.5 right-0.5 z-20 bg-red-600 border-2 border-black px-1 py-0.5 font-pixel text-[8px] sm:text-[11px] text-white leading-none shadow-[0_2px_0_#000]">
                      1P
                    </span>
                  )}

                  {/* 2P Badge (top-left like Michael in mockup!) */}
                  {isP2 && (
                    <span className="absolute -top-2.5 left-0.5 z-20 bg-blue-600 border-2 border-black px-1 py-0.5 font-pixel text-[8px] sm:text-[11px] text-white leading-none shadow-[0_2px_0_#000]">
                      2P
                    </span>
                  )}

                  <FighterPortrait id={fighter.id} className="w-full h-full" />
                </div>

                {/* Bold White Fighter Name */}
                <span className="mt-1 sm:mt-1.5 font-pixel text-[7.5px] sm:text-xs text-white tracking-wider pixel-text-shadow truncate max-w-full">
                  {fighter.name}
                </span>
                {wins > 0 && (
                  <span className="font-pixel text-[6px] sm:text-[8px] text-amber-300 leading-none">
                    {wins}W
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* BOTTOM UNIFIED FULL-WIDTH ARENA STAGE (1P Red Banner + Live Street Canvas + 2P Blue Banner) */}
      <section className="relative flex-1 min-h-0 w-full overflow-hidden">
        {/* Continuous full-width street + halftone canvas with large facing sprites */}
        <canvas
          ref={stageCanvasRef}
          width={480}
          height={176}
          className="pixel-canvas absolute inset-0 w-full h-full object-cover object-bottom"
        />

        {/* FLUSH-LEFT RED 1P STAT BANNER (matching mockup #4!) */}
        <div className="pointer-events-none absolute left-0 top-2 sm:top-4 z-10 w-[34%] sm:w-[27%] bg-gradient-to-r from-[#8f1d1d]/95 via-[#7f1d1d]/90 to-[#7f1d1d]/75 border-y-[3px] border-r-[3px] border-red-400 shadow-[0_4px_0_#000] px-2.5 sm:px-5 py-1.5 sm:py-3">
          <div className="font-pixel text-[8px] sm:text-sm text-white pixel-text-shadow truncate">
            1P: {p1Config.name}
          </div>
          <div className="mt-1.5 sm:mt-2.5 space-y-1 sm:space-y-1.5">
            <StatRow label="POW" value={p1Config.pow} emptyBorder="border-red-400/70" />
            <StatRow label="SPD" value={p1Config.spd} emptyBorder="border-red-400/70" />
            <StatRow label="DEF" value={p1Config.def} emptyBorder="border-red-400/70" />
          </div>
          <div className="mt-1.5 sm:mt-3">
            <div className="font-pixel text-[7px] sm:text-[9px] text-amber-300 pixel-text-shadow">
              SPECIAL:
            </div>
            <div className="font-pixel text-[7.5px] sm:text-[10px] text-white pixel-text-shadow leading-snug mt-0.5">
              {p1Config.specialName}
            </div>
          </div>
        </div>

        {/* FLUSH-RIGHT BLUE 2P (CPU) STAT BANNER (matching mockup #4!) */}
        <div className="absolute right-0 top-2 sm:top-4 z-10 w-[34%] sm:w-[27%] bg-gradient-to-l from-[#173f78]/95 via-[#1e3a6e]/90 to-[#1e3a6e]/75 border-y-[3px] border-l-[3px] border-sky-400 shadow-[0_4px_0_#000] px-2.5 sm:px-5 py-1.5 sm:py-3">
          <div className="flex items-center justify-between gap-1">
            <div className="font-pixel text-[8px] sm:text-sm text-white pixel-text-shadow truncate">
              2P: {p2Config.name}
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => cycleCpu(-1)}
                className="p-0.5 bg-blue-900 border border-black text-white hover:bg-blue-700 cursor-pointer"
                title="Rival anterior"
                aria-label="Rival anterior"
              >
                <ChevronLeft className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </button>
              <button
                type="button"
                onClick={randomCpu}
                className="p-0.5 bg-blue-900 border border-black text-amber-300 hover:bg-blue-700 cursor-pointer"
                title="Rival aleatório"
                aria-label="Rival aleatório"
              >
                <Shuffle className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => cycleCpu(1)}
                className="p-0.5 bg-blue-900 border border-black text-white hover:bg-blue-700 cursor-pointer"
                title="Próximo rival"
                aria-label="Próximo rival"
              >
                <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          </div>
          <div className="mt-1.5 sm:mt-2.5 space-y-1 sm:space-y-1.5">
            <StatRow label="POW" value={p2Config.pow} emptyBorder="border-sky-400/70" />
            <StatRow label="SPD" value={p2Config.spd} emptyBorder="border-sky-400/70" />
            <StatRow label="DEF" value={p2Config.def} emptyBorder="border-sky-400/70" />
          </div>
          <div className="mt-1.5 sm:mt-3">
            <div className="font-pixel text-[7px] sm:text-[9px] text-amber-300 pixel-text-shadow">
              SPECIAL:
            </div>
            <div className="font-pixel text-[7.5px] sm:text-[10px] text-white pixel-text-shadow leading-snug mt-0.5">
              {p2Config.specialName}
            </div>
          </div>
        </div>

        {/* CENTER-BOTTOM STAGE LABEL + BATTLE CTA BUTTON */}
        <div className="absolute inset-x-0 bottom-1.5 sm:bottom-3 z-20 flex flex-col items-center pointer-events-none">
          <div className="font-pixel text-[8px] sm:text-xs text-white tracking-wider pixel-text-shadow mb-1 sm:mb-1.5">
            STAGE 1: RUA LAMBARI
          </div>
          <button
            type="button"
            onClick={() => {
              retroAudio.unlock();
              retroAudio.playMenuConfirm();
              onStartMatch(p1Id, p2Id);
            }}
            className="pointer-events-auto px-5 sm:px-8 py-1.5 sm:py-2.5 bg-gradient-to-b from-amber-300 via-amber-500 to-orange-600 border-[3px] border-black font-pixel text-[10px] sm:text-sm text-black hover:brightness-110 active:translate-y-0.5 transition-transform cursor-pointer whitespace-nowrap"
            style={{
              boxShadow: 'inset 2px 2px 0 rgba(255,255,255,0.65), 0 4px 0 #000',
            }}
          >
            LUTAR!
          </button>
        </div>
      </section>

      {/* Subtle retro scanlines */}
      <div className="crt-scanlines absolute inset-0 z-30 opacity-30" />
    </div>
  );
};
