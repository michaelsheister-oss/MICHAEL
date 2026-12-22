import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Home, RotateCcw, Trophy, Users } from 'lucide-react';
import { retroAudio } from '../game/audio';
import { FIGHTER_MAP } from '../game/fighters';
import { FighterId } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

/**
 * ============================================================================
 * VICTORY_QUOTES — Frases de Vitória personalizadas (estilo Street Fighter II)
 * Edite as frases ou adicione novas opções no array de cada lutador abaixo!
 * ============================================================================
 */
export const VICTORY_QUOTES: Record<FighterId, string[]> = {
  lucas: ['hoje voce não me estressa'],
  vinicius: ['hoje a pescaria foi boa!'],
  samuel: ['CR7 é melhor que o messi!'],
  paulo: ['aqui é a polícia'],
  michael: ['FÁCIL é me criticar, difícil é me superar!'],
  loira: ['Mais um que ficou pelo caminho no Bonfim...'],
};

const CONFETTI_PIECES = Array.from({ length: 34 }, (_, i) => {
  const palette = ['#facc15', '#ef4444', '#22d3ee', '#4ade80', '#f97316', '#ffffff'];
  return {
    id: i,
    leftPct: ((i * 29) % 96) + 2,
    size: i % 3 === 0 ? 10 : i % 2 === 0 ? 8 : 6,
    color: palette[i % palette.length],
    dur: (2.4 + (i % 5) * 0.45).toFixed(2),
    delay: ((i * 0.21) % 2.8).toFixed(2),
    drift: ((i % 2 === 0 ? 1 : -1) * (16 + (i % 4) * 12)).toFixed(0),
  };
});

interface VictoryScreenProps {
  winnerSlot: 1 | 2;
  winnerId: FighterId;
  winnerRedStarShirt: boolean;
  p1Wins: number;
  p2Wins: number;
  matchIndex: number; // 0 = Luta 1, 1 = Luta 2, 2 = Luta 3, 3 = Luta Final
  totalMatches: number;
  stageLabel: string;
  tournamentScore: number;
  matchStats?: {
    p1Hits: number;
    p1Specials: number;
    p2Hits: number;
    p2Specials: number;
    roundsPlayed: number;
  };
  onAdvanceAfterWin: () => void;
  onRetrySameMatch: () => void;
  onRestartTournament: () => void;
  onBackToSelect: () => void;
}

export const VictoryScreen: React.FC<VictoryScreenProps> = ({
  winnerSlot,
  winnerId,
  winnerRedStarShirt,
  p1Wins,
  p2Wins,
  matchIndex,
  totalMatches,
  stageLabel,
  tournamentScore,
  matchStats,
  onAdvanceAfterWin,
  onRetrySameMatch,
  onRestartTournament,
  onBackToSelect,
}) => {
  const winner = FIGHTER_MAP[winnerId];
  const isPlayerWin = winnerSlot === 1;
  const isChampion = isPlayerWin && matchIndex >= totalMatches - 1;

  // Pick a quote from the winner's list
  const fullQuote = useMemo(() => {
    const entry = VICTORY_QUOTES[winnerId];
    if (Array.isArray(entry) && entry.length > 0) {
      return entry[Math.floor(Math.random() * entry.length)];
    }
    return typeof entry === 'string' ? entry : 'Vitória garantida!';
  }, [winnerId]);

  const [typedCount, setTypedCount] = useState(0);
  const [countdown, setCountdown] = useState(9);
  const isTypingDone = typedCount >= fullQuote.length;

  useEffect(() => {
    setTypedCount(0);
    let idx = 0;
    const interval = window.setInterval(() => {
      idx += 1;
      setTypedCount(idx);
      const ch = fullQuote[idx - 1];
      if (ch && ch !== ' ' && idx % 2 === 1) {
        retroAudio.playTypewriterBlip();
      }
      if (idx >= fullQuote.length) {
        window.clearInterval(interval);
      }
    }, 38);

    return () => window.clearInterval(interval);
  }, [fullQuote]);

  // Classic Arcade Continue Countdown (9, 8, 7...) on Player Defeat
  useEffect(() => {
    if (isPlayerWin) return;
    setCountdown(9);
    let current = 9;
    const tickInterval = window.setInterval(() => {
      current -= 1;
      if (current >= 0) {
        setCountdown(current);
        if (current > 0) {
          retroAudio.playContinueTick(current <= 3);
        }
      }
      if (current <= 0) {
        window.clearInterval(tickInterval);
      }
    }, 1200);

    return () => window.clearInterval(tickInterval);
  }, [isPlayerWin]);

  const displayedQuote = fullQuote.slice(0, typedCount);

  // =========================================================================
  // DEFEAT / TRY AGAIN (CONTINUE 9..8..7..) SCREEN — NEVER LOSES PROGRESS!
  // =========================================================================
  if (!isPlayerWin) {
    return (
      <div className="absolute inset-0 z-40 overflow-hidden bg-[#07040a]/96 flex flex-col items-center justify-center p-3 sm:p-6 select-none">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, rgba(220,38,38,0.28) 0%, rgba(7,4,10,0.94) 60%, #040206 100%)',
          }}
        />

        <div className="relative z-10 w-full max-w-2xl flex flex-col items-center gap-2.5 sm:gap-4">
          {/* Header + Arcade Continue Countdown */}
          <div className="text-center">
            <div className="font-pixel text-[8px] sm:text-xs text-red-400 tracking-widest pixel-text-shadow">
              DERROTA · {stageLabel} · SEU PROGRESSO ESTÁ SALVO
            </div>
            <div className="mt-1 flex items-center justify-center gap-3 sm:gap-5">
              <h2 className="font-pixel text-lg sm:text-3xl text-white pixel-text-shadow-lg tracking-wider">
                {countdown > 0 ? 'CONTINUE?' : 'TENTE NOVAMENTE!'}
              </h2>
              <span
                className={`font-pixel text-3xl sm:text-5xl tabular-nums leading-none drop-shadow-[0_4px_0_#000] ${
                  countdown <= 3
                    ? 'text-red-500 animate-arcade-blink'
                    : 'text-amber-300'
                }`}
              >
                {countdown}
              </span>
            </div>
          </div>

          {/* Opponent Portrait + Taunt Dialogue */}
          <div className="w-full flex flex-col sm:flex-row items-center sm:items-stretch justify-center gap-3 sm:gap-4">
            <div
              className="landscape-compact-victory-portrait relative w-24 h-24 sm:w-32 sm:h-32 shrink-0 border-4 border-red-400 outline outline-4 outline-black bg-slate-900 overflow-hidden"
              style={{ boxShadow: '0 6px 0 #000, 0 0 24px rgba(239,68,68,0.5)' }}
            >
              <FighterPortrait
                id={winnerId}
                className="relative z-10 w-full h-full"
                redStarOverride={winnerRedStarShirt}
              />
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => setTypedCount(fullQuote.length)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setTypedCount(fullQuote.length);
              }}
              className="flex-1 w-full bg-gradient-to-b from-[#1a0e18] to-[#0d070e] border-4 border-red-500 outline outline-2 outline-black p-3 sm:p-4 pixel-box flex flex-col justify-between min-h-[78px] sm:min-h-[128px] cursor-pointer text-left"
            >
              <div>
                <div className="font-pixel text-[8px] sm:text-[10px] text-red-400 tracking-widest mb-1.5">
                  {winner.name} VENCEU ({p1Wins} × {p2Wins}) E DIZ:
                </div>
                <p className="font-pixel text-xs sm:text-base text-white leading-relaxed pixel-text-shadow break-words">
                  “{displayedQuote}
                  {isTypingDone ? '”' : ''}
                  {!isTypingDone && (
                    <span className="inline-block w-2 h-3.5 ml-1 bg-red-400 align-middle animate-arcade-blink" />
                  )}
                </p>
              </div>
              <div className="mt-1.5 font-pixel text-[7px] sm:text-[8.5px] text-slate-400">
                MESMO OPONENTE · VIDA CHEIA PARA OS DOIS
              </div>
            </div>
          </div>

          {/* GIANT PRIMARY "TENTAR DE NOVO" BUTTON + SMALLER "VOLTAR AO MENU PRINCIPAL" */}
          <div className="w-full flex flex-col items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                retroAudio.unlock();
                retroAudio.playContinueConfirm();
                onRetrySameMatch();
              }}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 sm:py-4 px-5 bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 border-[3px] border-black outline outline-2 outline-yellow-200 font-pixel text-xs sm:text-base text-black shadow-[0_5px_0_#000] hover:brightness-110 active:translate-y-0.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              TENTAR DE NOVO
            </button>

            <button
              type="button"
              onClick={() => {
                retroAudio.playMenuMove();
                onBackToSelect();
              }}
              className="flex items-center justify-center gap-2 py-2 px-4 bg-slate-800/90 border-2 border-black outline outline-1 outline-slate-500 font-pixel text-[8px] sm:text-[10px] text-slate-200 shadow-[0_3px_0_#000] hover:bg-slate-700 active:translate-y-0.5 cursor-pointer whitespace-nowrap"
            >
              <Home className="w-3.5 h-3.5 shrink-0" />
              VOLTAR AO MENU PRINCIPAL
            </button>
          </div>
        </div>

        <div className="crt-scanlines absolute inset-0 z-20 opacity-25" />
      </div>
    );
  }

  // =========================================================================
  // VICTORY SCREEN (FIGHT 1 -> BONUS CAR, FIGHT 2 -> 3, FIGHT 3 -> 4, FIGHT 4 -> BOSS WARNING, BOSS WIN -> REI DA RUA LAMBARI!)
  // =========================================================================
  const nextCtaLabel =
    matchIndex === 0
      ? 'FASE BÔNUS: QUEBRA-CARRO!'
      : matchIndex === 1
        ? 'PRÓXIMA LUTA (LUTA 3)'
        : matchIndex === 2
          ? 'LUTA 4 / 4 (FINAL DOS AMIGOS)'
          : 'AVANÇAR... ALGO ESTÁ CHEGANDO!';

  return (
    <div className="absolute inset-0 z-40 overflow-hidden bg-[#060913]/96 flex flex-col items-center justify-center p-3 sm:p-6 select-none">
      {/* Subtle dramatic winner color glow behind portrait */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: isChampion
            ? 'radial-gradient(circle at 50% 34%, rgba(250,204,21,0.42) 0%, rgba(14,116,144,0.22) 38%, rgba(6,9,19,0.92) 68%, #04060d 100%)'
            : `radial-gradient(circle at 50% 34%, ${winner.accentColor}38 0%, rgba(6,9,19,0.92) 60%, #04060d 100%)`,
        }}
      />

      {/* Falling pixel-art confetti celebration when crowned REI DA RUA LAMBARI! */}
      {isChampion && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-[5]">
          {CONFETTI_PIECES.map((c) => (
            <div
              key={c.id}
              className="animate-confetti-fall absolute top-0 border border-black/50"
              style={
                {
                  left: `${c.leftPct}%`,
                  width: `${c.size}px`,
                  height: `${Math.round(c.size * 0.65)}px`,
                  backgroundColor: c.color,
                  '--dur': `${c.dur}s`,
                  '--delay': `${c.delay}s`,
                  '--drift': `${c.drift}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      <div className="relative z-10 w-full max-w-2xl flex flex-col items-center gap-2.5 sm:gap-4">
        {/* Top Result Kicker + Big Pixel Winner / Champion Headline */}
        <div className="text-center">
          <div className="flex items-center justify-center gap-2 font-pixel text-[9px] sm:text-xs tracking-widest pixel-text-shadow text-amber-300">
            {isChampion && <Trophy className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-300 drop-shadow-[0_2px_0_#000] shrink-0" />}
            <span>
              {isChampion
                ? 'LOIRA DO BONFIM DERROTADA · CAMPEÃO SUPREMO!'
                : `VITÓRIA · ${stageLabel}`}
            </span>
            {isChampion && <Trophy className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-300 drop-shadow-[0_2px_0_#000] shrink-0" />}
          </div>
          <h2
            className={`landscape-compact-victory-title mt-1 font-pixel pixel-text-shadow-lg tracking-wider ${
              isChampion
                ? 'text-lg sm:text-3xl md:text-4xl text-yellow-300'
                : 'text-xl sm:text-3xl md:text-4xl text-white'
            }`}
          >
            {isChampion
              ? `${winner.name} É O REI DA RUA LAMBARI!`
              : `${winner.name} VENCEU!`}
          </h2>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-[8px] sm:text-[10px] font-pixel text-slate-300 pixel-text-shadow tabular-nums">
            <span className="text-amber-200">
              PLACAR: {p1Wins} × {p2Wins}
            </span>
            <span aria-hidden="true" className="text-slate-500">
              ·
            </span>
            <span className="text-yellow-300">PONTOS: {tournamentScore}</span>
            {matchStats && (
              <>
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span>GOLPES: {matchStats.p1Hits}</span>
              </>
            )}
          </div>
        </div>

        {/* Enlarged Winner Portrait + Retro SF2 Typewriter Dialogue Box */}
        <div className="w-full flex flex-col sm:flex-row items-center sm:items-stretch justify-center gap-3 sm:gap-5">
          <div
            className={`landscape-compact-victory-portrait relative w-28 h-28 sm:w-40 sm:h-40 shrink-0 border-4 outline outline-4 outline-black bg-slate-900 overflow-hidden ${
              isChampion ? 'border-yellow-300' : 'border-white'
            }`}
            style={{
              boxShadow: isChampion
                ? '0 6px 0 #000, 0 0 36px rgba(250,204,21,0.8)'
                : `0 6px 0 #000, 0 0 28px ${winner.accentColor}77`,
            }}
          >
            <div
              className="absolute inset-0 opacity-45"
              style={{
                background: `linear-gradient(135deg, ${winner.portraitBg} 0%, ${winner.accentColor} 100%)`,
              }}
            />
            <FighterPortrait
              id={winnerId}
              className="relative z-10 w-full h-full"
              redStarOverride={winnerRedStarShirt}
            />
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setTypedCount(fullQuote.length)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setTypedCount(fullQuote.length);
            }}
            aria-label={`Frase de vitória de ${winner.name}: ${fullQuote}`}
            className="relative flex-1 w-full bg-gradient-to-b from-[#101c3a] to-[#0a1024] border-4 border-amber-300 outline outline-2 outline-black p-3.5 sm:p-5 pixel-box flex flex-col justify-between min-h-[86px] sm:min-h-[160px] cursor-pointer text-left"
          >
            <div
              aria-hidden="true"
              className="hidden sm:block absolute -left-3.5 top-8 w-3.5 h-5 bg-amber-300"
              style={{ clipPath: 'polygon(100% 0, 0 50%, 100% 100%)' }}
            />
            <div
              aria-hidden="true"
              className="hidden sm:block absolute -left-2 top-9 w-2.5 h-3 bg-[#101c3a]"
              style={{ clipPath: 'polygon(100% 0, 0 50%, 100% 100%)' }}
            />

            <div>
              <div className="font-pixel text-[8px] sm:text-[10px] text-amber-300 tracking-widest mb-2">
                {winner.name} DIZ:
              </div>
              <p className="font-pixel text-xs sm:text-base md:text-lg text-white leading-relaxed pixel-text-shadow break-words">
                “{displayedQuote}
                {isTypingDone ? '”' : ''}
                {!isTypingDone && (
                  <span className="inline-block w-2.5 h-3.5 sm:h-4 ml-1 bg-amber-300 align-middle animate-arcade-blink" />
                )}
              </p>
            </div>

            <div className="mt-2 flex items-center justify-between text-[7px] sm:text-[8.5px] font-pixel text-slate-400">
              <span>{winner.nickname.toUpperCase()}</span>
              {!isTypingDone && (
                <span className="text-amber-300/80">TOQUE PARA COMPLETAR</span>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Championship Action Buttons */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-1">
          {isChampion ? (
            <button
              type="button"
              onClick={() => {
                retroAudio.unlock();
                retroAudio.playMenuConfirm();
                onRestartTournament();
              }}
              className="flex items-center justify-center gap-2 py-2.5 sm:py-3 px-4 bg-gradient-to-b from-yellow-300 to-amber-500 border-2 border-black outline outline-1 outline-yellow-200 font-pixel text-[9.5px] sm:text-xs text-black shadow-[0_4px_0_#000] hover:brightness-110 active:translate-y-0.5 cursor-pointer whitespace-nowrap"
            >
              <Trophy className="w-4 h-4 shrink-0" />
              NOVO CAMPEONATO
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                retroAudio.unlock();
                retroAudio.playMenuConfirm();
                onAdvanceAfterWin();
              }}
              className="flex items-center justify-center gap-2 py-2.5 sm:py-3 px-4 bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-black outline outline-1 outline-amber-200 font-pixel text-[9.5px] sm:text-xs text-black shadow-[0_4px_0_#000] hover:brightness-110 active:translate-y-0.5 cursor-pointer whitespace-nowrap"
            >
              {nextCtaLabel}
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              retroAudio.playMenuMove();
              onBackToSelect();
            }}
            className="flex items-center justify-center gap-2 py-2.5 sm:py-3 px-4 bg-slate-800 border-2 border-black outline outline-1 outline-slate-400 font-pixel text-[9.5px] sm:text-xs text-white shadow-[0_4px_0_#000] hover:bg-slate-700 active:translate-y-0.5 cursor-pointer whitespace-nowrap"
          >
            <Users className="w-4 h-4 shrink-0" />
            TROCAR LUTADOR
          </button>
        </div>
      </div>

      <div className="crt-scanlines absolute inset-0 z-20 opacity-25" />
    </div>
  );
};
