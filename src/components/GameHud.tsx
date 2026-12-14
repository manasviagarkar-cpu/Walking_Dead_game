import { Volume2, VolumeX } from 'lucide-react';
import { MAX_AMMO, MAX_LIFE } from '../game/constants';
import { HudState } from '../game/swampCanvas';

interface GameHudProps {
  hud: HudState;
  bestScore: number;
  muted: boolean;
  onToggleMute: () => void;
}

export function GameHud({ hud, bestScore, muted, onToggleMute }: GameHudProps) {
  const isTimerUrgent = hud.timeLeft <= 10;
  const lifePercent = Math.max(0, Math.min(100, (hud.life / MAX_LIFE) * 100));

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 px-3 pt-[max(0.65rem,env(safe-area-inset-top))] select-none">
      {/* Row 1: Riveted Metal Scoreboard Frame (Score · Timer · Best) + Mute */}
      <div className="flex items-center gap-2">
        <div className="grid flex-1 grid-cols-3 items-center rounded-xl border-2 border-[#474b47] bg-gradient-to-b from-[#2c2f2d] to-[#191b1a] px-3 py-1.5 shadow-[0_4px_0_#0b0c0b]">
          {/* Score */}
          <div className="flex flex-col items-start">
            <span className="text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Score
            </span>
            <span className="font-mono-hud text-xl leading-none font-extrabold text-white">
              {hud.score}
            </span>
          </div>

          {/* Central Countdown Timer */}
          <div className="flex flex-col items-center border-x border-zinc-700/70 px-2">
            <span className="text-[9px] font-bold tracking-[0.16em] text-red-400 uppercase">
              Time
            </span>
            <span
              className={`font-mono-hud text-2xl leading-none font-extrabold ${
                isTimerUrgent ? 'animate-urgent text-red-500' : 'text-zinc-100'
              }`}
            >
              {hud.timeLeft}s
            </span>
          </div>

          {/* Best Score */}
          <div className="flex flex-col items-end">
            <span className="text-[10px] font-bold tracking-wider text-lime-400 uppercase">
              Best
            </span>
            <span className="font-mono-hud text-xl leading-none font-extrabold text-zinc-100">
              {Math.max(bestScore, hud.score)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-[#474b47] bg-[#222523] text-zinc-100 shadow-[0_3px_0_#0b0c0b] transition-transform duration-100 hover:bg-[#2d312e] focus-visible:outline-2 focus-visible:outline-white active:scale-95"
        >
          {muted ? <VolumeX className="h-5 w-5 text-red-400" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </div>

      {/* Row 2: Chunky 8-Bullet Gold Bar (left) & Red Skull Life Bar (right) */}
      <div className="flex items-center justify-between gap-2">
        {/* 8-Bullet Bar */}
        <div
          className="flex items-center gap-1 rounded-lg border-2 border-[#3b3e3b] bg-[#252826]/95 px-2 py-1.5 shadow-[0_3px_0_#0b0c0b]"
          aria-label={`Ammo ${hud.ammo} of ${MAX_AMMO}`}
        >
          {Array.from({ length: MAX_AMMO }).map((_, idx) => {
            const loaded = idx < hud.ammo;
            return (
              <div
                key={idx}
                className={`h-5 w-2 rounded-t-full border transition-all duration-100 sm:w-2.5 ${
                  loaded
                    ? 'border-[#7a5b05] bg-gradient-to-b from-[#ffe259] to-[#d99b08]'
                    : 'border-zinc-700 bg-zinc-800/75 opacity-45'
                }`}
              />
            );
          })}
        </div>

        {/* Red Skull Life Bar */}
        <div
          className="relative flex items-center pr-1.5"
          aria-label={`Life ${hud.life} of ${MAX_LIFE}`}
        >
          <div className="h-5 w-24 overflow-hidden rounded-full border-2 border-[#595d5a] bg-[#2a2d2b] p-0.5 shadow-[0_3px_0_#0b0c0b] sm:w-32">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#b91c1c] to-[#ef4444] transition-[width] duration-150"
              style={{ width: `${lifePercent}%` }}
            />
          </div>
          {/* Cartoon Skull perched on the right end */}
          <svg
            viewBox="0 0 28 28"
            className={`-ml-3.5 h-8 w-8 shrink-0 drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)] ${
              hud.life <= 30 ? 'animate-urgent' : ''
            }`}
            aria-hidden="true"
          >
            <path
              d="M14,2 C7.5,2 3,6.6 3,12.5 C3,16 5,18.9 8,20.5 L8,24 C8,25.1 8.9,26 10,26 L18,26 C19.1,26 20,25.1 20,24 L20,20.5 C23,18.9 25,16 25,12.5 C25,6.6 20.5,2 14,2 Z"
              fill="#f1f5f2"
              stroke="#141614"
              strokeWidth="2.2"
            />
            <circle cx="9.8" cy="13.2" r="2.6" fill="#141614" />
            <circle cx="18.2" cy="13.2" r="2.6" fill="#141614" />
            <path d="M12.5,18 L14,16 L15.5,18 Z" fill="#141614" />
            <line x1="11.5" y1="22" x2="11.5" y2="25" stroke="#141614" strokeWidth="1.8" />
            <line x1="14" y1="22" x2="14" y2="25" stroke="#141614" strokeWidth="1.8" />
            <line x1="16.5" y1="22" x2="16.5" y2="25" stroke="#141614" strokeWidth="1.8" />
          </svg>
        </div>
      </div>

      {/* Empty Ammo Warning Banner (replicates screenshot RELOAD popup without blocking play) */}
      {hud.ammo === 0 && (
        <div className="mt-4 flex justify-center">
          <div className="animate-urgent rounded-lg border-2 border-red-500 bg-[#26090b]/90 px-4 py-1 text-sm font-bold tracking-[0.2em] text-red-100 uppercase shadow-lg">
            Reloading...
          </div>
        </div>
      )}
    </div>
  );
}
