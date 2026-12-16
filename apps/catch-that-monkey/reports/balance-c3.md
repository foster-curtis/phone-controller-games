# Catch That Monkey! balance report: bot numbers for C3

> **Bot numbers, not tuning.** Headless bot rounds from the harness (BUILD_PLAN CTMR6; SPEC §7, §10.5). They compare map sizes and keeper counts with the same bots on every body; people will play differently. No `balance.ts` value was changed for this report (C6 decides).

- Date: 2026-12-16
- Command: `pnpm --filter @pcg/catch-that-monkey harness -- --map all --keepers 2,3,4 --rounds 200 --seed 1`
- Maps: every zoo, each at its own keeper count and the neighbouring ones; keeper counts asked: 2, 3, 4
- Rounds per row: 200 (seeds 1–200); skill (0–1, both sides): 0.5 and 0.8; brain: team
- Run time: 329 s with 4 jobs

## Headline: each size at its own keeper count

| Map    | Keepers | Skill | Catch rate | Survival p25 / median / p75 (s) | Dives per catch |
| ------ | ------- | ----- | ---------- | ------------------------------- | --------------- |
| zoo-r2 | 2       | 0.5   | 98%        | 9.1 / 19.8 / 36.7               | 2.26            |
| zoo-r3 | 3       | 0.5   | 98%        | 10.9 / 16.3 / 35.5              | 1.66            |
| zoo-r4 | 4       | 0.5   | 73%        | 14.7 / 35.2 / 90.0              | 2.12            |
| zoo-r2 | 2       | 0.8   | 100%       | 7.5 / 13.9 / 24.9               | 1.61            |
| zoo-r3 | 3       | 0.8   | 100%       | 10.2 / 14.7 / 29.6              | 1.43            |
| zoo-r4 | 4       | 0.8   | 84%        | 13.3 / 17.4 / 48.6              | 1.49            |

## Flags

- zoo-r2 with 2 keepers (skill 0.5) — its own keeper count: the keepers catch 98% of rounds.
- zoo-r2 with 3 keepers (skill 0.5): the keepers catch 100% of rounds.
- zoo-r2 with 3 keepers (skill 0.5): half the rounds end within 13.0 s of "GO!".
- zoo-r3 with 3 keepers (skill 0.5) — its own keeper count: the keepers catch 98% of rounds.
- zoo-r3 with 4 keepers (skill 0.5): the keepers catch 100% of rounds.
- zoo-r3 with 4 keepers (skill 0.5): half the rounds end within 11.0 s of "GO!".
- zoo-r2 with 2 keepers (skill 0.8) — its own keeper count: the keepers catch 100% of rounds.
- zoo-r2 with 2 keepers (skill 0.8) — its own keeper count: half the rounds end within 13.9 s of "GO!".
- zoo-r2 with 3 keepers (skill 0.8): the keepers catch 100% of rounds.
- zoo-r2 with 3 keepers (skill 0.8): half the rounds end within 10.4 s of "GO!".
- zoo-r3 with 3 keepers (skill 0.8) — its own keeper count: the keepers catch 100% of rounds.
- zoo-r3 with 3 keepers (skill 0.8) — its own keeper count: half the rounds end within 14.7 s of "GO!".
- zoo-r3 with 4 keepers (skill 0.8): the keepers catch 100% of rounds.
- zoo-r3 with 4 keepers (skill 0.8): half the rounds end within 10.7 s of "GO!".

## zoo-r2 (the 2-keeper map)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 2       | 0.5   | 200    | 98%        | 9.1 / 19.8 / 36.7               | 2.21 / 1.20              | 2.26            | 1.04 / 2.13                         | 92%                    | 11.8              | 0.63                  | 25.1         |
| 3       | 0.5   | 200    | 100%       | 7.3 / 13.0 / 21.4               | 1.99 / 0.92              | 1.99            | 1.00 / 2.87                         | 91%                    | 11.6              | 0.77                  | 30.0         |
| 2       | 0.8   | 200    | 100%       | 7.5 / 13.9 / 24.9               | 1.60 / 0.60              | 1.61            | 1.07 / 1.84                         | 91%                    | 11.5              | 0.73                  | 32.3         |
| 3       | 0.8   | 200    | 100%       | 6.4 / 10.4 / 16.4               | 1.44 / 0.42              | 1.44            | 0.97 / 2.65                         | 90%                    | 11.7              | 0.85                  | 28.9         |

## zoo-r3 (the 3-keeper map)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 2       | 0.5   | 200    | 77%        | 14.9 / 42.1 / 83.4              | 1.78 / 0.99              | 2.31            | 0.97 / 2.06                         | 96%                    | 12.9              | 0.63                  | 82.9         |
| 3       | 0.5   | 200    | 98%        | 10.9 / 16.3 / 35.5              | 1.63 / 0.64              | 1.66            | 0.98 / 2.60                         | 96%                    | 13.5              | 0.76                  | 50.7         |
| 4       | 0.5   | 200    | 100%       | 9.7 / 11.0 / 16.1               | 1.51 / 0.52              | 1.52            | 1.01 / 3.28                         | 96%                    | 13.4              | 0.79                  | 49.9         |
| 2       | 0.8   | 200    | 80%        | 13.8 / 37.7 / 70.7              | 1.33 / 0.54              | 1.67            | 0.96 / 1.64                         | 96%                    | 12.6              | 0.66                  | 93.5         |
| 3       | 0.8   | 200    | 100%       | 10.2 / 14.7 / 29.6              | 1.43 / 0.41              | 1.43            | 0.96 / 2.46                         | 96%                    | 13.2              | 0.79                  | 48.7         |
| 4       | 0.8   | 200    | 100%       | 9.5 / 10.7 / 13.2               | 1.40 / 0.39              | 1.40            | 0.98 / 3.02                         | 96%                    | 13.0              | 0.81                  | 31.1         |

## zoo-r4 (the 4-keeper map)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 3       | 0.5   | 200    | 56%        | 20.7 / 75.0 / 90.0              | 1.42 / 0.85              | 2.56            | 1.48 / 3.54                         | 98%                    | 12.8              | 0.69                  | 207.2        |
| 4       | 0.5   | 200    | 73%        | 14.7 / 35.2 / 90.0              | 1.53 / 0.80              | 2.12            | 1.36 / 4.23                         | 98%                    | 13.0              | 0.74                  | 193.0        |
| 3       | 0.8   | 200    | 64%        | 15.6 / 39.8 / 90.0              | 1.05 / 0.41              | 1.65            | 1.39 / 3.15                         | 97%                    | 12.5              | 0.76                  | 211.1        |
| 4       | 0.8   | 200    | 84%        | 13.3 / 17.4 / 48.6              | 1.25 / 0.41              | 1.49            | 1.32 / 3.79                         | 98%                    | 12.7              | 0.77                  | 185.5        |

## Near misses

Every missed dive by its closest gap between the net and the monkey (the "missed by 0.4 m" stat; dives blocked by a ledge are left out, as in the game).

| Map    | Keepers | Skill | 0–0.25 m | 0.25–0.5 m | 0.5–1 m | 1–2 m | 2 m+ |
| ------ | ------- | ----- | -------- | ---------- | ------- | ----- | ---- |
| zoo-r2 | 2       | 0.5   | 67       | 106        | 62      | 5     | 0    |
| zoo-r2 | 3       | 0.5   | 50       | 85         | 46      | 2     | 0    |
| zoo-r3 | 2       | 0.5   | 40       | 94         | 62      | 2     | 0    |
| zoo-r3 | 3       | 0.5   | 29       | 57         | 37      | 4     | 0    |
| zoo-r3 | 4       | 0.5   | 22       | 39         | 40      | 2     | 0    |
| zoo-r4 | 3       | 0.5   | 41       | 57         | 61      | 12    | 0    |
| zoo-r4 | 4       | 0.5   | 40       | 56         | 52      | 10    | 0    |
| zoo-r2 | 2       | 0.8   | 92       | 19         | 9       | 1     | 0    |
| zoo-r2 | 3       | 0.8   | 60       | 15         | 10      | 0     | 0    |
| zoo-r3 | 2       | 0.8   | 79       | 18         | 8       | 2     | 0    |
| zoo-r3 | 3       | 0.8   | 69       | 8          | 5       | 1     | 0    |
| zoo-r3 | 4       | 0.8   | 58       | 12         | 7       | 0     | 0    |
| zoo-r4 | 3       | 0.8   | 61       | 6          | 9       | 1     | 0    |
| zoo-r4 | 4       | 0.8   | 57       | 13         | 9       | 1     | 0    |

## Reading it

- **Survival:** seconds from "GO!" to the catch, or the full round clock at time up.
- **Dives per catch:** every dive in the row over the rows' catches (0 with no catch).
- **Slides:** slides started per round, head start included (the monkey often leaves the plaza down one); keepers counted together.
- **Keeper spread:** mean distance between every pair of keepers through the chase. Low means the keepers bunch.
- **Nearest-keeper spread:** per round, the largest minus the smallest share of chase time a keeper was the nearest one ("closest for longest"), averaged. 0 shares the chase evenly; near 1 means one keeper did all of it.
- **Flags** are automatic: a catch rate of 90% or more, 20% or less, a median survival under 15 s, one keeper doing nearly all of the chasing (nearest-keeper spread over 0.9), or more than 4 dives per catch.
- Bots stand in for people: the bot keepers share one plan and see the monkey a reaction time late; the bot monkey reads every keeper on the map. These numbers compare maps and settings, not real play.
