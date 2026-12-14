import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { LandingScreen } from './components/LandingScreen';
import { ResultScreen } from './components/ResultScreen';
import {
  MAX_AMMO,
  MAX_LIFE,
  ROUND_DURATION_SECONDS,
  loadBestScore,
  saveBestScore,
} from './game/constants';
import { HorrorAudioEngine } from './game/horrorAudio';
import { HudState, SwampGalleryEngine } from './game/swampCanvas';

type GamePhase = 'TITLE' | 'PLAYING' | 'RESULTS';

const INITIAL_HUD: HudState = {
  score: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
  ammo: MAX_AMMO,
  life: MAX_LIFE,
  timeLeft: ROUND_DURATION_SECONDS,
  combo: 0,
  maxCombo: 0,
  isDying: false,
};

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('TITLE');
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [bestScore, setBestScore] = useState<number>(() => loadBestScore());
  const [isNewBest, setIsNewBest] = useState(false);
  const [survived, setSurvived] = useState(true);
  const [muted, setMuted] = useState(false);

  const audioRef = useRef<HorrorAudioEngine | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SwampGalleryEngine | null>(null);

  useEffect(() => {
    const audio = new HorrorAudioEngine();
    audioRef.current = audio;

    const onVisibilityChange = () => {
      audio.handleVisibilityChange(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      audio.stopLoops();
    };
  }, []);

  const startNewRound = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new HorrorAudioEngine();
    }
    audioRef.current.unlockAndStart();

    setHud(INITIAL_HUD);
    setSurvived(true);
    setIsNewBest(false);
    setPhase('PLAYING');
  }, []);

  useEffect(() => {
    if (phase !== 'PLAYING' || !canvasRef.current || !audioRef.current) {
      return;
    }

    const canvas = canvasRef.current;
    const engine = new SwampGalleryEngine(canvas, audioRef.current, {
      onHudChange: (nextHud) => {
        setHud(nextHud);
      },
      onRoundComplete: (finalHud, didSurvive) => {
        setHud(finalHud);
        setSurvived(didSurvive);
        const previousBest = loadBestScore();
        const updatedBest = saveBestScore(finalHud.score);
        setBestScore(updatedBest);
        setIsNewBest(finalHud.score > previousBest);
        setPhase('RESULTS');
      },
    });

    engineRef.current = engine;
    engine.startRound();

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    resizeObserver?.observe(canvas);

    return () => {
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      engine.stop();
      engineRef.current = null;
    };
  }, [phase]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleCanvasPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    audioRef.current?.handleVisibilityChange(false);
    engineRef.current?.handleTap(e.clientX, e.clientY);
  }, []);

  return (
    <main className="flex h-dvh w-screen items-center justify-center overflow-hidden bg-[#040604]">
      <div className="relative h-full w-full max-w-[460px] overflow-hidden bg-[#090c08] shadow-[0_0_70px_rgba(0,0,0,0.95)] sm:h-[min(94dvh,860px)] sm:rounded-2xl sm:border sm:border-zinc-800/80">
        {phase === 'TITLE' && <LandingScreen onStart={startNewRound} />}

        {phase === 'PLAYING' && (
          <div className="relative h-full w-full overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              className="block h-full w-full cursor-crosshair touch-none select-none"
            />
            <GameHud
              hud={hud}
              bestScore={bestScore}
              muted={muted}
              onToggleMute={handleToggleMute}
            />
          </div>
        )}

        {phase === 'RESULTS' && (
          <ResultScreen
            finalHud={hud}
            bestScore={bestScore}
            isNewBest={isNewBest}
            survived={survived}
            onPlayAgain={startNewRound}
          />
        )}
      </div>
    </main>
  );
}
