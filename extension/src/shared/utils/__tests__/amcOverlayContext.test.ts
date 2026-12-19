import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  computeShowtimesFingerprint,
  extractAmcPageContext,
  isAmcResultsLoading,
  isAmcShowtimesPath,
  tryFastPathDateSelectSwitch,
  tryFastPathTheaterSelectSwitch,
} from '../amcOverlayContext';

describe('amcOverlayContext', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('isAmcShowtimesPath', () => {
    it('matches AMC showtimes routes with or without trailing slash', () => {
      expect(isAmcShowtimesPath('/movie-theatres/denver/amc-westminster-promenade-24/showtimes')).toBe(true);
      expect(isAmcShowtimesPath('/movie-theatres/new-york/amc-lincoln-square-13/showtimes/')).toBe(true);
    });

    it('rejects non-showtimes AMC routes', () => {
      expect(isAmcShowtimesPath('/')).toBe(false);
      expect(isAmcShowtimesPath('/movies/dune-part-two')).toBe(false);
      expect(isAmcShowtimesPath('/movie-theatres/denver/amc-westminster-promenade-24')).toBe(false);
    });
  });

  describe('extractAmcPageContext', () => {
    it('extracts theater, date from query param, and active filter flags', () => {
      const doc = new DOMParser().parseFromString(
        `
        <html><body>
          <header>
            <form id="showtime-result-filters">
              <select name="theatre">
                <option value="amc-westminster-promenade-24" selected>AMC Westminster Promenade 24</option>
              </select>
              <select name="date">
                <option value="">Today</option>
                <option value="2026-12-20">Sun Dec 20</option>
              </select>
              <select name="movie">
                <option value="">All Movies</option>
                <option value="wicked" selected>Wicked</option>
              </select>
              <select name="premiumOffering">
                <option value="" selected>All Formats</option>
              </select>
            </form>
          </header>
        </body></html>
      `,
        'text/html'
      );

      const ctx = extractAmcPageContext(doc, {
        pathname: '/movie-theatres/denver/amc-westminster-promenade-24/showtimes',
        search: '?date=2026-12-20',
        href: 'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-20',
      });

      expect(ctx.theaterId).toBe('amc-westminster-promenade-24');
      expect(ctx.theaterName).toBe('AMC Westminster Promenade 24');
      expect(ctx.dateStr).toBe('2026-12-20');
      expect(ctx.amcFiltersActive).toBe(true);
    });

    it('falls back to local today when query and select date are empty, and ignores "all" filter sentinel', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 11, 17, 14, 0, 0));

      const doc = new DOMParser().parseFromString(
        `
        <html><body>
          <form id="showtime-result-filters">
            <select name="theatre">
              <option value="amc-dine-in-southlands-16" selected>AMC DINE-IN Southlands 16</option>
            </select>
            <select name="date">
              <option value="" selected>Today</option>
            </select>
            <select name="movie">
              <option value="all" selected>All Movies</option>
            </select>
            <select name="premiumOffering">
              <option value="" selected>All</option>
            </select>
          </form>
        </body></html>
      `,
        'text/html'
      );

      const ctx = extractAmcPageContext(doc, {
        pathname: '/movie-theatres/denver/amc-dine-in-southlands-16/showtimes',
        search: '',
        href: 'https://www.amctheatres.com/movie-theatres/denver/amc-dine-in-southlands-16/showtimes',
      });

      expect(ctx.theaterId).toBe('amc-dine-in-southlands-16');
      expect(ctx.dateStr).toBe('2026-12-17');
      expect(ctx.amcFiltersActive).toBe(false);
    });
  });

  describe('isAmcResultsLoading', () => {
    it('detects AMC loading skeleton inside #showtime-results and open loading dialog', () => {
      const loadingDoc = new DOMParser().parseFromString(
        `<main id="showtime-results"><div role="status" aria-label="Loading"></div></main>`,
        'text/html'
      );
      const dialogLoadingDoc = new DOMParser().parseFromString(
        `<dialog open aria-label="Loading"></dialog><main id="showtime-results"><section>Stale Movie</section></main>`,
        'text/html'
      );
      const readyDoc = new DOMParser().parseFromString(
        `<dialog aria-label="Loading"></dialog><main id="showtime-results"><section>Movie</section></main>`,
        'text/html'
      );

      expect(isAmcResultsLoading(loadingDoc)).toBe(true);
      expect(isAmcResultsLoading(dialogLoadingDoc)).toBe(true);
      expect(isAmcResultsLoading(readyDoc)).toBe(false);
    });
  });

  describe('computeShowtimesFingerprint', () => {
    it('computes distinct fingerprints when movies, showings, or filter state change', () => {
      const base = computeShowtimesFingerprint({
        theaterId: 'amc-1',
        dateStr: '2026-12-17',
        movies: [
          {
            title: 'Movie A',
            runtime_min: 120,
            runtime_str: '2h0m',
            showings_by_format: { Digital: [{ time: '1:00pm' }, { time: '4:00pm' }] },
          },
        ],
        amcFiltersActive: false,
      });

      const filtered = computeShowtimesFingerprint({
        theaterId: 'amc-1',
        dateStr: '2026-12-17',
        movies: [
          {
            title: 'Movie A',
            runtime_min: 120,
            runtime_str: '2h0m',
            showings_by_format: { Digital: [{ time: '1:00pm' }, { time: '4:00pm' }] },
          },
        ],
        amcFiltersActive: true,
      });

      expect(base).toBe('amc-1|2026-12-17|0|Movie A[Digital:1:00pm,4:00pm]');
      expect(filtered).toBe('amc-1|2026-12-17|1|Movie A[Digital:1:00pm,4:00pm]');
      expect(base).not.toBe(filtered);
    });
  });

  describe('tryFastPathDateSelectSwitch', () => {
    it('switches select[name="date"] and dispatches change event when date option exists', () => {
      const doc = new DOMParser().parseFromString(
        `
        <form id="showtime-result-filters">
          <select name="date">
            <option value="">Today</option>
            <option value="2026-12-18">Fri Dec 18</option>
          </select>
        </form>
      `,
        'text/html'
      );

      const select = doc.querySelector<HTMLSelectElement>('select[name="date"]')!;
      let changeCount = 0;
      select.addEventListener('change', () => {
        changeCount += 1;
      });

      expect(tryFastPathDateSelectSwitch(doc, '2026-12-18', '2026-12-17')).toBe(true);
      expect(select.value).toBe('2026-12-18');
      expect(changeCount).toBe(1);
    });

    it('matches empty string option when targetDateStr is today', () => {
      const doc = new DOMParser().parseFromString(
        `
        <form id="showtime-result-filters">
          <select name="date">
            <option value="">Today</option>
            <option value="2026-12-18" selected>Fri Dec 18</option>
          </select>
        </form>
      `,
        'text/html'
      );

      const select = doc.querySelector<HTMLSelectElement>('select[name="date"]')!;
      expect(tryFastPathDateSelectSwitch(doc, '2026-12-17', '2026-12-17')).toBe(true);
      expect(select.value).toBe('');
    });

    it('returns false when target date is not in select options', () => {
      const doc = new DOMParser().parseFromString(
        `
        <form id="showtime-result-filters">
          <select name="date">
            <option value="">Today</option>
          </select>
        </form>
      `,
        'text/html'
      );

      expect(tryFastPathDateSelectSwitch(doc, '2026-12-25', '2026-12-17')).toBe(false);
    });
  });

  describe('tryFastPathTheaterSelectSwitch', () => {
    it('switches select[name="theatre"] and dispatches input + change when option exists', () => {
      const doc = new DOMParser().parseFromString(
        `
        <form id="showtime-result-filters">
          <select name="theatre">
            <option value="amc-westminster-promenade-24" selected>AMC Westminster Promenade 24</option>
            <option value="amc-flatiron-crossing-14">AMC Flatiron Crossing 14</option>
            <option value="change-location">Change Location...</option>
          </select>
        </form>
      `,
        'text/html'
      );

      const select = doc.querySelector<HTMLSelectElement>('select[name="theatre"]')!;
      let inputCount = 0;
      let changeCount = 0;
      select.addEventListener('input', () => {
        inputCount += 1;
      });
      select.addEventListener('change', () => {
        changeCount += 1;
      });

      expect(tryFastPathTheaterSelectSwitch(doc, 'amc-flatiron-crossing-14')).toBe(true);
      expect(select.value).toBe('amc-flatiron-crossing-14');
      expect(inputCount).toBe(1);
      expect(changeCount).toBe(1);
    });

    it('returns false when target theater is not in dropdown or is change-location', () => {
      const doc = new DOMParser().parseFromString(
        `
        <form id="showtime-result-filters">
          <select name="theatre">
            <option value="amc-westminster-promenade-24" selected>AMC Westminster Promenade 24</option>
            <option value="change-location">Change Location...</option>
          </select>
        </form>
      `,
        'text/html'
      );

      expect(tryFastPathTheaterSelectSwitch(doc, 'amc-lincoln-square-13')).toBe(false);
      expect(tryFastPathTheaterSelectSwitch(doc, 'change-location')).toBe(false);
    });
  });

  describe('computeShowtimesFingerprint', () => {
    it('changes when showtimes, formats, or titles change with equal showing counts', () => {
      const base = computeShowtimesFingerprint({
        theaterId: 'amc-1',
        dateStr: '2026-12-17',
        amcFiltersActive: false,
        movies: [
          {
            title: 'Dune',
            runtime_min: 155,
            runtime_str: '2h35m',
            showings_by_format: { Digital: [{ time: '7:00pm' }] },
          },
        ],
      });
      const changedTime = computeShowtimesFingerprint({
        theaterId: 'amc-1',
        dateStr: '2026-12-17',
        amcFiltersActive: false,
        movies: [
          {
            title: 'Dune',
            runtime_min: 155,
            runtime_str: '2h35m',
            showings_by_format: { Digital: [{ time: '7:15pm' }] },
          },
        ],
      });
      const changedFormat = computeShowtimesFingerprint({
        theaterId: 'amc-1',
        dateStr: '2026-12-17',
        amcFiltersActive: false,
        movies: [
          {
            title: 'Dune',
            runtime_min: 155,
            runtime_str: '2h35m',
            showings_by_format: { IMAX: [{ time: '7:00pm' }] },
          },
        ],
      });
      const changedTitle = computeShowtimesFingerprint({
        theaterId: 'amc-1',
        dateStr: '2026-12-17',
        amcFiltersActive: false,
        movies: [
          {
            title: 'Arrival',
            runtime_min: 116,
            runtime_str: '1h56m',
            showings_by_format: { Digital: [{ time: '7:00pm' }] },
          },
        ],
      });

      expect(changedTime).not.toBe(base);
      expect(changedFormat).not.toBe(base);
      expect(changedTitle).not.toBe(base);
    });
  });
});
