#!/usr/bin/env node
/**
 * Willicia photo ingest.
 *
 * Reads a folder of film scans, writes web derivatives into public/, and emits
 * data/photos.json. It is incremental and it MERGES: anything you typed by hand
 * into photos.json (captions, places, film stock, dates) survives every re-run.
 * Only derived fields (dimensions, file size, derivative paths) get rewritten.
 *
 * Expected layout, one folder per roll:
 *
 *   scans/
 *     2024-06-portra400-hasselblad/
 *       frame-01.tif
 *       frame-02.tif
 *     1999-summer-hp5-leica/
 *       ...
 *
 * The folder name becomes the roll id. Loose files at the top level land in a
 * roll called "unsorted" so nothing is ever silently skipped.
 *
 * Usage:
 *   node scripts/ingest-photos.mjs --scans ./scans
 *   node scripts/ingest-photos.mjs --scans ./scans --force     # rebuild derivatives
 *   node scripts/ingest-photos.mjs --scans ./scans --dry-run
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const SOURCE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.tif', '.tiff', '.webp', '.heic', '.heif', '.avif',
]);

const WEB_MAX_EDGE = 2400;
const THUMB_MAX_EDGE = 640;
const WEB_QUALITY = 82;
const THUMB_QUALITY = 78;
const BLUR_EDGE = 16;

function parseArgs(argv) {
  const args = {
    scans: 'scans',
    out: 'data/photos.json',
    publicDir: 'public',
    publicPrefix: 'photos',
    force: false,
    dryRun: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) {
        throw new Error(`Missing value for ${arg}`);
      }
      i += 1;
      return v;
    };
    switch (arg) {
      case '--scans': args.scans = next(); break;
      case '--out': args.out = next(); break;
      case '--public-dir': args.publicDir = next(); break;
      case '--public-prefix': args.publicPrefix = next(); break;
      case '--force': args.force = true; break;
      case '--dry-run': args.dryRun = true; break;
      case '--help': case '-h': printHelp(); process.exit(0); break;
      default: throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(`
Willicia photo ingest

  --scans <dir>           Folder of roll folders          (default: scans)
  --out <file>            Manifest to write/merge         (default: data/photos.json)
  --public-dir <dir>      Static root of the Next app     (default: public)
  --public-prefix <dir>   Subfolder inside it             (default: photos)
  --force                 Rebuild derivatives that already exist
  --dry-run               Report what would happen, write nothing
`);
}

async function loadSharp() {
  try {
    return (await import('sharp')).default;
  } catch {
    console.error(
      'This script needs sharp for image processing.\n' +
      '  npm install --save-dev sharp\n',
    );
    process.exit(1);
  }
}

/** Filesystem-safe, URL-safe, stable. */
function slugify(value) {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'untitled';
}

/**
 * Pulls a frame number off a filename. Uses the LAST run of digits, since lab
 * names look like "roll042_017.tif" where the meaningful number is the second.
 * Returns null rather than inventing an order.
 */
function parseFrameNumber(basename) {
  const matches = basename.match(/\d+/g);
  if (!matches) return null;
  const n = Number(matches[matches.length - 1]);
  return Number.isFinite(n) && n < 1000 ? n : null;
}

/**
 * Guesses roll metadata from a folder name like "2024-06-portra400-hasselblad".
 * Only ever used to seed a NEW roll; it never touches one you have edited.
 */
function guessRollMetadata(folderName) {
  const guess = {};
  const dateMatch = /(?:^|[-_])(\d{4})(?:[-_](\d{2}))?(?:[-_](\d{2}))?(?:[-_]|$)/.exec(folderName);
  if (dateMatch) {
    const year = Number(dateMatch[1]);
    // Reject things that are clearly not years, like a 4-digit roll number.
    if (year >= 1900 && year <= new Date().getFullYear() + 1) {
      guess.shotOn = [dateMatch[1], dateMatch[2], dateMatch[3]].filter(Boolean).join('-');
    }
  }
  const lower = folderName.toLowerCase();
  if (/portra|ektar|gold|ultramax|superia|c-?41|cinestill/.test(lower)) guess.process = 'C-41';
  else if (/velvia|provia|ektachrome|e-?6|slide/.test(lower)) guess.process = 'E-6';
  else if (/hp5|tri-?x|delta|tmax|fp4|acros|pan-?f|ilford|bw|b-?w/.test(lower)) guess.process = 'B&W';
  return guess;
}

async function walkRolls(scansDir) {
  let entries;
  try {
    entries = await fs.readdir(scansDir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error(
        `Scans folder not found: ${scansDir}\n` +
        `Create it and put one folder per roll inside, e.g. scans/2024-06-portra400-hasselblad/`,
      );
    }
    throw err;
  }

  const rolls = new Map();
  const looseFiles = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(scansDir, entry.name);
    if (entry.isDirectory()) {
      const files = await collectImages(full);
      if (files.length) rolls.set(entry.name, files);
    } else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      looseFiles.push(full);
    }
  }

  if (looseFiles.length) rolls.set('unsorted', looseFiles.sort());
  return rolls;
}

/** Recurses, so a roll folder with a "scans/" or "keepers/" subfolder still works. */
async function collectImages(dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await collectImages(full));
    else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out.sort();
}

async function loadExistingManifest(outPath) {
  try {
    const raw = await fs.readFile(outPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      version: 1,
      rolls: Array.isArray(parsed.rolls) ? parsed.rolls : [],
      frames: Array.isArray(parsed.frames) ? parsed.frames : [],
    };
  } catch (err) {
    if (err.code === 'ENOENT') return { version: 1, rolls: [], frames: [] };
    // A corrupt manifest is worth stopping for: overwriting it would destroy
    // hand-entered metadata that exists nowhere else.
    throw new Error(`Could not parse ${outPath}: ${err.message}`);
  }
}

/** Derived fields are owned by this script. Everything else belongs to you. */
const DERIVED_FRAME_FIELDS = [
  'src', 'thumb', 'width', 'height', 'aspect', 'blurDataURL',
  'sourceWidth', 'sourceHeight',
  'bytes', 'scannedAt', 'sourcePath', 'rollId', 'frameNo',
];

async function isStale(derivativePath, sourceStat) {
  try {
    const stat = await fs.stat(derivativePath);
    return stat.mtimeMs < sourceStat.mtimeMs;
  } catch {
    return true;
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const sharp = await loadSharp();

  const scansDir = path.resolve(args.scans);
  const outPath = path.resolve(args.out);
  const publicRoot = path.resolve(args.publicDir, args.publicPrefix);

  console.log(`Scanning ${scansDir}`);
  const rollFolders = await walkRolls(scansDir);
  if (rollFolders.size === 0) {
    console.log('No images found. Nothing to do.');
    return;
  }

  const existing = await loadExistingManifest(outPath);
  const existingRolls = new Map(existing.rolls.map((r) => [r.id, r]));
  const existingFrames = new Map(existing.frames.map((f) => [f.id, f]));

  const rolls = [];
  const frames = [];
  let built = 0;
  let reused = 0;

  for (const [folderName, files] of [...rollFolders].sort()) {
    const rollId = slugify(folderName);

    // Seed a new roll with guesses; leave an existing one completely alone.
    const priorRoll = existingRolls.get(rollId);
    rolls.push(priorRoll ?? {
      id: rollId,
      title: folderName,
      ...guessRollMetadata(folderName),
      places: [],
      tags: [],
    });

    const seenFrameIds = new Set();

    for (const file of files) {
      const base = path.basename(file, path.extname(file));
      let frameId = `${rollId}--${slugify(base)}`;
      // Two files can slugify identically (IMG_01.tif and img-01.jpg). Disambiguate
      // with a short hash of the source path so neither frame is lost.
      if (seenFrameIds.has(frameId)) {
        const suffix = createHash('sha1').update(file).digest('hex').slice(0, 6);
        frameId = `${frameId}-${suffix}`;
      }
      seenFrameIds.add(frameId);

      const sourceStat = await fs.stat(file);
      const webRel = path.posix.join('/', args.publicPrefix, rollId, `${frameId}.jpg`);
      const thumbRel = path.posix.join('/', args.publicPrefix, rollId, `${frameId}-thumb.jpg`);
      const webAbs = path.join(publicRoot, rollId, `${frameId}.jpg`);
      const thumbAbs = path.join(publicRoot, rollId, `${frameId}-thumb.jpg`);

      const prior = existingFrames.get(frameId);
      const needsBuild = args.force
        || !prior
        || await isStale(webAbs, sourceStat)
        || await isStale(thumbAbs, sourceStat);

      // Dimensions are always read back off disk rather than trusted from the
      // manifest, so a hand-mangled or stale entry self-heals on the next run.
      let width = 0;
      let height = 0;
      let sourceWidth = 0;
      let sourceHeight = 0;
      let blurDataURL = prior?.blurDataURL;

      if (needsBuild) {
        if (args.dryRun) {
          console.log(`  would build ${frameId}`);
        } else {
          await fs.mkdir(path.join(publicRoot, rollId), { recursive: true });
          const image = sharp(file, { failOn: 'none' }).rotate();
          const meta = await image.metadata();
          if (!meta.width || !meta.height) {
            console.warn(`  skipping unreadable image: ${file}`);
            continue;
          }
          sourceWidth = meta.width;
          sourceHeight = meta.height;

          const webInfo = await image
            .clone()
            .resize({ width: WEB_MAX_EDGE, height: WEB_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: WEB_QUALITY, progressive: true, mozjpeg: true })
            .toFile(webAbs);
          // The served derivative's own geometry, which is what the <img> needs.
          width = webInfo.width;
          height = webInfo.height;

          await image
            .clone()
            .resize({ width: THUMB_MAX_EDGE, height: THUMB_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: THUMB_QUALITY, progressive: true, mozjpeg: true })
            .toFile(thumbAbs);

          const blur = await image
            .clone()
            .resize({ width: BLUR_EDGE, height: BLUR_EDGE, fit: 'inside' })
            .jpeg({ quality: 40 })
            .toBuffer();
          blurDataURL = `data:image/jpeg;base64,${blur.toString('base64')}`;
        }
        built += 1;
      } else {
        const webMeta = await sharp(webAbs).metadata();
        width = webMeta.width ?? 0;
        height = webMeta.height ?? 0;
        sourceWidth = prior?.sourceWidth ?? 0;
        sourceHeight = prior?.sourceHeight ?? 0;
        reused += 1;
      }

      const derived = {
        id: frameId,
        rollId,
        frameNo: parseFrameNumber(base),
        src: webRel,
        thumb: thumbRel,
        width,
        height,
        aspect: height > 0 ? Number((width / height).toFixed(4)) : 1,
        sourceWidth,
        sourceHeight,
        blurDataURL,
        bytes: sourceStat.size,
        // Explicitly the scan date. The capture date lives on the roll.
        scannedAt: sourceStat.mtime.toISOString(),
        sourcePath: path.relative(scansDir, file),
      };

      // Hand-entered fields win; derived fields are replaced.
      const preserved = { ...(prior ?? {}) };
      for (const key of DERIVED_FRAME_FIELDS) delete preserved[key];
      frames.push({ ...preserved, ...derived });
    }
  }

  // Keep rolls whose scans folder is gone, so their metadata is not lost, but
  // drop frames with no surviving file.
  const liveRollIds = new Set(rolls.map((r) => r.id));
  for (const roll of existing.rolls) {
    if (!liveRollIds.has(roll.id)) {
      console.warn(`  roll "${roll.id}" has no scans folder; keeping its metadata`);
      rolls.push(roll);
    }
  }

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    rolls: rolls.sort((a, b) => a.id.localeCompare(b.id)),
    frames,
  };

  if (args.dryRun) {
    console.log(`\nDry run: ${frames.length} frames across ${rolls.length} rolls. Nothing written.`);
    return;
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const newRolls = rolls.filter((r) => !existingRolls.has(r.id));
  console.log(`\n${frames.length} frames across ${rolls.length} rolls`);
  console.log(`  ${built} derivatives built, ${reused} reused`);
  console.log(`  manifest: ${path.relative(process.cwd(), outPath)}`);
  if (newRolls.length) {
    console.log(`\n${newRolls.length} new roll(s) need metadata. Open the manifest and fill in`);
    console.log('stock, camera, shotOn and places for:');
    for (const r of newRolls) console.log(`  - ${r.id}`);
  }
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
