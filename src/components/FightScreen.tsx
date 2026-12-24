import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Star,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { retroAudio } from '../game/audio';
import { createEmptyInput, FightEngine } from '../game/engine';
import { STAGE_H, STAGE_W } from '../game/pixelArt';
import { FighterId, HudSnapshot, InputState } from '../game/types';
import { FighterPortrait } from './FighterPortrait';
import { TouchControls } from './TouchControls';
import { VictoryScreen } from './VictoryScreen';

interface FightScreenProps {
  p1Id: FighterId;
  p2Id: FighterId;
  initialP1Special?: number;
  matchIndex: number;
  totalMatches: number;
  stageLabel: string;
  tournamentScore: number;
  muted: boolean;
  onToggleMute: () => void;
  onAdvanceAfterWin: (earnedScore: number) => void;
  onRetrySameMatch: () => void;
  onRestartTournament: () => void;
  onBackToSelect: () => void;
}

const HP_SEGMENTS = 18;
const SPECIAL_SEGMENTS = 8;

/**
 * Arcade Segmented HP bar matching the exact green-to-yellow transition
 * inside a double-rimmed silver/black bezel from the reference images!
 */
const SegmentedHpBar: React.FC<{
  hp: number;
  displayHp: number;
  maxHp: number;
  mirrored?: boolean;
}> = ({ hp, displayHp, maxHp, mirrored = false }) => {
  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  const trailPct = Math.max(0, Math.min(100, (displayHp / maxHp) * 100));
  const filledSegs = Math.ceil((hpPct / 100) * HP_SEGMENTS);
  const trailSegs = Math.ceil((trailPct / 100) * HP_SEGMENTS);

  const segments = Array.from({ length: HP_SEGMENTS }, (_, i) => {
    // For P1: left is full green, right edge toward timer turns bright yellow.
    // For P2 (mirrored): left edge toward timer is bright yellow, green fills right, empty slots on outer right.
    const logicalIdx = mirrored ? i : i;
    const isFilled = mirrored
      ? logicalIdx < filledSegs
      : logicalIdx < filledSegs;
    const isTrail = !isFilled && logicalIdx < trailSegs;

    let colorClass = 'bg-slate-800/90';
    if (isFilled) {
      if (hpPct <= 22) {
        colorClass = 'bg-gradient-to-b from-red-400 to-red-600';
      } else if (mirrored) {
        colorClass =
          logicalIdx < 7
            ? 'bg-gradient-to-b from-yellow-200 via-yellow-400 to-amber-500'
            : 'bg-gradient-to-b from-lime-300 via-emerald-500 to-green-700';
      } else {
        colorClass =
          logicalIdx >= HP_SEGMENTS - 7
            ? 'bg-gradient-to-b from-yellow-200 via-yellow-400 to-amber-500'
            : 'bg-gradient-to-b from-lime-300 via-emerald-500 to-green-700';
      }
    } else if (isTrail) {
      colorClass = 'bg-red-700';
    }

    return (
      <div
        key={i}
        className={`flex-1 h-full border-r border-black/85 last:border-r-0 ${colorClass}`}
      />
    );
  });

  return (
    <div className="w-full h-3.5 sm:h-5 bg-slate-900 border-2 border-black outline outline-1 outline-slate-200 p-[1px] shadow-[0_3px_0_#000]">
      <div className="w-full h-full flex bg-slate-950">{segments}</div>
    </div>
  );
};

const SegmentedSpecialBar: React.FC<{
  fighterId: FighterId;
  special: number;
  ready: boolean;
  superMode: boolean;
  mirrored?: boolean;
}> = ({ fighterId, special, ready, superMode, mirrored = false }) => {
  const filled = Math.floor((special / 100) * SPECIAL_SEGMENTS);
  const isBlueTheme = fighterId === 'vinicius';
  const isGoldTheme = fighterId === 'michael';
  const isGhostTheme = fighterId === 'loira';

  const segs = Array.from({ length: SPECIAL_SEGMENTS }, (_, i) => {
    const idx = mirrored ? i : i;
    const active = superMode || idx < filled;
    let col = 'bg-slate-900/90';
    if (active) {
      if (isGhostTheme) {
        col = 'bg-gradient-to-b from-cyan-100 via-cyan-400 to-teal-600';
      } else if (superMode || isGoldTheme) {
        col = 'bg-gradient-to-b from-yellow-200 via-amber-400 to-orange-500';
      } else if (isBlueTheme) {
        col = 'bg-gradient-to-b from-sky-200 via-sky-400 to-blue-600';
      } else {
        col =
          idx >= 6
            ? 'bg-gradient-to-b from-yellow-300 to-amber-500'
            : idx >= 3
              ? 'bg-gradient-to-b from-orange-400 to-orange-600'
              : 'bg-gradient-to-b from-red-400 to-red-700';
      }
    }
    return (
      <div
        key={i}
        className={`flex-1 h-full border-r border-black/85 last:border-r-0 ${col}`}
      />
    );
  });

  return (
    <div
      className={`h-2.5 sm:h-4 w-20 sm:w-32 bg-slate-950 border-2 border-black outline outline-1 p-[1px] shadow-[0_2px_0_#000] ${
        ready || superMode
          ? isGhostTheme
            ? 'outline-cyan-300'
            : 'outline-yellow-300'
          : 'outline-slate-300'
      }`}
    >
      <div className="w-full h-full flex">{segs}</div>
    </div>
  );
};

function getSpecialHudLabel(id: FighterId, ready: boolean, superMode: boolean): string {
  if (superMode) return 'SUPER MODE!';
  if (id === 'paulo') return ready ? 'ESPECIAL: LULA PT!' : 'ESPECIAL: LULA';
  if (id === 'lucas') return ready ? 'METEORO DE PETECA!' : 'METEORO DE PETECA';
  if (id === 'vinicius') return ready ? 'ESPECIAL: ONDA PEIXE!' : 'ESPECIAL: ONDA PEIXE';
  if (id === 'samuel') return ready ? 'ESPECIAL: CABEÇADA!' : 'ESPECIAL: CABEÇA';
  if (id === 'loira') return ready ? 'ONDA DE ALMAS!' : 'ONDA DE ALMAS';
  return ready ? 'SUPER MODE READY!' : 'SUPER MODE';
}

type MascotHudData = NonNullable<HudSnapshot['p1']['mascot']>;

const MascotHudIndicator: React.FC<{
  mascot: MascotHudData;
  mirrored?: boolean;
}> = ({ mascot, mirrored = false }) => {
  const spent = mascot.attacksRemaining <= 0;
  return (
    <div
      className={`inline-flex items-center gap-1 sm:gap-1.5 ${
        mirrored ? 'flex-row-reverse' : 'flex-row'
      } ${mascot.attacking ? 'animate-pulse' : ''}`}
      title={`${mascot.name}: ${mascot.attacksRemaining}/${mascot.maxAttacks} ataques restantes no round`}
    >
      <span
        className={`font-pixel text-[6.5px] sm:text-[8.5px] pixel-text-shadow whitespace-nowrap ${
          mascot.attacking
            ? 'text-yellow-300'
            : spent
              ? 'text-slate-400'
              : 'text-emerald-300'
        }`}
      >
        {mascot.name}
      </span>
      <span className="inline-flex items-center gap-0.5">
        {Array.from({ length: mascot.maxAttacks }, (_, idx) => {
          const active = idx < mascot.attacksRemaining;
          return (
            <Star
              key={idx}
              aria-hidden="true"
              className={`w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 shrink-0 drop-shadow-[0_1.5px_0_#000] ${
                active
                  ? mascot.attacking
                    ? 'text-yellow-200 fill-yellow-300'
                    : 'text-amber-300 fill-amber-400'
                  : 'text-slate-600 fill-slate-900/80'
              }`}
            />
          );
        })}
      </span>
      <span
        className={`font-pixel text-[6px] sm:text-[8px] pixel-text-shadow tabular-nums whitespace-nowrap ${
          spent ? 'text-slate-500' : 'text-amber-200'
        }`}
      >
        {mascot.attacksRemaining}/{mascot.maxAttacks}
      </span>
    </div>
  );
};

export const FightScreen: React.FC<FightScreenProps> = ({
  p1Id,
  p2Id,
  initialP1Special = 0,
  matchIndex,
  totalMatches,
  stageLabel,
  tournamentScore,
  muted,
  onToggleMute,
  onAdvanceAfterWin,
  onRetrySameMatch,
  onRestartTournament,
  onBackToSelect,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<FightEngine | null>(null);
  const touchInputRef = useRef<InputState>(createEmptyInput());
  const keyInputRef = useRef<InputState>(createEmptyInput());
  const [paused, setPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const pausedRef = useRef(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = () => {
    retroAudio.unlock();
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.();
      } else {
        void document.exitFullscreen?.();
      }
    } catch {
      // ignore if browser doesn't support fullscreen API (e.g., iOS Safari)
    }
  };

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const initEngine = new FightEngine(p1Id, p2Id, initialP1Special);
    engineRef.current = initEngine;
    return initEngine.getHudSnapshot();
  });

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      retroAudio.stopBgm(false);
    } else if (
      engineRef.current &&
      (engineRef.current.phase === 'intro' || engineRef.current.phase === 'fighting')
    ) {
      retroAudio.startBgm('fight');
    }
  }, [paused]);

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
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPaused((p) => !p);
        return;
      }
      const action = mapKey(e.code, e.key);
      if (action) {
        e.preventDefault();
        retroAudio.unlock();
        keyInputRef.current[action] = true;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const action = mapKey(e.code, e.key);
      if (action) {
        keyInputRef.current[action] = false;
      }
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
        if (!pausedRef.current) {
          const mergedInput: InputState = {
            left: keyInputRef.current.left || touchInputRef.current.left,
            right: keyInputRef.current.right || touchInputRef.current.right,
            up: keyInputRef.current.up || touchInputRef.current.up,
            down: keyInputRef.current.down || touchInputRef.current.down,
            punch: keyInputRef.current.punch || touchInputRef.current.punch,
            kick: keyInputRef.current.kick || touchInputRef.current.kick,
            jump: keyInputRef.current.jump || touchInputRef.current.jump,
            special: keyInputRef.current.special || touchInputRef.current.special,
          };
          engine.update(dt, mergedInput);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          engine.render(ctx);
        }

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

  const handleRestartMatch = () => {
    retroAudio.unlock();
    retroAudio.stopBgm(true);
    retroAudio.setBgmTension(false);
    retroAudio.playMenuConfirm();
    setPaused(false);
    onRetrySameMatch();
  };

  const formatWins = (n: number) => String(n).padStart(2, '0');

  return (
    <div className="relative w-full h-full bg-[#090d16] flex flex-col overflow-hidden touch-none select-none">
      {/* TOP DARK SPECIALS BAR (exact top strip from all 3 fight reference mockups!) */}
      <div className="relative z-30 flex items-center justify-between gap-2 bg-[#0a0f1c] border-b-2 border-black px-2 sm:px-4 py-1 shrink-0">
        <div className="flex-1 min-w-0 text-center">
          <p className="font-pixel text-[6.5px] sm:text-[8.5px] tracking-wide truncate">
            <span className="text-amber-300">ESPECIAIS:</span>{' '}
            <span className="text-white">LUCAS [METEORO DE PETECA]</span>
            <span className="text-amber-300 mx-1">•</span>
            <span className="text-white">VINICIUS [ONDA PEIXE]</span>
            <span className="text-amber-300 mx-1">•</span>
            <span className="text-white">SAMUEL [CABEÇADA GIGANTE]</span>
            <span className="text-amber-300 mx-1">•</span>
            <span className="text-white">PAULO [ASSIST: LULA PT!]</span>
            <span className="text-amber-300 mx-1">•</span>
            <span className="text-white">MICHAEL [FÚRIA FISICULTURISTA]</span>
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 bg-slate-800 border border-slate-500 text-white hover:bg-slate-700 cursor-pointer"
            title="Pausar (P / Esc)"
            aria-label="Pausar jogo"
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          </button>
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

      {/* MAIN FULLSCREEN ARENA WRAPPER */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center bg-[#090d16] overflow-hidden">
        {/* Crisp 480x270 16:9 Pixel Canvas — scales cleanly to ANY phone aspect ratio on rotation! */}
        <canvas
          ref={canvasRef}
          width={STAGE_W}
          height={STAGE_H}
          className="pixel-canvas w-full h-full object-contain"
        />

        {/* ARCADE TOP HUD OVERLAY (exact proportions of the 3 reference fight images!) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-2.5 sm:px-6 pt-1.5 sm:pt-3">
          <div className="max-w-7xl mx-auto grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-5">
            {/* PLAYER 1 HUD (LEFT) */}
            <div className="flex items-start gap-2 sm:gap-3 min-w-0">
              {/* Square Pixel Portrait Box */}
              <div className="landscape-compact-hud-portrait w-12 h-12 sm:w-20 sm:h-20 shrink-0 rounded-[4px] border-[3px] border-white outline outline-2 outline-black shadow-[0_4px_0_#000] bg-slate-900 overflow-hidden">
                <FighterPortrait
                  id={hud.p1.id}
                  className="w-full h-full"
                  redStarOverride={hud.p1.redStarShirt}
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="font-pixel text-[11px] sm:text-base text-white pixel-text-shadow leading-none mb-1 truncate">
                  {hud.p1.name}
                </div>

                <SegmentedHpBar
                  hp={hud.p1.hp}
                  displayHp={hud.p1.displayHp}
                  maxHp={hud.p1.maxHp}
                />

                {/* Inline Special Label + Bar */}
                <div className="mt-1 sm:mt-1.5 flex items-center gap-1.5 sm:gap-2">
                  <span
                    className={`font-pixel text-[7px] sm:text-[10px] pixel-text-shadow whitespace-nowrap ${
                      hud.p1.id === 'vinicius'
                        ? 'text-sky-300'
                        : hud.p1.specialReady || hud.p1.superMode
                          ? 'text-yellow-300 animate-arcade-blink'
                          : 'text-amber-300'
                    }`}
                  >
                    {getSpecialHudLabel(hud.p1.id, hud.p1.specialReady, hud.p1.superMode)}
                  </span>
                  <SegmentedSpecialBar
                    fighterId={hud.p1.id}
                    special={hud.p1.special}
                    ready={hud.p1.specialReady}
                    superMode={hud.p1.superMode}
                  />
                </div>

                {/* WINS Counter + Mascot 3-Attack Indicator directly below Special row */}
                <div className="mt-0.5 sm:mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span className="font-pixel text-[8px] sm:text-[11px] text-white pixel-text-shadow whitespace-nowrap">
                    WINS: {formatWins(hud.p1.wins)}
                  </span>
                  {hud.p1.mascot && <MascotHudIndicator mascot={hud.p1.mascot} />}
                  {hud.p1.combo >= 2 && (
                    <span className="font-pixel text-[8px] sm:text-[11px] text-yellow-300 pixel-text-shadow">
                      {hud.p1.combo} HITS!
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* CENTER 99 TIMER + ROUND 1 + FIGHT! (exact reference lockup!) */}
            <div className="flex flex-col items-center shrink-0 -mt-0.5">
              <div className="landscape-compact-timer font-pixel text-2xl sm:text-5xl text-transparent bg-clip-text bg-gradient-to-b from-yellow-200 via-amber-400 to-orange-500 drop-shadow-[0_3px_0_#000] leading-none tabular-nums">
                {String(hud.timer).padStart(2, '0')}
              </div>
              <div className="mt-0.5 font-pixel text-[8px] sm:text-[11px] text-white pixel-text-shadow whitespace-nowrap">
                ROUND {hud.round}
              </div>
              {hud.announcement && hud.phase !== 'match_over' && (
                <div className="mt-0.5 sm:mt-1 font-pixel text-sm sm:text-2xl text-amber-300 pixel-text-shadow-lg tracking-wider whitespace-nowrap">
                  {hud.announcement}
                </div>
              )}
            </div>

            {/* PLAYER 2 / CPU OR SECRET FINAL BOSS HUD (RIGHT - MIRRORED) */}
            <div className="flex flex-row-reverse items-start gap-2 sm:gap-3 min-w-0">
              <div
                className={`landscape-compact-hud-portrait w-12 h-12 sm:w-20 sm:h-20 shrink-0 rounded-[4px] border-[3px] outline outline-2 outline-black bg-slate-900 overflow-hidden ${
                  hud.p2.isBoss
                    ? 'border-cyan-300 shadow-[0_4px_0_#000,0_0_16px_rgba(34,211,238,0.65)]'
                    : 'border-white shadow-[0_4px_0_#000]'
                }`}
              >
                <FighterPortrait
                  id={hud.p2.id}
                  className="w-full h-full"
                  redStarOverride={hud.p2.redStarShirt}
                  mirrored
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-end gap-1.5 mb-1">
                  {hud.p2.isBoss && (
                    <Skull
                      aria-hidden="true"
                      className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-cyan-300 drop-shadow-[0_2px_0_#000] shrink-0"
                    />
                  )}
                  <div
                    className={`font-pixel text-[10px] sm:text-base pixel-text-shadow leading-none text-right truncate ${
                      hud.p2.isBoss ? 'text-cyan-200' : 'text-white'
                    }`}
                  >
                    {hud.p2.name}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {hud.p2.isBoss && (
                    <Skull
                      aria-hidden="true"
                      className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-300 drop-shadow-[0_2px_0_#000] shrink-0"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <SegmentedHpBar
                      hp={hud.p2.hp}
                      displayHp={hud.p2.displayHp}
                      maxHp={hud.p2.maxHp}
                      mirrored
                    />
                  </div>
                </div>

                <div className="mt-1 sm:mt-1.5 flex flex-row-reverse items-center gap-1.5 sm:gap-2">
                  <SegmentedSpecialBar
                    fighterId={hud.p2.id}
                    special={hud.p2.special}
                    ready={hud.p2.specialReady}
                    superMode={hud.p2.superMode}
                    mirrored
                  />
                  <span
                    className={`font-pixel text-[7px] sm:text-[10px] pixel-text-shadow whitespace-nowrap ${
                      hud.p2.id === 'loira'
                        ? hud.p2.specialReady
                          ? 'text-cyan-200 animate-arcade-blink'
                          : 'text-cyan-300'
                        : hud.p2.id === 'vinicius'
                          ? 'text-sky-300'
                          : hud.p2.specialReady || hud.p2.superMode
                            ? 'text-yellow-300 animate-arcade-blink'
                            : 'text-amber-300'
                    }`}
                  >
                    {getSpecialHudLabel(hud.p2.id, hud.p2.specialReady, hud.p2.superMode)}
                  </span>
                </div>

                <div className="mt-0.5 sm:mt-1 flex flex-row-reverse flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span className="font-pixel text-[8px] sm:text-[11px] text-white pixel-text-shadow whitespace-nowrap">
                    WINS: {formatWins(hud.p2.wins)}
                  </span>
                  {hud.p2.mascot && <MascotHudIndicator mascot={hud.p2.mascot} mirrored />}
                  {hud.p2.combo >= 2 && (
                    <span className="font-pixel text-[8px] sm:text-[11px] text-sky-300 pixel-text-shadow">
                      {hud.p2.combo} HITS!
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* GIANT HERO SPECIAL SHOUT BANNER (1.0s center-screen pixel shout with shake + black/yellow/red arcade outline!) */}
        {hud.superShout && hud.phase === 'fighting' ? (
          <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center px-4 pb-6">
            <div className="animate-shout-shake flex flex-col items-center text-center">
              {hud.specialBanner && (
                <span className="font-pixel text-[9px] sm:text-sm text-amber-200 pixel-text-shadow-lg tracking-wider mb-1">
                  {hud.specialBanner}
                </span>
              )}
              <span className="font-pixel text-xl sm:text-4xl md:text-5xl text-yellow-300 super-shout-shadow tracking-wider leading-tight">
                {hud.superShout}
              </span>
            </div>
          </div>
        ) : (
          hud.specialBanner &&
          hud.phase === 'fighting' && (
            <div className="pointer-events-none absolute inset-x-0 top-[29%] sm:top-[27%] z-20 flex justify-center px-4">
              <div className="flex flex-col items-center -rotate-3 text-center">
                <span className="font-pixel text-[10px] sm:text-base text-yellow-300 pixel-text-shadow-lg leading-tight">
                  ESPECIAL:
                </span>
                <span className="font-pixel text-xs sm:text-2xl text-white pixel-text-shadow-lg leading-tight mt-0.5">
                  {hud.specialBanner.replace(/^ESPECIAL:\s*/i, '')}
                </span>
              </div>
            </div>
          )
        )}

        {/* LOIRA DO BONFIM GHOSTLY INTRO SPEECH BALLOON */}
        {hud.bossIntroText && hud.phase === 'intro' && (
          <div className="pointer-events-none absolute right-4 sm:right-14 top-[26%] sm:top-[24%] z-30 max-w-[230px] sm:max-w-xs">
            <div className="relative bg-[#071528]/95 border-[3px] border-cyan-300 outline outline-2 outline-black px-3 py-2 sm:px-4 sm:py-3 shadow-[0_5px_0_#000,0_0_24px_rgba(34,211,238,0.65)]">
              <div className="flex items-center gap-1.5 font-pixel text-[7px] sm:text-[8.5px] text-cyan-300 mb-1 tracking-wider">
                <Skull className="w-3 h-3 shrink-0" />
                <span>LOIRA DO BONFIM:</span>
              </div>
              <p className="font-pixel text-[9px] sm:text-xs text-white leading-relaxed pixel-text-shadow">
                “{hud.bossIntroText}”
              </p>
              <div
                aria-hidden="true"
                className="absolute -bottom-3 right-8 w-4 h-3 bg-cyan-300"
                style={{ clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }}
              />
            </div>
          </div>
        )}

        {/* BOTTOM VIEWFINDER CORNER BRACKETS + STAGE 1: RUA LAMBARI + LAMBARI FIGHTERS */}
        <div className="pointer-events-none absolute bottom-2 left-3 w-5 h-5 border-b-2 border-l-2 border-white/75 z-10" />
        <div className="pointer-events-none absolute bottom-2 right-3 w-5 h-5 border-b-2 border-r-2 border-white/75 z-10" />
        <div className="pointer-events-none absolute bottom-1.5 sm:bottom-3 inset-x-0 z-10 flex flex-col items-center leading-tight">
          <span
            className={`font-pixel text-[8.5px] sm:text-sm pixel-text-shadow tracking-wider ${
              hud.isHauntedNight ? 'text-cyan-200' : 'text-white'
            }`}
          >
            {stageLabel} · RUA LAMBARI{hud.isHauntedNight ? ' (NOITE ASSOMBRADA)' : ''}
          </span>
          <span className="font-pixel text-[6px] sm:text-[8px] text-amber-300/95 pixel-text-shadow tracking-widest mt-0.5">
            LAMBARI FIGHTERS
          </span>
        </div>

        {/* MULTI-TOUCH CONTROLS OVERLAY */}
        <TouchControls
          onInputChange={handleTouchChange}
          specialReady={hud.p1.specialReady}
          specialPercent={hud.p1.special}
          disabled={paused || hud.phase !== 'fighting'}
        />

        {/* PAUSE MODAL */}
        {paused && hud.phase !== 'match_over' && (
          <div className="absolute inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-slate-900 border-4 border-amber-400 p-5 text-center pixel-box">
              <h2 className="font-pixel text-xl text-amber-300 pixel-text-shadow mb-3">
                PAUSADO
              </h2>
              <p className="font-pixel-compact text-xs text-slate-300 mb-4 leading-relaxed">
                PC: WASD/Setas · J/Z Soco · K/X Chute · Espaço Pulo · L/C Especial. Segure TRÁS para defender!
              </p>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-500 border-2 border-black font-pixel text-xs text-black hover:brightness-110 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  CONTINUAR
                </button>
                <button
                  type="button"
                  onClick={handleRestartMatch}
                  className="flex items-center justify-center gap-2 py-2.5 px-4 bg-amber-400 border-2 border-black font-pixel text-xs text-black hover:brightness-110 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  REINICIAR LUTA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    retroAudio.stopBgm();
                    onBackToSelect();
                  }}
                  className="flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-700 border-2 border-black font-pixel text-xs text-white hover:bg-slate-600 cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  TROCAR LUTADOR
                </button>
              </div>
            </div>
          </div>
        )}

        {/* POST-MATCH VICTORY / TRY AGAIN (CONTINUE) / CHAMPION SCREEN */}
        {hud.phase === 'match_over' && hud.winnerSlot && (
          <VictoryScreen
            winnerSlot={hud.winnerSlot}
            winnerId={hud.winnerSlot === 1 ? hud.p1.id : hud.p2.id}
            winnerRedStarShirt={
              hud.winnerSlot === 1 ? hud.p1.redStarShirt : hud.p2.redStarShirt
            }
            p1Wins={hud.p1.wins}
            p2Wins={hud.p2.wins}
            matchIndex={matchIndex}
            totalMatches={totalMatches}
            stageLabel={stageLabel}
            tournamentScore={
              tournamentScore +
              (hud.winnerSlot === 1
                ? 1500 + (hud.matchStats?.p1Hits ?? 0) * 50 + (hud.matchStats?.p1Specials ?? 0) * 200
                : 0)
            }
            matchStats={hud.matchStats}
            onAdvanceAfterWin={() => {
              const earned =
                1500 + (hud.matchStats?.p1Hits ?? 0) * 50 + (hud.matchStats?.p1Specials ?? 0) * 200;
              onAdvanceAfterWin(earned);
            }}
            onRetrySameMatch={handleRestartMatch}
            onRestartTournament={onRestartTournament}
            onBackToSelect={onBackToSelect}
          />
        )}

        {/* Subtle CRT Scanlines */}
        <div className="crt-scanlines absolute inset-0 z-30 opacity-25" />
      </div>
    </div>
  );
};
