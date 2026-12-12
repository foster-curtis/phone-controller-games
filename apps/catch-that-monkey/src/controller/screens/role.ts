// Role reveal (SPEC §6.13, §12.10): "YOU'RE THE MONKEY!" (monkey face, leaf) or "YOU'RE A ZOOKEEPER"
// (the keeper in your color). The monkey's phone starts loading its scene chunk the moment this shows
// (`preloadMonkey`) and shows a loading bar slot meanwhile.
import type { PhoneScreen } from '../../shared/messages';
import { preloadMonkey } from './monkey';
import { el, keeperLook, monkeyFace, playerStyle, roleHeadline, type View } from '../ui';

type RoleScreen = Extract<PhoneScreen, { kind: 'role' }>;

export function createRoleView(screen: RoleScreen): View<PhoneScreen> {
  const root = el('section', { class: 'screen role', 'data-screen': 'role' });
  let loading = false;
  let dead = false;

  function render(s: RoleScreen): void {
    root.dataset.role = s.role;
    if (s.role === 'monkey') {
      const bar = el(
        'div',
        {
          class: 'load-bar',
          'data-slot': 'monkey-load',
          role: 'progressbar',
          'aria-label': 'Loading',
        },
        el('div', { class: 'load-fill' }),
      );
      bar.dataset.side = 'monkey';
      root.replaceChildren(
        monkeyFace('role-art'),
        el(
          'h1',
          { class: 'banner raised-paper headline', 'data-side': 'monkey' },
          roleHeadline('monkey'),
        ),
        bar,
      );
      if (!loading) {
        loading = true;
        void preloadMonkey().then(() => {
          if (!dead) bar.classList.add('done');
        });
      }
    } else {
      const head = el('h1', { class: 'banner raised headline' }, roleHeadline('keeper'));
      playerStyle(head, s.color);
      root.replaceChildren(keeperLook(s.look, s.color, 'role-art'), head);
    }
  }

  render(screen);
  return {
    el: root,
    update(s) {
      if (s.kind === 'role') render(s);
    },
    destroy() {
      dead = true;
      root.remove();
    },
  };
}
