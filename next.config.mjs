/** @type {import('next').NextConfig} */
export default {
  /*
   * Emits .next/standalone with a self-contained server.js and only the
   * node_modules it actually reaches, which is what the runtime image copies.
   * Without this the image would need the full dependency tree.
   */
  output: 'standalone',

  // The gallery serves pre-sized derivatives straight from public/ rather than
  // next/image, so the runtime never needs sharp. Ingest runs on your machine.
  poweredByHeader: false,
};
