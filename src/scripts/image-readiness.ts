export type ImageState = 'idle' | 'loading' | 'ready' | 'unavailable';

/**
 * An image's src may already name the next asset while its pixels still belong
 * to an older request. Only the current assignment's successful decode can
 * make it ready; late completions must not change its successor.
 */
export function imageReadiness(image: HTMLImageElement, changed: () => void) {
  let generation = 0;
  let target = '';
  let state: ImageState = 'idle';

  function assign(src: string) {
    if (src === target && image.src === src && state !== 'idle') return;
    const attempt = ++generation;
    target = src;
    state = 'loading';
    if (image.src !== src) image.src = src;
    const finish = (ok: boolean) => {
      if (attempt !== generation || image.src !== target) return;
      state =
        ok && image.currentSrc === target && image.complete && image.naturalWidth > 0
          ? 'ready'
          : 'unavailable';
      changed();
    };
    // decode waits for the assigned request, not the previous displayed pixels.
    image.decode().then(
      () => finish(true),
      () => finish(false),
    );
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
      target = '';
      state = 'idle';
    },
  };
}
