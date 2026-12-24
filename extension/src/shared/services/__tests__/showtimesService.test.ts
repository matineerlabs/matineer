import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchAmcShowtimesHtml,
  getCachedShowtimesService,
  ingestShowtimesService,
} from '../showtimesService';
import { cacheRepo } from '../../db/repositories/cacheRepo';
import { preferencesRepo } from '../../db/repositories/preferencesRepo';
import { MovieDayStatus } from '../../types/movie';

const SAMPLE_URL =
  'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-20';

describe('fetchAmcShowtimesHtml', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('fetches with credentials: include and referrerPolicy: no-referrer and returns ok HTML', async () => {
    const html = '<div id="showtime-results"><a href="/movies/dune">Dune</a></div>';
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: SAMPLE_URL,
      text: async () => html,
    } as any);

    const res = await fetchAmcShowtimesHtml(SAMPLE_URL);
    expect(res).toEqual({ status: 'ok', html, showtimes_url: SAMPLE_URL });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      SAMPLE_URL,
      expect.objectContaining({
        credentials: 'include',
        referrerPolicy: 'no-referrer',
      })
    );
  });

  it('classifies HTTP 403 responses as queue_required (bot_challenge)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      url: SAMPLE_URL,
      text: async () => '<html><title>Just a moment...</title></html>',
    } as any);

    const res = await fetchAmcShowtimesHtml(SAMPLE_URL);
    expect(res).toEqual({
      status: 'queue_required',
      reason: 'bot_challenge',
      showtimes_url: SAMPLE_URL,
    });
  });

  it('classifies Queue-it redirects as queue_required (queue)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: 'https://queue.amctheatres.com/?c=amc',
      text: async () => '<html>queue</html>',
    } as any);

    const res = await fetchAmcShowtimesHtml(SAMPLE_URL);
    expect(res).toEqual({
      status: 'queue_required',
      reason: 'queue',
      showtimes_url: SAMPLE_URL,
    });
  });

  it('classifies cross-origin redirects to any third-party queue vendor as queue_required (queue)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: 'https://waiting.example-vendor.com/room?token=123',
      text: async () => '<html>please hold</html>',
    } as any);

    const res = await fetchAmcShowtimesHtml(SAMPLE_URL);
    expect(res).toEqual({
      status: 'queue_required',
      reason: 'queue',
      showtimes_url: SAMPLE_URL,
    });
  });

  it('classifies HTTP 202 and 429 responses as queue_required (bot_challenge)', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 202,
        url: SAMPLE_URL,
        text: async () => '<html>checking</html>',
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        url: SAMPLE_URL,
        text: async () => 'Too Many Requests',
      });

    expect(await fetchAmcShowtimesHtml(SAMPLE_URL)).toEqual({
      status: 'queue_required',
      reason: 'bot_challenge',
      showtimes_url: SAMPLE_URL,
    });
    expect(await fetchAmcShowtimesHtml(SAMPLE_URL)).toEqual({
      status: 'queue_required',
      reason: 'bot_challenge',
      showtimes_url: SAMPLE_URL,
    });
  });

  it('throws on non-403 HTTP errors such as 500', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      url: SAMPLE_URL,
      text: async () => 'Internal Server Error',
    } as any);

    await expect(fetchAmcShowtimesHtml(SAMPLE_URL)).rejects.toThrow('AMC returned HTTP 500');
  });

  it('probes with redirect: manual when primary fetch throws and classifies opaqueredirect as queue_required', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ type: 'opaqueredirect' });
    globalThis.fetch = fetchMock as any;

    const res = await fetchAmcShowtimesHtml(SAMPLE_URL);
    expect(res).toEqual({
      status: 'queue_required',
      reason: 'queue',
      showtimes_url: SAMPLE_URL,
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      SAMPLE_URL,
      expect.objectContaining({
        credentials: 'include',
        referrerPolicy: 'no-referrer',
        redirect: 'manual',
      })
    );
  });

  it('rethrows original error when redirect: manual probe also fails (offline)', async () => {
    const originalErr = new TypeError('Network offline');
    globalThis.fetch = vi
      .fn()
      .mockRejectedValueOnce(originalErr)
      .mockRejectedValueOnce(new TypeError('Probe offline'));

    await expect(fetchAmcShowtimesHtml(SAMPLE_URL)).rejects.toBe(originalErr);
  });
});

describe('ingestShowtimesService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('saves non-empty movies to cacheRepo and enriches with preferences', async () => {
    vi.spyOn(cacheRepo, 'saveShowtimes').mockResolvedValue(undefined);
    const result = await ingestShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      theater_name: 'AMC Westminster Promenade 24',
      date_str: '2026-12-17',
      showtimes_url: 'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-17',
      movies: [
        {
          title: 'Dune',
          runtime_min: 155,
          formats: ['IMAX'],
          showings_by_format: { IMAX: [{ time: '1:00pm', url: 'https://example.com' }] },
        } as any,
      ],
    });
    expect(cacheRepo.saveShowtimes).toHaveBeenCalledTimes(1);
    expect(result.movies).toHaveLength(1);
    expect(result.movies[0]!.title).toBe('Dune');
  });

  it('does not save empty movies array to cacheRepo', async () => {
    const saveSpy = vi.spyOn(cacheRepo, 'saveShowtimes').mockResolvedValue(undefined);
    const result = await ingestShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      theater_name: 'AMC Westminster Promenade 24',
      date_str: '2026-12-17',
      showtimes_url: 'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-17',
      movies: [],
    });
    expect(saveSpy).not.toHaveBeenCalled();
    expect(result.movies).toEqual([]);
  });
});

describe('getCachedShowtimesService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null when cache is empty', async () => {
    vi.spyOn(cacheRepo, 'getShowtimes').mockResolvedValue(null);
    const res = await getCachedShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      date_str: '2026-12-17',
    });
    expect(res).toBeNull();
  });

  it('returns enriched cached showtimes when present', async () => {
    vi.spyOn(cacheRepo, 'getShowtimes').mockResolvedValue({
      theater_id: 'amc-westminster-promenade-24',
      theater_name: 'AMC Westminster Promenade 24',
      date: '2026-12-17',
      movies: [
        {
          title: 'Dune',
          runtime_min: 155,
          formats: ['IMAX'],
          showings_by_format: { IMAX: [{ time: '1:00pm', url: 'https://example.com' }] },
        } as any,
      ],
    });
    const res = await getCachedShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      date_str: '2026-12-17',
    });
    expect(res).not.toBeNull();
    expect(res!.movies).toHaveLength(1);
    expect(res!.movies[0]!.title).toBe('Dune');
  });

  it('prefers AMC poster_url over cached metadata poster_url and falls back when absent', async () => {
    vi.spyOn(cacheRepo, 'getShowtimes').mockResolvedValue({
      theater_id: 'amc-westminster-promenade-24',
      theater_name: 'AMC Westminster Promenade 24',
      date: '2026-12-17',
      movies: [
        {
          title: 'Has AMC Poster',
          runtime_min: 120,
          poster_url: 'https://amc.example/has-amc.jpg',
          formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '1:00pm', url: 'https://example.com' }] },
        } as any,
        {
          title: 'No AMC Poster',
          runtime_min: 120,
          poster_url: null,
          formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '2:00pm', url: 'https://example.com' }] },
        } as any,
      ],
    });
    vi.spyOn(cacheRepo, 'getMovieMetadata').mockResolvedValue({
      poster_url: 'https://mdblist.example/fallback.jpg',
    });

    const res = await getCachedShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      date_str: '2026-12-17',
    });

    expect(res!.movies[0]!.poster_url).toBe('https://amc.example/has-amc.jpg');
    expect(res!.movies[1]!.poster_url).toBe('https://mdblist.example/fallback.jpg');
  });

  it('forces hidden movies to EXCLUDE even when a stale MUST_SEE selection exists', async () => {
    vi.spyOn(cacheRepo, 'getShowtimes').mockResolvedValue({
      theater_id: 'amc-westminster-promenade-24',
      theater_name: 'AMC Westminster Promenade 24',
      date: '2026-12-17',
      movies: [
        {
          title: 'Hidden Movie',
          runtime_min: 110,
          formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '3:00pm', url: 'https://example.com' }] },
        } as any,
      ],
    });
    vi.spyOn(preferencesRepo, 'getAllMovieStatuses').mockResolvedValue({
      seen_movies: ['Hidden Movie'],
      wont_watch_movies: [],
    });
    vi.spyOn(preferencesRepo, 'getDaySelectionsForDate').mockResolvedValue({
      'hidden movie': { status: MovieDayStatus.MUST_SEE },
    });

    const res = await getCachedShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      date_str: '2026-12-17',
    });

    expect(res!.movies[0]!.status).toBe(MovieDayStatus.EXCLUDE);
  });
});
