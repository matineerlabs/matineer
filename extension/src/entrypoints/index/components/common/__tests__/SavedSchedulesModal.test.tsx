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
        />
      );
    });

    expect(container!.textContent).toContain('No saved schedules yet');
  });

  it('groups by date -> theater and toggles to theater -> date with consecutive same-theater cards', () => {
    const items: SavedSchedule[] = [
      makeSavedSchedule('s1', 'amc-west', 'AMC Westminster Promenade 24', '2026-11-28', 780, '1:00 PM'),
      makeSavedSchedule('s2', 'amc-empire', 'AMC Empire 25', '2026-11-28', 810, '1:30 PM'),
      makeSavedSchedule('s3', 'amc-west', 'AMC Westminster Promenade 24', '2026-11-28', 900, '3:00 PM'),
      makeSavedSchedule('s4', 'amc-lincoln', 'AMC Lincoln Square', '2026-11-29', 840, '2:00 PM'),
    ];

    act(() => {
      root!.render(
        <SavedSchedulesModal
          isOpen={true}
          onClose={vi.fn()}
          savedSchedules={items}
          todayStr="2026-11-28"
          onRemoveSchedule={vi.fn()}
        />
      );
    });

    // By Date shows Today / Tomorrow section headers and untruncated theater subheaders
    expect(container!.textContent).toContain('Today');
    expect(container!.textContent).toContain('Tomorrow');
    expect(container!.textContent).toContain('AMC Westminster Promenade 24');
    expect(container!.textContent).toContain('AMC Empire 25');
    expect(container!.textContent).toContain('AMC Lincoln Square');

    // Same-theater schedules are grouped consecutively under one theater subheader (AMC Empire 25 sorts before AMC Westminster Promenade 24)
    const text = container!.textContent || '';
    expect(text.indexOf('Movie s2')).toBeLessThan(text.indexOf('Movie s1'));
    expect(text.indexOf('Movie s1')).toBeLessThan(text.indexOf('Movie s3'));

    const byTheaterBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('By Theater')
    );
    expect(byTheaterBtn).toBeDefined();

    act(() => {
      byTheaterBtn!.click();
    });

    expect(byTheaterBtn!.getAttribute('aria-pressed')).toBe('true');
    expect(container!.textContent).toContain('AMC Westminster Promenade 24');
    expect(container!.textContent).toContain('AMC Empire 25');
    expect(container!.textContent).toContain('AMC Lincoln Square');
  });

  it('renders schedules without an upcoming pill or past section and requires two-step confirmation to remove', () => {
    const onRemove = vi.fn();
    const items: SavedSchedule[] = [
      makeSavedSchedule('sched-1', 'amc-empire', 'AMC Empire 25', '2026-11-28', 780, '1:00 PM'),
    ];

    act(() => {
      root!.render(
        <SavedSchedulesModal
          isOpen={true}
          onClose={vi.fn()}
          savedSchedules={items}
          todayStr="2026-11-28"
          onRemoveSchedule={onRemove}
        />
      );
    });

    expect(container!.textContent).not.toContain('upcoming');
    expect(container!.textContent).not.toContain('Past Itineraries');
    expect(container!.textContent).toContain('Movie sched-1');

    // Remove schedule requires two-step confirmation
    const removeButtons = Array.from(container!.querySelectorAll('button')).filter(
      (b) => b.getAttribute('aria-label') === 'Remove saved schedule'
    );
    expect(removeButtons.length).toBe(1);
    act(() => {
      removeButtons[0]!.click();
    });
    expect(onRemove).not.toHaveBeenCalled();

    const confirmRemoveBtn = Array.from(container!.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Confirm'
    );
    expect(confirmRemoveBtn).toBeDefined();
    act(() => {
      confirmRemoveBtn!.click();
    });
    expect(onRemove).toHaveBeenCalledWith('sched-1');
  });

  it('shows saved-ago label, Open in planner per subgroup for upcoming only, and guards Escape when booking menu is open', () => {
    const onClose = vi.fn();
    const onOpenInPlanner = vi.fn();
    const pastItem = makeSavedSchedule('past-1', 'amc-empire', 'AMC Empire 25', '2026-11-25', 780, '1:00 PM');
    const upcomingItem1 = makeSavedSchedule('upcoming-1', 'amc-empire', 'AMC Empire 25', '2026-11-28', 780, '1:00 PM');
    const upcomingItem2 = makeSavedSchedule('upcoming-2', 'amc-empire', 'AMC Empire 25', '2026-11-28', 900, '3:00 PM');
    upcomingItem1.saved_at = Date.now() - 2 * 24 * 60 * 60 * 1000;
    upcomingItem1.schedule.timeline_items[0]!.showing!.booking_urls = [
      'https://example.com/a1',
      'https://example.com/a2',
    ];

    act(() => {
      root!.render(
        <SavedSchedulesModal
          isOpen={true}
          onClose={onClose}
          savedSchedules={[pastItem, upcomingItem1, upcomingItem2]}
          todayStr="2026-11-28"
          onRemoveSchedule={vi.fn()}
          onOpenInPlanner={onOpenInPlanner}
        />
      );
    });

    expect(container!.textContent).toContain('Saved 2d ago');
    expect(container!.textContent).toContain('Select Seats (2)');

    // Open in planner is rendered once per upcoming subgroup
    const openBtns = Array.from(container!.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Open in planner')
    );
    expect(openBtns).toHaveLength(1);
    act(() => {
      openBtns[0]!.click();
    });
    expect(onOpenInPlanner).toHaveBeenCalledWith('amc-empire', '2026-11-28');

    // Open multi-auditorium dropdown, then press Escape: modal should stay open
    const seatsBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Select Seats (2)')
    );
    expect(seatsBtn).toBeDefined();
    act(() => {
      seatsBtn!.click();
    });
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();

    // Press Escape again now that dropdown is closed: modal closes
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides Group by and collapses headers for a single saved schedule', () => {
    const single = makeSavedSchedule('only-1', 'amc-empire', 'AMC Empire 25', '2026-11-28', 780, '1:00 PM');

    act(() => {
      root!.render(
        <SavedSchedulesModal
          isOpen={true}
          onClose={vi.fn()}
          savedSchedules={[single]}
          todayStr="2026-11-28"
          onRemoveSchedule={vi.fn()}
          onOpenInPlanner={vi.fn()}
        />
      );
    });

    expect(container!.textContent).toContain('1 saved');
    expect(container!.textContent).not.toContain('Group by');
    expect(container!.textContent).not.toContain('1 schedule');
    expect(container!.textContent).toContain('AMC Empire 25');
    expect(container!.textContent).toContain('Open in planner');
  });

  it('hides redundant group and subgroup counts when all schedules share one date and theater', () => {
    const items: SavedSchedule[] = [
      makeSavedSchedule('s1', 'amc-empire', 'AMC Empire 25', '2026-11-28', 780, '1:00 PM'),
      makeSavedSchedule('s2', 'amc-empire', 'AMC Empire 25', '2026-11-28', 900, '3:00 PM'),
    ];

    act(() => {
      root!.render(
        <SavedSchedulesModal
          isOpen={true}
          onClose={vi.fn()}
          savedSchedules={items}
          todayStr="2026-11-28"
          onRemoveSchedule={vi.fn()}
        />
      );
    });

    expect(container!.textContent).toContain('2 saved');
    expect(container!.textContent).toContain('Group by');
    expect(container!.textContent).not.toContain('2 schedules');
    expect(container!.textContent).not.toContain('(2)');
  });
});
