# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.61.1", "brotli==1.2.0"]
# ///
"""Generate narrowly targeted, licensed Inter WOFF2 subsets from npm ci inputs."""
from argparse import ArgumentParser
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'node_modules/@fontsource-variable/inter/files'
OUTPUT = ROOT / 'src/assets/fonts'
SPECS = (
    ('latin-ext', '4b6ae2f269f2346af7670db77ee2291aa45b19410e562a168ee39802f411132f', {0x0142, 0x20B1}),
    ('vietnamese', 'a9c55eb3e5dc5a99cf125564e48152fba9e4bbddecb2a63cc3b525466f3a386b', {0x0111, 0x1ED3}),
)


def axes(font):
    return [(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in font['fvar'].axes]


def generate(name, expected_hash, codepoints):
    source = SOURCE / f'inter-{name}-standard-normal.woff2'
    raw = source.read_bytes()
    if sha256(raw).hexdigest() != expected_hash:
        raise SystemExit(f'{source}: pinned input mismatch; review fontsource version and glyphs')
    font = TTFont(BytesIO(raw), recalcTimestamp=False)
    expected_axes = axes(font)
    if not codepoints <= font.getBestCmap().keys():
        raise SystemExit(f'{source}: required glyph missing')
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.recalc_timestamp = False
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17, 25]
    sub = subset.Subsetter(options=opts)
    sub.populate(unicodes=codepoints)
    sub.subset(font)
    font.flavor = 'woff2'
    buffer = BytesIO()
    font.save(buffer)
    result = buffer.getvalue()
    check = TTFont(BytesIO(result))
    if set(check.getBestCmap()) != codepoints or axes(check) != expected_axes:
        raise SystemExit(f'{name}: subset does not preserve required cmap and variation axes')
    return OUTPUT / f'inter-{name}-supplemental.woff2', result


parser = ArgumentParser(description=__doc__)
parser.add_argument('--check', action='store_true', help='verify checked-in assets without writing')
args = parser.parse_args()
for name, expected_hash, codepoints in SPECS:
    target, data = generate(name, expected_hash, codepoints)
    if len(data) > 8000:
        raise SystemExit(f'{target.name}: supplemental file exceeds 8 KB budget')
    if args.check:
        if not target.exists() or target.read_bytes() != data:
            raise SystemExit(f'{target}: not reproducible; regenerate')
    else:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    print(f'{target.name}: {len(data)} bytes; U+' + ', U+'.join(f'{c:04X}' for c in sorted(codepoints)))
