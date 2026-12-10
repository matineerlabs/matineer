import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db } from '../db';
import { savedSchedulesRepo } from '../repositories/savedSchedulesRepo';
import { TimelineItemType } from '../../types/movie';
import type { ScheduleResponse } from '../../types/schemas';
import {
  CURRENT_SAVED_SCHEDULE_SCHEMA_VERSION,
  migrateSavedScheduleRecord,
} from '../../utils/savedSchedules';

function buildSampleSchedule(): ScheduleResponse {
  return {
    schedule_id: 3,
    pattern_description: '2 movies with break',
    start_time_str: '1:00 PM',
    end_time_str: '6:30 PM',
    start_min: 780,
    end_min: 1110,
    total_wasted_wait_min: 15,
    has_premium: true,
    premium_movie_count: 1,
    fast_connection_count: 0,
    movie_count: 2,
    is_relaxed: true,
    penalty_score: 42,
    relaxations: [
      {
        type: 'time_window',
        description: 'Starts 15m earlier',
        target: 'start',
        note: '15m early',
      },
    ],
    timeline_items: [
      {
        item_type: TimelineItemType.MOVIE,
        label: 'Dune: Part Two',
        start_min: 780,
        end_min: 965,
        start_str: '1:00 PM',
        end_str: '4:05 PM',
        duration_min: 185,
        showing: {
          title: 'Dune: Part Two',
          format_name: 'IMAX',
          start_time_str: '1:00 PM',
          feature_start_str: '1:20 PM',
          end_time_str: '4:05 PM',
          start_min: 780,
          end_min: 965,
          runtime_min: 165,
          trailer_min: 20,
          booking_url: 'https://amc.example/1',
          booking_urls: ['https://amc.example/1'],
          poster_url: 'https://img.example/dune.jpg',
          is_a_list_eligible: true,
          is_premium: true,
          is_format_fallback: true,
        },
      },
      {
        item_type: TimelineItemType.GAP,
        label: 'Buffer',
        start_min: 965,
        end_min: 980,
        start_str: '4:05 PM',
        end_str: '4:20 PM',
        duration_min: 15,
      },
      {
        item_type: TimelineItemType.BREAK,
        label: 'Dinner',
        start_min: 980,
        end_min: 1025,
        start_str: '4:20 PM',
        end_str: '5:05 PM',
        duration_min: 45,
      },
      {
        item_type: TimelineItemType.MOVIE,
        label: 'Anora',
        start_min: 1025,
        end_min: 1110,
        start_str: '5:05 PM',
        end_str: '6:30 PM',
        duration_min: 85,
        showing: {
          title: 'Anora',
          format_name: 'Digital',
          start_time_str: '5:05 PM',
          feature_start_str: '5:25 PM',
          end_time_str: '6:30 PM',
          start_min: 1025,
          end_min: 1110,
          runtime_min: 65,
          trailer_min: 20,
          booking_url: 'https://amc.example/2',
          booking_urls: ['https://amc.example/2'],
          poster_url: null,
          is_a_list_eligible: true,
          is_premium: false,
          is_format_fallback: false,
        },
      },
    ],
  };
}

describe('SavedSchedulesRepository', () => {
  beforeEach(async () => {
    await db.savedSchedules.clear();
  });

  it('saves canonical schedule data, preserves solver relaxations, and hydrates timeline & trailer snapshot', async () => {
    const saved = await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-empire-25',
      theater_name: 'AMC Empire 25',
      date_str: '2026-11-28',
      schedule: buildSampleSchedule(),
    });

    expect(saved.theater_id).toBe('amc-empire-25');
    expect(saved.theater_name).toBe('AMC Empire 25');
    expect(saved.date_str).toBe('2026-11-28');

    // Hydrated ScheduleResponse preserves relaxations
    expect(saved.schedule.is_relaxed).toBe(true);
    expect(saved.schedule.relaxations).toHaveLength(1);
    expect(saved.schedule.total_wasted_wait_min).toBe(15);
    expect(saved.schedule.has_premium).toBe(true);
    expect(saved.schedule.premium_movie_count).toBe(1);

    const movieItems = saved.schedule.timeline_items.filter(
      (i) => i.item_type === TimelineItemType.MOVIE
    );
    expect(movieItems).toHaveLength(2);
    expect(movieItems[0]!.showing?.trailer_min).toBe(20);
    expect(movieItems[0]!.showing?.feature_start_str).toBe('1:20pm');
    expect(movieItems[0]!.showing?.is_format_fallback).toBe(true);

    // Re-reading from Dexie reproduces the exact hydrated schedule
    const all = await savedSchedulesRepo.getAllSavedSchedules();
    expect(all).toHaveLength(1);
    expect(all[0]!.id).toBe(saved.id);
    expect(all[0]!.schedule.timeline_items.map((i) => i.item_type)).toEqual([
      TimelineItemType.MOVIE,
      TimelineItemType.GAP,
      TimelineItemType.BREAK,
      TimelineItemType.MOVIE,
    ]);
  });

  it('hydrates fast connections (overlapping trailers) accurately', async () => {
    const overlapSchedule: ScheduleResponse = {
      schedule_id: 1,
      pattern_description: '2 movies fast connection',
      start_time_str: '1:00 PM',
      end_time_str: '4:00 PM',
      start_min: 780,
      end_min: 960,
      total_wasted_wait_min: 0,
      has_premium: false,
      movie_count: 2,
      timeline_items: [
        {
          item_type: TimelineItemType.MOVIE,
          label: 'Movie A',
          start_min: 780,
          end_min: 900,
          start_str: '1:00 PM',
          end_str: '3:00 PM',
          duration_min: 120,
          showing: {
            title: 'Movie A',
            format_name: 'Digital',
            start_time_str: '1:00 PM',
            feature_start_str: '1:15 PM',
            end_time_str: '3:00 PM',
            start_min: 780,
            end_min: 900,
            runtime_min: 105,
            trailer_min: 15,
          },
        },
        {
          item_type: TimelineItemType.FAST_CONNECTION,
          label: 'Quick Connection',
          start_min: 890,
          end_min: 900,
          start_str: '2:50 PM',
          end_str: '3:00 PM',
          duration_min: -10,
        },
        {
          item_type: TimelineItemType.MOVIE,
          label: 'Movie B',
          start_min: 890,
          end_min: 960,
          start_str: '2:50 PM',
          end_str: '4:00 PM',
          duration_min: 70,
          showing: {
            title: 'Movie B',
            format_name: 'Digital',
            start_time_str: '2:50 PM',
            feature_start_str: '3:15 PM',
            end_time_str: '4:00 PM',
            start_min: 890,
            end_min: 960,
            runtime_min: 45,
            trailer_min: 25,
          },
        },
      ],
    };

    const saved = await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-1',
      theater_name: 'AMC 1',
      date_str: '2026-11-29',
      schedule: overlapSchedule,
    });

    expect(saved.schedule.fast_connection_count).toBe(1);
    expect(saved.schedule.total_wasted_wait_min).toBe(0);
    const fastConn = saved.schedule.timeline_items.find(
      (i) => i.item_type === TimelineItemType.FAST_CONNECTION
    );
    expect(fastConn).toBeDefined();
    expect(fastConn!.duration_min).toBe(-10);
  });

  it('deduplicates identical schedules by deterministic fingerprint', async () => {
    const sched = buildSampleSchedule();
    await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-empire-25',
      theater_name: 'AMC Empire 25',
      date_str: '2026-11-28',
      schedule: sched,
    });
    await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-empire-25',
      theater_name: 'AMC Empire 25',
      date_str: '2026-11-28',
      schedule: sched,
    });

    const all = await savedSchedulesRepo.getAllSavedSchedules();
    expect(all).toHaveLength(1);
  });

  it('skips malformed records gracefully when reading from Dexie', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-valid',
      theater_name: 'AMC Valid',
      date_str: '2026-11-28',
      schedule: buildSampleSchedule(),
    });

    await db.savedSchedules.put({
      id: 'corrupt-id',
      schema_version: CURRENT_SAVED_SCHEDULE_SCHEMA_VERSION,
      theater_id: 'amc-corrupt',
      theater_name: 'AMC Corrupt',
      date_str: '2026-11-28',
      saved_at: 123,
      showings: [], // invalid: empty showings
      breaks: [],
    });

    expect(migrateSavedScheduleRecord({ id: 'bad' })).toBeNull();

    const all = await savedSchedulesRepo.getAllSavedSchedules();
    expect(all).toHaveLength(1);
    expect(all[0]!.theater_id).toBe('amc-valid');
    warnSpy.mockRestore();
  });

  it('deletes individual schedules and clears only past schedules before todayStr', async () => {
    const sched = buildSampleSchedule();
    const past = await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-1',
      theater_name: 'AMC 1',
      date_str: '2026-11-26',
      schedule: sched,
    });
    const today = await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-1',
      theater_name: 'AMC 1',
      date_str: '2026-11-28',
      schedule: sched,
    });
    const future = await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-2',
      theater_name: 'AMC 2',
      date_str: '2026-11-30',
      schedule: sched,
    });

    const clearedCount = await savedSchedulesRepo.clearPastSavedSchedules('2026-11-28');
    expect(clearedCount).toBe(1);

    let remaining = await savedSchedulesRepo.getAllSavedSchedules();
    expect(remaining.map((r) => r.id)).toEqual([today.id, future.id]);

    await savedSchedulesRepo.deleteSavedSchedule(today.id);
    remaining = await savedSchedulesRepo.getAllSavedSchedules();
    expect(remaining.map((r) => r.id)).toEqual([future.id]);
    expect(past.id).not.toBe(today.id);
  });

  it('preserves relaxation metadata and format-fallback flags across save and load', async () => {
    const sched = buildSampleSchedule();
    sched.is_relaxed = true;
    sched.relaxations = [
      {
        type: 'time_window',
        description: 'Starts 15m earlier',
        target: 'start',
        note: '15m early',
      },
    ];
    sched.timeline_items[0]!.showing!.is_format_fallback = true;

    await savedSchedulesRepo.saveSchedule({
      theater_id: 'amc-1',
      theater_name: 'AMC 1',
      date_str: '2026-11-28',
      schedule: sched,
    });

    const all = await savedSchedulesRepo.getAllSavedSchedules();
    expect(all).toHaveLength(1);
    expect(all[0]!.schedule.is_relaxed).toBe(true);
    expect(all[0]!.schedule.relaxations).toEqual([
      {
        type: 'time_window',
        description: 'Starts 15m earlier',
        target: 'start',
        note: '15m early',
      },
    ]);
    expect(all[0]!.schedule.timeline_items[0]!.showing!.is_format_fallback).toBe(true);
  });
});
