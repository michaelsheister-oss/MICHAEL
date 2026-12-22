import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Users } from 'lucide-react';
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
};

interface VictoryScreenProps {
  winnerSlot: 1 | 2;
  winnerId: FighterId;
  winnerRedStarShirt: boolean;
  p1Wins: number;
  p2Wins: number;
  matchStats?: {
    p1Hits: number;
    p1Specials: number;
    p2Hits: number;
    p2Specials: number;
    roundsPlayed: number;
  };
  onRematch: () => void;
  onBackToSelect: () => void;
}

export const VictoryScreen: React.FC<VictoryScreenProps> = ({
  winnerSlot,
  winnerId,
  winnerRedStarShirt,
  p1Wins,
  p2Wins,
  matchStats,
  onRematch,
  onBackToSelect,
}) => {
  const winner = FIGHTER_MAP[winnerId];
  const isPlayerWin = winnerSlot === 1;

  // Pick a random quote from the winner's list (supports easily adding multiple quotes!)
  const fullQuote = useMemo(() => {
    const entry = VICTORY_QUOTES[winnerId];
    if (Array.isArray(entry) && entry.length > 0) {
      return entry[Math.floor(Math.random() * entry.length)];
    }
    return typeof entry === 'string' ? entry : 'Vitória garantida!';
  }, [winnerId]);

  const [typedCount, setTypedCount] = useState(0);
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

  const displayedQuote = fullQuote.slice(0, typedCount);

  return (
    <div className="absolute inset-0 z-40 overflow-hidden bg-[#060913]/96 flex flex-col items-center justify-center p-3 sm:p-6 select-none">
      {/* Subtle dramatic winner color glow behind portrait */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 50% 34%, ${winner.accentColor}38 0%, rgba(6,9,19,0.92) 60%, #04060d 100%)`,
        }}
      />

      {/* Classic SF2 Post-Match Card Container */}
      <div className="relative z-10 w-full max-w-2xl flex flex-col items-center gap-2.5 sm:gap-4">
        {/* Top Result Kicker + Big Pixel Winner Headline */}
        <div className="text-center">
          <div
            className={`font-pixel text-[9px] sm:text-xs tracking-widest pixel-text-shadow ${
              isPlayerWin ? 'text-amber-300' : 'text-red-400'
            }`}
          >
            {isPlayerWin ? 'VITÓRIA DO PLAYER 1' : 'VITÓRIA DA CPU'}
          </div>
          <h2 className="landscape-compact-victory-title mt-1 font-pixel text-xl sm:text-3xl md:text-4xl text-white pixel-text-shadow-lg tracking-wider">
            {winner.name} VENCEU!
          </h2>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-[8px] sm:text-[10px] font-pixel text-slate-300 pixel-text-shadow tabular-nums">
            <span className="text-amber-200">
              PLACAR: {p1Wins} × {p2Wins}
            </span>
            {matchStats && (
              <>
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span>GOLPES 1P: {matchStats.p1Hits}</span>
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span>ESPECIAIS: {matchStats.p1Specials}</span>
              </>
            )}
          </div>
        </div>

        {/* Enlarged Winner Portrait + Retro SF2 Typewriter Dialogue Box */}
        <div className="w-full flex flex-col sm:flex-row items-center sm:items-stretch justify-center gap-3 sm:gap-5">
          {/* Enlarged Pixel Portrait Frame */}
          <div
            className="landscape-compact-victory-portrait relative w-28 h-28 sm:w-40 sm:h-40 shrink-0 border-4 border-white outline outline-4 outline-black bg-slate-900 overflow-hidden"
            style={{
              boxShadow: `0 6px 0 #000, 0 0 28px ${winner.accentColor}77`,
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

          {/* Retro Arcade Speech / Dialogue Box with Typewriter Effect */}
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
            {/* Pixel speech tail pointing left toward portrait on desktop/landscape */}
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

        {/* Bottom Action Buttons */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-1">
          <button
            type="button"
            onClick={onRematch}
            className="flex items-center justify-center gap-2 py-2.5 sm:py-3 px-4 bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-black outline outline-1 outline-amber-200 font-pixel text-[9.5px] sm:text-xs text-black shadow-[0_4px_0_#000] hover:brightness-110 active:translate-y-0.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            PRÓXIMA LUTA / REVANCHE
          </button>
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

      {/* Subtle CRT Scanlines */}
      <div className="crt-scanlines absolute inset-0 z-20 opacity-25" />
    </div>
  );
};
