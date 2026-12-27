export type ImageState = 'idle' | 'loading' | 'ready' | 'unavailable';

/**
 * src names the requested image, but currentSrc can still name its predecessor
 * until the pending request becomes current. Some browsers can resolve decode()
 * for that predecessor. Wait for the matching current request before decoding.
 */
export function imageReadiness(image: HTMLImageElement, changed: () => void) {
  let generation = 0;
  let target = '';
  let state: ImageState = 'idle';
  let detach = () => {};

  function assign(src: string) {
    if (src === target && image.src === src && state !== 'idle') return;
    detach();
    const attempt = ++generation;
    target = src;
    state = 'loading';
    let decoding = false;
    const current = () => attempt === generation && image.src === src && state === 'loading';
    const loaded = () => image.currentSrc === src && image.complete && image.naturalWidth > 0;
    const broken = () =>
      image.complete && !image.naturalWidth && (!image.currentSrc || image.currentSrc === src);

    function finish(result: 'ready' | 'unavailable') {
      if (!current()) return;
      state = result;
      detach();
      changed();
    }

    function decodeCurrent() {
      if (!current() || decoding || !loaded()) return;
      decoding = true;
      image.decode().then(
        () => {
          decoding = false;
          if (current() && loaded()) finish('ready');
          // A request that is not yet current is still pending, not a failure.
        },
        () => {
          decoding = false;
          if (current() && (loaded() || broken())) finish('unavailable');
        },
      );
    }

    function onError() {
      if (current() && broken()) finish('unavailable');
    }

    // Attach before changing src, including when the new asset is cached.
    // Do not listen indefinitely after success, failure or reassignment.
    image.addEventListener('load', decodeCurrent);
    image.addEventListener('error', onError);
    detach = () => {
      image.removeEventListener('load', decodeCurrent);
      image.removeEventListener('error', onError);
    };

    const alreadyAssigned = image.src === src;
    if (!alreadyAssigned) image.src = src;
    decodeCurrent();
    // An authored source may already have failed before the enhancement
    // attached. Do not treat a newly assigned, not-yet-current URL as broken.
    if (alreadyAssigned) queueMicrotask(onError);
  }

  return {
    assign,
    get state(): ImageState {
      if (
        state === 'ready' &&
        (image.currentSrc !== target || !image.complete || !image.naturalWidth)
      )
        return 'loading';
      return state;
    },
    reset() {
      generation++;
      detach();
      detach = () => {};
      target = '';
      state = 'idle';
    },
  };
}
