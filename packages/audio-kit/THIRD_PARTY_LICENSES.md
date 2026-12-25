# Third-party licenses: @pcg/audio-kit

| Code                                                          | Version | Where                                                                                                   | License |
| ------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------- | ------- |
| [ZzFX](https://github.com/KilledByAPixel/ZzFX) by Frank Force | 1.4.0   | `buildSamples` vendored in `src/bank/zzfx.ts` (the npm package is a dev dependency for the parity test) | MIT     |
| [Tone.js](https://github.com/Tonejs/Tone.js) by Yotam Mann    | 15.1.22 | npm dependency, loaded lazily by `src/music/`                                                           | MIT     |

Full license texts: ZzFX's is copied into the header of `src/bank/zzfx.ts`; Tone.js ships its
`LICENSE.md` in `node_modules/tone`.
