import { useEffect } from 'react';

interface LandingScreenProps {
  onStart: () => void;
}

export function LandingScreen({ onStart }: LandingScreenProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-between overflow-hidden bg-gradient-to-b from-[#e4f3c8] via-[#d7ecc0] to-[#cbe4a8] select-none">
      {/* Glossy comic slime frame around all 4 edges (replicates reference UI) */}
      <svg
        viewBox="0 0 400 800"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {/* Top slime curtain */}
        <path
          d="M0,0 L400,0 L400,66 Q385,95 376,95 Q368,95 362,56 Q348,46 336,76 Q326,112 316,112 Q305,112 298,64 Q282,42 266,58 Q256,88 245,88 Q234,88 228,50 Q210,44 198,94 Q188,128 176,128 Q165,128 158,64 Q142,46 128,74 Q118,108 108,108 Q98,108 92,58 Q74,40 58,68 Q48,96 38,96 Q28,96 22,52 L0,64 Z"
          fill="#8ce619"
          stroke="#182b06"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        {/* Left & Right slime borders */}
        <path
          d="M0,44 L18,44 Q32,90 18,150 Q10,210 26,270 Q34,330 16,400 Q8,470 24,540 Q32,610 18,680 Q12,730 22,765 L0,765 Z"
          fill="#8ce619"
          stroke="#182b06"
          strokeWidth="4"
        />
        <path
          d="M400,44 L382,44 Q366,110 384,180 Q392,250 374,320 Q366,390 382,460 Q390,530 374,600 Q368,670 384,740 L400,740 Z"
          fill="#8ce619"
          stroke="#182b06"
          strokeWidth="4"
        />
        {/* Bottom slime pool */}
        <path
          d="M0,742 Q26,718 52,744 Q74,764 98,738 Q128,710 156,746 Q182,768 212,734 Q244,710 274,744 Q302,766 334,734 Q366,714 400,744 L400,800 L0,800 Z"
          fill="#8ce619"
          stroke="#182b06"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        {/* Glossy white comic highlights & floating droplets */}
        <ellipse cx="176" cy="112" rx="4" ry="8" fill="#e9ffc9" />
        <ellipse cx="316" cy="96" rx="3.5" ry="7" fill="#e9ffc9" />
        <circle cx="44" cy="116" r="6" fill="#8ce619" stroke="#182b06" strokeWidth="3" />
        <circle cx="352" cy="128" r="5" fill="#8ce619" stroke="#182b06" strokeWidth="3" />
        <circle cx="32" cy="696" r="7" fill="#8ce619" stroke="#182b06" strokeWidth="3" />
      </svg>

      {/* Top Comic-Horror Title Lockup */}
      <div className="relative z-10 mt-[max(4.5rem,11dvh)] flex flex-col items-center px-5 text-center">
        <h1 className="font-horror flex items-baseline justify-center gap-2 text-[clamp(2.45rem,11vw,3.3rem)] leading-none tracking-wide uppercase drop-shadow-[0_4px_0_#131f07]">
          <span className="text-[#8be61c] [-webkit-text-stroke:2px_#142406]">WALKING</span>
          <span className="text-[#e62229] [-webkit-text-stroke:2px_#260607]">DEAD</span>
        </h1>
        <div className="font-horror mt-1 text-[clamp(1.2rem,5vw,1.5rem)] tracking-[0.26em] text-[#223812] uppercase">
          LAST LIGHT
        </div>
      </div>

      {/* Cartoon Zombie Hand Rising from Purple Dirt Mound (replicates reference UI) */}
      <div className="animate-hand-rise relative z-10 flex w-full items-center justify-center">
        <svg
          viewBox="0 0 260 270"
          className="h-[min(34dvh,16rem)] w-[min(66vw,16rem)] drop-shadow-[0_8px_12px_rgba(24,43,6,0.22)]"
          aria-hidden="true"
        >
          {/* Zombie forearm & curling cartoon fingers */}
          <path
            d="M104,218 L108,142 L84,116 Q72,102 82,90 Q92,80 104,96 L112,110 L108,68 Q106,46 122,46 Q136,46 136,68 L138,104 L148,54 Q152,34 166,38 Q178,42 174,64 L164,108 L182,76 Q192,62 202,72 Q212,82 198,102 L176,136 L192,130 Q204,126 206,138 Q208,150 186,162 L156,174 L154,218 Z"
            fill="#b6cb8f"
            stroke="#1d2814"
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          {/* Cartoon fingernails */}
          <ellipse cx="86" cy="92" rx="6" ry="4" fill="#e5e8c8" stroke="#1d2814" strokeWidth="2.5" />
          <ellipse cx="122" cy="50" rx="6" ry="5" fill="#e5e8c8" stroke="#1d2814" strokeWidth="2.5" />
          <ellipse cx="164" cy="43" rx="6" ry="5" fill="#e5e8c8" stroke="#1d2814" strokeWidth="2.5" />
          <ellipse cx="196" cy="74" rx="5.5" ry="4.5" fill="#e5e8c8" stroke="#1d2814" strokeWidth="2.5" />
          {/* Torn comic wounds */}
          <path
            d="M142,140 Q154,148 148,164 Q138,158 142,140 Z"
            fill="#cf4c1c"
            stroke="#1d2814"
            strokeWidth="2.8"
          />
          <path
            d="M114,174 Q124,186 118,200 Q108,190 114,174 Z"
            fill="#cf4c1c"
            stroke="#1d2814"
            strokeWidth="2.8"
          />
          {/* Purple grave dirt mound */}
          <path
            d="M46,232 Q56,214 78,218 Q94,202 120,212 Q146,200 172,216 Q194,210 212,232 Q196,248 130,248 Q64,248 46,232 Z"
            fill="#7b4ca0"
            stroke="#1d1226"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <circle cx="88" cy="232" r="7" fill="#925fc0" stroke="#1d1226" strokeWidth="2.5" />
          <circle cx="136" cy="228" r="9" fill="#643a85" stroke="#1d1226" strokeWidth="2.5" />
          <circle cx="174" cy="233" r="6" fill="#925fc0" stroke="#1d1226" strokeWidth="2.5" />
        </svg>
      </div>

      {/* Dripping Green Slime Blob START GAME Button */}
      <div className="relative z-10 mb-[max(2.5rem,6dvh)] flex w-full justify-center px-7 pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={onStart}
          className="animate-slime-wobble group relative flex h-[4.75rem] w-full max-w-[290px] cursor-pointer items-center justify-center transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#182b06] active:scale-x-105 active:scale-y-90"
        >
          {/* Slime blob silhouette + drips */}
          <svg
            viewBox="0 0 300 96"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full drop-shadow-[0_6px_0_#142406]"
            aria-hidden="true"
          >
            <path
              d="M28,12 Q150,4 272,12 Q294,14 294,38 Q294,64 268,66 Q254,66 248,84 Q242,92 236,80 Q230,66 196,68 Q186,88 178,88 Q170,88 164,68 Q114,68 96,68 Q86,90 78,90 Q70,90 66,68 Q34,66 24,64 Q6,62 6,38 Q6,14 28,12 Z"
              fill="#6fe617"
              stroke="#142406"
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            <path
              d="M34,20 Q120,14 220,18"
              stroke="#caff99"
              strokeWidth="4"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <span className="font-horror relative z-10 -mt-1.5 text-[2.15rem] tracking-[0.1em] text-[#112104] uppercase">
            START GAME
          </span>
        </button>
      </div>
    </div>
  );
}
