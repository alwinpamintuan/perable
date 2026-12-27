import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dockedFrame,
  mobileFrame,
  overviewFrame,
  transitionAt,
  poseAt,
  type Keyframe,
} from '../../src/scripts/motion.ts';

const stops: Keyframe[] = ['hero', 'why', 'overview', 'ledger', 'privacy'].map((id, i) => ({
  id,
  at: i * 1000,
  x: i % 2 ? 250 : 750,
  y: 500,
  width: 320,
  angles: [0, 0, 0],
}));

const pose = (scroll: number, mobile = false) =>
  poseAt(transitionAt(stops, scroll, mobile), scroll, 0, 1000, mobile);

test('large jumps are reversible and the exact boundary uses the incoming screen', () => {
  for (const i of [0, 3, 1, 4, 2, 0]) {
    const stop = stops[i];
    assert.equal(transitionAt(stops, stop.at, false).from, stop);
    const frame = pose(stop.at);
    assert.equal(frame.x, stop.x);
    assert.equal(frame.y, stop.y);
    assert.equal(frame.blend, 0);
  }
});

test('a centered desktop chart keeps moving after the regular turn ends', () => {
  assert.equal(transitionAt(stops, 1900, false).restingAt, undefined);
  assert.ok(pose(1900).y > 500);
  assert.equal(transitionAt(stops, 1900, true).restingAt, undefined);
  assert.equal(pose(1900, true).y, 600);
});

test('only constant poses may skip a frame', () => {
  for (const mobile of [true, false]) {
    for (let scroll = 0; scroll < 5000; scroll += 10) {
      const { restingAt, from } = transitionAt(stops, scroll, mobile);
      const next = transitionAt(stops, scroll + 10, mobile);
      if (restingAt && restingAt === next.restingAt && from === next.from) {
        assert.deepEqual(pose(scroll, mobile), pose(scroll + 10, mobile));
      }
    }
  }
  assert.equal(pose(5000).scale, 0.75);
});

test('the phone stays in frame throughout the desktop Overview sweep', () => {
  const route = [
    { ...stops[0], id: 'balances', width: 347 },
    { ...stops[1], id: 'overview', width: 264, y: 655 },
  ];
  for (let scroll = 0; scroll <= 1000; scroll += 5) {
    const frame = poseAt(transitionAt(route, scroll, false), scroll, 0, 1000, false);
    assert.ok(frame.screenTop > 0);
    assert.ok(frame.screenTop + frame.scale * 688 < 1000);
  }
});

test('mobile name reveal clears the screen and the phone enters with the first feature', () => {
  assert.equal(pose(1000, true).opacity, 0);
  assert.equal(pose(1500, true).y, 1000);
  assert.equal(pose(2000, true).y, 500);
  assert.equal(pose(2000, true).opacity, 1);
});

test('the tablet frame keeps the entire phone below the copy', () => {
  for (const copy of [160, 250, 420]) {
    const frame = mobileFrame(390, 714, copy);
    const half = (frame.width * 688) / 320 / 2;
    assert.ok(half * 2 <= 714 * 0.45);
    assert.ok(frame.y - half > copy + 714 * 0.09);
    assert.ok(frame.y + half <= 714 * 0.95);
  }
});

test('only the mobile Overview pulls back and the phone stays anchored through both turns', () => {
  const dock = dockedFrame(390, 844, 220);
  const route = ['balances', 'overview', 'ledger'].map((id, i) => ({
    ...stops[i],
    id,
    x: 195,
    ...(id === 'overview' ? overviewFrame(dock, 844) : dock),
  }));
  const frame = (y: number) => poseAt(transitionAt(route, y, true), y, 0, 844, true, true);
  assert.ok(frame(1000).scale < frame(0).scale);
  assert.ok(frame(1000).screenTop > dock.top);
  for (let y = 0; y <= 1000; y += 10) {
    const enter = frame(y);
    const leave = frame(2000 - y);
    assert.ok(Math.abs(enter.screenTop - leave.screenTop) < 0.01);
    assert.ok(enter.screenTop + enter.scale * 688 > 844);
    assert.equal(enter.x, 195);
  }
});

test('the dock keeps the phone still and shows both balances down to the bottom edge', () => {
  for (const [width, height, copy] of [
    [320, 568, 250],
    [390, 714, 210],
    [390, 844, 210],
    [430, 932, 205],
  ]) {
    const dock = dockedFrame(width, height, copy);
    assert.ok(dock.top >= height / 2);
    assert.ok(dock.top >= copy + 44);
    assert.ok(dock.width >= width * 0.8);
    assert.ok(dock.top + dock.width * 1.05 < height);
    const route = ['features', 'balances', 'books', 'privacy'].map((id, i) => ({
      ...stops[i],
      id,
      x: width / 2,
      y: dock.y,
      width: dock.width,
    }));
    for (let scroll = 0; scroll <= 3300; scroll += 10) {
      const pose = poseAt(transitionAt(route, scroll, true), scroll, 0, height, true, true);
      assert.ok(Math.abs(pose.screenTop - dock.top) < 0.01);
      assert.equal(pose.x, width / 2);
      assert.ok(pose.screenTop + pose.scale * 688 > height);
    }
  }
});

test('the phone waits for the name to release before turning to the first feature', () => {
  const route = [stops[0], { ...stops[1], hold: 400 }, { ...stops[2], id: 'features' }];
  for (const mobile of [false, true]) {
    const frame = (y: number) => transitionAt(route, y, mobile);
    assert.equal(frame(1000).progress, 0);
    assert.equal(frame(1400).progress, 0);
    assert.equal(frame(1700).progress, 0.5);
    assert.equal(frame(1200).progress, 0);
  }
});
