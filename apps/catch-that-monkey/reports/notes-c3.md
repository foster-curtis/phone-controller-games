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
