import type { Metadata } from 'next';
import fs from 'node:fs/promises';
import path from 'node:path';

import { buildFacets, resolveFrames, sortFrames } from '@/photos/manifest';
import type { PhotoManifest } from '@/photos/types';

import DarkroomGallery from './DarkroomGallery';
import styles from './darkroom.module.css';

/**
 * Unlisted, not secret. Keeps the page out of search engines and AI crawlers,
 * but anyone with the URL can open it. If it ever needs to be truly private,
 * put real auth in front of it; meta tags are a request, not a lock.
 */
export const metadata: Metadata = {
  title: 'Darkroom',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

async function loadManifest(): Promise<PhotoManifest | null> {
  const file = path.join(process.cwd(), 'data', 'photos.json');
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as PhotoManifest;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export default async function DarkroomPage() {
  const manifest = await loadManifest();

  if (!manifest) {
    return (
      <main className={styles.empty}>
        <h1>Darkroom</h1>
        <p>
          No manifest yet. Drop your scans into <code>scans/</code>, one folder
          per roll, then run <code>npm run photos:ingest</code>.
        </p>
      </main>
    );
  }

  const frames = sortFrames(resolveFrames(manifest));
  const facets = buildFacets(frames);

  return (
    <DarkroomGallery
      frames={frames}
      facets={facets}
      rolls={manifest.rolls}
    />
  );
}
