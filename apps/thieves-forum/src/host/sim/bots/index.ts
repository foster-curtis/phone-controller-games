// Economy-harness bots (SPEC §12.9, BUILD_PLAN TF17): seeded policies that play a round headless through
// the same input and commands as phones (`brain.ts`), the harness that runs whole matches with them
// (`harness.ts`) and the balance report (`report.ts`). Used by `scripts/economy.ts` and tests only;
// never in a real match (SPEC §6.1: no bots).
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are the owner's.
import { createBotPolicy } from './brain';
import { PRESET_WEIGHTS } from './spec';
import type { BotPolicy } from './types';

export type { BotDecision, BotPolicy } from './types';
export { createBotPolicy } from './brain';
export { PRESET_WEIGHTS, STRATEGIES, parseWeights, steals } from './spec';
export type { BotSpec, Strategy, StrategyWeights } from './spec';

/** One policy per preset play style, at middling skill (0.5). */
export const BOT_POLICIES: readonly BotPolicy[] = Object.entries(PRESET_WEIGHTS).map(
  ([id, weights]) => createBotPolicy({ id, skill: 0.5, weights }),
);
