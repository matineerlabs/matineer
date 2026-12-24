import { describe, it, expect } from 'vitest';
import { ScheduleOptimizer, createMovieShowing, MovieShowing } from '../scheduleSolver';
import { ActivityBreak, parseMarathonTime } from '../time';
import { TimelineItemType } from '../../types/movie';

function buildSampleShowings(): MovieShowing[] {
  const showings: MovieShowing[] = [];

  // Movie 1: Coyote vs. Acme (runtime 103m)
  const cvaTimes: Array<{ format: string; time: string }> = [
    { format: 'Dolby Cinema at AMC', time: '10:40am' },
    { format: 'Dolby Cinema at AMC', time: '1:20pm' },
    { format: 'Dolby Cinema at AMC', time: '4:15pm' },
    { format: 'Dolby Cinema at AMC', time: '7:00pm' },
    { format: 'Laser at AMC', time: '12:45pm' },
    { format: 'Laser at AMC', time: '3:30pm' },
    { format: 'Laser at AMC', time: '6:15pm' },
  ];
  for (const item of cvaTimes) {
    showings.push(createMovieShowing({
      title: 'Coyote vs. Acme',
      theater: 'AMC Westminster',
      format_name: item.format,
      start_time_str: item.time,
      start_min: parseMarathonTime(item.time),
      runtime_min: 103,
      trailer_min: 20,
      is_a_list_eligible: true
    }));
  }

  // Movie 2: Tony (runtime 106m)
  const tonyTimes: Array<{ format: string; time: string }> = [
    { format: 'Laser at AMC', time: '1:10pm' },
    { format: 'Laser at AMC', time: '1:45pm' }, // 62m gap after 10:40am (ends 12:43pm), perfect for lunch
    { format: 'Laser at AMC', time: '4:00pm' },
    { format: 'Laser at AMC', time: '7:05pm' },
    { format: 'Digital', time: '11:00am' },
    { format: 'Digital', time: '2:15pm' },
    { format: 'Digital', time: '5:30pm' },
  ];
  for (const item of tonyTimes) {
    showings.push(createMovieShowing({
      title: 'Tony',
      theater: 'AMC Westminster',
      format_name: item.format,
      start_time_str: item.time,
      start_min: parseMarathonTime(item.time),
      runtime_min: 106,
      trailer_min: 20,
      is_a_list_eligible: true
    }));
  }

  // Movie 3: Wicked (runtime 160m)
  const wickedTimes: Array<{ format: string; time: string }> = [
    { format: 'Dolby Cinema at AMC', time: '12:00pm' },
    { format: 'Dolby Cinema at AMC', time: '3:45pm' },
    { format: 'Dolby Cinema at AMC', time: '7:30pm' },
    { format: 'Digital', time: '1:00pm' },
    { format: 'Digital', time: '5:00pm' },
  ];
  for (const item of wickedTimes) {
    showings.push(createMovieShowing({
      title: 'Wicked',
      theater: 'AMC Westminster',
      format_name: item.format,
      start_time_str: item.time,
      start_min: parseMarathonTime(item.time),
      runtime_min: 160,
      trailer_min: 20,
      is_a_list_eligible: true
    }));
  }

  return showings;
}

describe('ScheduleOptimizer', () => {
  const allShowings = buildSampleShowings();

  it('solves a valid 2-movie schedule', () => {
    const optimizer = new ScheduleOptimizer({
      showings: allShowings,
      num_movies: 2,
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 45
    });

    const schedules = optimizer.findSchedules(5);
    expect(schedules.length).toBeGreaterThan(0);

    const first = schedules[0];
    expect(first).toBeDefined();
    expect(first!.showings.length).toBe(2);
    expect(first!.showings[0]!.end_min).toBeLessThanOrEqual(first!.showings[1]!.start_min + 20); // within feature start
  });

  it('prioritizes premium formats when prefer_premium_formats is true', () => {
    const optimizer = new ScheduleOptimizer({
      showings: allShowings,
      num_movies: 2,
      prefer_premium_formats: true,
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 45
    });

    const schedules = optimizer.findSchedules(5);
    expect(schedules.length).toBeGreaterThan(0);
    expect(schedules[0]!.premium_showing_count).toBeGreaterThan(0);
  });

  it('respects required titles in schedules', () => {
    const optimizer = new ScheduleOptimizer({
      showings: allShowings,
      num_movies: 2,
      required_titles: new Set(['Wicked']),
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 45
    });

    const schedules = optimizer.findSchedules(5);
    expect(schedules.length).toBeGreaterThan(0);
    for (const sched of schedules) {
      expect(sched.showings.some(s => s.title === 'Wicked')).toBe(true);
    }
  });

  it('accommodates activity breaks like Lunch', () => {
    const lunch = new ActivityBreak(
      'Lunch',
      parseMarathonTime('11:30am'),
      parseMarathonTime('2:30pm'),
      45,
      90
    );

    const optimizer = new ScheduleOptimizer({
      showings: allShowings,
      num_movies: 2,
      activity_breaks: [lunch],
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 45,
      require_all_breaks: true
    });

    const schedules = optimizer.findSchedules(5);
    expect(schedules.length).toBeGreaterThan(0);
    const top = schedules[0];
    expect(top).toBeDefined();
    expect(top!.breaks.length).toBe(1);
    expect(top!.breaks[0]![0].name).toBe('Lunch');
    expect(top!.pattern_description).toContain('Lunch');
  });

  it('supports pinned anchor showings', () => {
    const anchor = createMovieShowing({
      title: 'Coyote vs. Acme',
      theater: 'AMC Westminster',
      format_name: 'Dolby Cinema at AMC',
      start_time_str: '10:40am',
      start_min: parseMarathonTime('10:40am'),
      runtime_min: 103,
      trailer_min: 20
    });

    const optimizer = new ScheduleOptimizer({
      showings: allShowings,
      num_movies: 2,
      pinned_showing: anchor,
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 45
    });

    const schedules = optimizer.findSchedules(5);
    expect(schedules.length).toBeGreaterThan(0);
    for (const sched of schedules) {
      expect(sched.showings.some(s => s.title === 'Coyote vs. Acme' && s.start_min === anchor.start_min)).toBe(true);
    }
  });

  describe('Flexible / Relaxed Fallback Discovery', () => {
    it('discovers schedules by auto-adding a break or relaxing wait when strict max_wait yields 0 results', () => {
      // Movie A ends at 12:00pm (10:00am + 20m trailer + 100m runtime), Movie B starts at 1:05pm (65m gap during Lunch)
      const showings = [
        createMovieShowing({
          title: 'Movie A',
          format_name: 'IMAX',
          start_time_str: '10:00am',
          start_min: parseMarathonTime('10:00am'),
          runtime_min: 100,
          trailer_min: 20,
        }),
        createMovieShowing({
          title: 'Movie B',
          format_name: 'IMAX',
          start_time_str: '1:05pm',
          start_min: parseMarathonTime('1:05pm'),
          runtime_min: 100,
          trailer_min: 20,
        }),
      ];

      const optimizer = new ScheduleOptimizer({
        showings,
        num_movies: 2,
        min_consecutive_wait_min: 0,
        max_consecutive_wait_min: 15, // Strict max wait is 15m, no breaks configured
      });

      expect(optimizer.findSchedules()).toHaveLength(0);

      const fallback = optimizer.findSchedulesWithFallback(5, 3);
      expect(fallback).toHaveLength(1);
      expect(fallback[0]!.is_relaxed).toBe(true);
      expect(fallback[0]!.showings).toHaveLength(2);
      expect(fallback[0]!.relaxations.some((r) => r.type === 'break_added')).toBe(true);
      expect(fallback[0]!.breaks[0]![0].name).toBe('Lunch');
    });

    it('discovers schedules by removing a required break when only tight connections exist', () => {
      // Movie A ends at 12:00pm, Movie B starts at 12:10pm (10m gap, cannot fit 60m Lunch)
      const showings = [
        createMovieShowing({
          title: 'Movie A',
          format_name: 'Dolby',
          start_time_str: '10:00am',
          start_min: parseMarathonTime('10:00am'),
          runtime_min: 100,
          trailer_min: 20,
        }),
        createMovieShowing({
          title: 'Movie B',
          format_name: 'Dolby',
          start_time_str: '12:10pm',
          start_min: parseMarathonTime('12:10pm'),
          runtime_min: 100,
          trailer_min: 20,
        }),
      ];

      const lunch = new ActivityBreak('Lunch', 660, 870, 50, 85);
      const optimizer = new ScheduleOptimizer({
        showings,
        num_movies: 2,
        activity_breaks: [lunch],
        min_consecutive_wait_min: 0,
        max_consecutive_wait_min: 15,
        require_all_breaks: true,
      });

      expect(optimizer.findSchedules()).toHaveLength(0);

      const fallback = optimizer.findSchedulesWithFallback(5, 3);
      expect(fallback).toHaveLength(1);
      expect(fallback[0]!.is_relaxed).toBe(true);
      expect(fallback[0]!.relaxations.some((r) => r.type === 'break_omitted')).toBe(true);
    });

    it('discovers schedules using fallback formats and slightly relaxed time windows', () => {
      const showings = [
        createMovieShowing({
          title: 'Movie A',
          format_name: 'IMAX',
          start_time_str: '9:15am', // 15m before 9:30am earliest_start
          start_min: parseMarathonTime('9:15am'),
          runtime_min: 100,
          trailer_min: 20,
        }),
        createMovieShowing({
          title: 'Movie B',
          format_name: 'Digital',
          start_time_str: '11:25am', // 10m after Movie A ends (11:15am), marked as format fallback
          start_min: parseMarathonTime('11:25am'),
          runtime_min: 100,
          trailer_min: 20,
          is_format_fallback: true,
        }),
      ];

      const optimizer = new ScheduleOptimizer({
        showings,
        num_movies: 2,
        earliest_start_min: parseMarathonTime('9:30am'),
        latest_end_min: parseMarathonTime('10:00pm'),
        min_consecutive_wait_min: 0,
        max_consecutive_wait_min: 15,
      });

      expect(optimizer.findSchedules()).toHaveLength(0);

      const fallback = optimizer.findSchedulesWithFallback(5, 3);
      expect(fallback).toHaveLength(1);
      expect(fallback[0]!.is_relaxed).toBe(true);
      expect(fallback[0]!.relaxations.some((r) => r.type === 'time_window')).toBe(true);
      expect(fallback[0]!.relaxations.some((r) => r.type === 'format_fallback')).toBe(true);
    });
    it('always supplements strict schedules up to maxSupplement without increasing total count when filters tighten', () => {
      // Movie A at 10:00am (ends 12:00pm), Movie B at 12:10pm (10m gap), Movie C at 12:25pm (25m gap)
      const showings = [
        createMovieShowing({
          title: 'Movie A',
          format_name: 'IMAX',
          start_time_str: '10:00am',
          start_min: parseMarathonTime('10:00am'),
          runtime_min: 100,
          trailer_min: 20,
        }),
        createMovieShowing({
          title: 'Movie B',
          format_name: 'IMAX',
          start_time_str: '12:10pm',
          start_min: parseMarathonTime('12:10pm'),
          runtime_min: 100,
          trailer_min: 20,
        }),
        createMovieShowing({
          title: 'Movie C',
          format_name: 'IMAX',
          start_time_str: '12:25pm',
          start_min: parseMarathonTime('12:25pm'),
          runtime_min: 100,
          trailer_min: 20,
        }),
      ];

      const optimizer = new ScheduleOptimizer({
        showings,
        num_movies: 2,
        min_consecutive_wait_min: 0,
        max_consecutive_wait_min: 15, // A->B (10m) is strict; A->C (25m) is +10m relaxed
      });

      const results = optimizer.findSchedulesWithFallback(20, 5);
      expect(results).toHaveLength(2);
      expect(results[0]!.is_relaxed).toBe(false);
      expect(results[1]!.is_relaxed).toBe(true);
      expect(results[1]!.relaxations[0]!.note).toBe('+10m over max wait');
    });

    it('prefers deeper trailer overlap (lower net_wait_min) over earlier end_min when relaxed penalties and wasted wait tie', () => {
      // Mirrors:
      // #1: Club Kid (1:15pm -> 3:42pm) -> Hunger Games (3:40pm -> 6:43pm, -2m overlap) -> Dinner (6:43-7:15, 32m) -> Hexed (7:15pm -> 9:29pm)
      // #2: Hexed (1:45pm -> 3:59pm) -> Hunger Games (3:40pm -> 6:43pm, -19m overlap) -> Dinner (6:43-7:15, 32m) -> Club Kid (7:15pm -> 9:42pm)
      const showings = [
        createMovieShowing({
          title: 'Club Kid',
          format_name: 'Laser at AMC',
          start_time_str: '1:15pm',
          start_min: parseMarathonTime('1:15pm'),
          runtime_min: 122,
          trailer_min: 25,
        }),
        createMovieShowing({
          title: 'Club Kid',
          format_name: 'Laser at AMC',
          start_time_str: '7:15pm',
          start_min: parseMarathonTime('7:15pm'),
          runtime_min: 122,
          trailer_min: 25,
        }),
        createMovieShowing({
          title: "Disney's Hexed",
          format_name: 'Laser at AMC',
          start_time_str: '1:45pm',
          start_min: parseMarathonTime('1:45pm'),
          runtime_min: 109,
          trailer_min: 25,
        }),
        createMovieShowing({
          title: "Disney's Hexed",
          format_name: 'Laser at AMC',
          start_time_str: '7:15pm',
          start_min: parseMarathonTime('7:15pm'),
          runtime_min: 109,
          trailer_min: 25,
        }),
        createMovieShowing({
          title: 'The Hunger Games: Sunrise on the Reaping',
          format_name: 'Laser at AMC',
          start_time_str: '3:40pm',
          start_min: parseMarathonTime('3:40pm'),
          runtime_min: 158,
          trailer_min: 25,
        }),
      ];

      const dinner = new ActivityBreak(
        'Dinner',
        parseMarathonTime('5:00pm'),
        parseMarathonTime('8:30pm'),
        45,
        90
      );

      const optimizer = new ScheduleOptimizer({
        showings,
        num_movies: 3,
        activity_breaks: [dinner],
        min_consecutive_wait_min: -20,
        max_consecutive_wait_min: 15,
        require_all_breaks: true,
      });

      expect(optimizer.findSchedules()).toHaveLength(0);

      const results = optimizer.findSchedulesWithFallback(20, 5);
      expect(results).toHaveLength(2);
      expect(results[0]!.penalty_score).toBe(results[1]!.penalty_score);
      expect(results[0]!.total_wasted_wait_min).toBe(0);
      expect(results[1]!.total_wasted_wait_min).toBe(0);
      expect(results[0]!.showings[0]!.title).toBe("Disney's Hexed");
      expect(results[0]!.net_wait_min).toBeLessThan(results[1]!.net_wait_min);
      expect(results[0]!.end_time_str).toBe('9:42pm');
      expect(results[1]!.end_time_str).toBe('9:29pm');
    });
  });

  it('folds pre-break gaps into the break so there is never a wait before a break', () => {
    // Movie A ends at 4:58pm (2:45pm + 25m trailers + 108m runtime), Movie B starts at 6:30pm.
    // Dinner window starts at 5:00pm (2m after Movie A ends).
    const showings = [
      createMovieShowing({
        title: 'Clayface',
        format_name: 'Digital',
        start_time_str: '2:45pm',
        start_min: parseMarathonTime('2:45pm'),
        runtime_min: 108,
        trailer_min: 25,
      }),
      createMovieShowing({
        title: 'Drummer Boy',
        format_name: 'Digital',
        start_time_str: '6:30pm',
        start_min: parseMarathonTime('6:30pm'),
        runtime_min: 129,
        trailer_min: 25,
      }),
    ];

    const dinner = new ActivityBreak(
      'Dinner',
      parseMarathonTime('5:00pm'),
      parseMarathonTime('8:30pm'),
      50,
      95
    );

    const strictOptimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      activity_breaks: [dinner],
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 15,
      require_all_breaks: true,
    });

    const strictSchedules = strictOptimizer.findSchedules();
    expect(strictSchedules).toHaveLength(1);
    const strictItems = strictSchedules[0]!.timeline_items;
    expect(strictItems.map((i) => i.item_type)).toEqual([
      TimelineItemType.MOVIE,
      TimelineItemType.BREAK,
      TimelineItemType.MOVIE,
    ]);
    expect(strictItems[1]!.start_min).toBe(parseMarathonTime('4:58pm'));
    expect(strictItems[1]!.end_min).toBe(parseMarathonTime('6:30pm'));
    expect(strictItems[1]!.duration_min).toBe(92);
    expect(strictSchedules[0]!.total_wasted_wait_min).toBe(0);

    // Also verify auto-added relaxed break folds the pre-window 2m into the break
    const relaxedOptimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 15,
    });
    const relaxedSchedules = relaxedOptimizer.findSchedulesWithFallback(5, 3);
    expect(relaxedSchedules).toHaveLength(1);
    const relaxedItems = relaxedSchedules[0]!.timeline_items;
    expect(relaxedItems.map((i) => i.item_type)).toEqual([
      TimelineItemType.MOVIE,
      TimelineItemType.BREAK,
      TimelineItemType.MOVIE,
    ]);
    expect(relaxedItems[1]!.start_min).toBe(parseMarathonTime('4:58pm'));
    expect(relaxedItems[1]!.duration_min).toBe(92);
    expect(relaxedSchedules[0]!.total_wasted_wait_min).toBe(0);
  });

  it('allows breaks when max_consecutive_wait_min is null', () => {
    const showings = [
      createMovieShowing({
        title: 'Morning Film',
        theater: 'AMC Test',
        format_name: 'Digital',
        start_time_str: '11:00am',
        start_min: parseMarathonTime('11:00am'),
        runtime_min: 100,
        trailer_min: 20, // ends 1:00pm
      }),
      createMovieShowing({
        title: 'Afternoon Film',
        theater: 'AMC Test',
        format_name: 'Digital',
        start_time_str: '2:15pm',
        start_min: parseMarathonTime('2:15pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    // Gap is 1:00pm - 2:15pm (75m). Lunch window ends at 2:00pm (60m break + 15m wait_after).
    const lunchBreak = new ActivityBreak('Lunch', 660, 840, 45, 90);
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      activity_breaks: [lunchBreak],
      max_consecutive_wait_min: null,
      require_all_breaks: true,
    });

    const schedules = optimizer.findSchedules();
    expect(schedules).toHaveLength(1);
    expect(schedules[0]!.breaks).toHaveLength(1);
  });

  it('consumes configured Intermission for a 95m midday gap instead of omitting it and auto-adding Lunch', () => {
    // Movie A ends 1:10pm, Movie B starts 2:45pm (95m gap during Lunch window)
    const showings = [
      createMovieShowing({
        title: 'Wicker',
        format_name: 'Laser',
        start_time_str: '11:00am',
        start_min: parseMarathonTime('11:00am'),
        runtime_min: 105,
        trailer_min: 25,
      }),
      createMovieShowing({
        title: 'Josephine',
        format_name: 'Laser',
        start_time_str: '2:45pm',
        start_min: parseMarathonTime('2:45pm'),
        runtime_min: 114,
        trailer_min: 25,
      }),
    ];

    const intermission = new ActivityBreak('Intermission', 0, 1800, 105, 150);
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      activity_breaks: [intermission],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      require_all_breaks: true,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.breaks).toHaveLength(1);
    expect(sched.breaks[0]![0].name).toBe('Intermission');
    expect(sched.relaxations.some((r) => r.type === 'break_omitted')).toBe(false);
    expect(sched.relaxations.some((r) => r.type === 'break_added')).toBe(false);
    expect(sched.relaxations.some((r) => r.type === 'break_resized')).toBe(true);
  });

  it('resizes a configured Break during lunch hours instead of omitting it for an auto-added Lunch break', () => {
    // Movie A ends 12:00pm, Movie B starts 1:15pm (75m gap inside Lunch window 11:00am-2:30pm)
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '10:00am',
        start_min: parseMarathonTime('10:00am'),
        runtime_min: 100,
        trailer_min: 20,
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '1:15pm',
        start_min: parseMarathonTime('1:15pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const intermission = new ActivityBreak('Intermission', 0, 1800, 180, 180);
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      activity_breaks: [intermission],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      require_all_breaks: true,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.breaks).toHaveLength(1);
    expect(sched.breaks[0]![0].name).toBe('Intermission');
    expect(sched.relaxations.some((r) => r.type === 'break_added')).toBe(false);
    expect(sched.relaxations.some((r) => r.type === 'break_omitted')).toBe(false);
    expect(sched.relaxations.some((r) => r.type === 'break_resized')).toBe(true);
  });

  it('auto-adds a canonical Intermission (Break) for non-meal 20m-60m gaps', () => {
    // Movie A ends 3:00pm, Movie B starts 3:40pm (40m gap outside meal windows)
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '1:00pm',
        start_min: parseMarathonTime('1:00pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '3:40pm',
        start_min: parseMarathonTime('3:40pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.breaks[0]![0].name).toBe('Intermission');
    expect(sched.relaxations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'break_added',
          target: 'Intermission',
          description: 'Added 40m Break',
        }),
      ])
    );
  });

  it('encompasses the entire gap for relaxed configured breaks without leaving a post-break wait', () => {
    // Josephine ends at 5:19pm, End Of The Century starts at 7:30pm (131m gap inside Dinner window).
    const showings = [
      createMovieShowing({
        title: 'Josephine',
        format_name: 'Laser at AMC',
        start_time_str: '3:00pm',
        start_min: parseMarathonTime('3:00pm'),
        runtime_min: 114,
        trailer_min: 25, // ends 5:19pm
      }),
      createMovieShowing({
        title: 'End Of The Century',
        format_name: 'Laser at AMC',
        start_time_str: '7:30pm',
        start_min: parseMarathonTime('7:30pm'),
        runtime_min: 90,
        trailer_min: 25,
      }),
    ];

    const dinner = new ActivityBreak(
      'Dinner',
      parseMarathonTime('5:00pm'),
      parseMarathonTime('8:30pm'),
      75,
      110
    );

    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      activity_breaks: [dinner],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      require_all_breaks: true,
    });

    expect(optimizer.findSchedules()).toHaveLength(0);

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    const items = sched.timeline_items;
    expect(items.map((i) => i.item_type)).toEqual([
      TimelineItemType.MOVIE,
      TimelineItemType.BREAK,
      TimelineItemType.MOVIE,
    ]);
    expect(items[1]!.start_min).toBe(parseMarathonTime('5:19pm'));
    expect(items[1]!.end_min).toBe(parseMarathonTime('7:30pm'));
    expect(items[1]!.duration_min).toBe(131);
    expect(sched.total_wasted_wait_min).toBe(0);
    expect(sched.relaxations.some((r) => r.type === 'max_wait')).toBe(false);
    expect(sched.relaxations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'break_resized',
          target: 'Dinner',
          note: 'longer break',
        }),
      ])
    );
  });

  it('encompasses the entire gap for auto-added meal breaks without leaving a post-break wait', () => {
    // Movie A ends at 5:15pm, Movie B starts at 7:15pm (120m gap, within 110 + 15m max wait).
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '3:00pm',
        start_min: parseMarathonTime('3:00pm'),
        runtime_min: 115,
        trailer_min: 20, // ends 5:15pm
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '7:15pm',
        start_min: parseMarathonTime('7:15pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    const items = sched.timeline_items;
    expect(items.map((i) => i.item_type)).toEqual([
      TimelineItemType.MOVIE,
      TimelineItemType.BREAK,
      TimelineItemType.MOVIE,
    ]);
    expect(items[1]!.start_min).toBe(parseMarathonTime('5:15pm'));
    expect(items[1]!.end_min).toBe(parseMarathonTime('7:15pm'));
    expect(items[1]!.duration_min).toBe(120);
    expect(sched.total_wasted_wait_min).toBe(0);
    expect(sched.relaxations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'break_added',
          target: 'Dinner',
          description: 'Added 120m Dinner break',
        }),
      ])
    );
  });

  it('folds post-window gaps into strict breaks so there is never a wait after a break', () => {
    // Lunch window ends at 2:30pm; Movie A ends 1:20pm, Movie B starts 2:40pm (80m gap <= 85m max).
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '11:20am',
        start_min: parseMarathonTime('11:20am'),
        runtime_min: 100,
        trailer_min: 20, // ends 1:20pm
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '2:40pm',
        start_min: parseMarathonTime('2:40pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const lunch = new ActivityBreak(
      'Lunch',
      parseMarathonTime('11:00am'),
      parseMarathonTime('2:30pm'),
      50,
      85
    );

    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      activity_breaks: [lunch],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      require_all_breaks: true,
    });

    const schedules = optimizer.findSchedules();
    expect(schedules).toHaveLength(1);
    const items = schedules[0]!.timeline_items;
    expect(items.map((i) => i.item_type)).toEqual([
      TimelineItemType.MOVIE,
      TimelineItemType.BREAK,
      TimelineItemType.MOVIE,
    ]);
    expect(items[1]!.start_min).toBe(parseMarathonTime('1:20pm'));
    expect(items[1]!.end_min).toBe(parseMarathonTime('2:40pm'));
    expect(items[1]!.duration_min).toBe(80);
    expect(schedules[0]!.total_wasted_wait_min).toBe(0);
  });

  it('picks the lowest-penalty relaxed break instead of the first break in the list', () => {
    // Intermission (15m: 10..25m) is listed before Dinner (90m: 75..110m).
    // 120m gap from 5:30pm to 7:30pm should pick Dinner (penalty 13) over Intermission (penalty 55.5 + 35 omitted).
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '3:30pm',
        start_min: parseMarathonTime('3:30pm'),
        runtime_min: 100,
        trailer_min: 20, // ends 5:30pm
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '7:30pm',
        start_min: parseMarathonTime('7:30pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const intermission = new ActivityBreak('Intermission', 0, 1800, 10, 25);
    const dinner = new ActivityBreak(
      'Dinner',
      parseMarathonTime('5:00pm'),
      parseMarathonTime('8:30pm'),
      75,
      110
    );

    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      activity_breaks: [intermission, dinner],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      require_all_breaks: true,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.breaks).toHaveLength(1);
    expect(sched.breaks[0]![0].name).toBe('Dinner');
    expect(sched.relaxations.some((r) => r.type === 'break_omitted' && r.target === 'Dinner')).toBe(false);
  });

  it('backtracks over strict break assignments instead of greedily consuming the first matching break', () => {
    // Gap 1 (11:00am-11:35am = 35m) matches both Lunch (25..45m) and Intermission (20..40m).
    // Gap 2 (1:30pm-2:12pm = 42m) only matches Lunch (exceeds Intermission 40m max and 15m max wait).
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '9:00am',
        start_min: parseMarathonTime('9:00am'),
        runtime_min: 100,
        trailer_min: 20, // ends 11:00am
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '11:35am',
        start_min: parseMarathonTime('11:35am'),
        runtime_min: 95,
        trailer_min: 20, // ends 1:30pm
      }),
      createMovieShowing({
        title: 'Movie C',
        format_name: 'Digital',
        start_time_str: '2:12pm',
        start_min: parseMarathonTime('2:12pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const lunch = new ActivityBreak('Lunch', parseMarathonTime('11:00am'), parseMarathonTime('2:30pm'), 25, 45);
    const intermission = new ActivityBreak('Intermission', 0, 1800, 20, 40);

    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 3,
      activity_breaks: [lunch, intermission],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      require_all_breaks: true,
    });

    const schedules = optimizer.findSchedules();
    expect(schedules).toHaveLength(1);
    expect(schedules[0]!.breaks.map((b) => b[0].name)).toEqual(['Intermission', 'Lunch']);
  });

  it('backtracks over taking a direct wait so a required break can be saved for a later gap', () => {
    // Gap 1 (11:00am-11:25am = 25m) fits both Lunch (25..45m) and direct wait (<= 30m).
    // Gap 2 (1:25pm-2:10pm = 45m) ONLY fits Lunch (45 > 30m max wait).
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '9:00am',
        start_min: parseMarathonTime('9:00am'),
        runtime_min: 100,
        trailer_min: 20, // ends 11:00am
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '11:25am',
        start_min: parseMarathonTime('11:25am'),
        runtime_min: 100,
        trailer_min: 20, // ends 1:25pm
      }),
      createMovieShowing({
        title: 'Movie C',
        format_name: 'Digital',
        start_time_str: '2:10pm',
        start_min: parseMarathonTime('2:10pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const lunch = new ActivityBreak('Lunch', parseMarathonTime('11:00am'), parseMarathonTime('2:30pm'), 25, 45);

    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 3,
      activity_breaks: [lunch],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 30,
      require_all_breaks: true,
    });

    const schedules = optimizer.findSchedules();
    expect(schedules).toHaveLength(1);
    expect(schedules[0]!.breaks).toHaveLength(1);
    expect(schedules[0]!.breaks[0]![1]).toBe(parseMarathonTime('1:25pm'));
    expect(schedules[0]!.breaks[0]![2]).toBe(parseMarathonTime('2:10pm'));
    expect(schedules[0]!.total_wasted_wait_min).toBe(25);
  });

  it('does not let a penalized relaxed break hijack a 0-penalty direct wait in relaxed mode', () => {
    // Movie A starts 10m early (9:50am vs 10:00am earliest) -> forces relaxed path.
    // Gap 1 = 15m (normal direct wait within 5..45m, 0 penalty).
    // Gap 2 = 60m (exact strict Intermission 50..90m, 0 penalty).
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '9:50am',
        start_min: parseMarathonTime('9:50am'),
        runtime_min: 100,
        trailer_min: 20, // ends 11:50am
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '12:05pm',
        start_min: parseMarathonTime('12:05pm'),
        runtime_min: 100,
        trailer_min: 20, // ends 2:05pm
      }),
      createMovieShowing({
        title: 'Movie C',
        format_name: 'Digital',
        start_time_str: '3:05pm',
        start_min: parseMarathonTime('3:05pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const intermission = new ActivityBreak('Intermission', 0, 1800, 50, 90);
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 3,
      activity_breaks: [intermission],
      earliest_start_min: parseMarathonTime('10:00am'),
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 45,
      require_all_breaks: true,
    });

    expect(optimizer.findSchedules()).toHaveLength(0);
    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.breaks).toHaveLength(1);
    expect(sched.breaks[0]![1]).toBe(parseMarathonTime('2:05pm'));
    expect(sched.breaks[0]![2]).toBe(parseMarathonTime('3:05pm'));
    expect(sched.relaxations.map((r) => r.type)).toEqual(['time_window']);
    expect(sched.penalty_score).toBe(15);
  });

  it('preserves max_consecutive_wait_min = null and does not clamp max_consecutive_wait_min > 60 in relaxed mode', () => {
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '9:50am',
        start_min: parseMarathonTime('9:50am'),
        runtime_min: 100,
        trailer_min: 20, // ends 11:50am
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '1:00pm',
        start_min: parseMarathonTime('1:00pm'), // 70m gap
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    // null means unlimited wait: strict solver should allow a 70m gap without breaks
    const unlimitedOptimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      max_consecutive_wait_min: null,
    });
    expect(unlimitedOptimizer.max_consecutive_wait_min).toBeNull();
    expect(unlimitedOptimizer.findSchedules()).toHaveLength(1);

    // max_consecutive_wait_min = 75 with early start (9:50am vs 10:00am) should keep the 70m wait unpenalized
    const highMaxOptimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      earliest_start_min: parseMarathonTime('10:00am'),
      max_consecutive_wait_min: 75,
    });
    const fallback = highMaxOptimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    expect(fallback[0]!.breaks).toHaveLength(0);
    expect(fallback[0]!.relaxations.map((r) => r.type)).toEqual(['time_window']);
  });

  it('ranks strict schedules by lower total_wasted_wait_min before net_wait_min', () => {
    // Schedule 1 (A -> B -> C): 80m Lunch + 5m wait -> wasted = 5, net = 85
    // Schedule 2 (A -> D -> C): 50m Lunch + 30m wait -> wasted = 30, net = 80
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '10:00am',
        start_min: parseMarathonTime('10:00am'),
        runtime_min: 100,
        trailer_min: 20, // ends 12:00pm
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '1:20pm',
        start_min: parseMarathonTime('1:20pm'),
        runtime_min: 100,
        trailer_min: 20, // ends 3:20pm
      }),
      createMovieShowing({
        title: 'Movie D',
        format_name: 'Digital',
        start_time_str: '12:50pm',
        start_min: parseMarathonTime('12:50pm'),
        runtime_min: 105,
        trailer_min: 20, // ends 2:55pm
      }),
      createMovieShowing({
        title: 'Movie C',
        format_name: 'Digital',
        start_time_str: '3:25pm',
        start_min: parseMarathonTime('3:25pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const lunch = new ActivityBreak('Lunch', parseMarathonTime('11:00am'), parseMarathonTime('2:30pm'), 50, 85);
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 3,
      required_titles: new Set(['Movie A', 'Movie C']),
      activity_breaks: [lunch],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 45,
      require_all_breaks: true,
    });

    const schedules = optimizer.findSchedules(5);
    expect(schedules).toHaveLength(2);
    expect(schedules[0]!.total_wasted_wait_min).toBe(5);
    expect(schedules[0]!.net_wait_min).toBe(85);
    expect(schedules[1]!.total_wasted_wait_min).toBe(30);
    expect(schedules[1]!.net_wait_min).toBe(80);
  });

  it('tags break relaxations with start_min so duplicate-label breaks are uniquely identified', () => {
    // Gap 1 (12:00pm-1:00pm = 60m) strictly matches configured Intermission (50..90m).
    // Gap 2 (3:00pm-3:40pm = 40m) exceeds max_wait=15 (relaxedMaxWait=35) and auto-adds a second Intermission.
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '10:00am',
        start_min: parseMarathonTime('10:00am'),
        runtime_min: 100,
        trailer_min: 20, // ends 12:00pm
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '1:00pm',
        start_min: parseMarathonTime('1:00pm'),
        runtime_min: 100,
        trailer_min: 20, // ends 3:00pm
      }),
      createMovieShowing({
        title: 'Movie C',
        format_name: 'Digital',
        start_time_str: '3:40pm',
        start_min: parseMarathonTime('3:40pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const intermission = new ActivityBreak('Intermission', 0, 1800, 50, 90);
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 3,
      activity_breaks: [intermission],
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      require_all_breaks: true,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.breaks).toHaveLength(2);
    const addedRel = sched.relaxations.find((r) => r.type === 'break_added');
    expect(addedRel).toBeDefined();
    expect(addedRel!.target).toBe('Intermission');
    expect(addedRel!.start_min).toBe(parseMarathonTime('3:00pm'));
  });

  it('retains late-night showings ending after 2:00 AM in relaxed fallback schedules', () => {
    // Movie A ends 11:50pm; Movie B starts 12:30am (40m wait > 30m max) and ends 2:30am (1590m).
    // With latest_end_min = 3:00am (1620m), relaxed mode must not clamp back to 2:00am (1560m).
    const showings = [
      createMovieShowing({
        title: 'Late Movie A',
        format_name: 'Digital',
        start_time_str: '9:50pm',
        start_min: parseMarathonTime('9:50pm'),
        runtime_min: 100,
        trailer_min: 20, // ends 11:50pm
      }),
      createMovieShowing({
        title: 'Late Movie B',
        format_name: 'Digital',
        start_time_str: '12:30am',
        start_min: parseMarathonTime('12:30am'),
        runtime_min: 100,
        trailer_min: 20, // ends 2:30am (1590)
      }),
    ];

    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      earliest_start_min: parseMarathonTime('9:00pm'),
      latest_end_min: parseMarathonTime('3:00am'),
      min_consecutive_wait_min: 5,
      max_consecutive_wait_min: 30,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    expect(fallback[0]!.is_relaxed).toBe(true);
    expect(fallback[0]!.end_time_str).toBe('2:30am');
  });

  it('consumes a configured Break as shorter break instead of emitting No Break + auto-added', () => {
    // Movie A ends at 2:44pm; Movie B starts at 3:25pm (41m gap > 30m relaxed max wait).
    // User asked for a 3h (180m) Break — it should be shortened to 41m, not omitted and re-added.
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '12:30pm',
        start_min: parseMarathonTime('12:30pm'),
        runtime_min: 114,
        trailer_min: 20, // ends 2:44pm
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '3:25pm',
        start_min: parseMarathonTime('3:25pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const longBreak = new ActivityBreak('Intermission', 0, 1800, 180, 180);
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      activity_breaks: [longBreak],
      require_all_breaks: true,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.breaks).toHaveLength(1);
    expect(sched.relaxations.some((r) => r.type === 'break_omitted')).toBe(false);
    expect(sched.relaxations.some((r) => r.type === 'break_added')).toBe(false);
    expect(sched.relaxations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'break_resized',
          target: 'Intermission',
          note: 'shorter break',
          description: 'Break shortened to 41m',
        }),
      ])
    );
  });

  it('reports break_window (not break_resized) when a windowed Intermission matches step 3 with in-range duration', () => {
    // Windowed Intermission: 6:00pm-8:00pm, 30m-60m. Gap: 5:30pm-6:15pm (45m, in duration range, 30m early).
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '3:30pm',
        start_min: parseMarathonTime('3:30pm'),
        runtime_min: 100,
        trailer_min: 20, // ends 5:30pm
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '6:15pm',
        start_min: parseMarathonTime('6:15pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const eveningBreak = new ActivityBreak(
      'Intermission',
      parseMarathonTime('6:00pm'),
      parseMarathonTime('8:00pm'),
      30,
      60
    );
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 2,
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      activity_breaks: [eveningBreak],
      require_all_breaks: true,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.relaxations.some((r) => r.type === 'break_resized')).toBe(false);
    expect(sched.relaxations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'break_window',
          target: 'Intermission',
          note: 'outside usual window',
        }),
      ])
    );
  });

  it('does not pull a far-away windowed Intermission into a lunchtime gap when an evening slot fits', () => {
    // Movie A ends 12:00pm, Movie B starts 12:45pm (45m Lunch gap) and ends 6:00pm,
    // Movie C starts 6:45pm (45m gap fitting the configured 6:00pm-8:00pm Break).
    const showings = [
      createMovieShowing({
        title: 'Movie A',
        format_name: 'Digital',
        start_time_str: '10:00am',
        start_min: parseMarathonTime('10:00am'),
        runtime_min: 100,
        trailer_min: 20, // ends 12:00pm
      }),
      createMovieShowing({
        title: 'Movie B',
        format_name: 'Digital',
        start_time_str: '12:45pm',
        start_min: parseMarathonTime('12:45pm'),
        runtime_min: 295,
        trailer_min: 20, // ends 6:00pm
      }),
      createMovieShowing({
        title: 'Movie C',
        format_name: 'Digital',
        start_time_str: '6:45pm',
        start_min: parseMarathonTime('6:45pm'),
        runtime_min: 100,
        trailer_min: 20,
      }),
    ];

    const eveningBreak = new ActivityBreak(
      'Intermission',
      parseMarathonTime('6:00pm'),
      parseMarathonTime('8:00pm'),
      30,
      60
    );
    const optimizer = new ScheduleOptimizer({
      showings,
      num_movies: 3,
      min_consecutive_wait_min: 0,
      max_consecutive_wait_min: 15,
      activity_breaks: [eveningBreak],
      require_all_breaks: true,
    });

    const fallback = optimizer.findSchedulesWithFallback(5, 3);
    expect(fallback).toHaveLength(1);
    const sched = fallback[0]!;
    expect(sched.breaks.map(([b]) => b.name)).toEqual(['Lunch', 'Intermission']);
    expect(sched.relaxations.some((r) => r.type === 'break_window')).toBe(false);
    expect(sched.relaxations.some((r) => r.type === 'break_omitted')).toBe(false);
  });
});
