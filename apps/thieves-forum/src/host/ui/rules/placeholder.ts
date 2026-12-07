// `createTvUi` still imports its default cards from here (tvUi.ts is TF6's); they are now the real
// How to play cards (SPEC §6.19), so `?ui=rules` and the match show them with no wiring change.
import { RULES_CARDS } from './cards';

export const PLACEHOLDER_CARDS = RULES_CARDS;
