# Willicia

A film photo archive with a hidden gallery at `/darkroom`. Next.js, deployed as
a container.

Right now this repository is the photo app only. The rest of Willicia can move
in later without disturbing any of this: the gallery is one route plus a small
module under `src/photos/`.

## Quick start

```bash
npm install
mkdir -p scans/2026-03-ektar-mamiya     # one folder per roll, drop scans in
npm run photos:ingest
npm run dev                             # open /darkroom
```

## How it works

Film scans have no EXIF. No capture date, no camera, no exposure. A scanner
writes only its own scan date, which can be years after the shutter fired, so
treating file timestamps as capture dates builds an archive that is confidently
wrong.

What film does have is the **roll**: one stock, one camera, one development
session, usually one place and one narrow window of time. Describe the roll
once and every frame inherits it. That is the difference between a job you
finish and one you abandon at roll four.

`scripts/ingest-photos.mjs` walks `scans/`, builds web and contact-sheet JPEGs,
and merges into `data/photos.json`. It is incremental, and re-running it never
overwrites anything you typed by hand.

`/darkroom` reads that manifest and renders a contact sheet by default, with a
justified gallery view, filters by roll, year, place and tag, and a lightbox
that shows each frame's inherited roll metadata.

## Layout

| Path | What it is |
| --- | --- |
| `scans/` | Your masters. Gitignored. Never leaves your machine |
| `data/photos.json` | Roll and frame metadata. **The file that matters** |
| `public/photos/` | Generated web derivatives. Committed, so deploys are static |
| `scripts/ingest-photos.mjs` | The ingest tool |
| `src/photos/` | The model, date parsing, roll inheritance, filter facets |
| `src/app/darkroom/` | The route, gallery and styling |

## Commands

```bash
npm run photos:check      # dry run, reports what it would do
npm run photos:ingest     # build derivatives, merge the manifest
npm run photos:rebuild    # force-rebuild every derivative
npm run dev               # local dev server
npm run build             # production build
```

## Back up `data/photos.json`

Derivatives regenerate from your masters in a minute. Your hand-typed metadata
does not exist anywhere else in the world. It is committed on purpose. Treat
that file as the archive, because it is.

## More

- [`docs/PHOTO-WORKFLOW.md`](docs/PHOTO-WORKFLOW.md) — the roll model, folder
  conventions, metadata fields, and how hidden `/darkroom` actually is
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — Docker setup, adding a roll to a live
  site, and the failure modes worth recognising
