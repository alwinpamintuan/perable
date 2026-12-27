// Regenerate the checked-in territory lookup from an extracted IANA tzdata release.
// The three input files are public-domain data; see https://data.iana.org/time-zones/releases/.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.argv[2];
if (!directory) throw new Error('Pass a directory containing the extracted IANA tzdata files.');
const read = (name) => readFileSync(join(directory, name), 'utf8');
const entries = (name) =>
  read(name)
    .split('\n')
    .filter((line) => line.trim() && !line.startsWith('#'))
    .map((line) => {
      const [territories, , zone] = line.split('\t');
      return [zone, territories.split(',')];
    });

// Keep all territories for canonical shared-rule zones. Preserve a more specific
// spelling such as Asia/Kuala_Lumpur from the compatibility table when available.
const zones = new Map(entries('zone1970.tab'));
for (const [zone, regions] of entries('zone.tab')) {
  if (!zones.has(zone)) zones.set(zone, regions);
}
const links = new Map();
for (const line of read('backward').split('\n')) {
  const [directive, target, alias] = line.split(/\s+/);
  if (directive === 'Link') links.set(alias, target);
}
// These abbreviations describe clock rules, not countries. Their link target
// is an implementation detail of tzdb, not geographic evidence.
const nonGeographic = /^(?:CET|EET|MET|WET|HST|EST|MST|CST6CDT|EST5EDT|MST7MDT|PST8PDT)$/;
for (const alias of links.keys()) {
  if (zones.has(alias) || nonGeographic.test(alias)) continue;
  let target = links.get(alias);
  const seen = new Set([alias]);
  while (target && !zones.has(target) && !seen.has(target)) {
    seen.add(target);
    target = links.get(target);
  }
  if (zones.has(target)) zones.set(alias, zones.get(target));
}
const rows = Object.fromEntries([...zones].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
writeFileSync(
  new URL('../src/data/time-zones.json', import.meta.url),
  JSON.stringify({ tzdb: read('version').trim(), territories: rows }, null, 2) + '\n',
);
