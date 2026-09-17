# Willicia — photos

Film scan organization and the hidden `/darkroom` gallery.

The app this is meant for lives on your machine and is not in this repo yet, so
everything here is written to drop into an existing Next.js App Router project.
It also runs standalone, so you can see it working before you merge anything.

## Try it standalone

```bash
npm install
mkdir -p scans/my-first-roll        # drop a few scans in
npm run photos:ingest
npm run dev                         # then open /darkroom
```

## Merging into your app

Copy these across:

| File | What it is |
| --- | --- |
| `src/photos/types.ts` | The roll and frame model |
| `src/photos/manifest.ts` | Date parsing, roll inheritance, filter facets |
| `src/app/darkroom/page.tsx` | The route. Server component, loads the manifest |
| `src/app/darkroom/DarkroomGallery.tsx` | Contact sheet, gallery, filters, lightbox |
| `src/app/darkroom/darkroom.module.css` | Scoped styling |
| `scripts/ingest-photos.mjs` | The ingest tool |

Then:

1. Add `sharp` to your devDependencies and the three `photos:*` scripts from
   `package.json`.
2. Make sure your `tsconfig.json` maps `@/*` to `./src/*`, or rewrite the two
   `@/photos/...` imports to relative paths.
3. Keep `data/photos.json` where it is. `page.tsx` reads it from
   `process.cwd()/data/photos.json`.

`src/app/layout.tsx`, `next.config.mjs` and `tsconfig.json` in this repo are
only scaffolding so it runs standalone. Your app has its own. Do not copy them.

## What the page does

**Contact sheet** is the default view: a uniform grid, in shooting order, with
frame numbers, each frame fitted rather than cropped so a 6x6 and a 35mm frame
keep their real shape. It is how you read a roll.

**Gallery** lays the same frames out in justified full-width rows at their true
aspect ratios, in the same order.

Both filter by roll, year, place and tag, with live counts. The lightbox shows
the frame's inherited roll metadata and moves with the arrow keys.

## The one file that matters

`data/photos.json` holds everything you typed by hand. Derivatives regenerate
from your masters in a minute; that metadata does not exist anywhere else.
It is committed on purpose. Back it up like it matters, because it does.

Full detail, including the pipeline tradeoffs and how the ingest merge works,
is in [`docs/PHOTO-WORKFLOW.md`](docs/PHOTO-WORKFLOW.md).
