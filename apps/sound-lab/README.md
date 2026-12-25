# Sound lab

Local-only tool for tuning each game's sound bank by ear (PLATFORM decision #14). Never deployed.

```sh
pnpm dev:sound-lab
```

Pick a game, tune its sounds (Sounds tab), try scaled play, the countdown and a 10 s mix (Previews)
and the songs (Music), then Save (or Ctrl/Cmd+S): the dev server rewrites only the generated region
of `apps/<game>/src/audio/sounds.ts`. Revert reloads the file from disk. Games are found by
convention: `src/audio/sounds.ts` (exports `bank`) and optional `src/audio/music/index.ts`
(exports `songs`). The lab has no `vercel.json`, `play.html` or `game.meta.ts` on purpose.
