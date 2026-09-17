'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { describeRoll, formatFuzzyDate } from '@/photos/manifest';
import type { FacetCounts } from '@/photos/manifest';
import type { ResolvedFrame, Roll } from '@/photos/types';

import styles from './darkroom.module.css';

type ViewMode = 'sheet' | 'gallery';

/** Target row height in gallery view; actual rows flex around it. */
const TARGET_ROW_HEIGHT = 300;
const ROW_GAP = 8;

/**
 * Packs frames into full-width rows at their true aspect ratios, in order.
 *
 * CSS multi-column would be less code, but it flows top-to-bottom per column,
 * so frame 3 can end up above frame 1. For a chronological archive that is
 * wrong, and it desyncs the lightbox arrows from what you see on screen.
 */
function justifyRows(
  frames: ResolvedFrame[],
  containerWidth: number,
): Array<{ frames: ResolvedFrame[]; height: number }> {
  if (containerWidth <= 0) return [];

  const rows: Array<{ frames: ResolvedFrame[]; height: number }> = [];
  let row: ResolvedFrame[] = [];
  let aspectSum = 0;

  for (const frame of frames) {
    // A zero or missing aspect would divide by zero below.
    const aspect = frame.aspect > 0 ? frame.aspect : 1;
    row.push(frame);
    aspectSum += aspect;

    const gaps = ROW_GAP * (row.length - 1);
    if (aspectSum * TARGET_ROW_HEIGHT + gaps >= containerWidth) {
      rows.push({ frames: row, height: (containerWidth - gaps) / aspectSum });
      row = [];
      aspectSum = 0;
    }
  }

  if (row.length > 0) {
    const gaps = ROW_GAP * (row.length - 1);
    // A trailing row of one wide frame should not stretch to full width.
    rows.push({
      frames: row,
      height: Math.min(TARGET_ROW_HEIGHT, (containerWidth - gaps) / aspectSum),
    });
  }
  return rows;
}

/**
 * Measures an element that may mount later than the component.
 *
 * A plain ref plus a mount effect does not work here: the gallery container
 * only exists once you switch away from the contact sheet, so at mount time
 * the ref is still null and the width would stay 0 forever. A callback ref
 * fires whenever the node attaches or detaches, which is exactly the signal.
 */
function useContainerWidth<T extends HTMLElement>() {
  const [width, setWidth] = useState(0);
  const observerRef = useRef<ResizeObserver | null>(null);

  const ref = useCallback((el: T | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (el === null) return;

    setWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    observerRef.current = observer;
  }, []);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return [ref, width] as const;
}

interface Filters {
  roll: string | null;
  place: string | null;
  year: number | null;
  tag: string | null;
  favoritesOnly: boolean;
}

const NO_FILTERS: Filters = {
  roll: null, place: null, year: null, tag: null, favoritesOnly: false,
};

interface Props {
  frames: ResolvedFrame[];
  facets: FacetCounts;
  rolls: Roll[];
}

export default function DarkroomGallery({ frames, facets }: Props) {
  // Contact sheet is the default because it is how you actually read a roll:
  // every frame at the same size, in shooting order, numbered.
  const [view, setView] = useState<ViewMode>('sheet');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [gridRef, gridWidth] = useContainerWidth<HTMLDivElement>();

  const visible = useMemo(() => frames.filter((f) => (
    (filters.roll === null || f.rollId === filters.roll)
    && (filters.place === null || f.effectivePlaces.includes(filters.place))
    && (filters.year === null || f.year === filters.year)
    && (filters.tag === null || f.effectiveTags.includes(filters.tag))
    && (!filters.favoritesOnly || f.favorite === true)
  )), [frames, filters]);

  const lightboxIndex = lightboxId === null
    ? -1
    : visible.findIndex((f) => f.id === lightboxId);
  const current = lightboxIndex >= 0 ? visible[lightboxIndex] : null;

  const step = useCallback((delta: number) => {
    setLightboxId((id) => {
      if (id === null) return null;
      const i = visible.findIndex((f) => f.id === id);
      if (i < 0) return null;
      // Wraps, so a roll loops rather than dead-ending at frame 36.
      const next = (i + delta + visible.length) % visible.length;
      return visible[next].id;
    });
  }, [visible]);

  useEffect(() => {
    if (current === null) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxId(null);
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [current, step]);

  // A filter change can drop the open frame out of the visible set.
  useEffect(() => {
    if (lightboxId !== null && lightboxIndex < 0) setLightboxId(null);
  }, [lightboxId, lightboxIndex]);

  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((f) => ({ ...f, [key]: f[key] === value ? NO_FILTERS[key] : value }));
  };

  const activeCount = Object.entries(filters)
    .filter(([k, v]) => v !== NO_FILTERS[k as keyof Filters]).length;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Darkroom</h1>
        <p className={styles.subtitle}>
          {frames.length} frame{frames.length === 1 ? '' : 's'} across{' '}
          {facets.rolls.length} roll{facets.rolls.length === 1 ? '' : 's'}
          {facets.undatedCount > 0 && ` · ${facets.undatedCount} undated`}
        </p>
      </header>

      <div className={styles.controls}>
        <div className={styles.viewToggle} role="group" aria-label="View mode">
          <button
            type="button"
            onClick={() => setView('sheet')}
            aria-pressed={view === 'sheet'}
            className={view === 'sheet' ? styles.toggleActive : styles.toggle}
          >
            Contact sheet
          </button>
          <button
            type="button"
            onClick={() => setView('gallery')}
            aria-pressed={view === 'gallery'}
            className={view === 'gallery' ? styles.toggleActive : styles.toggle}
          >
            Gallery
          </button>
        </div>

        {activeCount > 0 && (
          <button
            type="button"
            className={styles.clear}
            onClick={() => setFilters(NO_FILTERS)}
          >
            Clear filters ({activeCount})
          </button>
        )}
      </div>

      <FacetRow label="Rolls">
        {facets.rolls.map((r) => (
          <Chip
            key={r.id}
            active={filters.roll === r.id}
            count={r.count}
            onClick={() => set('roll', r.id)}
          >
            {r.label}
          </Chip>
        ))}
      </FacetRow>

      {facets.years.length > 0 && (
        <FacetRow label="Years">
          {facets.years.map((y) => (
            <Chip
              key={y.value}
              active={filters.year === y.value}
              count={y.count}
              onClick={() => set('year', y.value)}
            >
              {y.value}
            </Chip>
          ))}
        </FacetRow>
      )}

      {facets.places.length > 0 && (
        <FacetRow label="Places">
          {facets.places.map((p) => (
            <Chip
              key={p.value}
              active={filters.place === p.value}
              count={p.count}
              onClick={() => set('place', p.value)}
            >
              {p.value}
            </Chip>
          ))}
        </FacetRow>
      )}

      {facets.tags.length > 0 && (
        <FacetRow label="Tags">
          {facets.tags.map((t) => (
            <Chip
              key={t.value}
              active={filters.tag === t.value}
              count={t.count}
              onClick={() => set('tag', t.value)}
            >
              {t.value}
            </Chip>
          ))}
        </FacetRow>
      )}

      {visible.length === 0 ? (
        <p className={styles.noResults}>Nothing matches those filters.</p>
      ) : view === 'sheet' ? (
        <div className={styles.sheet}>
          {visible.map((frame) => (
            <FrameCell
              key={frame.id}
              frame={frame}
              view="sheet"
              onOpen={() => setLightboxId(frame.id)}
            />
          ))}
        </div>
      ) : (
        <div ref={gridRef} className={styles.gallery}>
          {/*
            Rows are computed after mount, once the container width is known.
            That is fine here because contact sheet is the server-rendered
            default, so the page never ships an empty grid.
          */}
          {justifyRows(visible, gridWidth).map((row, i) => (
            <div
              // Rows are positional, so the index is the only stable key.
              // eslint-disable-next-line react/no-array-index-key
              key={i}
              className={styles.row}
              style={{ height: `${row.height}px` }}
            >
              {row.frames.map((frame) => (
                <FrameCell
                  key={frame.id}
                  frame={frame}
                  view="gallery"
                  width={row.height * (frame.aspect > 0 ? frame.aspect : 1)}
                  onOpen={() => setLightboxId(frame.id)}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {current && (
        <Lightbox
          frame={current}
          position={lightboxIndex + 1}
          total={visible.length}
          onClose={() => setLightboxId(null)}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
        />
      )}
    </main>
  );
}

/**
 * One frame in either layout.
 *
 * Contact sheet uses a fixed square cell with the image fitted inside, so a
 * 6x6 and a 35mm frame sit on the same baseline while each keeps its true
 * shape. Cropping them to a common square would hide the composition, which is
 * the one thing a proof sheet exists to show.
 */
function FrameCell({
  frame, view, width, onOpen,
}: {
  frame: ResolvedFrame;
  view: ViewMode;
  width?: number;
  onOpen: () => void;
}) {
  const label = frame.caption
    ?? [
      frame.frameNo === null ? 'Frame' : `Frame ${frame.frameNo}`,
      'from',
      frame.roll.title ?? frame.rollId,
    ].join(' ');

  return (
    <button
      type="button"
      className={styles.cell}
      onClick={onOpen}
      aria-label={label}
      style={view === 'gallery' && width ? { width: `${width}px` } : undefined}
    >
      <span
        className={styles.frameBox}
        // Reserves exact space before the image decodes, so nothing reflows.
        style={view === 'sheet' ? { aspectRatio: '1 / 1' } : undefined}
      >
        <img
          src={frame.thumb}
          alt={frame.caption ?? ''}
          width={frame.width}
          height={frame.height}
          loading="lazy"
          decoding="async"
          className={styles.img}
          style={frame.blurDataURL
            ? { backgroundImage: `url(${frame.blurDataURL})` }
            : undefined}
        />
      </span>
      {view === 'sheet' && frame.frameNo !== null && (
        <span className={styles.frameNo}>{frame.frameNo}</span>
      )}
    </button>
  );
}

function FacetRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className={styles.facetRow}>
      <h2 className={styles.facetLabel}>{label}</h2>
      <div className={styles.chips}>{children}</div>
    </section>
  );
}

function Chip({
  active, count, onClick, children,
}: {
  active: boolean; count: number; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={active ? styles.chipActive : styles.chip}
    >
      {children}
      <span className={styles.chipCount}>{count}</span>
    </button>
  );
}

function Lightbox({
  frame, position, total, onClose, onPrev, onNext,
}: {
  frame: ResolvedFrame;
  position: number;
  total: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const { roll } = frame;
  const details: Array<[string, string]> = [];
  if (roll.stock) details.push(['Film', roll.stock]);
  if (roll.camera) details.push(['Camera', roll.camera]);
  if (roll.lens) details.push(['Lens', roll.lens]);
  if (roll.format) details.push(['Format', roll.format]);
  if (roll.process) details.push(['Process', roll.process]);
  if (roll.developedBy) {
    details.push(['Developed', roll.developedBy === 'home' ? 'Home' : roll.developedBy]);
  }
  if (frame.effectivePlaces.length) details.push(['Place', frame.effectivePlaces.join(', ')]);
  details.push(['Shot', formatFuzzyDate(frame.effectiveShotOn)]);

  return (
    <div
      className={styles.lightbox}
      role="dialog"
      aria-modal="true"
      aria-label={frame.caption ?? 'Photo'}
      // Backdrop click closes; clicks inside the figure are stopped below.
      onClick={onClose}
    >
      <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
        &times;
      </button>
      <button
        type="button"
        className={styles.prev}
        onClick={(e) => { e.stopPropagation(); onPrev(); }}
        aria-label="Previous frame"
      >
        &#8249;
      </button>
      <button
        type="button"
        className={styles.next}
        onClick={(e) => { e.stopPropagation(); onNext(); }}
        aria-label="Next frame"
      >
        &#8250;
      </button>

      <figure className={styles.figure} onClick={(e) => e.stopPropagation()}>
        <img
          src={frame.src}
          alt={frame.caption ?? ''}
          width={frame.width}
          height={frame.height}
          className={styles.fullImage}
        />
        <figcaption className={styles.caption}>
          <div className={styles.captionMain}>
            <strong>{frame.caption ?? roll.title ?? roll.id}</strong>
            <span className={styles.counter}>
              {frame.frameNo !== null && `Frame ${frame.frameNo} · `}
              {position} of {total}
            </span>
          </div>
          <div className={styles.captionMeta}>{describeRoll(roll)}</div>
          <dl className={styles.details}>
            {details.map(([k, v]) => (
              <div key={k} className={styles.detail}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {roll.notes && <p className={styles.notes}>{roll.notes}</p>}
        </figcaption>
      </figure>
    </div>
  );
}
