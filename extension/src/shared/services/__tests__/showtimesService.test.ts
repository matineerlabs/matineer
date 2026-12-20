import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getCachedShowtimesService,
  ingestShowtimesService,
} from '../showtimesService';
import { cacheRepo } from '../../db/repositories/cacheRepo';

describe('ingestShowtimesService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('saves unfiltered non-empty movies to cacheRepo and enriches with preferences', async () => {
    vi.spyOn(cacheRepo, 'saveShowtimes').mockResolvedValue(undefined);
    const result = await ingestShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      theater_name: 'AMC Westminster Promenade 24',
      date_str: '2026-12-17',
      showtimes_url: 'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-17',
      amc_filters_active: false,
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

  it('does not save to cacheRepo when amc_filters_active is true', async () => {
    const saveSpy = vi.spyOn(cacheRepo, 'saveShowtimes').mockResolvedValue(undefined);
    await ingestShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      theater_name: 'AMC Westminster Promenade 24',
      date_str: '2026-12-17',
      showtimes_url: 'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-17',
      amc_filters_active: true,
      movies: [
        {
          title: 'Dune',
          runtime_min: 155,
          formats: ['IMAX'],
          showings_by_format: { IMAX: [{ time: '1:00pm', url: 'https://example.com' }] },
        } as any,
      ],
    });
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it('does not save empty movies array to cacheRepo', async () => {
    const saveSpy = vi.spyOn(cacheRepo, 'saveShowtimes').mockResolvedValue(undefined);
    const result = await ingestShowtimesService({
      theater_id: 'amc-westminster-promenade-24',
      theater_name: 'AMC Westminster Promenade 24',
      date_str: '2026-12-17',
      showtimes_url: 'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-17',
      amc_filters_active: false,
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
});
