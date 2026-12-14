import { useEffect } from 'react';
import { HudState } from '../game/swampCanvas';

interface ResultScreenProps {
  finalHud: HudState;
  bestScore: number;
  isNewBest: boolean;
  survived: boolean;
  onPlayAgain: () => void;
}

export function ResultScreen({
  finalHud,
  bestScore,
  isNewBest,
  survived,
  onPlayAgain,
}: ResultScreenProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onPlayAgain();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onPlayAgain]);

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-between overflow-hidden bg-gradient-to-b from-[#0b1408] via-[#0e150b] to-[#060906] px-7 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] select-none">
      {/* Top Slime Drip Accent */}
      <svg
        viewBox="0 0 400 95"
        preserveAspectRatio="none"
        className="pointer-events-none absolute top-0 left-0 h-20 w-full opacity-85"
        aria-hidden="true"
      >
        <path
          d="M0,0 L400,0 L400,32 Q370,74 348,42 Q324,20 302,68 Q284,84 268,46 Q240,18 214,62 Q196,86 176,48 Q150,24 120,70 Q98,84 78,44 Q46,20 22,56 L0,38 Z"
          fill="#63d414"
          stroke="#142406"
          strokeWidth="3"
        />
      </svg>

      {/* Outcome Heading */}
      <div className="relative z-10 mt-10 flex flex-col items-center text-center">
        <h2
          className={`font-horror text-5xl tracking-wider uppercase drop-shadow-[0_4px_0_#000] ${
            survived ? 'text-[#8be61c]' : 'text-[#ef4444]'
          }`}
        >
          {survived ? 'SURVIVED!' : 'DEVOURED!'}
        </h2>
      </div>

      {/* Final Score & Best Score */}
      <div className="relative z-10 flex w-full flex-col items-center gap-6 text-center">
        <div className="flex flex-col items-center">
          <span className="text-xs font-bold tracking-[0.22em] text-zinc-400 uppercase">
            Final Score
          </span>
          <div className="font-mono-hud mt-1 text-7xl leading-none font-extrabold text-white drop-shadow-[0_4px_0_#000]">
            {finalHud.score}
          </div>
        </div>

        <div className="flex flex-col items-center">
          <span className="text-xs font-bold tracking-[0.22em] text-zinc-400 uppercase">
            Best Score
          </span>
          <div className="font-mono-hud mt-1 text-4xl leading-none font-extrabold text-[#8be61c]">
            {bestScore}
          </div>
          {isNewBest && finalHud.score > 0 && (
            <span className="font-horror mt-2 text-2xl tracking-wider text-yellow-300 uppercase">
              New Best!
            </span>
          )}
        </div>
      </div>

      {/* Single PLAY AGAIN Button */}
      <div className="relative z-10 w-full pb-2">
        <button
          type="button"
          onClick={onPlayAgain}
          className="animate-slime-wobble w-full cursor-pointer rounded-2xl border-4 border-[#142406] bg-[#6fe617] py-4 shadow-[0_6px_0_#142406] transition-transform duration-100 hover:bg-[#7ef522] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8be61c] active:translate-y-1 active:scale-x-105 active:scale-y-90 active:shadow-[0_2px_0_#142406]"
        >
          <span className="font-horror text-3xl tracking-[0.12em] text-[#112104] uppercase">
            PLAY AGAIN
          </span>
        </button>
      </div>
    </div>
  );
}
