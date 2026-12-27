import { storySceneIds, scenePolicy, type SceneId, type ScenePolicy } from '../data/story-scenes';

export interface SceneElements {
  id: SceneId;
  policy: ScenePolicy;
  section: HTMLElement;
  wrap: HTMLElement;
  words: HTMLElement | null;
  link: HTMLAnchorElement | null;
  renderSrc: string | null;
}

interface CopyElements {
  words: HTMLElement;
  heading: HTMLHeadingElement;
}

function required<T extends Element>(root: ParentNode, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error('Missing story element: ' + selector);
  return node;
}

function copyElements(words: HTMLElement): CopyElements {
  return { words, heading: required<HTMLHeadingElement>(words, 'h2') };
}

/** Validate the authored scene order and every dependency of the enhanced story. */
export function readStoryDOM(story: HTMLElement) {
  const select = (selector: string) => required<HTMLElement>(story, selector);
  const stage = select('.stage');
  const rig = select('.rig');
  const phone = select('.rig .handset');
  const sections = [...story.querySelectorAll<HTMLElement>('[data-scene]')];
  if (
    sections.length !== storySceneIds.length ||
    storySceneIds.some((id, index) => sections[index]?.dataset.scene !== id)
  ) {
    throw new Error('Story scenes do not match the authored order');
  }

  const scenes: SceneElements[] = storySceneIds.map((id, index) => {
    const policy = scenePolicy[id];
    const section = sections[index];
    const wrap = required<HTMLElement>(section, '.wrap');
    const words = policy.role === 'hero' ? null : required<HTMLElement>(section, '.words');
    const chapter = policy.role !== 'hero' && policy.role !== 'name';
    const link = chapter ? required<HTMLAnchorElement>(section, 'a[data-capture]') : null;
    let renderSrc: string | null = null;
    if (chapter) {
      const preview = required<HTMLAnchorElement>(section, 'a[data-preview]');
      const image = required<HTMLImageElement>(preview, 'img');
      if (!link?.getAttribute('href') || !link.dataset.renderSrc) {
        throw new Error('Missing story capture or display preview: ' + id);
      }
      const url = new URL(link.dataset.renderSrc, document.baseURI);
      if (
        preview.href !== link.href ||
        url.href !== image.src ||
        url.origin !== location.origin ||
        new URL(link.href).origin !== location.origin
      ) {
        throw new Error('Story capture link and display preview do not match: ' + id);
      }
      renderSrc = url.href;
    }
    return { id, policy, section, wrap, words, link, renderSrc };
  });
  const chapterScenes = scenes.filter((scene) => scene.link !== null);
  const copy = chapterScenes.map((scene) => {
    if (!scene.words) throw new Error('Missing chapter copy: ' + scene.id);
    return copyElements(scene.words);
  });
  const chartScene = scenes.find((scene) => scene.policy.role === 'chart');
  const ledgerScene = scenes.find((scene) => scene.id === 'ledger');
  const ledger = ledgerScene?.link;
  const ledgerDisplay = ledgerScene?.renderSrc;
  if (!chartScene?.words || !ledger || !ledgerDisplay)
    throw new Error('Missing chart or Ledger dependency');

  const planes = [...phone.querySelectorAll<HTMLImageElement>('img[data-screen-plane]')];
  if (planes.length !== 2 || !planes[0].getAttribute('src')) {
    throw new Error('The rotating handset requires exactly two screen planes');
  }
  const screens: [HTMLImageElement, HTMLImageElement] = [planes[0], planes[1]];
  const chart = required<HTMLElement>(chartScene.section, '.trace');
  const chartParent = chart.parentElement;
  if (!chartParent) throw new Error('The chart must have an authored parent');

  const ending = [...document.querySelectorAll<HTMLElement>('.closing, #platforms')].map(
    copyElements,
  );
  const why = [...story.querySelectorAll<HTMLElement>('.why p')];
  return {
    story,
    stage,
    rig,
    phone,
    glass: select('.rig [data-preview-glass]'),
    reflection: select('.rig .reflection'),
    veil: select('.veil'),
    light: select('.atmosphere'),
    spending: select('.spending'),
    balance: select('.balance'),
    upcoming: select('.upcoming'),
    openLedger: select('.open-ledger'),
    ledger,
    ledgerDisplay,
    paper: select('.paper'),
    roll: select('.hero figure'),
    chart,
    chartParent,
    chartNext: chart.nextSibling,
    chartScene,
    title: chartScene.words,
    why,
    scenes,
    screens,
    copy,
    ending,
    overview: screens[0].src,
  };
}

export type StoryDOM = ReturnType<typeof readStoryDOM>;

/** Do not continue using stale geometry if required scene nodes are edited or replaced. */
export function validateStoryDOM(dom: StoryDOM): boolean {
  const current = [...dom.story.querySelectorAll<HTMLElement>('[data-scene]')];
  return (
    dom.story.isConnected &&
    current.length === dom.scenes.length &&
    dom.scenes.every(
      ({ id, section, wrap, words, link }, index) =>
        current[index] === section &&
        section.dataset.scene === id &&
        section.contains(wrap) &&
        (!words || section.contains(words)) &&
        (!link || section.contains(link)),
    ) &&
    [
      dom.stage,
      dom.rig,
      dom.phone,
      dom.glass,
      dom.reflection,
      dom.veil,
      dom.light,
      dom.spending,
      dom.balance,
      dom.upcoming,
      dom.openLedger,
      dom.paper,
      dom.roll,
      dom.chart,
      ...dom.screens,
      ...dom.why,
    ].every((element) => dom.story.contains(element)) &&
    [...dom.copy, ...dom.ending].every(({ words, heading }) => words.contains(heading))
  );
}

export function placeChart(dom: StoryDOM, onStage: boolean) {
  if (onStage) {
    if (dom.chart.parentElement !== dom.stage) dom.stage.append(dom.chart);
  } else if (dom.chart.parentElement !== dom.chartParent) {
    const sibling = dom.chartNext?.parentNode === dom.chartParent ? dom.chartNext : null;
    dom.chartParent.insertBefore(dom.chart, sibling);
  }
}

/** Capture only controller-owned state; restore original attributes, not arbitrary defaults. */
export function captureStaticState(dom: StoryDOM) {
  const styled = [
    dom.story,
    dom.rig,
    dom.phone,
    dom.reflection,
    dom.veil,
    dom.light,
    dom.spending,
    dom.balance,
    dom.upcoming,
    dom.openLedger,
    dom.paper,
    dom.roll,
    dom.chart,
    dom.title,
    ...dom.why,
    ...dom.screens,
  ];
  const styles = styled.map((node) => ({ node, value: node.getAttribute('style') }));
  const sources = dom.screens.map((node) => ({ node, value: node.getAttribute('src') }));
  const entries = [...dom.copy, ...dom.ending].map(({ words }) => ({
    node: words,
    value: words.getAttribute('data-entry'),
  }));

  return () => {
    dom.story.classList.remove('moving');
    dom.rig.classList.remove('closeup', 'turning', 'inspect', 'preview-instant');
    delete dom.glass.dataset.previewState;
    dom.openLedger.removeAttribute('data-decoded');
    dom.light.classList.remove('closeup');
    placeChart(dom, false);
    for (const [attribute, snapshot] of [
      ['style', styles],
      ['src', sources],
      ['data-entry', entries],
    ] as const) {
      for (const { node, value } of snapshot) {
        if (node.getAttribute(attribute) === value) continue;
        if (value === null) node.removeAttribute(attribute);
        else node.setAttribute(attribute, value);
      }
    }
  };
}
