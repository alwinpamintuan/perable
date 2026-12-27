import { test } from 'node:test';
import assert from 'node:assert/strict';
import { additional, byRegion, units } from '../../src/data/currencies.ts';

test('the CLDR data covers the localized starting words', () => {
  assert.equal(byRegion.PH, 'peso');
  assert.equal(byRegion.JP, 'yen');
  assert.equal(byRegion.TW, 'dollar');
  assert.equal(byRegion.DE, 'euro');
  assert.equal(byRegion.VN, 'đồng');
});

test('each regional unit occurs exactly once in the rotation', () => {
  const labels = new Set(units);
  assert.equal(labels.size, units.length);
  for (const name of Object.values(byRegion)) assert.ok(labels.has(name), name);
});

import {
  currencyOrder,
  neutralWord,
  startingCurrency,
  territoriesByZone,
} from '../../src/scripts/currency.ts';

const choose = (locale: string, zone: string, offset = 0, date = '2026-01-15T12:00:00Z') =>
  startingCurrency(byRegion, locale, zone, new Date(date), offset);

test('prefers a supported unambiguous named time zone over locale', () => {
  assert.equal(choose('en-US', 'Asia/Manila'), 'peso');
  assert.equal(choose('en-PH', 'America/New_York'), 'dollar');
  assert.equal(choose('en-US', 'Europe/Paris'), 'euro');
});
test('does not assign a shared multi-country zone to its first territory', () => {
  assert.ok(territoriesByZone['Asia/Singapore'].includes('MY'));
  assert.equal(choose('en-MY', 'Asia/Singapore'), 'ringgit');
  assert.equal(choose('en-SG', 'Asia/Singapore'), 'dollar');
  assert.equal(choose('en-US', 'Asia/Singapore'), neutralWord);
  assert.equal(choose('en-US', 'Asia/Kuala_Lumpur'), 'ringgit');
  assert.equal(choose('en-US', 'Asia/Calcutta'), 'rupee');
});
test('uses explicit locale fallback or neutral when timezone is unknown, invalid, or UTC', () => {
  assert.equal(choose('en-US', 'UTC'), 'dollar');
  assert.equal(choose('ja-JP', 'Unknown/Zone'), 'yen');
  assert.equal(choose('en', 'Unknown/Zone'), neutralWord);
  assert.equal(choose('not_a_locale', 'UTC'), neutralWord);
  assert.equal(choose('en-001', 'UTC'), neutralWord);
  assert.ok(!units.includes(neutralWord));
});
test('fixed offsets can reject an inconsistent locale but never select a country', () => {
  assert.equal(choose('en-US', 'Etc/GMT-8', 480), neutralWord);
  assert.equal(choose('en', 'GMT+8', 480), neutralWord);
  assert.equal(choose('en-PH', '+08:00', 480), 'peso');
  assert.equal(choose('en-MY', 'GMT+8', 480), 'ringgit');
  assert.equal(choose('en-US', 'Etc/GMT+4', -240, '2026-07-15T12:00:00Z'), 'dollar');
  assert.equal(choose('en-US', 'Etc/GMT+4', -240, '2026-01-15T12:00:00Z'), neutralWord);
  assert.equal(choose('en-US', 'Etc/GMT-0', 0), 'dollar');
});

test('generic time zone abbreviations never act as country evidence', () => {
  for (const zone of ['HST', 'EST', 'MST', 'CET', 'EET', 'MET', 'WET']) {
    assert.equal(territoriesByZone[zone], undefined);
    assert.equal(choose('en', zone), neutralWord);
  }
  assert.equal(choose('en-PH', 'HST', -600), neutralWord);
  assert.equal(choose('en-US', 'HST', -600), 'dollar');
});

test('rotation keeps the resolved first word and only adds relevant tenders', () => {
  const order = (zone: string, ...languages: string[]) =>
    currencyOrder(
      choose(languages[0], zone),
      byRegion,
      additional,
      territoriesByZone[zone] ?? [],
      languages,
    );
  assert.deepEqual(order('America/New_York', 'en-US'), ['dollar']);
  assert.deepEqual(order('Asia/Manila', 'en-PH'), ['peso', 'dollar']);
  assert.deepEqual(order('Asia/Manila', 'ja-JP', 'de-DE', 'en'), ['peso', 'yen', 'euro', 'dollar']);
  assert.deepEqual(order('Asia/Tokyo', 'ja-JP', 'ja', 'invalid_locale'), ['yen', 'dollar']);
  assert.deepEqual(order('Asia/Thimphu', 'dz-BT'), ['ngultrum', 'rupee']);
  assert.deepEqual(order('Asia/Singapore', 'en-MY'), ['ringgit', 'dollar']);
  assert.deepEqual(order('UTC', 'und', 'invalid_locale'), ['amount']);
});
