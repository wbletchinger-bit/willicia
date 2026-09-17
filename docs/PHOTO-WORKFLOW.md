# Film photo workflow

How scans get from a shoebox of negatives to the hidden `/darkroom` page.

## Why the roll is the unit

Film scans have no EXIF. No capture date, no GPS, no camera body, no exposure.
A scanner writes only its own scan date, which can be years after the shutter
fired, so treating file timestamps as capture dates produces an archive that is
confidently wrong.

What film does have is the roll. One roll is one stock, one camera, one
development session, and usually one place and one narrow window of time.
Describe the roll once and every frame on it inherits that description. Typing
metadata 36 times per roll is how photo archives die half-finished; typing it
once per roll is a job you will actually complete.

Frame-level fields exist, but only to override the roll where a frame genuinely
differs.

## The pipeline, and why this one

You asked for the tradeoffs before picking. Here they are.

| Approach | Repo size | Deploy | Good for |
| --- | --- | --- | --- |
| **Commit derivatives** (chosen) | ~200-400 KB per frame | Static, nothing to run | Up to a few thousand frames |
| Commit masters | 50-200 MB per 120 TIFF | Painful clones forever | Nothing. Do not do this |
| Object storage (S3/R2) | Manifest only | Needs credentials + upload step | Ten thousand frames and up |
| Build-time ingest | Nothing committed | Needs sharp on the build box | Teams, CI-driven sites |

The setup here commits the **web derivatives** and the **manifest**, and ignores
the **masters**:

- `scans/` is gitignored. Those are your originals, they belong on disk and in
  whatever backup you already trust, not in git history where they are immortal.
- `public/photos/` is committed. These are 2400px JPEGs, a couple hundred KB
  each. Committing them means the server just pulls and rebuilds: no upload
  step, no credentials, and no third-party account that can disappear. See
  [`DEPLOY.md`](DEPLOY.md) for the container setup.
- `data/photos.json` is committed, and it is the important one. Derivatives can
  be regenerated from the masters at any time. Your hand-typed metadata - which
  roll this was, what you shot it on, where you were standing - exists nowhere
  else in the world. Treat that file as the archive.

When the repo gets uncomfortable (call it somewhere past a few thousand
frames), the migration is small: upload `public/photos/` to R2 or S3, prefix
`src` and `thumb` in the manifest with the bucket URL, and nothing else in the
app changes.

## Folder layout

One folder per roll. The folder name becomes the roll id.

```
scans/
  2024-06-portra400-hasselblad/
    frame-01.tif
    frame-02.tif
  1999-summer-hp5-leica/
    roll042_001.tif
    keepers/
      roll042_017.tif     <- subfolders are fine, all of it is one roll
  stray-scan.tif          <- loose files land in a roll called "unsorted"
```

The ingest script reads what it can from the folder name, purely to save you
typing. A leading `2024-06` becomes `shotOn: "2024-06"`. Words like `portra`,
`hp5` or `velvia` set the process to C-41, B&W or E-6. These are seeds for a
**new** roll only. Once a roll exists in the manifest, ingest never touches its
metadata again.

## Running it

```bash
npm run photos:check      # dry run, reports what it would do
npm run photos:ingest     # build derivatives, merge the manifest
npm run photos:rebuild    # force-rebuild every derivative
```

Ingest is **incremental** and it **merges**. Re-running it after adding one new
roll rebuilds only that roll. Everything you typed into `data/photos.json`
survives every run. Only derived fields - dimensions, byte size, derivative
paths - get rewritten, and those are rewritten from what is actually on disk, so
a mangled entry heals itself on the next run.

## Filling in metadata

After an ingest, the script prints which rolls are new. Open
`data/photos.json` and fill them in:

```json
{
  "id": "2024-06-portra400-hasselblad",
  "title": "Prospect Park, June",
  "stock": "Kodak Portra 400",
  "iso": 400,
  "camera": "Hasselblad 500C/M",
  "lens": "80mm f/2.8 Planar",
  "format": "120",
  "process": "C-41",
  "developedBy": "home",
  "developedOn": "2024-06-22",
  "shotOn": "2024-06",
  "places": ["Brooklyn", "Prospect Park"],
  "tags": ["trees"],
  "notes": "First tank of C-41 at home."
}
```

Dates are deliberately fuzzy: `"1999"`, `"1999-08"` and `"1999-08-14"` are all
valid. Record the precision you actually have. A roll you can only place in a
decade gets no `shotOn` at all and shows up under "undated", which is an honest
answer and a better one than a made-up date.

`shotAtIso` records a push or pull. Set `iso: 400` and `shotAtIso: 1600` and
the lightbox works out "pushed 2 stops" on its own.

`hidden: true` on a roll or a frame drops it from the gallery without deleting
anything.

## How hidden is hidden

`/darkroom` is unlisted, not secret:

- It is not linked from any navigation.
- It sends `noindex, nofollow, nocache`, plus `noimageindex` for Googlebot so
  the scans themselves stay out of image search.
- It is deliberately **not** in `robots.txt`. A `Disallow: /darkroom` line is a
  public file announcing that the path exists, which is the opposite of what
  unlisted means.

Anyone who has the URL can open it, and anyone they forward it to can too. If
that stops being acceptable, put real auth in front of the route. Meta tags are
a polite request to well-behaved crawlers, not a lock.
