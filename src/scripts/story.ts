import { Euler } from 'three/src/math/Euler.js';
import { Matrix4 } from 'three/src/math/Matrix4.js';

import {
  clamp,
  smooth,
  dockedFrame,
  overviewFrame,
  mobileFrame,
  transitionAt,
  poseAt,
  type Keyframe,
} from './motion';

type Stop = Keyframe & {
  link: HTMLAnchorElement | null;
  src: string;
};

const radians = Math.PI / 180;

export function mountStory() {
  const story = document.querySelector<HTMLElement>('.story')!;
  const select = (selector: string) => story.querySelector<HTMLElement>(selector)!;
  const stage = select('.stage');
  const rig = select('.rig');
  const phone = select('.rig .handset');
  const reflection = select('.rig .reflection');
  const veil = select('.veil');
  const light = select('.atmosphere');
  const spending = select('.spending');
  const balance = select('.balance');
  const upcoming = select('.upcoming');
  const openLedger = select('.open-ledger');
  const ledger = story.querySelector<HTMLAnchorElement>('#ledger [data-capture]')!;
  const paper = select('.paper');
  const roll = select('.hero figure');
  const chart = select('.trace');
  const chartSection = select('#overview');
  const title = select('#overview .words');
  const why = [...story.querySelectorAll<HTMLElement>('.why p')];
  const chapters = [...story.querySelectorAll<HTMLElement>('[data-scene]')];
  const screens = [...phone.querySelectorAll('img')];
  const copy = [...story.querySelectorAll<HTMLElement>('.scene:not(.why) .words')];
  const ending = [...document.querySelectorAll<HTMLElement>('.closing, #platforms')];
  let pending: { words: HTMLElement; top: number; bottom: number; afterPhone: boolean }[] = [];
  const overview = screens[0].src;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const compact = matchMedia('(max-width: 42rem)');
  const narrow = matchMedia('(max-width: 50rem)');
  const rotation = new Euler(0, 0, 0, 'ZXY');
  const matrix = new Matrix4();
  let stops: Stop[] = [];
  let active: HTMLAnchorElement | null = null;
  let art: DOMRect;
  let mobile = false;
  let zoomed = false;
  let height = 0;
  let viewportHeight = 0;
  let bottom = 0;
  let start = 0;
  let overviewIndex = 0;
  let chartOffset = 0;
  let frame = 0;
  let lastScroll = -1;
  let lift = 0;
  let restingAt: Stop | undefined;
  let chapter: Stop | undefined;

  function measure() {
    mobile = narrow.matches;
    zoomed = compact.matches;
    const font = parseFloat(getComputedStyle(document.documentElement).fontSize);
    // Use the small viewport so collapsing browser chrome can't switch the
    // layout while someone is reading on a phone.
    const smallHeight = parseFloat(getComputedStyle(stage).height);
    const enabled = motion.matches && font <= 18 && smallHeight >= (zoomed ? 560 : 650);
    story.classList.toggle('moving', enabled);
    pending = [];
    // On phones the chart travels with the heading, above the glass.
    const chartParent = enabled && mobile && !zoomed ? stage : chartSection;
    if (chart.parentElement !== chartParent) chartParent.append(chart);
    if (!enabled) {
      stops = [];
      for (const node of [roll, chart, title, ...why]) node.removeAttribute('style');
      return;
    }

    // All layout reads are confined to initial layout and resize.
    roll.style.transform = '';
    height = stage.offsetHeight;
    viewportHeight = innerHeight;
    // Measure once across chapters. A short caption must never move the phone.
    const dock = zoomed
      ? dockedFrame(story.clientWidth, height, Math.max(...copy.map((words) => words.offsetHeight)))
      : null;
    if (dock) {
      story.style.setProperty('--reading-room', dock.top + 'px');
      // Bring the bottom-aligned Books sheet into the visible glass.
      const visible = ((innerHeight - dock.top) * 320) / dock.width;
      rig.style.setProperty('--book-offset', Math.min(0, visible - 630) + 'px');
    }
    start = story.getBoundingClientRect().top + scrollY;
    // Start in the left column even on displays much wider than the story.
    chartOffset = select('#overview .wrap').clientWidth * 0.24;
    bottom = story.getBoundingClientRect().bottom + scrollY - height;
    if (dock) {
      // Measure before applying entrance transforms. The closing sections
      // use the full viewport once the phone has left the story.
      for (const words of [...copy, ...ending]) {
        if (words.dataset.entry && words.dataset.entry !== 'waiting') continue;
        const heading = words.querySelector('h2')!;
        const top = words.getBoundingClientRect().top + scrollY + heading.offsetTop;
        pending.push({
          words,
          top,
          bottom: top + heading.offsetHeight,
          afterPhone: ending.includes(words),
        });
        words.dataset.entry = 'waiting';
      }
    }
    art = roll.getBoundingClientRect();
    const origin = art.top + scrollY;
    const width = Math.min(424, height * 0.347, story.clientWidth * 0.295);
    overviewIndex = chapters.indexOf(title.closest('section')!);
    stops = chapters.map((section) => {
      const id = section.dataset.scene!;
      const link = section.querySelector<HTMLAnchorElement>('[data-capture]');
      const content = section.querySelector<HTMLElement>('.wrap')!.getBoundingClientRect();
      const top = content.top + scrollY;
      const left = section.classList.contains('reverse');
      const isChart = id === 'overview';
      const side = left ? -1 : 1;
      const stop: Stop = {
        id,
        link,
        src: link?.href ?? overview,
        at: top + (content.height - height) / 2,
        x: content.left + content.width * (isChart ? 0.5 : left ? 0.26 : 0.74),
        y: height * (isChart ? 0.655 : 0.5),
        width: isChart ? Math.min(width, height * 0.264) : width,
        angles: isChart ? [0, 0, 0] : [3, -side * 11, side * 2],
      };
      if (id === 'why') stop.angles = [0, -3, 0];
      if (id === 'balances' || id === 'bills') stop.angles = [-2, 7, -2];
      if (id === 'privacy') stop.angles = [0, 0, 0];
      if (mobile && id !== 'hero') {
        const anchor = id === 'why' ? section.getBoundingClientRect().top + scrollY : top;
        // Native fragment navigation rounds its destination to a CSS pixel.
        stop.at = dock && link ? Math.round(anchor) : anchor - height * 0.04;
        stop.x = story.clientWidth / 2;
        const device = dock
          ? isChart
            ? overviewFrame(dock, height)
            : dock
          : mobileFrame(
              story.clientWidth,
              height,
              section.querySelector<HTMLElement>('.words')!.offsetHeight,
            );
        stop.y = device.y;
        stop.width = device.width;
        stop.angles = [0, dock ? 0 : left ? 4 : -4, 0];
      }
      if (id === 'hero') {
        stop.at = Math.max(0, origin + art.height * 0.48 - height * (mobile ? 0.68 : 0.5));
        stop.x = art.left + art.width * 0.411;
        stop.y = origin + art.height * 0.47 - stop.at;
        stop.width = art.width * 0.451;
        stop.angles = [17, -21, 12];
      }
      return stop;
    });
    paper.style.left = art.left + 'px';
    paper.style.top = origin + 'px';
    lastScroll = -1;
    render();
  }

  function render() {
    frame = 0;
    if (!stops.length) return;
    const scroll = zoomed ? scrollY : Math.min(scrollY, bottom);
    if (scroll === lastScroll) return;
    const previous = lastScroll;
    lastScroll = scroll;
    // Refresh each independent plane on entry, while moving and once on
    // exit. A jump across a whole range must still apply its final state.
    const chartAt = stops[overviewIndex].at;
    if (previous < 0 || Math.min(previous, scroll) < stops[1].at) renderIntro(scroll);
    if (
      previous < 0 ||
      (Math.min(previous, scroll) < chartAt + height &&
        Math.max(previous, scroll) > chartAt - height)
    )
      renderChart(scroll);

    const transition = transitionAt(stops, scroll, mobile);
    const { from, to, index } = transition;
    const resting = transition.restingAt && transition.restingAt === restingAt && chapter === from;
    if (resting && !pending.length) return;
    restingAt = transition.restingAt;
    const {
      x,
      y,
      scale,
      screenTop,
      opacity,
      pitch,
      yaw,
      roll: bank,
      blend,
      arc,
      exit,
    } = poseAt(transition, scroll, start, height, mobile, zoomed);

    // Text enters the viewport well before it clears the phone. Start once
    // at the visible edge and let CSS settle even when scrolling stops.
    const rim = screenTop - height * 0.025;
    if (pending.length) {
      while (pending.length) {
        const edge =
          scroll + (pending[0].afterPhone ? viewportHeight : Math.min(viewportHeight, rim));
        if (pending[0].top > edge) break;
        const { words, bottom } = pending.shift()!;
        // Skip the entrance when restoring a page or jumping past the heading.
        words.dataset.entry = previous < 0 || edge >= bottom ? 'read' : 'enter';
      }
    }
    if (resting) return;
    rig.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale}) translate(-50%,-50%)`;
    const departure = zoomed ? smooth((scroll - bottom) / (height * 0.55)) : 0;
    const visibility = opacity * (1 - departure);
    rig.style.opacity = String(visibility);
    if (mobile) veil.style.transform = 'translateY(' + rim + 'px)';
    const closeup = zoomed && index > 0;
    rig.classList.toggle('closeup', closeup);
    rig.classList.toggle('turning', closeup && arc > 0.01);
    light.classList.toggle('closeup', closeup);
    rotation.set(pitch * radians, yaw * radians, bank * radians);
    matrix.makeRotationFromEuler(rotation);
    const depth = closeup ? -210 * arc - 900 * departure : 0;
    phone.style.transform = `perspective(4200px) translateZ(${depth}px) matrix3d(${matrix.elements.join(',')})`;
    reflection.style.transform = 'translateX(' + (-21 + yaw * 0.7) + '%)';

    // Crossfade pre-painted color layers instead of animating gradient stops.
    const weight = (id: string) => (from.id === id ? 1 - blend : 0) + (to.id === id ? blend : 0);
    spending.style.opacity = String(weight('features') + (closeup ? weight('ledger') : 0));
    balance.style.opacity = String(weight('balances') + (closeup ? weight('accounts') : 0));
    upcoming.style.opacity = String(closeup ? weight('bills') : 0);
    const dim = closeup ? weight('privacy') : 0;
    light.style.opacity = String((0.65 + 0.35 * lift) * (1 - exit) * visibility * (1 - dim));
    const haloLift = closeup ? 233 : 0;
    light.style.transform =
      'translate3d(' +
      (x - yaw * 2) +
      'px,' +
      (y + arc * 68 - scale * haloLift) +
      'px,0) scale(' +
      (closeup ? scale * 0.66 : scale) +
      ') translate(-50%,-50%)';

    // Alternate the two planes so crossing a chapter boundary never clears
    // the visible image. Fit the shorter Books capture without stretching it.
    if (chapter !== from) {
      const front = screens[index % 2];
      const back = screens[1 - (index % 2)];
      if (front.src !== from.src) front.src = from.src;
      if (back.src !== to.src) back.src = to.src;
      front.style.translate = zoomed && from.id === 'books' ? '0 var(--book-offset)' : '';
      back.style.translate = zoomed && to.id === 'books' ? '0 var(--book-offset)' : '';
      chapter = from;
    }
    // Let the mobile crossfade finish even if the user pauses halfway
    // through a turn. The rotation itself always tracks the scroll position.
    const screenBlend = closeup ? Math.round(blend) : blend;
    screens[1].style.opacity = String(index % 2 ? 1 - screenBlend : screenBlend);
    // Return to the same Ledger briefly, then hide its amounts using the
    // matching native capture. A direct jump always lands concealed.
    const beforeMask =
      closeup && to.id === 'privacy' && from !== to && blend >= 0.5 && transition.progress < 0.75;
    if (beforeMask && !openLedger.style.backgroundImage)
      openLedger.style.backgroundImage = `url("${ledger.href}")`;
    openLedger.style.opacity = beforeMask ? '1' : '0';
    const current = beforeMask ? ledger : (blend < 0.5 ? from : to).link;
    active = visibility > 0.5 ? current : null;
    rig.classList.toggle('inspect', !!active);
  }

  function renderIntro(scroll: number) {
    const offset = Math.max(0, start - scroll);
    const intro = clamp((scroll - stops[0].at) / (stops[1].at - stops[0].at));
    lift = smooth(intro / 0.35);
    paper.style.transform =
      'translateY(' +
      (-Math.min(scroll, stops[1].at) - offset - lift * 72) +
      'px) scale(' +
      art.width / 470 +
      ') rotate(' +
      lift * 9 +
      'deg)';
    paper.style.opacity = String(1 - lift);
    roll.style.transform = 'translateY(' + lift * 68 + 'px)';
    roll.style.opacity = String(1 - lift);
    veil.style.opacity = mobile && scroll < stops[1].at ? '0' : '1';
    why.forEach((line, n) => {
      const reveal = smooth((intro - 0.1 - n * 0.105) / 0.46);
      line.style.opacity = String(0.4 + reveal * 0.6);
      line.style.transform = 'translateY(' + (1 - reveal) * 22 + 'px)';
    });
  }

  function renderChart(scroll: number) {
    const distance = Math.max(-1, Math.min(1, (scroll - stops[overviewIndex].at) / height));
    if (zoomed) {
      title.style.transform = '';
      // Open the chart outwards from payday as it rises over the rim.
      // Then let it trail the copy briefly on the way to Ledger.
      const closed = smooth((-distance - 0.015) / 0.15);
      const parallax = distance < 0 ? 0.14 : 0.42;
      chart.style.opacity = String(1 - closed - smooth((distance - 0.11) / 0.17));
      chart.style.clipPath = `inset(-1rem ${closed * 74}% 0 ${closed * 26}%)`;
      chart.style.transform = `translateY(${distance * height * parallax}px)`;
      return;
    }
    chart.style.clipPath = '';
    if (!mobile) {
      const shift = smooth((-distance - 0.015) / 0.175);
      title.style.transform =
        'translateX(' + -chartOffset * shift + 'px) scale(' + (1 - shift * 0.24) + ')';
    } else title.style.transform = '';
    chart.style.opacity = String(1 - smooth((Math.abs(distance) - 0.12) / 0.4));
    chart.style.transform =
      'translateY(' +
      distance * 110 +
      'px) scaleX(' +
      (1 - 0.5 * smooth(Math.abs(distance) * 2)) +
      ')';
  }

  rig.addEventListener('click', () => active?.click());
  window.addEventListener(
    'scroll',
    () => {
      if (stops.length && !frame) frame = requestAnimationFrame(render);
    },
    { passive: true },
  );
  compact.addEventListener('change', measure);
  motion.addEventListener('change', measure);
  window.addEventListener('resize', measure);
  new ResizeObserver(measure).observe(story);
  measure();
}
