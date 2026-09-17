import type { Metadata } from 'next';

/**
 * Deliberately bare. This repository currently serves one unlisted page, and
 * the root exists only so the site does not answer with a framework 404, which
 * reads as broken. It links to nothing: advertising /darkroom here would undo
 * the point of keeping it unlisted.
 */
export const metadata: Metadata = {
  title: 'Willicia',
  robots: { index: false, follow: false },
};

export default function HomePage() {
  return (
    <main
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        margin: 0,
        color: '#4a4a46',
        font: '400 0.95rem/1.5 ui-sans-serif, system-ui, sans-serif',
        letterSpacing: '0.02em',
      }}
    >
      Willicia
    </main>
  );
}
