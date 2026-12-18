## What this means for C6

**Read this first.** These are bot numbers on the three block-out zoos, with the map pairing from C3
(2 keepers play `zoo-r3`, 3 or 4 keepers play `zoo-r4`). Checkpoint C4 (real play) has not
happened yet, so no play notes went into this report: it rests on the harness and the C3 notes.
Read it with your own C4 and C5 rounds in mind, and overrule it wherever the table felt different.

**Target (a guess, for you to confirm):** at equal skill, a bot monkey survives the 90 s in roughly
30–50% of rounds. With 200 rounds a row, a survival share moves by about ±6 points from seed noise
alone (95%), so differences smaller than that mean little.

**Where the sizes stand today (`balance.ts` as it is):**

- `zoo-r3`, 2 keepers: the monkey survives 25–28% of rounds. Just under the target.
- `zoo-r4`, 3 keepers: 37–44%. On target.
- `zoo-r4`, 4 keepers: 16–27%. Under the target, and the hardest size for the monkey.

**What the sensitivity runs say (±20%, tables below):**

- **Block depth is the one lever that moves every size the same way.** Shallower rows (6.4 m) make
  the monkey lose almost every round (4–16% survival); deeper rows (9.6 m) help it on every size.
  Deeper rows mean longer loops round each block, so one keeper chasing falls further behind and a
  second one takes longer to come round the other way.
- **Dive reach and the catch window barely matter** at ±20%: most changes sit inside the noise, and
  the bot keepers only dive once the monkey is boxed in, so a longer or more forgiving dive rarely
  changes the ending. They matter for feel (how fair a catch looks), which only real play shows.
- **Slide speed:** slower or faster both leave the monkey no better off; 1.5× is fine.
- **Path width:** narrower paths (3.2 m) wreck the 2-keeper map (4–13% survival) and help only 4
  keepers; wider paths help nobody. 4 m stays.

**Proposed values were checked with `--set`** (all six home rows, 200 rounds, seeds 1–200;
`balance.ts` unchanged):

| Run                                               | `zoo-r3` × 2 (0.5 / 0.8) | `zoo-r4` × 3 (0.5 / 0.8) | `zoo-r4` × 4 (0.5 / 0.8) |
| ------------------------------------------------- | ------------------------ | ------------------------ | ------------------------ |
| Today                                             | 28% / 25%                | 44% / 37%                | 27% / 16%                |
| `blockDepthM` 9                                   | 33% / 34%                | 48% / 41%                | 27% / 20%                |
| `blockDepthM` 9, `missRecoveryS` 1.25             | 33% / 35%                | 50% / 44%                | 26% / 19%                |
| `blockDepthM` 9, `headStartS` 12 (4 keepers only) | –                        | –                        | 25% / 19%                |
| `blockDepthM` 9, `pathWidthM` 3.6                 | 36% / 32%                | 46% / 36%                | 26% / 21%                |

Cells are the share of rounds the monkey survives the 90 s, at skill 0.5 / 0.8. Reproduce a row with
`pnpm --filter @pcg/catch-that-monkey harness -- --map zoo-r4 --keepers 3,4 --sensitivity none --set blockDepthM=9 --name try --out /tmp/try`.

## Proposed §7 values

Each line is a proposal: approve, edit or reject it. Approved values go into `balance.ts` and SPEC §7
in `build/ctm15-fix-1`. Only one value changes.

| Value                            | Now                  | Proposed         | Why                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------- | -------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Block depth (`blockDepthM`)      | 8 m                  | **9 m**          | The only lever that helps the monkey on every size: `zoo-r3` × 2 rises from 25–28% to 33–34% survival (into the target), `zoo-r4` × 3 stays on target (41–48%). The zoos grow a little: `zoo-r3` 84 → ~88 m across, `zoo-r4` 108 → ~114 m. 9 m is the most the junction test allows (`zoo-r4`'s longest stretch without a junction becomes 19.5 m against a 19.8 m limit; 9.6 m fails it). |
| Map size (`mapAcrossM`)          | 60 / 84 / 108 m      | ~62 / 88 / 114 m | Follows block depth (the generator derives the size; this is the §7 description).                                                                                                                                                                                                                                                                                                          |
| Path width (`pathWidthM`)        | 4 m                  | 4 m (keep)       | Narrower paths wreck the 2-keeper map; wider ones help nobody.                                                                                                                                                                                                                                                                                                                             |
| Dive distance + net reach        | 1.3 m + 1.15 m       | keep             | ±20% stays inside the noise; judge the dive by feel at C4/C7.                                                                                                                                                                                                                                                                                                                              |
| Net catch window (`catchWindow`) | middle 60% (0.2–0.8) | keep             | ±20% stays inside the noise.                                                                                                                                                                                                                                                                                                                                                               |
| Slide speed (`slideSpeedMult`)   | 1.5× run speed       | keep             | Slower or faster both leave the monkey no better off.                                                                                                                                                                                                                                                                                                                                      |
| Missed-dive recovery             | 1 s                  | keep             | 1.25 s changed nothing measurable (the bots rarely miss twice); it is your value.                                                                                                                                                                                                                                                                                                          |
| Head start                       | 10 s                 | keep             | 12 s didn't help 4 keepers; the monkey's start is not the problem.                                                                                                                                                                                                                                                                                                                         |
| Round length                     | 90 s                 | keep             | Your value; the target is set against it.                                                                                                                                                                                                                                                                                                                                                  |
| Map per keeper count             | 2 → r3, 3–4 → r4     | keep             | Your C3 call. 2 keepers on `zoo-r4` would favour the monkey (48–65% survival); 3–4 on `zoo-r3` are caught nearly every round.                                                                                                                                                                                                                                                              |

**Open question for you: 4 keepers on `zoo-r4`.** It stays below the target (19–27%) with every
value tried, because no shared value helps the monkey against 4 keepers without overshooting with 3.
Real teams of 4 are rarely as tidy as the bots, who share one plan, so this may be fine at the table.
If C4/C7 play agrees with the bots, the options are: accept it (four people catching the monkey more
often can still be fun); the banana peel (SPEC §6.8, §9, the planned first fallback); or a
keeper-count value such as a longer head start for 4 keepers only (a new `balance.ts` key and a SPEC
decision). None of these is proposed here.
