# Catch That Monkey! balance report: bot numbers for C3

> **Bot numbers, not tuning.** Headless bot rounds from the harness (BUILD_PLAN CTMR6; SPEC §7, §10.5). They compare map sizes and keeper counts with the same bots on every body; people will play differently. No `balance.ts` value was changed for this report (C6 decides).

## What this means for C3

On `zoo-r2` and `zoo-r3` at their own keeper counts, the bot keepers almost always win (98–100% of
rounds), and half the rounds end within about 15–20 s of "GO!". On `zoo-r4` with 4 keepers the
monkey gets away in roughly one round in five. These are bot numbers, so treat them as a warning to
check at the table, not as proof the small maps are broken.

**What in the bots could cause it.** The bot keepers share one plan: every replan they agree on who
chases, who guards a slide bottom and who cuts the monkey off ahead on its ring. People shouting
across a couch won't be that tidy. The bot monkey is weaker than a person in the opposite way: it
only looks about 18 m ahead, picks a spot it reaches before every keeper, and doesn't plan a route
of several junctions or bluff a turn. It also takes the same opening slide nearly every round. So the
bots probably push the catch rate up.

**What in the map could cause it.** On the small maps every stretch of path is short and two keepers
can close both ends of it within a few seconds. Rings 1 and 2 are flat, so ledges block little, and
the plaza slides land the keepers right in the biomes where the monkey goes. `zoo-r2` has no
natural landmarks, so its only loops are the plaza water and three blocks per biome. The outer ring
has junctions on one side only. More rings help the monkey: `zoo-r4` is the first size where the
monkey survives often (SPEC §6.5 balance direction).

- Date: 2026-12-16
- Command: `pnpm --filter @pcg/catch-that-monkey harness -- --map all --keepers 2,3,4 --rounds 200 --seed 1`
- Maps: every zoo, each at its own keeper count and the neighbouring ones; keeper counts asked: 2, 3, 4
- Rounds per row: 200 (seeds 1–200); skill (0–1, both sides): 0.5 and 0.8; brain: team
- Run time: 145 s with 4 jobs

## Headline: each size at its own keeper count

| Map    | Keepers | Skill | Catch rate | Survival p25 / median / p75 (s) | Dives per catch |
| ------ | ------- | ----- | ---------- | ------------------------------- | --------------- |
| zoo-r2 | 2       | 0.5   | 98%        | 9.1 / 19.8 / 36.7               | 2.26            |
| zoo-r3 | 3       | 0.5   | 99%        | 10.9 / 17.4 / 38.2              | 1.70            |
| zoo-r4 | 4       | 0.5   | 74%        | 14.5 / 27.4 / 90.0              | 2.03            |
| zoo-r2 | 2       | 0.8   | 100%       | 7.5 / 13.9 / 24.9               | 1.61            |
| zoo-r3 | 3       | 0.8   | 100%       | 10.1 / 14.8 / 29.8              | 1.49            |
| zoo-r4 | 4       | 0.8   | 85%        | 13.0 / 16.2 / 45.2              | 1.46            |

## Flags

- zoo-r2 with 2 keepers (skill 0.5) — its own keeper count: the keepers catch 98% of rounds.
- zoo-r2 with 3 keepers (skill 0.5): the keepers catch 100% of rounds.
- zoo-r2 with 3 keepers (skill 0.5): half the rounds end within 13.0 s of "GO!".
- zoo-r3 with 3 keepers (skill 0.5) — its own keeper count: the keepers catch 99% of rounds.
- zoo-r3 with 4 keepers (skill 0.5): the keepers catch 99% of rounds.
- zoo-r3 with 4 keepers (skill 0.5): half the rounds end within 10.9 s of "GO!".
- zoo-r2 with 2 keepers (skill 0.8) — its own keeper count: the keepers catch 100% of rounds.
- zoo-r2 with 2 keepers (skill 0.8) — its own keeper count: half the rounds end within 13.9 s of "GO!".
- zoo-r2 with 3 keepers (skill 0.8): the keepers catch 100% of rounds.
- zoo-r2 with 3 keepers (skill 0.8): half the rounds end within 10.4 s of "GO!".
- zoo-r3 with 3 keepers (skill 0.8) — its own keeper count: the keepers catch 100% of rounds.
- zoo-r3 with 3 keepers (skill 0.8) — its own keeper count: half the rounds end within 14.8 s of "GO!".
- zoo-r3 with 4 keepers (skill 0.8): the keepers catch 100% of rounds.
- zoo-r3 with 4 keepers (skill 0.8): half the rounds end within 10.8 s of "GO!".

## zoo-r2 (the 2-keeper map)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 2       | 0.5   | 200    | 98%        | 9.1 / 19.8 / 36.7               | 2.21 / 1.20              | 2.26            | 1.04 / 2.13                         | 92%                    | 11.8              | 0.63                  | 21.0         |
| 3       | 0.5   | 200    | 100%       | 7.3 / 13.0 / 21.4               | 1.99 / 0.92              | 1.99            | 1.00 / 2.87                         | 91%                    | 11.6              | 0.77                  | 15.4         |
| 2       | 0.8   | 200    | 100%       | 7.5 / 13.9 / 24.9               | 1.60 / 0.60              | 1.61            | 1.07 / 1.84                         | 91%                    | 11.5              | 0.73                  | 19.0         |
| 3       | 0.8   | 200    | 100%       | 6.4 / 10.4 / 16.4               | 1.44 / 0.42              | 1.44            | 0.97 / 2.65                         | 90%                    | 11.7              | 0.85                  | 15.2         |

## zoo-r3 (the 3-keeper map)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 2       | 0.5   | 200    | 72%        | 15.9 / 39.0 / 90.0              | 1.65 / 0.91              | 2.28            | 0.98 / 2.06                         | 96%                    | 13.0              | 0.63                  | 42.4         |
| 3       | 0.5   | 200    | 99%        | 10.9 / 17.4 / 38.2              | 1.68 / 0.68              | 1.70            | 0.99 / 2.65                         | 96%                    | 13.3              | 0.75                  | 26.7         |
| 4       | 0.5   | 200    | 99%        | 9.7 / 10.9 / 15.0               | 1.53 / 0.54              | 1.55            | 1.01 / 3.22                         | 96%                    | 13.4              | 0.80                  | 20.2         |
| 2       | 0.8   | 200    | 75%        | 13.7 / 33.5 / 86.8              | 1.28 / 0.53              | 1.71            | 0.97 / 1.63                         | 96%                    | 12.5              | 0.67                  | 54.4         |
| 3       | 0.8   | 200    | 100%       | 10.1 / 14.8 / 29.8              | 1.49 / 0.47              | 1.49            | 0.96 / 2.46                         | 96%                    | 13.2              | 0.78                  | 31.4         |
| 4       | 0.8   | 200    | 100%       | 9.6 / 10.8 / 13.8               | 1.42 / 0.41              | 1.42            | 0.98 / 3.06                         | 96%                    | 13.0              | 0.81                  | 23.9         |

## zoo-r4 (the 4-keeper map)

| Keepers | Skill | Rounds | Catch rate | Survival p25 / median / p75 (s) | Dives / misses per round | Dives per catch | Slides per round (monkey / keepers) | Rounds the monkey slid | Keeper spread (m) | Nearest-keeper spread | Run time (s) |
| ------- | ----- | ------ | ---------- | ------------------------------- | ------------------------ | --------------- | ----------------------------------- | ---------------------- | ----------------- | --------------------- | ------------ |
| 3       | 0.5   | 200    | 56%        | 22.7 / 75.2 / 90.0              | 1.51 / 0.96              | 2.73            | 1.52 / 3.78                         | 99%                    | 12.7              | 0.68                  | 78.9         |
| 4       | 0.5   | 200    | 74%        | 14.5 / 27.4 / 90.0              | 1.49 / 0.73              | 2.03            | 1.35 / 4.16                         | 98%                    | 13.0              | 0.73                  | 65.1         |
| 3       | 0.8   | 200    | 64%        | 16.1 / 45.4 / 90.0              | 1.05 / 0.41              | 1.65            | 1.40 / 3.19                         | 97%                    | 12.4              | 0.75                  | 81.8         |
| 4       | 0.8   | 200    | 85%        | 13.0 / 16.2 / 45.2              | 1.24 / 0.38              | 1.46            | 1.31 / 3.74                         | 97%                    | 12.6              | 0.77                  | 60.4         |

## Near misses

Every missed dive by its closest gap between the net and the monkey (the "missed by 0.4 m" stat; dives blocked by a ledge are left out, as in the game).

| Map    | Keepers | Skill | 0–0.25 m | 0.25–0.5 m | 0.5–1 m | 1–2 m | 2 m+ |
| ------ | ------- | ----- | -------- | ---------- | ------- | ----- | ---- |
| zoo-r2 | 2       | 0.5   | 67       | 106        | 62      | 5     | 0    |
| zoo-r2 | 3       | 0.5   | 50       | 85         | 46      | 2     | 0    |
| zoo-r3 | 2       | 0.5   | 30       | 86         | 62      | 3     | 0    |
| zoo-r3 | 3       | 0.5   | 36       | 57         | 38      | 4     | 0    |
| zoo-r3 | 4       | 0.5   | 29       | 34         | 41      | 3     | 0    |
| zoo-r4 | 3       | 0.5   | 44       | 58         | 76      | 12    | 0    |
| zoo-r4 | 4       | 0.5   | 42       | 56         | 39      | 10    | 0    |
| zoo-r2 | 2       | 0.8   | 92       | 19         | 9       | 1     | 0    |
| zoo-r2 | 3       | 0.8   | 60       | 15         | 10      | 0     | 0    |
| zoo-r3 | 2       | 0.8   | 74       | 19         | 10      | 2     | 0    |
| zoo-r3 | 3       | 0.8   | 74       | 12         | 8       | 0     | 0    |
| zoo-r3 | 4       | 0.8   | 63       | 14         | 5       | 1     | 0    |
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
