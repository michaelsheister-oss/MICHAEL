import { useEffect, useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { BonusCarScreen } from './components/BonusCarScreen';
import { BossWarningScreen } from './components/BossWarningScreen';
import { FightScreen } from './components/FightScreen';
import { SelectScreen } from './components/SelectScreen';
import { VsScreen } from './components/VsScreen';
import { retroAudio } from './game/audio';
import { FIGHTERS } from './game/fighters';
import { spriteManager } from './game/spriteManager';
import { FighterId } from './game/types';

type AppScreen = 'SELECT' | 'VS' | 'FIGHT' | 'BONUS_CAR' | 'BOSS_WARNING';

/**
 * Builds the Championship ladder:
 * - Fight 1..4: The 4 friends (with Michael saved as the 4th friend whenever possible)
 * - Fight 5 (Secret Final Boss): LOIRA DO BONFIM!
 */
function buildTournamentLadder(p1Id: FighterId, firstOpponent: FighterId): FighterId[] {
  const others = FIGHTERS.map((f) => f.id).filter((id) => id !== p1Id);
  const fight1 = others.includes(firstOpponent) ? firstOpponent : others[0];
  const remaining = others.filter((id) => id !== fight1);

  if (remaining.includes('michael')) {
    const mid = remaining.filter((id) => id !== 'michael');
    return [fight1, ...mid, 'michael', 'loira'];
  }
  return [fight1, ...remaining, 'loira'];
}

function getStageLabel(matchIndex: number, totalMatches: number): string {
  if (matchIndex >= totalMatches - 1) return 'CHEFÃO FINAL · LOIRA DO BONFIM';
  return `LUTA ${matchIndex + 1} / ${totalMatches - 1}`;
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('SELECT');
  const [p1Id, setP1Id] = useState<FighterId>('lucas');
  const [p2Id, setP2Id] = useState<FighterId>('vinicius');
  const [ladder, setLadder] = useState<FighterId[]>(() =>
    buildTournamentLadder('lucas', 'vinicius')
  );
  const [matchIndex, setMatchIndex] = useState<number>(0);
  const [tournamentScore, setTournamentScore] = useState<number>(0);
  const [bonusSpecialCarry, setBonusSpecialCarry] = useState<number>(0);
  const [matchNonce, setMatchNonce] = useState<number>(0);
  const [muted, setMuted] = useState<boolean>(false);
  const [dismissPortraitHint, setDismissPortraitHint] = useState<boolean>(false);

  const currentOpponent = ladder[matchIndex] ?? p2Id;
  const totalMatches = ladder.length;
  const stageLabel = getStageLabel(matchIndex, totalMatches);

  // Live mobile viewport & orientation-change auto-resizer (Android Chrome + iOS Safari)
  useEffect(() => {
    const syncViewport = () => {
      const vv = window.visualViewport;
      const w = Math.round(vv ? vv.width : window.innerWidth);
      const h = Math.round(vv ? vv.height : window.innerHeight);
      if (w > 0 && h > 0) {
        document.documentElement.style.setProperty('--app-w', `${w}px`);
        document.documentElement.style.setProperty('--app-h', `${h}px`);
      }
      window.scrollTo(0, 0);
    };

    syncViewport();

    let t1: number | undefined;
    let t2: number | undefined;
    let t3: number | undefined;
    const handleResizeOrRotate = () => {
      syncViewport();
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      t1 = window.setTimeout(syncViewport, 100);
      t2 = window.setTimeout(syncViewport, 280);
      t3 = window.setTimeout(syncViewport, 520);
    };

    window.addEventListener('resize', handleResizeOrRotate);
    window.addEventListener('orientationchange', handleResizeOrRotate);
    window.visualViewport?.addEventListener('resize', handleResizeOrRotate);
    window.visualViewport?.addEventListener('scroll', syncViewport);
    const orientationObj = window.screen?.orientation;
    orientationObj?.addEventListener?.('change', handleResizeOrRotate);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('resize', handleResizeOrRotate);
      window.removeEventListener('orientationchange', handleResizeOrRotate);
      window.visualViewport?.removeEventListener('resize', handleResizeOrRotate);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
      orientationObj?.removeEventListener?.('change', handleResizeOrRotate);
    };
  }, []);

  useEffect(() => {
    void spriteManager.preloadAll();

    const unlockOnce = () => {
      retroAudio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce);

    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  const handleToggleMute = () => {
    const nowMuted = retroAudio.toggleMute();
    setMuted(nowMuted);
    if (!nowMuted && screen === 'SELECT') {
      retroAudio.startBgm('select');
    }
  };

  // Start a new Championship from Menu / Select Screen
  const handleStartMatch = (chosenP1: FighterId, chosenP2: FighterId) => {
    const newLadder = buildTournamentLadder(chosenP1, chosenP2);
    setP1Id(chosenP1);
    setP2Id(newLadder[0]);
    setLadder(newLadder);
    setMatchIndex(0);
    setTournamentScore(0);
    setBonusSpecialCarry(0);
    setScreen('VS');
  };

  const handleVsComplete = () => {
    setMatchNonce((n) => n + 1);
    setScreen('FIGHT');
  };

  // Player WON the current Championship fight!
  const handleAdvanceAfterWin = (earnedScore: number) => {
    setTournamentScore((s) => s + earnedScore);

    // After LUTA 1 -> Launch BONUS STAGE: QUEBRA-CARRO (Uno Mille com escada da firma)!
    if (matchIndex === 0) {
      setBonusSpecialCarry(0);
      setScreen('BONUS_CAR');
      return;
    }

    // After defeating the 4th friend -> Trigger dramatic WARNING! Secret Boss: LOIRA DO BONFIM!
    if (matchIndex === totalMatches - 2) {
      setBonusSpecialCarry(0);
      setMatchIndex(totalMatches - 1);
      setScreen('BOSS_WARNING');
      return;
    }

    // Advance to next opponent (Fight 2 -> 3 -> 4)
    const nextIdx = Math.min(totalMatches - 1, matchIndex + 1);
    setBonusSpecialCarry(0);
    setMatchIndex(nextIdx);
    setScreen('VS');
  };

  // Car Bonus Stage finished (PERFECT! +BONUS gives 100% Special for Fight 2; TIME UP advances with proportional score)
  const handleBonusCarComplete = (result: {
    perfect: boolean;
    scoreEarned: number;
    damagePct: number;
  }) => {
    setTournamentScore((s) => s + result.scoreEarned);
    setBonusSpecialCarry(result.perfect ? 100 : 0);
    setMatchIndex(1);
    setScreen('VS');
  };

  // TRY AGAIN: Immediately restart the EXACT SAME fight with full HP for both fighters — NEVER loses tournament progress!
  const handleRetrySameMatch = () => {
    setMatchNonce((n) => n + 1);
    setScreen('FIGHT');
  };

  // Start a fresh Championship after becoming Champion!
  const handleRestartTournament = () => {
    const newLadder = buildTournamentLadder(p1Id, ladder[0] ?? p2Id);
    setLadder(newLadder);
    setMatchIndex(0);
    setTournamentScore(0);
    setBonusSpecialCarry(0);
    setScreen('VS');
  };

  return (
    <main
      className="relative overflow-hidden bg-[#090c14]"
      style={{
        width: 'var(--app-w, 100vw)',
        height: 'var(--app-h, 100dvh)',
      }}
    >
      {screen === 'SELECT' ? (
        <SelectScreen
          initialP1={p1Id}
          initialP2={p2Id}
          muted={muted}
          onToggleMute={handleToggleMute}
          onStartMatch={handleStartMatch}
        />
      ) : screen === 'VS' ? (
        <VsScreen
          p1Id={p1Id}
          p2Id={currentOpponent}
          stageLabel={stageLabel}
          bonusSpecialReady={matchIndex === 1 && bonusSpecialCarry >= 100}
          onComplete={handleVsComplete}
        />
      ) : screen === 'BONUS_CAR' ? (
        <BonusCarScreen
          p1Id={p1Id}
          muted={muted}
          onToggleMute={handleToggleMute}
          onComplete={handleBonusCarComplete}
        />
      ) : screen === 'BOSS_WARNING' ? (
        <BossWarningScreen
          onComplete={() => {
            setMatchNonce((n) => n + 1);
            setScreen('FIGHT');
          }}
        />
      ) : (
        <FightScreen
          key={`${matchIndex}-${matchNonce}`}
          p1Id={p1Id}
          p2Id={currentOpponent}
          initialP1Special={matchIndex === 1 ? bonusSpecialCarry : 0}
          matchIndex={matchIndex}
          totalMatches={totalMatches}
          stageLabel={stageLabel}
          tournamentScore={tournamentScore}
          muted={muted}
          onToggleMute={handleToggleMute}
          onAdvanceAfterWin={handleAdvanceAfterWin}
          onRetrySameMatch={handleRetrySameMatch}
          onRestartTournament={handleRestartTournament}
          onBackToSelect={() => setScreen('SELECT')}
        />
      )}

      {/* Non-blocking compact portrait tip bar on portrait phones (never covers the game!) */}
      {!dismissPortraitHint && (
        <div className="portrait-only-banner sm:hidden absolute bottom-2 inset-x-2 z-50 bg-slate-950/92 border-2 border-amber-400 px-3 py-2 flex items-center justify-between gap-2 shadow-[0_4px_0_#000]">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-amber-400 rotate-90 shrink-0" />
            <span className="font-pixel text-[7px] text-amber-200 leading-snug">
              GIRE O CELULAR PARA MODO PAISAGEM
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissPortraitHint(true)}
            className="p-1 bg-slate-800 border border-slate-500 text-white shrink-0 cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </main>
  );
}
