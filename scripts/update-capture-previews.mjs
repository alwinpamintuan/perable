import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';

const inputDir = fileURLToPath(new URL('../src/assets/screens/', import.meta.url));
const outputDir = join(inputDir, 'previews');
const reproduce = process.argv.includes('--reproduce');
const check = reproduce || process.argv.includes('--check');
const files = (await readdir(inputDir)).filter((name) => name.endsWith('.png')).sort();
if (!files.length) throw Error('No source captures');
if (!check) await mkdir(outputDir, { recursive: true });
const expected = files.map((name) => name.replace(/\.png$/, '.webp'));
const raw = (buffer) =>
  sharp(buffer, { failOn: 'error' })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
let pngBytes = 0;
let previewBytes = 0;
for (const name of files) {
  const input = await readFile(join(inputDir, name));
  const meta = await sharp(input).metadata();
  if (
    meta.format !== 'png' ||
    !meta.width ||
    !meta.height ||
    (meta.pages ?? 1) !== 1 ||
    (meta.orientation && meta.orientation !== 1)
  )
    throw Error('Unsupported source capture metadata: ' + name);
  const target = join(outputDir, name.replace(/\.png$/, '.webp'));
  const encode = () =>
    sharp(input, { failOn: 'error' }).webp({ lossless: true, quality: 100, effort: 6 }).toBuffer();
  const preview = check ? await readFile(target) : await encode();
  const [before, after, previewMeta] = await Promise.all([
    raw(input),
    raw(preview),
    sharp(preview, { failOn: 'error' }).metadata(),
  ]);
  if (
    previewMeta.format !== 'webp' ||
    (previewMeta.pages ?? 1) !== 1 ||
    before.info.width !== after.info.width ||
    before.info.height !== after.info.height ||
    before.info.channels !== 4 ||
    after.info.channels !== 4 ||
    !before.data.equals(after.data)
  )
    throw Error('RGBA fidelity failed: ' + name);
  if (preview.length >= input.length) throw Error('Preview is not a payload reduction: ' + name);
  if (reproduce && !(await encode()).equals(preview))
    throw Error('Stale/non-reproducible preview: ' + name + '; run npm run captures:refresh');
  if (!check) await writeFile(target, preview);
  pngBytes += input.length;
  previewBytes += preview.length;
  console.log(`${name} ${input.length} -> ${preview.length} bytes (RGBA identical)`);
}
const actual = (await readdir(outputDir)).filter((name) => name.endsWith('.webp')).sort();
if (JSON.stringify(actual) !== JSON.stringify(expected))
  throw Error('Unexpected/missing capture preview; review and remove only stale generated assets');
if (previewBytes > 300_000)
  throw Error('Capture preview aggregate exceeds 300 KB; review budget with new chapter');
console.log(
  `All previews: ${pngBytes} -> ${previewBytes} bytes; Sharp ${sharp.versions.sharp}, libwebp ${sharp.versions.webp}`,
);
