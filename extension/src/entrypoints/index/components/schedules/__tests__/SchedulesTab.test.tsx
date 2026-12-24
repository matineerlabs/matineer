import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SchedulesTab } from '../SchedulesTab';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('SchedulesTab component', () => {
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

  it('suppresses empty state and spinner flash while a debounced solve is pending', () => {
    vi.useFakeTimers();
    try {
      act(() => {
        root!.render(
          <SchedulesTab
            schedules={[]}
            isSolving={false}
            isPendingSolve={true}
            mustSeeTitles={['Dune: Part Three']}
          />
        );
      });
      expect(container!.textContent).not.toContain('No schedules fit your Must-See selections');
      expect(container!.textContent).not.toContain('Building your schedules...');

      act(() => {
        root!.render(
          <SchedulesTab
            schedules={[]}
            isSolving={true}
            isPendingSolve={true}
            mustSeeTitles={['Dune: Part Three']}
          />
        );
      });
      expect(container!.textContent).not.toContain('Building your schedules...');

      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(container!.textContent).toContain('Building your schedules...');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders solving state when isSolving is true and schedules are empty', () => {
    act(() => {
      root!.render(<SchedulesTab schedules={[]} isSolving={true} />);
    });

    expect(container!.textContent).toContain('Building your schedules...');
    expect(container!.textContent).not.toContain('No matching schedules found');
  });

  it('renders empty constraint message when not solving and no schedules found', () => {
    act(() => {
      root!.render(<SchedulesTab schedules={[]} isSolving={false} />);
    });

    expect(container!.textContent).toContain('No matching schedules found');
  });

  it('renders deficit message when fewer movies are included than target marathon count', () => {
    act(() => {
      root!.render(
        <SchedulesTab
          schedules={[]}
          isSolving={false}
          numMovies={3}
          selectedMoviesCount={1}
        />
      );
    });

    expect(container!.textContent).toContain('Select at least 3 movies');
    expect(container!.textContent).toContain('mark 2 more as Included or Must-See');
  });

  it('renders warning when too many Must-See movies are selected', () => {
    act(() => {
      root!.render(
        <SchedulesTab
          schedules={[]}
          isSolving={false}
          numMovies={2}
          mustSeeTitles={['Movie A', 'Movie B', 'Movie C']}
        />
      );
    });

    expect(container!.textContent).toContain('Too many Must-See movies selected');
    expect(container!.textContent).toContain('Movie A, Movie B, Movie C');
  });

  it('renders pinned screening explanation when pinned showing cannot be accommodated', () => {
    act(() => {
      root!.render(
        <SchedulesTab
          schedules={[]}
          isSolving={false}
          numMovies={3}
          pinnedShowing={{
            title: 'Dune: Part Two',
            time: '2:00pm',
            format_name: 'IMAX',
          }}
        />
      );
    });

    expect(container!.textContent).toContain('No schedules fit your pinned showtime');
    expect(container!.textContent).toContain('Dune: Part Two at 2:00pm (IMAX)');
  });

  it('renders Must-See constraint message when Must-See titles cannot connect', () => {
    act(() => {
      root!.render(
        <SchedulesTab
          schedules={[]}
          isSolving={false}
          numMovies={3}
          mustSeeTitles={['Oppenheimer']}
        />
      );
    });

    expect(container!.textContent).toContain('No schedules fit your Must-See selections');
    expect(container!.textContent).toContain('Oppenheimer');
  });

  it('does not render header bar when schedules are empty', () => {
    act(() => {
      root!.render(<SchedulesTab schedules={[]} isSolving={false} />);
    });

    expect(container!.textContent).not.toContain('Optimal Marathon Schedules');
  });

  it('renders schedules and delays recalculating spinner to avoid flicker', () => {
    vi.useFakeTimers();
    try {
      const mockSchedule: any = {
        schedule_id: 'test-sched-1',
        start_min: 600,
        end_min: 960,
        start_time_str: '10:00 AM',
        end_time_str: '4:00 PM',
        total_wasted_wait_min: 30,
        has_premium: false,
        premium_movie_count: 0,
        timeline_items: [],
        screenings: [],
      };

      act(() => {
        root!.render(<SchedulesTab schedules={[mockSchedule]} isSolving={false} />);
      });

      expect(container!.textContent).toContain('#1');
      expect(container!.textContent).toContain('10:00 AM – 4:00 PM');
      expect(container!.textContent).not.toContain('Recalculating...');

      act(() => {
        root!.render(<SchedulesTab schedules={[mockSchedule]} isSolving={true} />);
      });

      // Does not flicker on immediately
      expect(container!.textContent).not.toContain('Recalculating...');

      // Appears once solving takes longer than threshold
      act(() => {
        vi.advanceTimersByTime(260);
      });

      expect(container!.textContent).toContain('Recalculating...');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders hairline divider when close matches are included alongside exact matches', () => {
    const strictSched: any = {
      schedule_id: 1,
      start_min: 600,
      end_min: 800,
      start_time_str: '10:00am',
      end_time_str: '1:20pm',
      total_wasted_wait_min: 10,
      has_premium: false,
      timeline_items: [],
      is_relaxed: false,
    };
    const relaxedSched: any = {
      schedule_id: 2,
      start_min: 555,
      end_min: 800,
      start_time_str: '9:15am',
      end_time_str: '1:20pm',
      total_wasted_wait_min: 10,
      has_premium: false,
      timeline_items: [],
      is_relaxed: true,
      relaxations: [{ type: 'time_window', description: 'Starts 15m earlier', target: 'start', note: '15m early' }],
    };

    act(() => {
      root!.render(<SchedulesTab schedules={[strictSched, relaxedSched]} isSolving={false} />);
    });

    expect(container!.textContent).toContain('Closest options slightly outside your filters');
    expect(container!.textContent).toContain('15m early');
  });

  it('renders Save / Saved toggle button on cards and invokes onToggleSaveSchedule', () => {
    const onToggleSave = vi.fn();
    const sched: any = {
      schedule_id: 1,
      start_min: 600,
      end_min: 800,
      start_time_str: '10:00am',
      end_time_str: '1:20pm',
      total_wasted_wait_min: 10,
      has_premium: false,
      timeline_items: [],
      is_relaxed: false,
    };

    act(() => {
      root!.render(
        <SchedulesTab
          schedules={[sched]}
          isSolving={false}
          isScheduleSaved={() => false}
          onToggleSaveSchedule={onToggleSave}
        />
      );
    });

    const saveBtn = Array.from(container!.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === 'Save schedule'
    );
    expect(saveBtn).toBeDefined();
    expect(saveBtn!.textContent).toContain('Save');

    act(() => {
      saveBtn!.click();
    });
    expect(onToggleSave).toHaveBeenCalledWith(sched);

    // Re-render in saved state
    act(() => {
      root!.render(
        <SchedulesTab
          schedules={[sched]}
          isSolving={false}
          isScheduleSaved={() => true}
          onToggleSaveSchedule={onToggleSave}
        />
      );
    });

    const savedBtn = Array.from(container!.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === 'Saved schedule (click to remove)'
    );
    expect(savedBtn).toBeDefined();
    expect(savedBtn!.textContent).toContain('Saved');
  });

  it('cancels pending exit animation when switching A -> B -> A within 60ms', () => {
    vi.useFakeTimers();
    try {
      const cancelSpy = vi.fn();
      const origOffsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
      Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
        get() {
          return document.body;
        },
        configurable: true,
      });
      const origAnimate = HTMLElement.prototype.animate;
      HTMLElement.prototype.animate = vi.fn(() => ({
        cancel: cancelSpy,
        finished: Promise.resolve(),
      })) as any;

      const makeSched = (id: string, title: string) => ({
        schedule_id: id,
        start_min: 600,
        end_min: 720,
        start_time_str: '10:00am',
        end_time_str: '12:00pm',
        total_wasted_wait_min: 0,
        has_premium: false,
        premium_movie_count: 0,
        timeline_items: [
          {
            item_type: 'movie' as const,
            label: title,
            start_min: 600,
            end_min: 720,
            duration_min: 120,
            showing: {
              title,
              time: '10:00am',
              format_name: 'Digital',
              start_min: 600,
              end_min: 720,
              runtime_min: 120,
              trailer_min: 20,
              feature_start_min: 620,
              is_premium: false,
            },
          },
        ],
      });

      const schedA = makeSched('a', 'Lineup A') as any;
      const schedB = makeSched('b', 'Lineup B') as any;

      act(() => {
        root!.render(<SchedulesTab schedules={[schedA]} isSolving={false} />);
      });
      act(() => {
        root!.render(<SchedulesTab schedules={[schedB]} isSolving={false} />);
      });
      expect(cancelSpy).not.toHaveBeenCalled();

      act(() => {
        root!.render(<SchedulesTab schedules={[schedA]} isSolving={false} />);
      });
      expect(cancelSpy).toHaveBeenCalledTimes(1);

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(container!.textContent).toContain('Lineup A');

      HTMLElement.prototype.animate = origAnimate;
      if (origOffsetParent) {
        Object.defineProperty(HTMLElement.prototype, 'offsetParent', origOffsetParent);
      } else {
        delete (HTMLElement.prototype as any).offsetParent;
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('commits schedule updates immediately without animating while inactive or on tab return', () => {
    const origAnimate = HTMLElement.prototype.animate;
    const origOffsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
    const animateSpy = vi.fn(() => ({ cancel: vi.fn() }));
    HTMLElement.prototype.animate = animateSpy as any;
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() {
        return document.body;
      },
    });

    try {
      const makeSched = (id: string, title: string) => ({
        schedule_id: id,
        start_min: 600,
        end_min: 720,
        start_time_str: '10:00 AM',
        end_time_str: '12:00 PM',
        total_wasted_wait_min: 0,
        has_premium: false,
        premium_movie_count: 0,
        screenings: [
          {
            title,
            time: '10:00am',
            format_name: 'Digital',
            start_min: 600,
            end_min: 720,
            runtime_min: 120,
            trailer_min: 20,
            feature_start_min: 620,
            is_premium: false,
          },
        ],
        timeline_items: [
          {
            item_type: 'movie' as const,
            label: title,
            start_min: 600,
            end_min: 720,
            duration_min: 120,
            showing: {
              title,
              time: '10:00am',
              format_name: 'Digital',
              start_min: 600,
              end_min: 720,
              runtime_min: 120,
              trailer_min: 20,
              feature_start_min: 620,
              is_premium: false,
            },
          },
        ],
      });

      const schedA = makeSched('a', 'Lineup A') as any;
      const schedB = makeSched('b', 'Lineup B') as any;

      act(() => {
        root!.render(<SchedulesTab schedules={[schedA]} isSolving={false} isActive={false} />);
      });
      act(() => {
        root!.render(<SchedulesTab schedules={[schedB]} isSolving={false} isActive={false} />);
      });
      act(() => {
        root!.render(<SchedulesTab schedules={[schedB]} isSolving={false} isActive={true} />);
      });

      expect(animateSpy).not.toHaveBeenCalled();
      expect(container!.textContent).toContain('Lineup B');
    } finally {
      HTMLElement.prototype.animate = origAnimate;
      if (origOffsetParent) {
        Object.defineProperty(HTMLElement.prototype, 'offsetParent', origOffsetParent);
      } else {
        delete (HTMLElement.prototype as any).offsetParent;
      }
    }
  });

  it('cancels an in-flight exit animation when switching tabs mid-exit', () => {
    vi.useFakeTimers();
    const origAnimate = HTMLElement.prototype.animate;
    const origOffsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
    const cancelSpy = vi.fn();
    const animateSpy = vi.fn(() => ({ cancel: cancelSpy }));
    HTMLElement.prototype.animate = animateSpy as any;
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() {
        return document.body;
      },
    });

    try {
      const makeSched = (id: string, title: string) => ({
        schedule_id: id,
        start_min: 600,
        end_min: 720,
        start_time_str: '10:00 AM',
        end_time_str: '12:00 PM',
        total_wasted_wait_min: 0,
        has_premium: false,
        premium_movie_count: 0,
        screenings: [
          {
            title,
            time: '10:00am',
            format_name: 'Digital',
            start_min: 600,
            end_min: 720,
            runtime_min: 120,
            trailer_min: 20,
            feature_start_min: 620,
            is_premium: false,
          },
        ],
        timeline_items: [
          {
            item_type: 'movie' as const,
            label: title,
            start_min: 600,
            end_min: 720,
            duration_min: 120,
            showing: {
              title,
              time: '10:00am',
              format_name: 'Digital',
              start_min: 600,
              end_min: 720,
              runtime_min: 120,
              trailer_min: 20,
              feature_start_min: 620,
              is_premium: false,
            },
          },
        ],
      });

      const schedA = makeSched('a', 'Lineup A') as any;
      const schedB = makeSched('b', 'Lineup B') as any;

      act(() => {
        root!.render(<SchedulesTab schedules={[schedA]} isSolving={false} isActive={true} />);
      });
      act(() => {
        root!.render(<SchedulesTab schedules={[schedB]} isSolving={false} isActive={true} />);
      });
      // Exit animation started
      expect(animateSpy).toHaveBeenCalledTimes(1);

      // Hide tab mid-exit before 60ms timer fires
      act(() => {
        root!.render(<SchedulesTab schedules={[schedB]} isSolving={false} isActive={false} />);
      });
      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(container!.textContent).toContain('Lineup B');

      act(() => {
        vi.advanceTimersByTime(100);
        root!.render(<SchedulesTab schedules={[schedB]} isSolving={false} isActive={true} />);
      });
      expect(animateSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      HTMLElement.prototype.animate = origAnimate;
      if (origOffsetParent) {
        Object.defineProperty(HTMLElement.prototype, 'offsetParent', origOffsetParent);
      } else {
        delete (HTMLElement.prototype as any).offsetParent;
      }
    }
  });

  it('hides the header wait badge and action divider when wait is 0m, and shows it when > 0m', () => {
    const baseSched: any = {
      schedule_id: 1,
      start_min: 600,
      end_min: 800,
      start_time_str: '10:00am',
      end_time_str: '1:20pm',
      total_wasted_wait_min: 0,
      has_premium: false,
      timeline_items: [],
      is_relaxed: false,
    };

    act(() => {
      root!.render(
        <SchedulesTab
          schedules={[baseSched]}
          isSolving={false}
          isScheduleSaved={() => false}
          onToggleSaveSchedule={vi.fn()}
        />
      );
    });

    expect(container!.textContent).not.toContain('0m wait');
    const saveBtnZero = container!.querySelector('button[aria-label="Save schedule"]');
    expect(saveBtnZero?.parentElement?.className).not.toContain('border-l');

    act(() => {
      root!.render(
        <SchedulesTab
          schedules={[{ ...baseSched, total_wasted_wait_min: 15 }]}
          isSolving={false}
          isScheduleSaved={() => false}
          onToggleSaveSchedule={vi.fn()}
        />
      );
    });

    expect(container!.textContent).toContain('15m wait');
    const saveBtnWait = container!.querySelector('button[aria-label="Save schedule"]');
    expect(saveBtnWait?.parentElement?.className).toContain('border-l');
  });
});
