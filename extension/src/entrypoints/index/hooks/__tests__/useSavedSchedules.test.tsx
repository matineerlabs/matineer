import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useSavedSchedules } from '../useSavedSchedules';
import * as client from '../../api/client';
import { TimelineItemType } from '../../../../shared/types/movie';
import type { SavedSchedule, Schedule } from '../../types/api';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../api/client', () => ({
  fetchSavedSchedules: vi.fn(),
  saveSchedule: vi.fn(),
  deleteSavedSchedule: vi.fn(),
  clearPastSavedSchedules: vi.fn(),
}));

function makeSchedule(title = 'Dune: Part Two'): Schedule {
  return {
    schedule_id: 1,
    pattern_description: '1 movie',
    start_time_str: '1:00 PM',
    end_time_str: '3:30 PM',
    start_min: 780,
    end_min: 930,
    total_wasted_wait_min: 0,
    has_premium: false,
    premium_movie_count: 0,
    fast_connection_count: 0,
    movie_count: 1,
    timeline_items: [
      {
        item_type: TimelineItemType.MOVIE,
        label: title,
        start_min: 780,
        end_min: 930,
        start_str: '1:00 PM',
        end_str: '3:30 PM',
        duration_min: 150,
        showing: {
          title,
          format_name: 'Digital',
          start_time_str: '1:00 PM',
          feature_start_str: '1:25 PM',
          end_time_str: '3:30 PM',
          start_min: 780,
          end_min: 930,
          runtime_min: 125,
          trailer_min: 25,
        },
      },
    ],
    is_relaxed: false,
    relaxations: [],
  };
}

describe('useSavedSchedules', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;
  let hookState: ReturnType<typeof useSavedSchedules> | null = null;

  function Harness() {
    hookState = useSavedSchedules();
    return null;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    hookState = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
  });

  it('loads saved schedules on mount and toggles save/unsave', async () => {
    vi.mocked(client.fetchSavedSchedules).mockResolvedValue([]);
    vi.mocked(client.saveSchedule).mockImplementation(async (req) => ({
      id: 'amc-1|2026-11-28|m:duneparttwo@780:digital:25|b:',
      theater_id: req.theater_id,
      theater_name: req.theater_name,
      date_str: req.date_str,
      saved_at: 5000,
      schedule: req.schedule,
    }));
    vi.mocked(client.deleteSavedSchedule).mockResolvedValue(undefined);

    await act(async () => {
      root!.render(<Harness />);
    });

    const sched = makeSchedule();
    expect(hookState!.isScheduleSaved('amc-1', '2026-11-28', sched)).toBe(false);

    await act(async () => {
      await hookState!.handleToggleSaveSchedule('amc-1', 'AMC 1', '2026-11-28', sched);
    });

    expect(client.saveSchedule).toHaveBeenCalledTimes(1);
    expect(hookState!.savedSchedules).toHaveLength(1);
    expect(hookState!.isScheduleSaved('amc-1', '2026-11-28', sched)).toBe(true);

    await act(async () => {
      await hookState!.handleToggleSaveSchedule('amc-1', 'AMC 1', '2026-11-28', sched);
    });

    expect(client.deleteSavedSchedule).toHaveBeenCalledTimes(1);
    expect(hookState!.savedSchedules).toHaveLength(0);
    expect(hookState!.isScheduleSaved('amc-1', '2026-11-28', sched)).toBe(false);
  });

  it('rolls back optimistic save, remove, and clear-past on API failure', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const existing: SavedSchedule = {
      id: 'existing-past',
      theater_id: 'amc-1',
      theater_name: 'AMC 1',
      date_str: '2026-11-20',
      saved_at: 1000,
      schedule: makeSchedule('Past Movie'),
    };
    vi.mocked(client.fetchSavedSchedules).mockResolvedValue([existing]);
    vi.mocked(client.saveSchedule).mockRejectedValue(new Error('save failed'));
    vi.mocked(client.deleteSavedSchedule).mockRejectedValue(new Error('delete failed'));
    vi.mocked(client.clearPastSavedSchedules).mockRejectedValue(new Error('clear failed'));

    await act(async () => {
      root!.render(<Harness />);
    });
    expect(hookState!.savedSchedules).toHaveLength(1);

    // Failed save rolls back
    await act(async () => {
      await hookState!.handleToggleSaveSchedule('amc-1', 'AMC 1', '2026-11-28', makeSchedule('New Movie'));
    });
    expect(hookState!.savedSchedules).toHaveLength(1);
    expect(hookState!.savedSchedules[0]!.id).toBe('existing-past');

    // Failed remove restores item
    await act(async () => {
      await hookState!.handleRemoveSavedSchedule('existing-past');
    });
    expect(hookState!.savedSchedules).toHaveLength(1);
    expect(hookState!.savedSchedules[0]!.id).toBe('existing-past');

    // Failed clear past restores items
    await act(async () => {
      await hookState!.handleClearPastSchedules('2026-11-28');
    });
    expect(hookState!.savedSchedules).toHaveLength(1);

    errSpy.mockRestore();
  });
});
