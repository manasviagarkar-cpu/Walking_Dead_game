# Walking Dead: Last Light

A mobile-first (portrait) creepy-cute cartoon horror zombie shooting gallery built with HTML5 Canvas, TypeScript, and intense procedural Web Audio synthesis. Runs 100% client-side as a pure static site with zero backend, zero API keys, and local `localStorage` best-score tracking.

## Features

- **35-Second Survival Rounds**: Configurable `ROUND_DURATION_SECONDS` constant (`35`s in `src/game/constants.ts`) with escalating zombie waves and edge jump-scares.
- **Creepy-Cute Cartoon Horror**: Dripping green slime landing screen with a rising zombie hand, cartoon-outlined shambling zombies (Walkers, Crawlers, Brutes), bouncy green blood splats, sticker `+1` / combo callouts, flickering vignette, red pulsing low-HP edges, and cracked-screen hits.
- **Intense Multi-Band Web Audio**: Continuous horror drone, heavy swamp wind, adaptive heartbeat, frequent directional zombie growls, punchy gunshots, wet splats, metallic dry-fire clicks, reactive whispers, near-death ringing + distorted voice, and a final game-over scream & drop.
- **Pure Single-Player**: Final score and best score saved locally in `localStorage`.

## Static Vercel Deployment

No environment variables, API keys, or serverless functions are needed:

1. Push the repository to GitHub (or deploy directly with the Vercel CLI).
2. Import into Vercel using the **Vite** preset (`Build Command: npm run build`, `Output Directory: dist`).
3. Click **Deploy**.
