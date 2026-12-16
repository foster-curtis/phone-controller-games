// Catch That Monkey!'s catalog entry (@pcg/catalog; PLATFORM decision #9). The single source for its
// title and player range: game code imports the named constants (so phones don't bundle the
// descriptions), the gallery reads the default export. Checked at build by `catalogCheck()`.
import type { GameMeta } from '@pcg/catalog';

export const title = 'Catch That Monkey!';
/** SPEC §6.1: 3–5 players (1 monkey + 2–4 zookeepers), hard cap at 5, no bots. */
export const minPlayers = 3;
export const maxPlayers = 5;

export default {
  id: 'catch-that-monkey',
  title,
  // DRAFT copy, pending Foster's review.
  shortDescription:
    'One player is a cheeky monkey on their phone; everyone else is a zookeeper on the TV. Same speed, so talk, surround it and swing those nets!',
  // DRAFT copy (rev 7: gates and vines dropped), pending Foster's review (BUILD_PLAN §9 step 10).
  longDescription: `A monkey has swiped the keys and escaped, and the zookeepers have 90 seconds to net it.

One player is the monkey, with the whole zoo live on their phone and every keeper on a little map. Everyone else is a zookeeper on the TV, each with their own view. The catch: the monkey runs exactly as fast as you. Chase it alone and you'll never close the gap, so shout out where you saw it, split up, cut it off from both sides, then dive with your net. Watch out, though: the monkey knows every loop round the enclosures and every slide off the plaza. Net him if you can!`,
  image: 'catalog/card.jpg',
  shareImage: 'catalog/share.webp',
  minPlayers,
  maxPlayers,
  status: 'hidden',
} satisfies GameMeta;
