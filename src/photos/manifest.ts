import type {
  FuzzyDate,
  Frame,
  PhotoManifest,
  ResolvedFrame,
  Roll,
} from './types';

/**
 * Parses 'YYYY', 'YYYY-MM' or 'YYYY-MM-DD' into a sortable key and a label.
 * Returns null for anything it does not recognize, rather than guessing.
 */
export function parseFuzzyDate(
  value: FuzzyDate | undefined,
): { year: number; month: number | null; day: number | null; sortKey: string; label: string } | null {
  if (!value) return null;
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(value.trim());
  if (!m) return null;

  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : null;
  const day = m[3] ? Number(m[3]) : null;
  if (month !== null && (month < 1 || month > 12)) return null;
  if (day !== null && (day < 1 || day > 31)) return null;

  // Undated-within-a-year sorts to the start of that year.
  const sortKey = `${m[1]}-${m[2] ?? '00'}-${m[3] ?? '00'}`;

  const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  let label = String(year);
  if (month !== null) label = `${MONTHS[month - 1]} ${year}`;
  if (month !== null && day !== null) label = `${MONTHS[month - 1]} ${day}, ${year}`;

  return { year, month, day, sortKey, label };
}

export function formatFuzzyDate(value: FuzzyDate | undefined): string {
  return parseFuzzyDate(value)?.label ?? 'Date unknown';
}

/** Describes a roll in one line: "Portra 400 · Hasselblad 500C/M · 120". */
export function describeRoll(roll: Roll): string {
  const parts = [roll.stock, roll.camera, roll.format].filter(Boolean);
  if (roll.shotAtIso && roll.iso && roll.shotAtIso !== roll.iso) {
    const stops = Math.log2(roll.shotAtIso / roll.iso);
    const rounded = Math.round(stops * 10) / 10;
    parts.push(`${rounded > 0 ? 'pushed' : 'pulled'} ${Math.abs(rounded)} stop${Math.abs(rounded) === 1 ? '' : 's'}`);
  }
  return parts.join(' · ');
}

/**
 * Joins frames to their rolls and resolves inherited metadata.
 * Hidden rolls and hidden frames are dropped. Orphan frames (a roll that was
 * removed from rolls.json) are dropped too rather than rendered rollless.
 */
export function resolveFrames(manifest: PhotoManifest): ResolvedFrame[] {
  const rollsById = new Map(manifest.rolls.map((r) => [r.id, r]));

  const resolved: ResolvedFrame[] = [];
  for (const frame of manifest.frames) {
    if (frame.hidden) continue;
    const roll = rollsById.get(frame.rollId);
    if (!roll || roll.hidden) continue;

    const effectiveShotOn = frame.shotOn ?? roll.shotOn;
    resolved.push({
      ...frame,
      roll,
      effectivePlaces: frame.places ?? roll.places ?? [],
      // Frame tags add to the roll's rather than replacing them.
      effectiveTags: dedupe([...(roll.tags ?? []), ...(frame.tags ?? [])]),
      effectiveShotOn,
      year: parseFuzzyDate(effectiveShotOn)?.year ?? null,
    });
  }
  return resolved;
}

/** Newest first, undated frames last, frames within a roll in shooting order. */
export function sortFrames(frames: ResolvedFrame[]): ResolvedFrame[] {
  return [...frames].sort((a, b) => {
    const ak = parseFuzzyDate(a.effectiveShotOn)?.sortKey;
    const bk = parseFuzzyDate(b.effectiveShotOn)?.sortKey;
    if (ak && bk && ak !== bk) return bk.localeCompare(ak);
    if (ak && !bk) return -1;
    if (!ak && bk) return 1;
    if (a.rollId !== b.rollId) return a.rollId.localeCompare(b.rollId);
    if (a.frameNo !== null && b.frameNo !== null) return a.frameNo - b.frameNo;
    return a.id.localeCompare(b.id);
  });
}

export interface FacetCounts {
  rolls: Array<{ id: string; label: string; count: number }>;
  places: Array<{ value: string; count: number }>;
  years: Array<{ value: number; count: number }>;
  tags: Array<{ value: string; count: number }>;
  undatedCount: number;
}

/** Builds the filter chips, counting only what is actually visible. */
export function buildFacets(frames: ResolvedFrame[]): FacetCounts {
  const rolls = new Map<string, { label: string; count: number }>();
  const places = new Map<string, number>();
  const years = new Map<number, number>();
  const tags = new Map<string, number>();
  let undatedCount = 0;

  for (const f of frames) {
    const existing = rolls.get(f.rollId);
    if (existing) existing.count += 1;
    else rolls.set(f.rollId, { label: f.roll.title ?? f.rollId, count: 1 });

    for (const p of f.effectivePlaces) places.set(p, (places.get(p) ?? 0) + 1);
    for (const t of f.effectiveTags) tags.set(t, (tags.get(t) ?? 0) + 1);
    if (f.year === null) undatedCount += 1;
    else years.set(f.year, (years.get(f.year) ?? 0) + 1);
  }

  const byCountThenName = <T extends { count: number; name: string }>(a: T, b: T) =>
    b.count - a.count || a.name.localeCompare(b.name);

  return {
    rolls: [...rolls.entries()]
      .map(([id, v]) => ({ id, label: v.label, count: v.count, name: v.label }))
      .sort(byCountThenName)
      .map(({ id, label, count }) => ({ id, label, count })),
    places: [...places.entries()]
      .map(([value, count]) => ({ value, count, name: value }))
      .sort(byCountThenName)
      .map(({ value, count }) => ({ value, count })),
    tags: [...tags.entries()]
      .map(([value, count]) => ({ value, count, name: value }))
      .sort(byCountThenName)
      .map(({ value, count }) => ({ value, count })),
    // Years read best newest-first, not by count.
    years: [...years.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.value - a.value),
    undatedCount,
  };
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}
