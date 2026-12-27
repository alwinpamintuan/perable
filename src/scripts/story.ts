import { Euler } from 'three/src/math/Euler.js';
import { Matrix4 } from 'three/src/math/Matrix4.js';

import { clamp, smooth, transitionAt, poseAt } from './motion';
import {
  captureStaticState,
  placeChart,
  readStoryDOM,
  validateStoryDOM,
  type StoryDOM,
} from './story-dom';
import { measureStoryLayout, type StoryLayout, type StoryStop } from './story-layout';
import { imageReadiness } from './image-readiness';
import type { ScenePolicy } from '../data/story-scenes';

const radians = Math.PI / 180;

export function mountStory() {
  const root = document.querySelector<HTMLElement>('.story');
  if (!root) return;
  let dom: StoryDOM;
  try {
    dom = readStoryDOM(root);
  } catch (error) {
    // A partial enhancement is worse than the authored static story.
    console.warn('Perable story: using static captures', error);
    return;
  }

  const {
    story,
    stage,
    rig,
    phone,
    glass,
    reflection,
    veil,
    light,
    spending,
    balance,
    upcoming,
    openLedger,
    ledger,
    ledgerDisplay,
    paper,
    roll,
    chart,
    title,
    why,
    screens,
  } = dom;
  const restoreStatic = captureStaticState(dom);
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const compact = matchMedia('(max-width: 42rem)');
  const narrow = matchMedia('(max-width: 50rem)');
  const rotation = new Euler(0, 0, 0, 'ZXY');
  const matrix = new Matrix4();
  const listeners = new AbortController();
  const { signal } = listeners;
  let geometryObserver: ResizeObserver | undefined;
  let layout: StoryLayout | undefined;
  let active: HTMLAnchorElement | null = null;
  let frame = 0;
  let measureFrame = 0;
  let lastScroll = -1;
  let lift = 0;
  let restingAt: StoryStop | undefined;
  let chapter: StoryStop | undefined;
  let failed = false;
  let screenDirty = true;
  let suppressMask = false;
  const invalidateScreen = () => {
    screenDirty = true;
    if (layout && !failed && !frame && !measureFrame) frame = requestAnimationFrame(render);
  };
  const planes = screens.map((image) => imageReadiness(image, invalidateScreen));
  const ledgerImage = new Image();
  const ledgerPlane = imageReadiness(ledgerImage, invalidateScreen);

  function disableMotion() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    active = null;
    chapter = undefined;
    restingAt = undefined;
    lastScroll = -1;
    lift = 0;
    screenDirty = true;
    suppressMask = false;
    for (const plane of [...planes, ledgerPlane]) plane.reset();
    ledgerImage.removeAttribute('src');
    const enhanced = !!layout || story.classList.contains('moving');
    layout = undefined;
    if (enhanced) restoreStatic();
  }

  function fail(error: unknown) {
    if (failed) return;
    failed = true;
    if (measureFrame) cancelAnimationFrame(measureFrame);
    measureFrame = 0;
    listeners.abort();
    geometryObserver?.disconnect();
    disableMotion();
    console.warn('Perable story: using static captures', error);
  }

  function measure() {
    if (failed) return;
    measureFrame = 0;
    try {
      if (!validateStoryDOM(dom)) throw new Error('Story structure changed');
      const mobile = narrow.matches;
      const zoomed = compact.matches;
      const font = parseFloat(getComputedStyle(document.documentElement).fontSize);
      // Use the small viewport so collapsing browser chrome can't switch the
      // layout while someone is reading on a phone.
      const smallHeight = parseFloat(getComputedStyle(stage).height);
      const enabled = motion.matches && font <= 18 && smallHeight >= (zoomed ? 560 : 650);
      if (!enabled) {
        disableMotion();
        return;
      }

      // The DOM contract has been validated. If the actual measured layout
      // cannot accommodate the handset, restore native captures in this task.
      story.classList.add('moving');
      placeChart(dom, mobile && !zoomed);
      const next = measureStoryLayout(dom, mobile, zoomed);
      if (!next) {
        disableMotion();
        return;
      }
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      layout = next;
      for (const { words } of next.pending) words.dataset.entry = 'waiting';
      paper.style.left = next.art.left + 'px';
      paper.style.top = next.art.top + scrollY + 'px';
      lastScroll = -1;
      render();
    } catch (error) {
      fail(error);
    }
  }

  // Resize, media and observer notifications can arrive together. Measure once
  // in the next frame; keep the initial mount immediate.
  function scheduleMeasure() {
    if (!failed && !measureFrame) measureFrame = requestAnimationFrame(measure);
  }

  function render() {
    frame = 0;
    if (!layout || failed) return;
    try {
      renderStory(layout);
    } catch (error) {
      fail(error);
    }
  }

  function renderStory(currentLayout: StoryLayout) {
    const { stops, mobile, zoomed, bottom, start, height, viewportHeight, overviewIndex, pending } =
      currentLayout;
    const scroll = zoomed ? scrollY : Math.min(scrollY, bottom);
    if (scroll === lastScroll && !screenDirty) return;
    const updateScreen = screenDirty;
    screenDirty = false;
    const previous = lastScroll;
    lastScroll = scroll;
    // Refresh each independent plane on entry, while moving and once on
    // exit. A jump across a whole range must still apply its final state.
    const chartAt = stops[overviewIndex].at;
    if (previous < 0 || Math.min(previous, scroll) < stops[1].at)
      renderIntro(scroll, currentLayout);
    if (
      previous < 0 ||
      (Math.min(previous, scroll) < chartAt + height &&
        Math.max(previous, scroll) > chartAt - height)
    )
      renderChart(scroll, currentLayout);

    const transition = transitionAt(stops, scroll, mobile);
    const { from, to, index } = transition;
    const resting = transition.restingAt && transition.restingAt === restingAt && chapter === from;
    if (resting && !pending.length && !updateScreen) return;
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
    if (resting && !updateScreen) return;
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
    const weight = (matches: (policy: ScenePolicy) => boolean) =>
      (matches(from.policy) ? 1 - blend : 0) + (matches(to.policy) ? blend : 0);
    const lit = (color: ScenePolicy['light']) =>
      weight((policy) => policy.light === color || (closeup && policy.closeupLight === color));
    spending.style.opacity = String(lit('spending'));
    balance.style.opacity = String(lit('balance'));
    upcoming.style.opacity = String(lit('upcoming'));
    const dim = closeup ? weight((policy) => policy.role === 'privacy') : 0;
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

    // Assign current and next assets only. A src attribute does not mean
    // those pixels are decoded or even from that URL.
    const front = index % 2;
    const back = 1 - front;
    planes[front].assign(from.src);
    planes[back].assign(to.src);
    if (chapter !== from) {
      screens[front].style.translate =
        zoomed && from.policy.role === 'books' ? '0 var(--book-offset)' : '';
      screens[back].style.translate =
        zoomed && to.policy.role === 'books' ? '0 var(--book-offset)' : '';
      chapter = from;
    }
    const dominant = blend < 0.5 ? front : back;
    const selected = blend < 0.5 ? from : to;
    const ready = planes.map((plane) => plane.state === 'ready');
    // The short unmask beat needs the actual concealed screen and Ledger
    // decoded before it starts. When a slow asset blocked this beat, never
    // replay the unmasked image as an asynchronous completion arrives.
    const privacyTurn = closeup && to.policy.role === 'privacy' && from !== to;
    if (privacyTurn) ledgerPlane.assign(ledgerDisplay);
    if (!privacyTurn || blend < 0.5) suppressMask = false;
    const ledgerReady = privacyTurn && ledgerPlane.state === 'ready';
    openLedger.toggleAttribute('data-decoded', ledgerReady);
    const wantsMask = privacyTurn && blend >= 0.5 && transition.progress < 0.75;
    if (wantsMask && (!ready[dominant] || !ledgerReady)) suppressMask = true;
    const beforeMask = wantsMask && !suppressMask && ready[dominant] && ledgerReady;
    if (beforeMask && !openLedger.style.backgroundImage)
      openLedger.style.backgroundImage = `url("${ledgerDisplay}")`;

    const wasBlocked = glass.hasAttribute('data-preview-state');
    const bothReady = ready.every(Boolean);
    if (!ready[dominant]) {
      glass.dataset.previewState =
        planes[dominant].state === 'unavailable' ? 'unavailable' : 'loading';
    } else {
      delete glass.dataset.previewState;
    }
    // Never crossfade a stale or undecoded plane. Restoring a preview after
    // a blocked frame is instant; ordinary decoded turns retain their blend.
    rig.classList.toggle('preview-instant', wasBlocked || !bothReady);
    for (let index = 0; index < screens.length; index++) {
      screens[index].style.visibility = ready[index] && ready[dominant] ? '' : 'hidden';
    }
    const screenBlend = bothReady
      ? closeup
        ? Math.round(blend)
        : blend
      : dominant === back
        ? 1
        : 0;
    screens[1].style.opacity = String(front ? 1 - screenBlend : screenBlend);
    openLedger.style.opacity = beforeMask ? '1' : '0';
    const current = beforeMask ? ledger : selected.link;
    active = visibility > 0.5 && ready[dominant] ? current : null;
    rig.classList.toggle('inspect', !!active);
  }

  function renderIntro(scroll: number, { start, stops, art, mobile }: StoryLayout) {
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
      line.style.transform = 'translateY(' + (1 - reveal) * 22 + 'px)';
    });
  }

  function renderChart(
    scroll: number,
    { stops, overviewIndex, height, zoomed, mobile, chartOffset }: StoryLayout,
  ) {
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

  rig.addEventListener('click', () => active?.click(), { signal });
  window.addEventListener(
    'scroll',
    () => {
      if (layout && !frame && !measureFrame) frame = requestAnimationFrame(render);
    },
    { passive: true, signal },
  );
  compact.addEventListener('change', scheduleMeasure, { signal });
  narrow.addEventListener('change', scheduleMeasure, { signal });
  motion.addEventListener('change', scheduleMeasure, { signal });
  window.addEventListener('resize', scheduleMeasure, { signal });
  if (typeof ResizeObserver === 'function') {
    geometryObserver = new ResizeObserver(scheduleMeasure);
    geometryObserver.observe(story);
  }
  measure();
}
