# Catch That Monkey! balance report: bot numbers for C6

> **Bot numbers, not tuning.** Headless bot rounds from the harness (BUILD_PLAN CTMR6, CTM15; SPEC §7, §10.5). They compare map sizes and keeper counts with the same bots on every body; people will play differently. No `balance.ts` value was changed for this report (C6 decides).

- Date: 2026-12-18
- Command: `pnpm --filter @pcg/catch-that-monkey harness -- --map all --keepers 2,3,4 --rounds 200 --seed 1`
- Maps: every zoo, each at its own keeper count and the neighbouring ones; keeper counts asked: 2, 3, 4
- Rounds per row: 200 (seeds 1–200); skill (0–1, both sides): 0.5 and 0.8; brain: team
- Run time: 1419 s with 4 jobs

## Headline: each size at its own keeper count

| Map    | Keepers | Skill | Catch rate | Monkey survives 90 s | Survival p25 / median / p75 (s) | Dives per catch |
| ------ | ------- | ----- | ---------- | -------------------- | ------------------------------- | --------------- |
| zoo-r3 | 2       | 0.5   | 72%        | 28%                  | 15.9 / 39.0 / 90.0              | 2.28            |
| zoo-r4 | 3       | 0.5   | 56%        | 44%                  | 22.7 / 75.2 / 90.0              | 2.73            |
| zoo-r4 | 4       | 0.5   | 74%        | 27%                  | 14.5 / 27.4 / 90.0              | 2.03            |
| zoo-r3 | 2       | 0.8   | 75%        | 25%                  | 13.7 / 33.5 / 86.8              | 1.71            |
| zoo-r4 | 3       | 0.8   | 64%        | 37%                  | 16.1 / 45.4 / 90.0              | 1.65            |
| zoo-r4 | 4       | 0.8   | 85%        | 16%                  | 13.0 / 16.2 / 45.2              | 1.46            |

## Flags

- zoo-r2 with 2 keepers (skill 0.5): the keepers catch 98% of rounds.
- zoo-r3 with 3 keepers (skill 0.5): the keepers catch 99% of rounds.
- zoo-r3 with 4 keepers (skill 0.5): the keepers catch 99% of rounds.
- zoo-r3 with 4 keepers (skill 0.5): half the rounds end within 10.9 s of "GO!".
- zoo-r2 with 2 keepers (skill 0.8): the keepers catch 100% of rounds.
- zoo-r2 with 2 keepers (skill 0.8): half the rounds end within 13.9 s of "GO!".
- zoo-r3 with 3 keepers (skill 0.8): the keepers catch 100% of rounds.
- zoo-r3 with 3 keepers (skill 0.8): half the rounds end within 14.8 s of "GO!".
- zoo-r3 with 4 keepers (skill 0.8): the keepers catch 100% of rounds.
- zoo-r3 with 4 keepers (skill 0.8): half the rounds end within 10.8 s of "GO!".

## zoo-r2 (no keeper count plays it)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 2       | 0.5   | 200    | 98%        | 9.1 / 19.8 / 36.7               | 2.21 / 1.20              | 2.26            | 1.04 / 2.13                         | 92%                    | 11.8              | 0.63                  | 19.1         |
| 2       | 0.8   | 200    | 100%       | 7.5 / 13.9 / 24.9               | 1.60 / 0.60              | 1.61            | 1.07 / 1.84                         | 91%                    | 11.5              | 0.73                  | 14.7         |

## zoo-r3 (the 2-keeper map)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 2       | 0.5   | 200    | 72%        | 15.9 / 39.0 / 90.0              | 1.65 / 0.91              | 2.28            | 0.98 / 2.06                         | 96%                    | 13.0              | 0.63                  | 47.9         |
| 3       | 0.5   | 200    | 99%        | 10.9 / 17.4 / 38.2              | 1.68 / 0.68              | 1.70            | 0.99 / 2.65                         | 96%                    | 13.3              | 0.75                  | 28.5         |
| 4       | 0.5   | 200    | 99%        | 9.7 / 10.9 / 15.0               | 1.53 / 0.54              | 1.55            | 1.01 / 3.22                         | 96%                    | 13.4              | 0.80                  | 37.9         |
| 2       | 0.8   | 200    | 75%        | 13.7 / 33.5 / 86.8              | 1.28 / 0.53              | 1.71            | 0.97 / 1.63                         | 96%                    | 12.5              | 0.67                  | 94.9         |
| 3       | 0.8   | 200    | 100%       | 10.1 / 14.8 / 29.8              | 1.49 / 0.47              | 1.49            | 0.96 / 2.46                         | 96%                    | 13.2              | 0.78                  | 56.9         |
| 4       | 0.8   | 200    | 100%       | 9.6 / 10.8 / 13.8               | 1.42 / 0.41              | 1.42            | 0.98 / 3.06                         | 96%                    | 13.0              | 0.81                  | 43.1         |

## zoo-r4 (the 3 and 4-keeper map)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 2       | 0.5   | 200    | 35%        | 52.0 / 90.0 / 90.0              | 1.12 / 0.76              | 3.20            | 1.49 / 2.37                         | 98%                    | 12.2              | 0.53                  | 158.1        |
| 3       | 0.5   | 200    | 56%        | 22.7 / 75.2 / 90.0              | 1.51 / 0.96              | 2.73            | 1.52 / 3.78                         | 99%                    | 12.7              | 0.68                  | 145.6        |
| 4       | 0.5   | 200    | 74%        | 14.5 / 27.4 / 90.0              | 1.49 / 0.73              | 2.03            | 1.35 / 4.16                         | 98%                    | 13.0              | 0.73                  | 97.1         |
| 2       | 0.8   | 200    | 52%        | 31.9 / 84.5 / 90.0              | 0.92 / 0.40              | 1.78            | 1.58 / 2.30                         | 98%                    | 11.7              | 0.61                  | 181.4        |
| 3       | 0.8   | 200    | 64%        | 16.1 / 45.4 / 90.0              | 1.05 / 0.41              | 1.65            | 1.40 / 3.19                         | 97%                    | 12.4              | 0.75                  | 142.5        |
| 4       | 0.8   | 200    | 85%        | 13.0 / 16.2 / 45.2              | 1.24 / 0.38              | 1.46            | 1.31 / 3.74                         | 97%                    | 12.6              | 0.77                  | 83.8         |

## Sensitivity (±20%)

Each home row again with one value 20% lower or higher, everything else as in `balance.ts` (same seeds, so the Base row matches the headline). Cells: share of rounds the monkey survives the 90 s · median survival. Dive reach scales the dive travel and the net's reach together; the catch window scales its width about its middle; path width and block depth regenerate the zoo.

### Skill 0.5

| Change              | Values                           | zoo-r3 × 2   | zoo-r4 × 3   | zoo-r4 × 4   |
| ------------------- | -------------------------------- | ------------ | ------------ | ------------ |
| Base (`balance.ts`) | –                                | 28% · 39.0 s | 44% · 75.2 s | 27% · 27.4 s |
| Dive reach −20%     | diveDistance 1.04, netReach 0.92 | 31% · 49.1 s | 48% · 81.5 s | 30% · 42.5 s |
| Dive reach +20%     | diveDistance 1.56, netReach 1.38 | 21% · 39.7 s | 43% · 64.3 s | 25% · 31.0 s |
| Catch window −20%   | catchWindow [0.26, 0.74]         | 28% · 39.0 s | 47% · 83.0 s | 29% · 34.7 s |
| Catch window +20%   | catchWindow [0.14, 0.86]         | 28% · 38.9 s | 44% · 70.3 s | 26% · 27.4 s |
| Slide speed −20%    | slideSpeedMult 1.2               | 26% · 43.1 s | 44% · 66.0 s | 24% · 18.8 s |
| Slide speed +20%    | slideSpeedMult 1.8               | 20% · 36.0 s | 44% · 71.7 s | 22% · 18.4 s |
| Path width −20%     | pathWidthM 3.2                   | 13% · 40.0 s | 48% · 82.6 s | 30% · 21.0 s |
| Path width +20%     | pathWidthM 4.8                   | 27% · 32.8 s | 42% · 57.4 s | 21% · 18.9 s |
| Block depth −20%    | blockDepthM 6.4                  | 13% · 31.9 s | 16% · 34.6 s | 6% · 15.7 s  |
| Block depth +20%    | blockDepthM 9.6                  | 32% · 46.5 s | 41% · 54.8 s | 22% · 20.7 s |

### Skill 0.8

| Change              | Values                           | zoo-r3 × 2   | zoo-r4 × 3   | zoo-r4 × 4   |
| ------------------- | -------------------------------- | ------------ | ------------ | ------------ |
| Base (`balance.ts`) | –                                | 25% · 33.5 s | 37% · 45.4 s | 16% · 16.2 s |
| Dive reach −20%     | diveDistance 1.04, netReach 0.92 | 18% · 32.5 s | 31% · 45.1 s | 12% · 19.0 s |
| Dive reach +20%     | diveDistance 1.56, netReach 1.38 | 19% · 32.9 s | 32% · 41.2 s | 17% · 15.1 s |
| Catch window −20%   | catchWindow [0.26, 0.74]         | 31% · 39.5 s | 39% · 47.1 s | 18% · 16.6 s |
| Catch window +20%   | catchWindow [0.14, 0.86]         | 20% · 31.8 s | 35% · 44.4 s | 13% · 16.2 s |
| Slide speed −20%    | slideSpeedMult 1.2               | 18% · 40.3 s | 30% · 42.7 s | 16% · 18.4 s |
| Slide speed +20%    | slideSpeedMult 1.8               | 22% · 38.6 s | 38% · 54.4 s | 18% · 17.9 s |
| Path width −20%     | pathWidthM 3.2                   | 4% · 31.6 s  | 44% · 44.1 s | 29% · 19.8 s |
| Path width +20%     | pathWidthM 4.8                   | 20% · 31.6 s | 36% · 52.1 s | 16% · 16.1 s |
| Block depth −20%    | blockDepthM 6.4                  | 6% · 29.2 s  | 12% · 22.1 s | 4% · 15.1 s  |
| Block depth +20%    | blockDepthM 9.6                  | 30% · 48.4 s | 53% · 90.0 s | 25% · 20.0 s |

## Near misses

Every missed dive by its closest gap between the net and the monkey (the "missed by 0.4 m" stat; dives blocked by a ledge are left out, as in the game).

| Map    | Keepers | Skill | 0–0.25 m | 0.25–0.5 m | 0.5–1 m | 1–2 m | 2 m+ |
| ------ | ------- | ----- | -------- | ---------- | ------- | ----- | ---- |
| zoo-r2 | 2       | 0.5   | 67       | 106        | 62      | 5     | 0    |
| zoo-r3 | 2       | 0.5   | 30       | 86         | 62      | 3     | 0    |
| zoo-r3 | 3       | 0.5   | 36       | 57         | 38      | 4     | 0    |
| zoo-r3 | 4       | 0.5   | 29       | 34         | 41      | 3     | 0    |
| zoo-r4 | 2       | 0.5   | 20       | 58         | 61      | 7     | 0    |
| zoo-r4 | 3       | 0.5   | 44       | 58         | 76      | 12    | 0    |
| zoo-r4 | 4       | 0.5   | 42       | 56         | 39      | 10    | 0    |
| zoo-r2 | 2       | 0.8   | 92       | 19         | 9       | 1     | 0    |
| zoo-r3 | 2       | 0.8   | 74       | 19         | 10      | 2     | 0    |
| zoo-r3 | 3       | 0.8   | 74       | 12         | 8       | 0     | 0    |
| zoo-r3 | 4       | 0.8   | 63       | 14         | 5       | 1     | 0    |
| zoo-r4 | 2       | 0.8   | 61       | 8          | 4       | 3     | 0    |
| zoo-r4 | 3       | 0.8   | 55       | 10         | 9       | 3     | 0    |
| zoo-r4 | 4       | 0.8   | 50       | 11         | 10      | 4     | 0    |

## Reading it

- **Survival:** seconds from "GO!" to the catch, or the full round clock at time up.
- **Dives per catch:** every dive in the row over the rows' catches (0 with no catch).
- **Slides:** slides started per round, head start included (the monkey often leaves the plaza down one); keepers counted together.
- **Keeper spread:** mean distance between every pair of keepers through the chase. Low means the keepers bunch.
- **Nearest-keeper spread:** per round, the largest minus the smallest share of chase time a keeper was the nearest one ("closest for longest"), averaged. 0 shares the chase evenly; near 1 means one keeper did all of it.
- **Flags** are automatic: a catch rate of 90% or more, 20% or less, a median survival under 15 s, one keeper doing nearly all of the chasing (nearest-keeper spread over 0.9), or more than 4 dives per catch.
- Bots stand in for people: the bot keepers share one plan and see the monkey a reaction time late; the bot monkey reads every keeper on the map. These numbers compare maps and settings, not real play.
