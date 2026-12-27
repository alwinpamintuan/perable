import type { SceneId, ScenePolicy } from '../data/story-scenes';
import { dockedFrame, mobileFrame, overviewFrame, type Keyframe } from './motion';
import type { StoryDOM } from './story-dom';

export type StoryStop = Omit<Keyframe, 'id'> & {
  id: SceneId;
  policy: ScenePolicy;
  link: HTMLAnchorElement | null;
  src: string;
};

export interface StoryLayout {
  mobile: boolean;
  zoomed: boolean;
  height: number;
  viewportHeight: number;
  readingHeight: number;
  start: number;
  bottom: number;
  chartOffset: number;
  overviewIndex: number;
  art: DOMRect;
  stops: StoryStop[];
  pending: { words: HTMLElement; top: number; bottom: number; afterPhone: boolean }[];
}

/** Read one geometry snapshot after enabling the measured layout; reject impossible fits. */
export function measureStoryLayout(
  dom: StoryDOM,
  mobile: boolean,
  zoomed: boolean,
): StoryLayout | null {
  const { story, stage, rig, roll, scenes, copy, ending, chartScene, overview } = dom;
  // Measure the 100svh stage in layout. WebKit can report its previous height
  // after a resize while the static fallback keeps it at display: none.
  const height = stage.offsetHeight;
  if (height < 540) return null;
  roll.style.transform = '';
  const viewportHeight = innerHeight;
  const storyWidth = story.clientWidth;
  if (![height, viewportHeight, storyWidth].every((value) => Number.isFinite(value) && value > 0))
    return null;

  // Reserve a single dock for the tallest caption, not a shifting position for each chapter.
  const dock = zoomed
    ? dockedFrame(storyWidth, height, Math.max(...copy.map(({ words }) => words.offsetHeight)))
    : null;
  if (dock) {
    // A dock below the viewport, or one too narrow for a usable capture, must
    // not replace the static screenshots. Let the visitor read in normal flow.
    if (
      ![dock.top, dock.width, dock.y].every(Number.isFinite) ||
      dock.top >= height ||
      dock.width < Math.min(160, storyWidth * 0.5)
    )
      return null;
    story.style.setProperty('--reading-room', dock.top + 'px');
    // Bring the bottom-aligned Books sheet into the visible glass.
    const visible = ((innerHeight - dock.top) * 320) / dock.width;
    rig.style.setProperty('--book-offset', Math.min(0, visible - 630) + 'px');
  } else {
    story.style.removeProperty('--reading-room');
    rig.style.removeProperty('--book-offset');
  }

  const start = story.getBoundingClientRect().top + scrollY;
  const chartOffset = chartScene.wrap.clientWidth * 0.24;
  const bottom = story.getBoundingClientRect().bottom + scrollY - height;
  const art = roll.getBoundingClientRect();
  const origin = art.top + scrollY;
  const width = Math.min(424, height * 0.347, storyWidth * 0.295);
  const overviewIndex = scenes.indexOf(chartScene);

  const stops = scenes.map(({ id, policy, section, wrap, words, link, renderSrc }): StoryStop => {
    const content = wrap.getBoundingClientRect();
    const top = content.top + scrollY;
    const left = section.classList.contains('reverse');
    const isChart = policy.role === 'chart';
    const side = left ? -1 : 1;
    const stop: StoryStop = {
      id,
      policy,
      link,
      src: renderSrc ?? overview,
      at: top + (content.height - height) / 2,
      x: content.left + content.width * (isChart ? 0.5 : left ? 0.26 : 0.74),
      y: height * (isChart ? 0.655 : 0.5),
      width: isChart ? Math.min(width, height * 0.264) : width,
      angles: policy.desktopAngles ?? [3, -side * 11, side * 2],
    };
    if (mobile && policy.role !== 'hero') {
      // Native fragment navigation rounds its destination to a CSS pixel.
      stop.at = dock && link ? Math.round(top) : top - height * 0.04;
      stop.x = storyWidth / 2;
      const device = dock
        ? isChart
          ? overviewFrame(dock, height)
          : dock
        : mobileFrame(storyWidth, height, words?.offsetHeight ?? 0);
      stop.y = device.y;
      stop.width = device.width;
      stop.angles = [0, dock ? 0 : left ? 4 : -4, 0];
    }
    if (policy.role === 'name') {
      // The sticky wrapper moves relative to the section. Its top depends
      // on where we measured, so use the section to anchor the whole hold.
      const bounds = section.getBoundingClientRect();
      stop.at = bounds.top + scrollY;
      stop.hold = Math.max(0, bounds.height - content.height);
    }
    if (policy.role === 'hero') {
      stop.at = Math.max(0, origin + art.height * 0.48 - height * (mobile ? 0.68 : 0.5));
      stop.x = art.left + art.width * 0.411;
      stop.y = origin + art.height * 0.47 - stop.at;
      stop.width = art.width * 0.451;
      stop.angles = [17, -21, 12];
    }
    return stop;
  });

  if (
    ![start, bottom, art.width, art.height, chartOffset].every(Number.isFinite) ||
    art.width <= 0 ||
    art.height <= 0 ||
    overviewIndex < 0 ||
    stops.some(
      (stop, index) =>
        ![stop.at, stop.x, stop.y, stop.width, ...stop.angles].every(Number.isFinite) ||
        // The name reveal does not display a phone on mobile.
        (stop.width <= 0 && !(mobile && stop.policy.role === 'name')) ||
        (index > 0 && stop.at <= stops[index - 1].at),
    )
  )
    return null;

  const pending: StoryLayout['pending'] = [];
  if (dock) {
    // Measure before applying entrance transforms. Closing sections use the full viewport.
    for (const entry of [...copy, ...ending]) {
      const { words, heading } = entry;
      if (words.dataset.entry && words.dataset.entry !== 'waiting') continue;
      const top = words.getBoundingClientRect().top + scrollY + heading.offsetTop;
      pending.push({
        words,
        top,
        bottom: top + heading.offsetHeight,
        afterPhone: ending.includes(entry),
      });
    }
  }

  return {
    mobile,
    zoomed,
    height,
    viewportHeight,
    readingHeight: mobile ? (dock?.top ?? height * 0.36) - height * 0.04 : height * 0.8,
    start,
    bottom,
    chartOffset,
    overviewIndex,
    art,
    stops,
    pending,
  };
}
