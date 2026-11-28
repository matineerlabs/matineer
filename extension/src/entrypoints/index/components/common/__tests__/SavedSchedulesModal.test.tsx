import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SavedSchedulesModal } from '../SavedSchedulesModal';
import type { SavedSchedule } from '../../../types/api';
import { TimelineItemType } from '../../../../../shared/types/movie';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function makeSavedSchedule(
  id: string,
  theaterId: string,
  theaterName: string,
  dateStr: string,
  startMin: number,
  startStr: string
): SavedSchedule {
  return {
    id,
    theater_id: theaterId,
    theater_name: theaterName,
    date_str: dateStr,
    saved_at: 1000,
    schedule: {
      schedule_id: 1,
      pattern_description: '1 movie',
      start_time_str: startStr,
      end_time_str: '3:00 PM',
      start_min: startMin,
      end_min: startMin + 120,
      total_wasted_wait_min: 10,
      has_premium: false,
      premium_movie_count: 0,
      fast_connection_count: 0,
      movie_count: 1,
      timeline_items: [
        {
          item_type: TimelineItemType.MOVIE,
          label: `Movie ${id}`,
          start_min: startMin,
          end_min: startMin + 120,
          start_str: startStr,
          end_str: '3:00 PM',
          duration_min: 120,
          showing: {
            title: `Movie ${id}`,
            format_name: 'Digital',
            start_time_str: startStr,
            feature_start_str: '1:25 PM',
            end_time_str: '3:00 PM',
            start_min: startMin,
            end_min: startMin + 120,
            runtime_min: 95,
            trailer_min: 25,
          },
        },
      ],
      is_relaxed: false,
      relaxations: [],
    },
  };
}

describe('SavedSchedulesModal', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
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

  it('renders empty state when no schedules are saved', () => {
    act(() => {
      root!.render(
        <SavedSchedulesModal
          isOpen={true}
          onClose={vi.fn()}
          savedSchedules={[]}
          todayStr="2026-11-28"
          onRemoveSchedule={vi.fn()}
          onClearPastSchedules={vi.fn()}
        />
      );
    });

    expect(container!.textContent).toContain('No saved schedules yet');
  });

  it('groups by date by default and toggles to group by theater', () => {
    const items: SavedSchedule[] = [
      makeSavedSchedule('s1', 'amc-empire', 'AMC Empire 25', '2026-11-28', 780, '1:00 PM'),
      makeSavedSchedule('s2', 'amc-lincoln', 'AMC Lincoln Square', '2026-11-29', 840, '2:00 PM'),
    ];

    act(() => {
      root!.render(
        <SavedSchedulesModal
          isOpen={true}
          onClose={vi.fn()}
          savedSchedules={items}
          todayStr="2026-11-28"
          onRemoveSchedule={vi.fn()}
          onClearPastSchedules={vi.fn()}
        />
      );
    });

    // By Date shows Today / Tomorrow section headers and theater context badges
    expect(container!.textContent).toContain('Today');
    expect(container!.textContent).toContain('Tomorrow');
    expect(container!.textContent).toContain('AMC Empire 25');
    expect(container!.textContent).toContain('AMC Lincoln Square');

    const byTheaterBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('By Theater')
    );
    expect(byTheaterBtn).toBeDefined();

    act(() => {
      byTheaterBtn!.click();
    });

    expect(byTheaterBtn!.getAttribute('aria-pressed')).toBe('true');
    expect(container!.textContent).toContain('AMC Empire 25');
    expect(container!.textContent).toContain('AMC Lincoln Square');
  });

  it('separates past itineraries into a collapsed section and supports expand, remove, and clear past', () => {
    const onRemove = vi.fn();
    const onClearPast = vi.fn();
    const items: SavedSchedule[] = [
      makeSavedSchedule('past-1', 'amc-empire', 'AMC Empire 25', '2026-11-25', 780, '1:00 PM'),
      makeSavedSchedule('upcoming-1', 'amc-empire', 'AMC Empire 25', '2026-11-28', 780, '1:00 PM'),
    ];

    act(() => {
      root!.render(
        <SavedSchedulesModal
          isOpen={true}
          onClose={vi.fn()}
          savedSchedules={items}
          todayStr="2026-11-28"
          onRemoveSchedule={onRemove}
          onClearPastSchedules={onClearPast}
        />
      );
    });

    expect(container!.textContent).toContain('1 upcoming');
    expect(container!.textContent).toContain('Past Itineraries (1)');
    expect(container!.textContent).toContain('Movie upcoming-1');
    // Past item is collapsed initially
    expect(container!.textContent).not.toContain('Movie past-1');

    // Expand past itineraries
    const expandBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Past Itineraries (1)')
    );
    act(() => {
      expandBtn!.click();
    });
    expect(container!.textContent).toContain('Movie past-1');

    // Remove upcoming schedule
    const removeButtons = Array.from(container!.querySelectorAll('button')).filter(
      (b) => b.getAttribute('aria-label') === 'Remove saved schedule'
    );
    expect(removeButtons.length).toBe(2);
    act(() => {
      removeButtons[0]!.click();
    });
    expect(onRemove).toHaveBeenCalledWith('upcoming-1');

    // Clear past schedules
    const clearPastBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear Past')
    );
    act(() => {
      clearPastBtn!.click();
    });
    expect(onClearPast).toHaveBeenCalledTimes(1);
  });
});
