import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { retroAudio } from '../game/audio';
import { BonusCarEngine, BonusHudSnapshot } from '../game/bonusEngine';
import { createEmptyInput } from '../game/engine';
import { STAGE_H, STAGE_W } from '../game/pixelArt';
import { FighterId, InputState } from '../game/types';
import { FighterPortrait } from './FighterPortrait';
import { TouchControls } from './TouchControls';

interface BonusCarScreenProps {
  p1Id: FighterId;
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (result: { perfect: boolean; scoreEarned: number; damagePct: number }) => void;
}

const HP_SEGMENTS = 20;

const STAGE_STATUS_TEXT: Record<0 | 1 | 2 | 3, string> = {
  0: '100% INTACTO',
  1: 'VIDROS QUEBRADOS',
  2: 'AMASSADO + FUMAÇA',
  3: 'SUCATA EM CHAMAS!',
};

export const BonusCarScreen: React.FC<BonusCarScreenProps> = ({
  p1Id,
  muted,
  onToggleMute,
  onComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BonusCarEngine | null>(null);
  const touchInputRef = useRef<InputState>(createEmptyInput());
  const keyInputRef = useRef<InputState>(createEmptyInput());
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [hud, setHud] = useState<BonusHudSnapshot>(() => {
    const engine = new BonusCarEngine(p1Id);
    engineRef.current = engine;
    return engine.getHudSnapshot();
  });

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = () => {
    retroAudio.unlock();
    try {
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
      else void document.exitFullscreen?.();
    } catch {
      // ignore on unsupported browsers
    }
  };

  useEffect(() => {
    retroAudio.setBgmTension(false);
    retroAudio.startBgm('fight', true);
    return () => {
      retroAudio.setBgmTension(false);
      retroAudio.stopBgm(true);
      retroAudio.stopSpeech();
    };
  }, []);

  useEffect(() => {
    const mapKey = (code: string, key: string): keyof InputState | null => {
      const k = key.toLowerCase();
      if (code === 'ArrowLeft' || k === 'a') return 'left';
      if (code === 'ArrowRight' || k === 'd') return 'right';
      if (code === 'ArrowUp' || k === 'w') return 'up';
      if (code === 'ArrowDown' || k === 's') return 'down';
      if (k === 'j' || k === 'z') return 'punch';
      if (k === 'k' || k === 'x') return 'kick';
      if (code === 'Space') return 'jump';
      if (k === 'l' || k === 'c' || code === 'ShiftLeft' || code === 'ShiftRight') return 'special';
      return null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const action = mapKey(e.code, e.key);
      if (action) {
        e.preventDefault();
        retroAudio.unlock();
        keyInputRef.current[action] = true;
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      const action = mapKey(e.code, e.key);
      if (action) keyInputRef.current[action] = false;
    };
    const handleBlur = () => {
      keyInputRef.current = createEmptyInput();
      touchInputRef.current = createEmptyInput();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  const handleTouchChange = useCallback((action: keyof InputState, pressed: boolean) => {
    retroAudio.unlock();
    touchInputRef.current[action] = pressed;
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;

    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;

      const engine = engineRef.current;
      const canvas = canvasRef.current;
      if (engine && canvas) {
        const merged: InputState = {
          left: keyInputRef.current.left || touchInputRef.current.left,
          right: keyInputRef.current.right || touchInputRef.current.right,
          up: keyInputRef.current.up || touchInputRef.current.up,
          down: keyInputRef.current.down || touchInputRef.current.down,
          punch: keyInputRef.current.punch || touchInputRef.current.punch,
          kick: keyInputRef.current.kick || touchInputRef.current.kick,
          jump: keyInputRef.current.jump || touchInputRef.current.jump,
          special: keyInputRef.current.special || touchInputRef.current.special,
        };
        engine.update(dt, merged);

        const ctx = canvas.getContext('2d');
        if (ctx) engine.render(ctx);

        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.05) {
          hudSyncAccum = 0;
          setHud(engine.getHudSnapshot());
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const carHpPct = Math.max(0, Math.min(100, (hud.carHp / hud.carMaxHp) * 100));
  const carTrailPct = Math.max(0, Math.min(100, (hud.carDisplayHp / hud.carMaxHp) * 100));
  const filledSegs = Math.ceil((carHpPct / 100) * HP_SEGMENTS);
  const trailSegs = Math.ceil((carTrailPct / 100) * HP_SEGMENTS);

  return (
    <div className="relative w-full h-full bg-[#090d16] flex flex-col overflow-hidden touch-none select-none">
      {/* TOP STRIP */}
      <div className="relative z-30 flex items-center justify-between gap-2 bg-[#0a0f1c] border-b-2 border-black px-2 sm:px-4 py-1 shrink-0">
        <div className="flex-1 min-w-0 text-center">
          <p className="font-pixel text-[7px] sm:text-[9px] tracking-wide truncate">
            <span className="text-amber-300">BONUS STAGE: QUEBRA-CARRO!</span>
            <span className="text-slate-500 mx-1.5">·</span>
            <span className="text-white">DESTRUA O UNO COM ESCADA DA FIRMA EM 35s!</span>
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              retroAudio.unlock();
              onToggleMute();
            }}
            className="flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 bg-slate-800 border border-slate-500 text-amber-300 hover:bg-slate-700 cursor-pointer"
            title={muted ? 'Ativar som' : 'Silenciar som'}
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
          >
            {muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 bg-slate-800 border border-slate-500 text-sky-300 hover:bg-slate-700 cursor-pointer"
            title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          >
            {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* MAIN CANVAS AREA */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center bg-[#090d16] overflow-hidden">
        <canvas
          ref={canvasRef}
          width={STAGE_W}
          height={STAGE_H}
          className="pixel-canvas w-full h-full object-contain"
        />

        {/* BONUS STAGE TOP HUD: P1 SPECIAL | 35s TIMER | UNO MILLE HP BAR */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-2.5 sm:px-6 pt-1.5 sm:pt-3">
          <div className="max-w-7xl mx-auto grid grid-cols-[1fr_auto_1.3fr] items-start gap-2 sm:gap-5">
            {/* PLAYER 1 PORTRAIT + SPECIAL BAR */}
            <div className="flex items-start gap-2 sm:gap-3 min-w-0">
              <div className="landscape-compact-hud-portrait w-11 h-11 sm:w-16 sm:h-16 shrink-0 rounded-[4px] border-[3px] border-white outline outline-2 outline-black shadow-[0_4px_0_#000] bg-slate-900 overflow-hidden">
                <FighterPortrait
                  id={hud.p1.id}
                  className="w-full h-full"
                  redStarOverride={hud.p1.redStarShirt}
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-pixel text-[10px] sm:text-sm text-white pixel-text-shadow truncate">
                  {hud.p1.name}
                </div>
                <div className="mt-1 font-pixel text-[7px] sm:text-[9px] text-amber-300 pixel-text-shadow">
                  {hud.p1.specialReady ? 'ESPECIAL PRONTO!' : `ESPECIAL ${Math.floor(hud.p1.special)}%`}
                </div>
                <div className="mt-0.5 h-2.5 sm:h-3.5 w-full max-w-[160px] bg-slate-950 border-2 border-black outline outline-1 outline-amber-300 p-[1px]">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      hud.p1.specialReady
                        ? 'bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-500'
                        : 'bg-gradient-to-r from-red-500 via-orange-500 to-amber-400'
                    }`}
                    style={{ width: `${Math.min(100, Math.round(hud.p1.special))}%` }}
                  />
                </div>
              </div>
            </div>

            {/* CENTER 35s COUNTDOWN TIMER */}
            <div className="flex flex-col items-center shrink-0 -mt-0.5">
              <div
                className={`landscape-compact-timer font-pixel text-2xl sm:text-5xl leading-none tabular-nums drop-shadow-[0_3px_0_#000] ${
                  hud.timer <= 7
                    ? 'text-red-400 animate-arcade-blink'
                    : 'text-transparent bg-clip-text bg-gradient-to-b from-yellow-200 via-amber-400 to-orange-500'
                }`}
              >
                {String(hud.timer).padStart(2, '0')}
              </div>
              <div className="mt-0.5 font-pixel text-[7.5px] sm:text-[10px] text-amber-300 pixel-text-shadow whitespace-nowrap">
                BONUS STAGE
              </div>
            </div>

            {/* RIGHT: UNO MILLE HP BAR */}
            <div className="flex flex-col items-end min-w-0">
              <div className="w-full flex items-baseline justify-between gap-2 mb-1">
                <span className="font-pixel text-[7px] sm:text-[9px] text-amber-300 pixel-text-shadow truncate">
                  {STAGE_STATUS_TEXT[hud.carStage]}
                </span>
                <span className="font-pixel text-[9px] sm:text-sm text-white pixel-text-shadow whitespace-nowrap tabular-nums">
                  UNO MILLE HP
                </span>
              </div>
              <div className="w-full h-4 sm:h-5 bg-slate-900 border-2 border-black outline outline-1 outline-slate-200 p-[1px] shadow-[0_3px_0_#000]">
                <div className="w-full h-full flex bg-slate-950">
                  {Array.from({ length: HP_SEGMENTS }, (_, i) => {
                    const isFilled = i < filledSegs;
                    const isTrail = !isFilled && i < trailSegs;
                    let cls = 'bg-slate-800/90';
                    if (isFilled) {
                      cls =
                        carHpPct <= 25
                          ? 'bg-gradient-to-b from-red-400 to-red-600'
                          : carHpPct <= 50
                            ? 'bg-gradient-to-b from-orange-300 to-orange-600'
                            : 'bg-gradient-to-b from-sky-200 via-slate-100 to-slate-300';
                    } else if (isTrail) {
                      cls = 'bg-red-700';
                    }
                    return (
                      <div
                        key={i}
                        className={`flex-1 h-full border-r border-black/85 last:border-r-0 ${cls}`}
                      />
                    );
                  })}
                </div>
              </div>
              <div className="mt-1 font-pixel text-[7px] sm:text-[10px] text-slate-200 pixel-text-shadow tabular-nums">
                DANO: {hud.damagePct}% · GOLPES: {hud.hitsLanded}
              </div>
            </div>
          </div>
        </div>

        {/* INTRO / ACTIVE ANNOUNCEMENT */}
        {hud.announcement && hud.phase === 'intro' && (
          <div className="pointer-events-none absolute inset-0 z-25 flex flex-col items-center justify-center px-4 text-center">
            <div className="font-pixel text-[10px] sm:text-sm text-white pixel-text-shadow-lg tracking-widest mb-1">
              BONUS STAGE
            </div>
            <div className="font-pixel text-2xl sm:text-5xl text-amber-300 super-shout-shadow tracking-wider">
              {hud.announcement}
            </div>
            <div className="mt-2 font-pixel text-[8px] sm:text-xs text-sky-200 pixel-text-shadow">
              UNO MILLE COM ESCADA DA FIRMA · 35 SEGUNDOS!
            </div>
          </div>
        )}

        {/* HERO SPECIAL SHOUT */}
        {hud.superShout && hud.phase === 'active' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center px-4 pb-6">
            <div className="animate-shout-shake flex flex-col items-center text-center">
              <span className="font-pixel text-xl sm:text-4xl text-yellow-300 super-shout-shadow tracking-wider">
                {hud.superShout}
              </span>
            </div>
          </div>
        )}

        {/* TOUCH CONTROLS */}
        <TouchControls
          onInputChange={handleTouchChange}
          specialReady={hud.p1.specialReady}
          specialPercent={hud.p1.special}
          disabled={hud.phase !== 'active'}
        />

        {/* BONUS STAGE RESULT OVERLAY (PERFECT! +BONUS or TIME UP!) */}
        {hud.phase === 'complete' && (
          <div className="absolute inset-0 z-40 bg-black/82 flex items-center justify-center p-3 sm:p-6">
            <div className="w-full max-w-lg bg-gradient-to-b from-[#101c3a] to-[#080d1d] border-4 border-amber-400 outline outline-2 outline-black p-4 sm:p-6 text-center pixel-box flex flex-col items-center gap-3">
              <div className="font-pixel text-[8px] sm:text-[10px] text-sky-300 tracking-widest">
                BONUS STAGE: QUEBRA-CARRO
              </div>

              <h2
                className={`font-pixel text-xl sm:text-3xl pixel-text-shadow-lg tracking-wider ${
                  hud.perfect ? 'text-yellow-300' : 'text-orange-400'
                }`}
              >
                {hud.perfect ? 'PERFECT! +BONUS' : 'TIME UP!'}
              </h2>

              <p className="font-pixel text-[9px] sm:text-xs text-white leading-relaxed">
                {hud.perfect
                  ? 'UNO COM ESCADA DESTRUÍDO! VOCÊ COMEÇA A LUTA 2 COM ESPECIAL EM 100%!'
                  : `VOCÊ DESTRUIU ${hud.damagePct}% DO UNO MILLE!`}
              </p>

              <div className="w-full border-y-2 border-slate-700 py-2.5 flex flex-wrap items-center justify-center gap-3 font-pixel text-[8.5px] sm:text-[11px] tabular-nums">
                <span className="text-amber-300">PONTOS: +{hud.scoreEarned}</span>
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span className="text-slate-200">DANO: {hud.damagePct}%</span>
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span className="text-emerald-300">
                  {hud.perfect ? 'ESPECIAL LUTA 2: 100%' : `TEMPO REST.: ${hud.timer}s`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  retroAudio.unlock();
                  retroAudio.playMenuConfirm();
                  onComplete({
                    perfect: hud.perfect,
                    scoreEarned: hud.scoreEarned,
                    damagePct: hud.damagePct,
                  });
                }}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 border-2 border-black outline outline-1 outline-amber-200 font-pixel text-[10px] sm:text-sm text-black shadow-[0_4px_0_#000] hover:brightness-110 active:translate-y-0.5 cursor-pointer whitespace-nowrap"
              >
                IR PARA A LUTA 2
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        )}

        <div className="crt-scanlines absolute inset-0 z-30 opacity-25" />
      </div>
    </div>
  );
};
