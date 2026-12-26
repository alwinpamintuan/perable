import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byRegion, units } from '../../src/data/currencies.ts';

test('the CLDR data covers the localized starting words and the peso fallback', () => {
  assert.equal(byRegion.PH, 'peso');
  assert.equal(byRegion.JP, 'yen');
  assert.equal(byRegion.TW, 'dollar');
  assert.equal(byRegion.DE, 'euro');
  assert.equal(byRegion.VN, 'đồng');
  assert.equal(units[0], 'peso');
});

test('each regional unit occurs exactly once in the rotation', () => {
  const labels = new Set(units);
  assert.equal(labels.size, units.length);
  for (const name of Object.values(byRegion)) assert.ok(labels.has(name), name);
});
