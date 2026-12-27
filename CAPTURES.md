# Product capture manifest

All amounts and people shown are fictional. The Android screens are native PNGs in `src/assets/screens/`. Product copy sits outside the screens. Original PNGs remain the canonical native captures and full-screen link destinations. The handset and inline fallback render corresponding lossless WebP previews, generated with pinned Sharp and verified against the original decoded RGBA pixels. At widths up to 42rem the handset stays at the bottom of the viewport while the text scrolls above it. Books frames the bottom of its capture so the switcher stays visible. Check the placement in `story.ts` and the reduced-motion fallback in `Capture.astro` when updating a screen. Both ₱300 balances and the full Overview chart should remain legible. Tapping the handset opens the complete screen.

## Android reference

Android build 29, 0.7.0-beta.1.3, with Core 0.7.0. The Android test fixture captures fictional records on an Android 37 emulator at 1080 × 2400, 420 dpi and exports 440 × 977 PNGs unless otherwise noted.

| File         | Book and route                                                                | Visible state                                                                                                                               |
| ------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| split.png    | Fictional City book, Ledger → Add transaction → Cash → Meals → ₱900 → Split   | Add Sam and Alex. Each share is ₱300. Capture before Apply split.                                                                           |
| people.png   | Same book, Apply split → Save purchase → Overview → Reports → Shared balances | People tab. Owed to me is ₱600 and I owe is ₱0. Sam and Alex each owe ₱300.                                                                 |
| overview.png | Explore sample → Manila → Overview → Summary                                  | December 2026. Income, spending, net worth and the upcoming phone payment. Also used inside the hero.                                       |
| ledger.png   | Explore sample → Manila → Ledger                                              | December 2026 daily entries and totals.                                                                                                     |
| hidden.png   | Same Ledger → Hide amounts                                                    | Native amount concealment.                                                                                                                  |
| accounts.png | Explore sample → Manila → Accounts                                            | Grouped account balances, assets and debt.                                                                                                  |
| forecast.png | Explore sample → Manila → Overview → Cash after bills                         | Bills & commitments, December 2026. Estimated cash ₱160,867.70, unpaid phone plan ₱550.                                                     |
| books.png    | Native BooksReviewTest.walkthrough, books-360 profile, switch scene           | Household, protected Book 02 and selected Studio. All three carry Sample labels. The 945 × 1890 test viewport produces a 440 × 880 capture. |

The lunch test verified ₱300 in spending and two outstanding ₱300 amounts after reopening the book. The sample test opened Bills & commitments and checked the Unpaid view. Both the corrected capture run and the Books walkthrough passed. The Books fixture renders the native switcher against a plain background.

## Artwork and replacement

The wordmark and compact P come from Studio's refined Tear-off identity. The receipt is a marketing illustration. It is separate from the Android UI. The step line behind the Overview phone is illustrative and has no numeric axis. The chart on the phone is the actual app chart.

The built-in image generator created `src/assets/phone.png` from the approved atmospheric concept. The art direction was a graphite Android handset with an entirely blank black screen and a curling thermal receipt on near-black, printed with the ₱900 shared lunch and a circled ₱300 personal share. In the static hero, the screenshot is projected separately over the empty display in Hero.astro using the four corners of the 1122 × 1402 photograph. In motion, the rear curl and front receipt are separate clipped layers around the CSS 3D handset. Preserve the source aspect ratio or recalibrate the masks, initial pose and projection together. The screen uses two alternating image planes with contain sizing to accommodate the shorter Books capture.

For new captures, use a fresh fictional installation and the Android project's verified capture flow. Never disable screenshot protection or use personal books. Keep original screen pixels, amount formatting, native labels and colors. Update the file, source revision, route, alt text, and narrative together. Check the crop and full-size view against the same app state at narrow and desktop widths.

## Regenerate display previews

After updating a canonical PNG, run `npm run captures:refresh`, then `npm run captures:check` and `npm run verify`. The fast CI check validates exact decoded RGBA pixels, matching dimensions, the WebP format and a 300 KB aggregate preview budget. It rejects missing, extra or stale previews without re-encoding. When verifying the pinned encoder’s exact output, run `npm run captures:reproduce` to regenerate in memory and compare bytes. Keep original PNGs and their provenance; never replace the source screenshots with converted previews.
