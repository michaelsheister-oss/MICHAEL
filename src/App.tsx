import { useEffect, useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { FightScreen } from './components/FightScreen';
import { SelectScreen } from './components/SelectScreen';
import { VsScreen } from './components/VsScreen';
import { retroAudio } from './game/audio';
import { spriteManager } from './game/spriteManager';
import { FighterId } from './game/types';

type AppScreen = 'SELECT' | 'VS' | 'FIGHT';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('SELECT');
  const [p1Id, setP1Id] = useState<FighterId>('lucas');
  const [p2Id, setP2Id] = useState<FighterId>('michael');
  const [matchNonce, setMatchNonce] = useState<number>(0);
  const [muted, setMuted] = useState<boolean>(false);
  const [dismissPortraitHint, setDismissPortraitHint] = useState<boolean>(false);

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
      // iOS Safari & Android Chrome often finish updating viewport dimensions 100-450ms after rotation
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

  const handleStartMatch = (chosenP1: FighterId, chosenP2: FighterId) => {
    setP1Id(chosenP1);
    setP2Id(chosenP2);
    setScreen('VS');
  };

  const handleVsComplete = () => {
    setMatchNonce((n) => n + 1);
    setScreen('FIGHT');
  };

  const handleRematch = () => {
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
        <VsScreen p1Id={p1Id} p2Id={p2Id} onComplete={handleVsComplete} />
      ) : (
        <FightScreen
          key={matchNonce}
          p1Id={p1Id}
          p2Id={p2Id}
          muted={muted}
          onToggleMute={handleToggleMute}
          onRematch={handleRematch}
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
