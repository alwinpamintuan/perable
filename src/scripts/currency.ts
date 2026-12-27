import data from '../data/time-zones.json' with { type: 'json' };

export const neutralWord = 'amount';
export const territoriesByZone: Record<string, string[]> = data.territories;

// Keep this resolver self-contained: its compiled source is also embedded in the
// parser-blocking headline bootstrap. Data and the neutral word are explicit inputs.
export function resolveCurrency(
  territoriesByZone: Record<string, string[]>,
  neutralWord: string,
  byRegion: Record<string, string>,
  locale: string,
  zone: string,
  instant: Date,
  offsetMinutes: number,
): string {
  function localeRegion(locale: string): string | undefined {
    try {
      return new Intl.Locale(locale).region;
    } catch {
      return undefined;
    }
  }

  function offsetAt(zone: string, instant: Date): number | undefined {
    try {
      const value = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' })
        .formatToParts(instant)
        .find((part) => part.type === 'timeZoneName')?.value;
      if (value === 'GMT') return 0;
      const match = value?.match(/^GMT([+-])(\d{2}):(\d{2})$/);
      return match
        ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]))
        : undefined;
    } catch {
      // A browser may have older time zone data than the pinned territory lookup.
      return undefined;
    }
  }
  const region = localeRegion(locale);
  const localeWord = region && Object.hasOwn(byRegion, region) ? byRegion[region] : undefined;
  const territories = Object.hasOwn(territoriesByZone, zone) ? territoriesByZone[zone] : undefined;
  if (territories) {
    const names = territories.map((territory) => byRegion[territory]);
    if (names[0] && names.every((name) => name === names[0])) return names[0];
    // A shared zone is not a country. Only trust a locale that fits the zone.
    return region && territories.includes(region) && localeWord ? localeWord : neutralWord;
  }
  if (!localeWord) return neutralWord;

  // A generic clock setting never selects a country; a nonzero offset can only reject an
  // inconsistent locale. UTC/unknown zone has no usable geographic information.
  const genericZone =
    /^(?:Etc\/GMT[+-]\d{1,2}|(?:UTC|GMT)?[+-]\d{1,2}(?::?\d{2})?|CET|EET|MET|WET|HST|EST|MST|CST6CDT|EST5EDT|MST7MDT|PST8PDT)$/i;
  if (offsetMinutes !== 0 && genericZone.test(zone)) {
    const compatible = Object.entries(territoriesByZone).some(
      ([name, regions]) => regions.includes(region!) && offsetAt(name, instant) === offsetMinutes,
    );
    if (!compatible) return neutralWord;
  }
  return localeWord;
}

export function startingCurrency(
  byRegion: Record<string, string>,
  locale: string,
  zone: string,
  instant: Date,
  offsetMinutes: number,
): string {
  return resolveCurrency(
    territoriesByZone,
    neutralWord,
    byRegion,
    locale,
    zone,
    instant,
    offsetMinutes,
  );
}

export function currencyOrder(
  first: string,
  byRegion: Record<string, string>,
  additional: Record<string, string[]>,
  territories: readonly string[],
  languages: readonly string[],
) {
  const locales: Intl.Locale[] = [];
  for (const tag of new Set(languages)) {
    try {
      const locale = new Intl.Locale(tag);
      locales.push(locale);
    } catch {
      // Ignore malformed preferences without losing the remaining signals.
    }
  }

  // Prefer explicit regions, then infer a likely region for each language and script.
  const regions = new Set<string | undefined>(territories);
  for (const locale of locales) regions.add(locale.region);
  for (const { language, script } of locales) {
    if (!language || language === 'und') continue;
    regions.add(new Intl.Locale(language, { script }).maximize().region);
  }

  const names = new Set([first]);
  for (const region of regions) {
    if (!region || !Object.hasOwn(byRegion, region)) continue;
    names.add(byRegion[region]);
    for (const other of additional[region] ?? []) names.add(other);
  }
  return [...names];
}
