# Perable

[![Verify and deploy](https://github.com/alwinpamintuan/perable/actions/workflows/pages.yml/badge.svg)](https://github.com/alwinpamintuan/perable/actions/workflows/pages.yml)

[Visit Perable](https://alwinpamintuan.github.io/perable/) | [Capture guide](CAPTURES.md)

The Astro product site for Perable, a local-first finance tracker. The examples follow a shared ₱900 lunch from the receipt to each person's balance. All financial records are fictional.

[![The Perable homepage, with the Android Overview and lunch receipt](public/share.jpg)](https://alwinpamintuan.github.io/perable/)

## Run locally

Use Node.js 24.22.3 (see [`.nvmrc`](.nvmrc)) and npm. The static site is self-contained. No API keys, backend, or app checkout are required.

```sh
npm ci
npm run dev
```

Open the address Astro prints with the **/perable/** path. The development server uses the same project path as GitHub Pages.

## Check a change

Install Chromium once and again when Playwright changes. On Linux CI, include `--with-deps` for the browser's system libraries.

```sh
npx playwright install chromium --only-shell
npm run verify
```

| Command                | Purpose                                                         |
| ---------------------- | --------------------------------------------------------------- |
| `npm run format`       | Format Astro, TypeScript, styles, workflows, and Markdown.      |
| `npm run check`        | Run Astro and TypeScript diagnostics.                           |
| `npm run test:unit`    | Check currency selection, phone transitions, and image loading. |
| `npm run verify:build` | Check formatting, types, previews, and unit tests, then build.  |
| `npm run verify`       | Run `verify:build` followed by the Chromium suite.              |
| `npm run build`        | Generate the static site in `dist/`.                            |
| `npm test`             | Test the most recent build in Chromium. Rebuild after editing.  |
| `npm run preview`      | Serve the production build locally.                             |

The browser tests map the production URL to `dist/` and reject unexpected network requests. The full suite runs in Chromium. The separate Firefox and WebKit smoke suite checks first-paint currency, native navigation, screenshot dialogs, scroll/masking and static fallback at mobile CSS viewports. Run `npx playwright install firefox webkit` and `npm run test:smoke` after the build; GitHub CI requires both engines before publishing. These are desktop-engine simulations, not physical iOS browser or toolbar tests. They cover keyboard and dialog behavior, responsive layouts, accessibility, reduced motion, currency selection, and asset URLs. Set `SITE_BROWSER` to an existing compatible Chromium executable if needed.

## Where to make changes

- [Home page](src/pages/index.astro) composes the narrative. Each [chapter](src/components/Chapter.astro) pairs copy with an original Android screenshot. Follow the [capture guide](CAPTURES.md) when updating screens. Keep personal exports, real financial data, and release keys out of the repository.
- [Currency data](src/data/currencies.ts) derives active tender names at build time from CLDR. The [headline](src/components/Headline.astro) uses the device's named time zone when its territories agree on a supported label, or the explicit browser-locale region to resolve a shared time zone. With an unknown or generic zone, a supported locale is a fallback; an incompatible nonzero fixed offset rejects it. Otherwise the neutral word ‘amount’ is shown. A time zone is a hint, not the visitor's location. The parser-blocking bootstrap embeds the same pure resolver and pinned data at build time, so the word is resolved before the headline appears, independent of deferred scripts. The headline turns between distinct currency names suggested by zone territories, preferred browser locales and likely language regions. Activate it to pause or resume. With a single match, the same letters turn in place every 3 seconds while the word is in view. Reduced motion and neutral starts offer manual changes only. There is no geolocation, stored preference, or analytics script.
- [Story reveals](src/scripts/reveals.ts) measure the italic source letters and map them to the seven pieces of the wordmark. The name and closing lesson use the same scroll position and resize lifecycle as the phone. Static layouts show the completed text.
- [Phone](src/components/Phone.astro) renders the handset in CSS 3D. [Motion](src/scripts/motion.ts) computes poses from scroll offsets. [Story](src/scripts/story.ts) coordinates the enhancement lifecycle and rendering, with a validated [DOM contract](src/scripts/story-dom.ts) and separate [geometry snapshot](src/scripts/story-layout.ts). Preserve native scroll and the inline screenshots used without scripting, with reduced motion, or when the handset cannot safely fit.
- [Site layout](src/layouts/Site.astro) owns navigation and metadata. Astro handles imported asset URLs. Use [brand paths](src/data/brand.ts) for public assets. Update `public/share.jpg` at 1200 × 630 when the hero changes.

### Add or edit a story chapter

- Keep the narrative's order and camera/light roles in [the typed scene registry](src/data/story-scenes.ts), and the desktop/mobile copy and capture props in [the home page](src/pages/index.astro). Use a `Chapter` to retain a matching native screenshot link and preview, even before enhancement. Keep the same heading and summary across screen sizes. The Features menu uses the labels and anchors in [the chapter links](src/data/chapter-links.ts). Update [CAPTURES.md](CAPTURES.md) with any changed sample capture.
- The introductory hero and name reveal, Overview chart, Books crop and final privacy scene have distinct camera roles. Keep their positions and the two rotating handset screen planes intact unless intentionally updating the choreography.
- The controller validates its authored DOM order and dependencies, then measures the actual viewport. If a scene is incomplete, the copy and handset do not fit, or enhancement fails, the native captures remain visible and usable. Do not hide essential text pending animation.
- [Image readiness](src/scripts/image-readiness.ts) tracks the current URL and decode generation, not only the `src` attribute. A pending/failed dominant preview keeps the handset in place but disables inspection; the original capture link still works. The lightbox reserves the original dimensions and restores focus on close. Late completions cannot replace newer requests, and the concealed Ledger is never replaced by an unmasked replay after a blocked turn.
- Run the browser story tests at compact, tablet and desktop sizes, the reduced-motion/no-script and injected-failure cases, and `npm run verify`. Keep the first-paint currency and offline request checks passing.

### Refresh the time zone territory lookup

The checked-in [territory data](src/data/time-zones.json) is generated from public-domain IANA [tzdata 2026f](https://data.iana.org/time-zones/releases/tzdata2026f.tar.gz) (zone1970.tab, zone.tab, backward). To adopt another release, extract its archive into a separate directory, run `node scripts/update-time-zones.mjs /path/to/extracted/tzdata`, format the output and update the release link here. Builds use only the checked-in lookup; no runtime or build-time requests are needed.

## Deploy

[GitHub Actions](.github/workflows/pages.yml) runs `npm run verify:build` alongside Playwright setup. The browser cache key includes the Linux distribution and release, runner architecture, and Playwright version. Each runner still installs the required system libraries.

Once both steps finish, Chromium and the Firefox/WebKit smoke suite run in parallel against the same `dist/` directory. Each suite uses a separate results directory because Playwright clears it at startup. Both suites must pass before a run on `main` can upload the site. A separate deployment job holds Pages write and OIDC permissions. No personal access token is required.

Use **Actions → Verify and deploy → Run workflow** on `main` to republish. To roll back, revert the offending change on `main` and let the same checks run. Verify the [live page](https://alwinpamintuan.github.io/perable/) and the [share image](https://alwinpamintuan.github.io/perable/share.jpg) after deployment.

Pages uses **GitHub Actions** as its source. If the repository moves, update [Astro's site and base](astro.config.mjs), the [browser test URL](playwright.config.ts), and these links together.

## Maintenance

Dependabot groups monthly npm and Actions updates. The npm overrides are scoped to SVGO's selector dependencies. Remove them when SVGO supports the patched versions directly. Recheck the SVGs and run `npm audit` and `npm run verify` after updating.

The site serves Inter and Fraunces locally. Third-party notices ship with the site in [public](public/). See [supplemental currency fonts](scripts/supplemental-fonts.md) for the reproducible Inter glyph subsets.
