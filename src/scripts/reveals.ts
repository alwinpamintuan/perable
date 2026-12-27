import { turnLetters } from './letters';
import { clamp, smooth } from './motion';
import type { StoryLayout } from './story-layout';

function openWords(entries: IntersectionObserverEntry[], observer: IntersectionObserver) {
  for (const entry of entries) {
    const word = entry.target as HTMLElement;
    if (entry.intersectionRatio < 0.95 || word.dataset.turn !== 'waiting') continue;
    observer.unobserve(word);
    word.dataset.turn = 'opening';
    const layer = word.querySelector<HTMLElement>('.leaves')!;
    const name = word.querySelector('.print')!.textContent!.trim();
    const last = turnLetters(layer, name, 'turn').at(-1)!;
    last.onfinish = last.oncancel = () => layer.replaceChildren();
  }
}

// Use the handset's measurement and render cycle. Only measure untransformed
// glyphs on layout changes, never in response to the scroll itself.
export function storyReveals(story: HTMLElement) {
  const marks = [...story.querySelectorAll<HTMLElement>('.page-word')];
  const why = story.querySelector<HTMLElement>('#why')!;
  const words = why.querySelector<HTMLElement>('.words')!;
  const name = why.querySelector<HTMLElement>('.name')!;
  const bridge = why.querySelector<HTMLElement>('.bridge')!;
  const parts = why.querySelectorAll<HTMLElement>('.part');
  const pieces = [...name.querySelectorAll<HTMLElement>('.pieces span')];
  const total = story.querySelector<HTMLElement>('.balance-total')!;
  const shares = [...story.querySelectorAll<HTMLElement>('.share strong')];
  const labels = [...story.querySelectorAll<HTMLElement>('.share em,.shares .plus')];
  const closing = document.querySelector<HTMLElement>('.closing')!;
  const receipt = closing.querySelector<HTMLElement>('.last-slip')!;
  const symbol = closing.querySelector('img')!;
  const leaves = [...closing.querySelectorAll<HTMLElement>('.leaf')];
  const stroke = closing.querySelector<SVGElement>('.personal svg')!;
  const masked = CSS.supports('mask-image', 'linear-gradient(black,black)');
  let observer: IntersectionObserver | undefined;
  let height = 1;
  let whyTop = 0;
  let hold = 0;
  let closingTop = 0;
  let flights: { x: number; y: number; scale: number }[] = [];
  let balanceAt = 0;
  let splitDistance = 1;
  let offsets: { x: number; y: number }[] = [];
  let previousSplit = -1;
  let previousPin = -1;
  let previousLesson = -1;

  function clear() {
    observer?.disconnect();
    name.removeAttribute('data-joining');
    name.style.removeProperty('--glow');
    for (const node of [
      ...pieces,
      bridge,
      ...shares,
      ...labels,
      receipt,
      symbol,
      ...leaves,
      stroke,
    ]) {
      node.style.transform = '';
      node.style.opacity = '';
    }
    previousSplit = previousPin = previousLesson = -1;
  }

  function reset() {
    clear();
    for (const mark of marks) {
      delete mark.dataset.turn;
      for (const animation of mark.getAnimations({ subtree: true })) animation.cancel();
    }
  }

  function measure(layout: StoryLayout) {
    clear();
    height = layout.height;
    const pin = layout.stops.find((stop) => stop.id === 'why')!;
    whyTop = pin.at;
    hold = pin.hold ?? 0;
    closingTop = closing.getBoundingClientRect().top + scrollY;
    balanceAt = layout.stops.find((stop) => stop.id === 'balances')!.at;
    splitDistance = height * (layout.mobile ? 0.21 : 0.36);
    // Start both shares at the actual total, including when the heading wraps.
    const source = total.getBoundingClientRect();
    offsets = shares.map((share) => {
      const target = share.getBoundingClientRect();
      return {
        x: source.left - target.left + (source.width - target.width) / 2,
        y: source.bottom - target.top - target.height / 2,
      };
    });
    const range = document.createRange();
    const sources: DOMRect[] = [];
    for (const part of parts) {
      const text = part.firstChild!;
      for (let i = 0; i < text.textContent!.length; i++) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        sources.push(range.getBoundingClientRect());
      }
    }
    flights = pieces.map((piece, i) => {
      const from = sources[i];
      const to = piece.getBoundingClientRect();
      return {
        x: from.left - to.left + (from.width - to.width) / 2,
        y: from.top - to.top + (from.height - to.height) / 2,
        scale: Math.min(0.8, (from.height / to.height) * 0.8),
      };
    });

    // The sticky phone hides words below the glass even inside the viewport.
    if (typeof IntersectionObserver !== 'function' || typeof words.animate !== 'function') return;
    observer = new IntersectionObserver(openWords, {
      rootMargin: '0px 0px -' + Math.max(0, innerHeight - layout.readingHeight) + 'px',
      threshold: 0.95,
    });
    for (const mark of marks) {
      if (mark.dataset.turn === 'opening') continue;
      mark.dataset.turn = 'waiting';
      observer.observe(mark);
    }
  }

  function join(pin: number) {
    if (!masked || pin === previousPin) return;
    previousPin = pin;
    // Keep the name alone for a beat. On reverse, the sentence closes
    // completely before any letters lift out of the wordmark.
    const progress = clamp((pin - 0.02) / 0.7);
    const caption = smooth((pin - 0.76) / 0.18);
    bridge.style.opacity = String(caption);
    bridge.style.transform =
      caption === 1 ? '' : `perspective(14em) rotateX(${-45 * (1 - caption)}deg)`;
    name.toggleAttribute('data-joining', progress < 1);
    // Start with the outer letters. The two inner edges meet last.
    const stagger = 0.055;
    const duration = 1 - Math.floor((pieces.length - 1) / 2) * stagger;
    pieces.forEach((piece, i) => {
      const { x, y, scale } = flights[i];
      const delay = Math.min(i, pieces.length - 1 - i) * stagger;
      const t = smooth((progress - delay) / duration);
      const arc = Math.sin(Math.PI * t);
      const side = i < 4 ? -1 : 1;
      // Fan the two halves apart while the letters are foreshortened.
      const dx = x * (1 - t) - side * y * arc * (0.24 - delay);
      const size = scale + (1 - scale) * t - arc * 0.08;
      piece.style.opacity = String(smooth(t / 0.3));
      piece.style.transform = `translate(${dx}px,${y * (1 - t)}px) perspective(450px) rotateZ(${side * arc * 5}deg) rotateX(${-arc * 48}deg) scale(${size})`;
    });
    const settle = smooth((progress - 0.68) / 0.32);
    name.style.setProperty('--glow', String(settle));
  }

  function split(progress: number) {
    if (progress === previousSplit) return;
    previousSplit = progress;
    const t = smooth(progress / 0.8);
    const arc = Math.sin(Math.PI * t);
    shares.forEach((share, i) => {
      const { x, y } = offsets[i];
      const side = i === 0 ? -1 : 1;
      const dx = x * (1 - t) + side * arc * 12;
      const dy = y * (1 - t) + arc * 5;
      share.style.opacity = String(smooth(t / 0.45));
      share.style.transform = `translate(${dx}px, ${dy}px) perspective(9em) rotateX(${-76 * (1 - t)}deg) rotateZ(${side * arc * 8}deg) scale(${0.65 + t * 0.35})`;
    });
    const reveal = smooth((progress - 0.48) / 0.52);
    for (const label of labels) {
      label.style.opacity = String(reveal);
      label.style.transform = `perspective(8em) rotateX(${-75 * (1 - reveal)}deg)`;
    }
  }

  function finish(progress: number) {
    if (progress === previousLesson) return;
    previousLesson = progress;
    // The receipt and the mark share a pivot. Exchange faces edge-on.
    const land = smooth(progress / 0.12);
    const flip = smooth((progress - 0.2) / 0.19);
    receipt.style.opacity = flip < 0.5 ? String(land) : '0';
    receipt.style.transform = `perspective(600px) translateY(${(1 - land) * 25}%) rotateZ(${-6 * (1 - flip)}deg) rotateY(${flip * 180}deg) scale(${1 - flip * 0.48})`;
    symbol.style.opacity = flip < 0.5 ? '0' : '1';
    symbol.style.transform = `perspective(600px) rotateY(${(flip - 1) * 180}deg) scale(${1 + (1 - flip) * 1.1})`;
    // The statement unfolds, holds for a beat, then the question follows.
    const starts = [0.21, 0.27, 0.48, 0.59, 0.7];
    leaves.forEach((leaf, i) => {
      const t = smooth((progress - starts[i]) / 0.27);
      leaf.style.opacity = String(smooth(t / 0.68));
      leaf.style.transform = `perspective(8em) translateY(${(1 - t) * 0.6}em) rotateX(${-88 * (1 - t)}deg)`;
    });
    stroke.style.transform = `scaleX(${smooth((progress - 0.83) / 0.17)})`;
  }

  function render(scroll: number) {
    join(hold ? clamp((scroll - whyTop) / hold) : 1);
    split(clamp(1 + (scroll - balanceAt + height * 0.015) / splitDistance));
    finish(clamp(((scroll - closingTop) / height + 0.43) / 0.84));
  }
  return { measure, render, reset };
}
