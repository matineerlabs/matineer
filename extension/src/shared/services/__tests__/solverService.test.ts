import { describe, it, expect, vi, beforeEach } from 'vitest';
import { solveSchedulesService } from '../solverService';
import { cacheRepo } from '../../db/repositories/cacheRepo';
import { preferencesRepo } from '../../db/repositories/preferencesRepo';
import { MovieDayStatus } from '../../types/movie';

vi.mock('../../db/repositories/cacheRepo', () => ({
  cacheRepo: {
    getShowtimes: vi.fn(),
  },
}));

vi.mock('../../db/repositories/preferencesRepo', () => ({
  preferencesRepo: {
    getDaySelectionsForDate: vi.fn(),
    getAllMovieStatuses: vi.fn(),
  },
}));

describe('solveSchedulesService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (preferencesRepo.getDaySelectionsForDate as any).mockResolvedValue({});
    (preferencesRepo.getAllMovieStatuses as any).mockResolvedValue({
      seen_movies: [],
      wont_watch_movies: [],
    });
  });

  it('respects trailer_min: 0 for regular and pinned showings instead of falling back to 25', async () => {
    (cacheRepo.getShowtimes as any).mockResolvedValue({
      movies: [
        {
          title: 'Movie A',
          runtime_min: 90,
          all_formats: ['Digital'],
          showings_by_format: {
            Digital: [{ time: '12:00pm', url: 'https://amc.test/a' }],
          },
        },
        {
          title: 'Movie B',
          runtime_min: 90,
          all_formats: ['Digital'],
          showings_by_format: {
            Digital: [{ time: '1:40pm', url: 'https://amc.test/b' }],
          },
        },
      ],
    });

    // With 0m trailers: Movie A ends at 1:30pm, Movie B starts at 1:40pm (10m wait -> valid).
    // With 25m trailers (the old bug): Movie A would end at 1:55pm, overlapping Movie B's feature start.
    const results = await solveSchedulesService({
      theater_id: 'amc-1',
      date: '2026-10-15',
      num_movies: 2,
      earliest_start: '11:00am',
      latest_end: '6:00pm',
      trailer_min: 0,
      min_wait_min: 5,
      max_wait_min: 20,
      pinned_showing: {
        title: 'Movie A',
        format_name: 'Digital',
        time: '12:00pm',
      },
    });

    expect(results.length).toBeGreaterThan(0);
    const firstMovie = results[0]!.timeline_items[0]!.showing!;
    expect(firstMovie.trailer_min).toBe(0);
    expect(firstMovie.end_time_str).toBe('1:30pm');
  });

  it('excludes seen/wont_watch movies and respects day exclusions and format filters', async () => {
    (cacheRepo.getShowtimes as any).mockResolvedValue({
      movies: [
        {
          title: 'Seen Movie',
          runtime_min: 100,
          all_formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '12:00pm' }] },
        },
        {
          title: 'Excluded Movie',
          runtime_min: 100,
          all_formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '12:00pm' }] },
        },
        {
          title: 'Format Filtered Movie',
          runtime_min: 90,
          all_formats: ['Digital', 'IMAX at AMC'],
          showings_by_format: {
            Digital: [{ time: '12:00pm' }],
            'IMAX at AMC': [{ time: '2:00pm' }],
          },
        },
        {
          title: 'Second Movie',
          runtime_min: 90,
          all_formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '4:05pm' }] },
        },
      ],
    });

    (preferencesRepo.getAllMovieStatuses as any).mockResolvedValue({
      seen_movies: ['Seen Movie'],
      wont_watch_movies: [],
    });
    (preferencesRepo.getDaySelectionsForDate as any).mockResolvedValue({
      'excluded movie': { status: MovieDayStatus.EXCLUDE },
    });

    const results = await solveSchedulesService({
      theater_id: 'amc-1',
      date: '2026-10-15',
      num_movies: 2,
      earliest_start: '11:00am',
      latest_end: '8:00pm',
      trailer_min: 20,
      min_wait_min: 5,
      max_wait_min: 30,
      movie_formats: {
        'Format Filtered Movie': ['IMAX at AMC'],
      },
    });

    const strictResults = results.filter((r) => !r.is_relaxed);
    expect(strictResults).toHaveLength(1);
    const titles = strictResults[0]!.timeline_items
      .filter((i) => i.showing)
      .map((i) => i.showing!.title);
    expect(titles).toEqual(['Format Filtered Movie', 'Second Movie']);
    expect(strictResults[0]!.timeline_items[0]!.showing!.format_name).toBe('IMAX at AMC');
  });

  it('solves directly from req.movies even when IndexedDB cache is empty or expired', async () => {
    (cacheRepo.getShowtimes as any).mockResolvedValue(null);

    const results = await solveSchedulesService({
      theater_id: 'amc-1',
      date: '2026-10-15',
      num_movies: 2,
      earliest_start: '11:00am',
      latest_end: '6:00pm',
      trailer_min: 20,
      min_wait_min: 5,
      max_wait_min: 30,
      movies: [
        {
          title: 'Movie A',
          runtime_min: 90,
          runtime_str: '1h 30m',
          all_formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '12:00pm', url: 'https://amc.test/a' }] },
        },
        {
          title: 'Movie B',
          runtime_min: 90,
          runtime_str: '1h 30m',
          all_formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '2:00pm', url: 'https://amc.test/b' }] },
        },
      ],
    });

    expect(results.length).toBeGreaterThan(0);
    expect(cacheRepo.getShowtimes).not.toHaveBeenCalled();
  });

  it('excludes hidden movies even with a stale MUST_SEE selection or stale pinned_showing', async () => {
    (preferencesRepo.getAllMovieStatuses as any).mockResolvedValue({
      seen_movies: ['Hidden Movie'],
      wont_watch_movies: [],
    });
    (preferencesRepo.getDaySelectionsForDate as any).mockResolvedValue({
      'hidden movie': { status: MovieDayStatus.MUST_SEE },
    });

    const results = await solveSchedulesService({
      theater_id: 'amc-1',
      date: '2026-10-15',
      num_movies: 2,
      earliest_start: '11:00am',
      latest_end: '6:00pm',
      trailer_min: 20,
      min_wait_min: 5,
      max_wait_min: 30,
      pinned_showing: {
        title: 'Hidden Movie',
        format_name: 'Digital',
        time: '12:00pm',
      },
      movies: [
        {
          title: 'Hidden Movie',
          runtime_min: 90,
          runtime_str: '1h 30m',
          all_formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '12:00pm' }] },
        },
        {
          title: 'Active A',
          runtime_min: 90,
          runtime_str: '1h 30m',
          all_formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '12:00pm' }] },
        },
        {
          title: 'Active B',
          runtime_min: 90,
          runtime_str: '1h 30m',
          all_formats: ['Digital'],
          showings_by_format: { Digital: [{ time: '2:00pm' }] },
        },
      ],
    });

    expect(results.length).toBeGreaterThan(0);
    for (const sched of results) {
      const titles = sched.timeline_items
        .filter((i) => i.showing)
        .map((i) => i.showing!.title);
      expect(titles).not.toContain('Hidden Movie');
    }
  });
});
