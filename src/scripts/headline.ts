import { byRegion, additional } from '../data/currencies';
import { currencyOrder, neutralWord, resolveCurrency, territoriesByZone } from './currency';
import { turnLetters } from './letters';

// A standalone function serialized into the page head. Keep all runtime
// dependencies explicit so the browser executes the same resolver as unit tests.
function prepareHeadline(
  resolve: typeof resolveCurrency,
  zones: typeof territoriesByZone,
  regions: typeof byRegion,
  otherUnits: typeof additional,
  candidates: typeof currencyOrder,
  turnLetters: typeof import('./letters').turnLetters,
  neutral: string,
) {
  let first = neutral;
  let territories: string[] = [];
  try {
    const instant = new Date();
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    territories = zones[zone] ?? [];
    first = resolve(
      zones,
      neutral,
      regions,
      navigator.language,
      zone,
      instant,
      -instant.getTimezoneOffset(),
    );
  } catch {
    // Unsupported or unavailable local information must leave the headline readable.
  }

  // Normally the adjacent inline script mounts in the same parser task. If the
  // response arrives in pieces, mutation delivery before painting also ensures
  // any already-parsed currency word is corrected, without hiding content.
  let frameSeen = false;
  let frameRequested = false;
  function publish() {
    const heading = document.querySelector<HTMLHeadingElement>('.headline');
    const word = document.getElementById('currency');
    if (!heading || !word) return;
    if (word.textContent !== first) word.textContent = first;
    heading.setAttribute('aria-label', 'Every ' + first + ' tells a story.');
    if (!frameRequested) {
      frameRequested = true;
      requestAnimationFrame(() => {
        frameSeen = true;
      });
    }
    return { heading, word };
  }

  const observer =
    typeof MutationObserver === 'function' ? new MutationObserver(() => publish()) : undefined;
  observer?.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  let mounted = false;
  function mount() {
    if (mounted) return;
    // Do not replay entrance motion if a streamed response already showed the word.
    const entrance = first !== neutral && !frameSeen;
    const state = publish();
    if (!state) return;
    const { heading, word } = state;
    mounted = true;
    observer?.disconnect();
    delete (window as Window & { perableMountHeadline?: () => void }).perableMountHeadline;

    const order = candidates(first, regions, otherUnits, territories, [
      navigator.language,
      ...navigator.languages,
    ]);
    const line = heading.querySelector<HTMLElement>('.first')!;
    const ink = heading.querySelector<SVGSVGElement>('.ink')!;
    const canTurn =
      typeof word.animate === 'function' && typeof IntersectionObserver === 'function';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const easing = 'cubic-bezier(0.77, 0, 0.175, 1)';
    function underline() {
      ink.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], {
        delay: 450,
        duration: 360,
        easing,
        fill: 'backwards',
      });
    }

    function stopTurns() {
      if (!canTurn) return;
      for (const animation of line.getAnimations({ subtree: true })) animation.cancel();
    }

    const automatic = canTurn && first !== neutral;
    const single = order.length === 1;
    if (automatic && !reduced.matches && entrance) {
      turnLetters(word, first, 'open');
      underline();
    }

    let paused = false;

    function schedule(turn: () => void, interval: number) {
      const threshold = single ? 0.95 : 0;
      let visible = false;
      let timer: number | undefined;
      function sync() {
        clearInterval(timer);
        if (automatic && visible && !document.hidden && !paused && !reduced.matches) {
          timer = window.setInterval(turn, interval);
        } else stopTurns();
      }

      document.addEventListener('visibilitychange', sync);
      reduced.addEventListener('change', sync);
      if (automatic)
        new IntersectionObserver(
          ([entry]) => {
            visible = entry.isIntersecting && entry.intersectionRatio >= threshold;
            sync();
          },
          { threshold },
        ).observe(single ? word : heading);
      window.addEventListener('pagehide', () => clearInterval(timer));
      window.addEventListener('pageshow', (event) => {
        if (event.persisted) sync();
      });
      return sync;
    }

    if (!single) {
      const button = document.createElement('button');
      button.type = 'button';
      word.replaceWith(button);
      button.append(word);
      const outgoing = document.createElement('span');
      outgoing.className = 'outgoing';
      outgoing.setAttribute('aria-hidden', 'true');
      button.append(outgoing);
      let index = 0;

      function updateLabels() {
        const action =
          !automatic || reduced.matches
            ? 'Change currency'
            : paused
              ? 'Resume currency rotation'
              : 'Pause currency rotation';
        button.title = action;
        button.setAttribute('aria-label', order[index] + ', ' + action.toLowerCase());
        heading.setAttribute('aria-label', 'Every ' + order[index] + ' tells a story.');
      }

      function advance() {
        const previous = order[index];
        index = (index + 1) % order.length;
        updateLabels();
        if (!automatic || reduced.matches) {
          word.textContent = order[index];
          return;
        }

        const left = line.getBoundingClientRect().left;
        turnLetters(outgoing, previous, 'out');
        turnLetters(word, order[index], 'in');
        const oldInk = outgoing.appendChild(ink.cloneNode(true) as SVGSVGElement);
        oldInk.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 210,
          easing,
        });
        underline();

        // Ease the centered mobile line to its new position as the two words trade places.
        const shift = left - line.getBoundingClientRect().left;
        if (shift) {
          line.animate([{ transform: 'translateX(' + shift + 'px)' }, { transform: 'none' }], {
            duration: 500,
            easing,
          });
        }
      }

      const sync = schedule(advance, 2860);
      button.addEventListener('click', () => {
        if (!automatic || reduced.matches) return advance();
        paused = !paused;
        sync();
        updateLabels();
      });
      reduced.addEventListener('change', updateLabels);
      updateLabels();
    } else if (automatic) {
      // Prepare the same letter boxes even if a streamed response skipped
      // the entrance. The first idle turn must not change the word's width.
      function prepareLetters() {
        if (!reduced.matches && !word.childElementCount) turnLetters(word, first, 'still');
      }
      prepareLetters();
      reduced.addEventListener('change', prepareLetters);
      schedule(() => turnLetters(word, first, 'idle'), 3_000);
    }
  }

  (window as Window & { perableMountHeadline?: () => void }).perableMountHeadline = mount;
  document.addEventListener(
    'DOMContentLoaded',
    () => {
      mount();
      observer?.disconnect();
      delete (window as Window & { perableMountHeadline?: () => void }).perableMountHeadline;
    },
    { once: true },
  );
}

// Escape any markup-significant characters before embedding pinned data in an
// HTML script. There is no browser-side eval, import, or external data request.
const safeJSON = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

export const headlineBootstrap = `(${prepareHeadline.toString()})(${resolveCurrency.toString()},${safeJSON(territoriesByZone)},${safeJSON(byRegion)},${safeJSON(additional)},${currencyOrder.toString()},${turnLetters.toString()},${safeJSON(neutralWord)});`;
