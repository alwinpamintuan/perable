import assert from 'node:assert/strict';
import { test } from 'node:test';
import { imageReadiness } from '../../src/scripts/image-readiness.ts';

const A = 'https://example.test/first.webp';
const B = 'https://example.test/next.webp';
const C = 'https://example.test/final.webp';

/** Model a browser that retains the old current request while a new src is pending. */
class FakeImage extends EventTarget {
  src = '';
  currentSrc = '';
  complete = false;
  naturalWidth = 0;
  decodes: { url: string; resolve: () => void; reject: () => void }[] = [];

  decode() {
    return new Promise<void>((resolve, reject) => {
      this.decodes.push({ url: this.currentSrc, resolve, reject });
    });
  }

  loaded(url: string) {
    this.currentSrc = url;
    this.complete = true;
    this.naturalWidth = 440;
    this.dispatchEvent(new Event('load'));
  }

  failed(url: string) {
    this.currentSrc = url;
    this.complete = true;
    this.naturalWidth = 0;
    this.dispatchEvent(new Event('error'));
  }

  asImage() {
    return this as unknown as HTMLImageElement;
  }
}

const settled = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

test('waits for the assigned current URL rather than decoding the previous request', async () => {
  const image = new FakeImage();
  image.src = A;
  image.loaded(A);
  let changed = 0;
  const readiness = imageReadiness(image.asImage(), () => changed++);
  readiness.assign(B);
  assert.equal(readiness.state, 'loading');
  assert.equal(image.src, B);
  assert.equal(image.currentSrc, A);
  assert.equal(image.decodes.length, 0);
  image.loaded(B);
  assert.equal(image.decodes.length, 1);
  assert.equal(image.decodes[0].url, B);
  assert.equal(readiness.state, 'loading');
  image.decodes[0].resolve();
  await settled();
  assert.equal(readiness.state, 'ready');
  assert.equal(changed, 1);
});

test('stale decode, load and error callbacks cannot complete a newer generation', async () => {
  const image = new FakeImage();
  image.src = A;
  image.loaded(A);
  let changed = 0;
  const readiness = imageReadiness(image.asImage(), () => changed++);
  readiness.assign(A);
  assert.equal(image.decodes[0].url, A);
  readiness.assign(B);
  readiness.assign(C);
  image.decodes[0].resolve();
  await settled();
  image.loaded(B);
  image.failed(B);
  assert.equal(readiness.state, 'loading');
  assert.equal(changed, 0);
  assert.equal(image.decodes.length, 1);
  image.loaded(C);
  assert.equal(image.decodes[1].url, C);
  image.decodes[1].resolve();
  await settled();
  assert.equal(readiness.state, 'ready');
  assert.equal(changed, 1);
});

test('cached and already-loaded current sources decode once without assigning again', async () => {
  const image = new FakeImage();
  image.src = A;
  image.loaded(A);
  const readiness = imageReadiness(image.asImage(), () => {});
  readiness.assign(A);
  image.loaded(A);
  readiness.assign(A);
  assert.equal(image.decodes.length, 1);
  image.decodes[0].resolve();
  await settled();
  assert.equal(readiness.state, 'ready');
});

test('actual load failures are terminal for that assignment, not invisible retries', async () => {
  const image = new FakeImage();
  let changed = 0;
  const readiness = imageReadiness(image.asImage(), () => changed++);
  readiness.assign(B);
  image.failed(B);
  assert.equal(readiness.state, 'unavailable');
  assert.equal(changed, 1);
  readiness.assign(B);
  image.loaded(B);
  await settled();
  assert.equal(readiness.state, 'unavailable');
  assert.equal(image.decodes.length, 0);
});

test('an authored source that failed before mounting is still unavailable', async () => {
  const image = new FakeImage();
  image.src = A;
  image.failed(A);
  const readiness = imageReadiness(image.asImage(), () => {});
  readiness.assign(A);
  await settled();
  assert.equal(readiness.state, 'unavailable');
});

test('a real decode failure remains unavailable; reset invalidates pending readiness', async () => {
  const image = new FakeImage();
  let changed = 0;
  const readiness = imageReadiness(image.asImage(), () => changed++);
  readiness.assign(A);
  image.loaded(A);
  image.decodes[0].reject();
  await settled();
  assert.equal(readiness.state, 'unavailable');
  readiness.assign(B);
  image.loaded(B);
  readiness.reset();
  image.decodes[1].resolve();
  await settled();
  assert.equal(readiness.state, 'idle');
  assert.equal(changed, 1);
});
