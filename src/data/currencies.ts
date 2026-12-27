// This module runs at build time only. Send short names to the browser, not CLDR.
import data from 'cldr-core/supplemental/currencyData.json' with { type: 'json' };
import english from 'cldr-numbers-full/main/en/currencies.json' with { type: 'json' };

type Period = { _from?: string; _to?: string; _tender?: string };
const regions: Record<string, Record<string, Period | undefined>[]> =
  data.supplemental.currencyData.region;
const names: Record<string, { 'displayName-count-one'?: string }> =
  english.main.en.numbers.currencies;
const short: Record<string, string> = { ZWG: 'ZiG', PLN: 'złoty', PYG: 'guaraní', VND: 'đồng' };
const date = new Date().toISOString().slice(0, 10);
export const byRegion: Record<string, string> = {};
export const additional: Record<string, string[]> = {};
for (const [region, periods] of Object.entries(regions)) {
  for (const period of periods) {
    const [[code, validity]] = Object.entries(period);
    if (
      !validity ||
      validity._tender === 'false' ||
      (validity._from && validity._from > date) ||
      (validity._to && validity._to < date)
    )
      continue;
    const unit =
      short[code] ?? names[code]?.['displayName-count-one']?.split(' ').pop()?.toLowerCase();
    if (!unit) throw new Error('Missing currency label for ' + code);
    byRegion[region] ??= unit;
    if (unit !== byRegion[region]) (additional[region] ??= []).push(unit);
  }
}
export const units = [
  ...new Set([...Object.values(byRegion), ...Object.values(additional).flat()]),
];
