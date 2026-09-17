/**
 * Willicia photo model.
 *
 * Film scans carry no capture metadata: no EXIF, no GPS, no timestamp. What a
 * scanner writes is the *scan* date, which can be years after the shutter fired.
 * So nothing here is auto-discovered except pixel geometry and file facts.
 *
 * The unit of organization is the ROLL, not the frame. One roll is one stock,
 * one camera, one development session, and usually one place and one narrow
 * window of time. Describe the roll once and ~36 frames inherit it for free.
 * Frame-level fields exist only to override the roll where a frame differs.
 */

export type FilmFormat = '35mm' | '120' | '220' | '4x5' | '8x10' | 'other';

export type Process = 'C-41' | 'E-6' | 'B&W' | 'ECN-2' | 'unknown';

/**
 * A fuzzy date. Film dating is honest guesswork, so precision is explicit:
 * 'YYYY' | 'YYYY-MM' | 'YYYY-MM-DD'. Anything unknown is simply absent.
 */
export type FuzzyDate = string;

export interface Roll {
  /** Stable slug, derived from the scans folder name. Never rewritten by ingest. */
  id: string;
  /** Human title for the roll. Falls back to the id when absent. */
  title?: string;
  /** e.g. "Kodak Portra 400", "Ilford HP5 Plus". */
  stock?: string;
  /** Box speed. */
  iso?: number;
  /** Speed actually shot at, when pushed or pulled. */
  shotAtIso?: number;
  format?: FilmFormat;
  camera?: string;
  lens?: string;
  process?: Process;
  /** "home" for your own C-41 tank, otherwise the lab name. */
  developedBy?: string;
  developedOn?: FuzzyDate;
  /** Best guess at when the roll was SHOT, which is the date that matters. */
  shotOn?: FuzzyDate;
  places?: string[];
  tags?: string[];
  notes?: string;
  /** Omit the whole roll from the gallery without deleting anything. */
  hidden?: boolean;
}

export interface Frame {
  id: string;
  rollId: string;
  /** Frame number on the roll, parsed from the filename when it is there. */
  frameNo: number | null;

  // --- Derived by the ingest script. Hand edits here get overwritten. ---
  /** Web-sized derivative, app-root relative. */
  src: string;
  /** Contact-sheet sized derivative. */
  thumb: string;
  width: number;
  height: number;
  /** width / height. 1.0 for 6x6, ~1.5 for 35mm, ~1.25 for 645. */
  aspect: number;
  /** Tiny inline JPEG for a smooth load-in. */
  blurDataURL?: string;
  bytes: number;
  /** Source file mtime. This is the SCAN date, NOT the capture date. */
  scannedAt?: string;
  /** Relative path of the original, so you can always find the master file. */
  sourcePath: string;

  // --- Yours to edit. Preserved across re-ingests. ---
  caption?: string;
  /** Overrides the roll's places for this frame only. */
  places?: string[];
  tags?: string[];
  /** Overrides the roll's shotOn for this frame only. */
  shotOn?: FuzzyDate;
  favorite?: boolean;
  hidden?: boolean;
}

export interface PhotoManifest {
  /** Schema version, so future ingest runs can migrate safely. */
  version: 1;
  generatedAt: string;
  rolls: Roll[];
  frames: Frame[];
}

/** A frame with its roll's metadata resolved in, for rendering. */
export interface ResolvedFrame extends Frame {
  roll: Roll;
  /** Frame places if set, else roll places. */
  effectivePlaces: string[];
  effectiveTags: string[];
  effectiveShotOn?: FuzzyDate;
  /** Four-digit year pulled off effectiveShotOn, or null when undated. */
  year: number | null;
}
