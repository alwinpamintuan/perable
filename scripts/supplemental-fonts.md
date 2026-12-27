# Supplemental currency glyphs

The site uses the pinned `@fontsource-variable/inter` (6.0.0) Latin variable font and two tiny, checked-in complementary variable WOFF2 files. The source files and their SHA-256 hashes, exact Unicode codepoints, size limits, and generator versions are declared in `update-supplemental-fonts.py`.

The Latin Extended subset contains the Philippine peso sign and lowercase Polish ł. The Vietnamese subset contains lowercase đ and ồ. This avoids loading a broad font subset for two characters, or relying on system font substitution in currency words. Both remain under the SIL Open Font License 1.1; see `../public/fonts/Inter-OFL.txt`. The generator preserves the source variation axes and license/name records.

Regenerate only when updating the source font or adding necessary currency characters:

```sh
npm ci
uv run --no-project --script scripts/update-supplemental-fonts.py
uv run --no-project --script scripts/update-supplemental-fonts.py --check
npm run verify
```

The Python tools are optional and version-pinned in the script. Normal site builds do not run them or download fonts. The Chromium browser font tests verify actual glyph rendering, not just CSS font-family declarations. If the pinned input hash changes, inspect the updated font and glyph coverage before updating the pin.
