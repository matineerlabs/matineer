import theaters from '../data/amc_theaters.json';
import type { MovieResponse } from '../types/schemas';
import { resolveTheaterId } from './theaterAliases';

const SHOWTIMES_PATH_REGEX = /^\/movie-theatres\/[^/]+\/([^/]+)\/showtimes(?:\/|$)/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const THEATER_BY_ID = new Map<string, { id: string; name?: string }>(
  (theaters as Array<{ id: string; name?: string }>).map((t) => [t.id, t])
);

export interface AmcPageContext {
  theaterId: string;
  theaterName: string;
  dateStr: string;
  showtimesUrl: string;
  amcFiltersActive: boolean;
}

export function isAmcShowtimesPath(pathname: string): boolean {
  return SHOWTIMES_PATH_REGEX.test(pathname);
}

function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function humanizeSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => (part.toLowerCase() === 'amc' ? 'AMC' : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

function getSelectedOptionText(select: HTMLSelectElement | null): string | undefined {
  if (!select) return undefined;
  const selected = select.selectedOptions?.[0] ?? select.options?.[select.selectedIndex];
  const text = selected?.textContent?.trim();
  return text || undefined;
}

export function extractAmcPageContext(
  doc: Document,
  loc: Pick<Location, 'pathname' | 'search' | 'href'> = window.location
): AmcPageContext {
  const pathMatch = loc.pathname.match(SHOWTIMES_PATH_REGEX);
  const theatreSelect = doc.querySelector<HTMLSelectElement>(
    'form#showtime-result-filters select[name="theatre"]'
  );
  const rawSlug = pathMatch?.[1] || theatreSelect?.value || '';
  const theaterId = rawSlug ? resolveTheaterId(rawSlug) : '';

  const catalogTheater = theaterId ? THEATER_BY_ID.get(theaterId) : undefined;
  const theaterName =
    getSelectedOptionText(theatreSelect) ||
    catalogTheater?.name ||
    (theaterId ? humanizeSlug(theaterId) : 'AMC Theatre');

  const queryDate = new URLSearchParams(loc.search).get('date');
  const dateSelect = doc.querySelector<HTMLSelectElement>(
    'form#showtime-result-filters select[name="date"]'
  );
  const selectDateVal = dateSelect?.value?.trim() || '';

  let dateStr: string;
  if (queryDate && DATE_REGEX.test(queryDate)) {
    dateStr = queryDate;
  } else if (selectDateVal && DATE_REGEX.test(selectDateVal)) {
    dateStr = selectDateVal;
  } else {
    dateStr = getLocalTodayStr();
  }

  const movieVal =
    doc
      .querySelector<HTMLSelectElement>('form#showtime-result-filters select[name="movie"]')
      ?.value?.trim() || '';
  const premiumVal =
    doc
      .querySelector<HTMLSelectElement>('form#showtime-result-filters select[name="premiumOffering"]')
      ?.value?.trim() || '';

  const isNonDefaultFilter = (val: string) => Boolean(val) && val.toLowerCase() !== 'all';
  const amcFiltersActive = isNonDefaultFilter(movieVal) || isNonDefaultFilter(premiumVal);

  return {
    theaterId,
    theaterName,
    dateStr,
    showtimesUrl: loc.href,
    amcFiltersActive,
  };
}

export function isAmcResultsLoading(doc: Document): boolean {
  return Boolean(
    doc.querySelector('#showtime-results [role="status"][aria-label="Loading"]') ||
      doc.querySelector('dialog[open][aria-label="Loading" i]') ||
      doc.querySelector('.loading-backdrop[role="status"]')
  );
}

export function computeShowtimesFingerprint(params: {
  theaterId: string;
  dateStr: string;
  movies: MovieResponse[];
  amcFiltersActive: boolean;
}): string {
  const movieParts = params.movies
    .map((movie) => {
      const formats = Object.entries(movie.showings_by_format || {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([fmt, showings]) => {
          const times = showings.map((s) => s.time).sort().join(',');
          return `${fmt}:${times}`;
        })
        .join(';');
      return `${movie.title}[${formats}]`;
    })
    .sort()
    .join('||');
  return `${params.theaterId}|${params.dateStr}|${params.amcFiltersActive ? 1 : 0}|${movieParts}`;
}

function applyReactSelectValue(select: HTMLSelectElement, nextValue: string): void {
  const prevValue = select.value;
  const nativeSetter = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    'value'
  )?.set;
  if (nativeSetter) {
    nativeSetter.call(select, nextValue);
  } else {
    select.value = nextValue;
  }

  // Reset React's internal value tracker if accessible so controlled onChange fires
  const tracker = (select as unknown as { _valueTracker?: { setValue?: (v: string) => void } })
    ._valueTracker;
  if (tracker && typeof tracker.setValue === 'function') {
    tracker.setValue(prevValue);
  }

  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

export function tryFastPathDateSelectSwitch(
  doc: Document,
  targetDateStr: string,
  todayStr: string = getLocalTodayStr()
): boolean {
  const dateSelect = doc.querySelector<HTMLSelectElement>(
    'form#showtime-result-filters select[name="date"]'
  );
  if (!dateSelect || !targetDateStr) return false;

  const options = Array.from(dateSelect.options || []);
  let matchedValue: string | null = null;

  if (options.some((opt) => opt.value === targetDateStr)) {
    matchedValue = targetDateStr;
  } else if (targetDateStr === todayStr && options.some((opt) => opt.value === '')) {
    matchedValue = '';
  }

  if (matchedValue === null) return false;

  applyReactSelectValue(dateSelect, matchedValue);
  return true;
}

export function tryFastPathTheaterSelectSwitch(
  doc: Document,
  targetTheaterId: string
): boolean {
  const theatreSelect = doc.querySelector<HTMLSelectElement>(
    'form#showtime-result-filters select[name="theatre"]'
  );
  if (!theatreSelect || !targetTheaterId) return false;

  const normalizedTarget = resolveTheaterId(targetTheaterId);
  const options = Array.from(theatreSelect.options || []);
  const matchedOption = options.find((opt) => {
    const val = (opt.value || '').trim();
    if (!val || val === 'change-location') return false;
    return val === targetTheaterId || resolveTheaterId(val) === normalizedTarget;
  });

  if (!matchedOption) return false;

  applyReactSelectValue(theatreSelect, matchedOption.value);
  return true;
}
