import { byRegion, units } from '../data/currencies';
import { neutralWord, resolveCurrency, territoriesByZone } from './currency';

// A standalone function serialized into the page head. Keep all runtime
// dependencies explicit so the browser executes the same resolver as unit tests.
function prepareHeadline(
  resolve: typeof resolveCurrency,
  zones: typeof territoriesByZone,
  regions: typeof byRegion,
  words: string[],
  neutral: string,
) {
  let first = neutral;
  try {
    const instant = new Date();
    first = resolve(
      zones,
      neutral,
      regions,
      navigator.language,
      new Intl.DateTimeFormat().resolvedOptions().timeZone,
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

    const order = first === neutral ? words : [first, ...words.filter((name) => name !== first)];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let index = first === neutral ? -1 : 0;
    let reveal: Animation | undefined;
    reduced.addEventListener('change', () => reveal?.cancel());
    window.addEventListener('pagehide', () => reveal?.cancel());

    const button = document.createElement('button');
    button.type = 'button';
    button.title = 'Change currency';

    function show(name: string) {
      if (word.textContent !== name) word.textContent = name;
      button.setAttribute(
        'aria-label',
        name === neutral ? name + ', choose a currency' : name + ', change currency',
      );
      heading!.setAttribute('aria-label', 'Every ' + name + ' tells a story.');
    }
    show(first);
    button.addEventListener('click', () => {
      index = (index + 1) % order.length;
      show(order[index]);
      reveal?.cancel();
      if (!reduced.matches && typeof word.animate === 'function') {
        reveal = word.animate(
          [
            { opacity: 0.45, transform: 'translateY(0.08em)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 210, easing: 'cubic-bezier(.23,1,.32,1)' },
        );
      }
    });

    // Upgrade only after the control is ready. Motion complements the resolved
    // accent word; it never conceals or delays currency selection.
    word.replaceWith(button);
    button.append(word);
    if (entrance && !reduced.matches && typeof word.animate === 'function') {
      reveal = word.animate(
        [
          { opacity: 0.8, transform: 'translateY(0.04em)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 200, easing: 'cubic-bezier(.23,1,.32,1)' },
      );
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

export const headlineBootstrap = `(${prepareHeadline.toString()})(${resolveCurrency.toString()},${safeJSON(territoriesByZone)},${safeJSON(byRegion)},${safeJSON(units)},${safeJSON(neutralWord)});`;
