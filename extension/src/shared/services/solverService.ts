import { MovieDayStatus, isAccessibilityFormat } from '../types/movie';
import { normalizeFormatName, resolveAllowedFormats } from '../types/formats';
import { cacheRepo } from '../db/repositories/cacheRepo';
import { preferencesRepo } from '../db/repositories/preferencesRepo';
import { ScheduleOptimizer, createMovieShowing, MovieShowing, serializeSchedule } from '../utils/scheduleSolver';
import { evaluateConfiguredBreaks } from '../utils/breaks';
import { parseMarathonTime, ActivityBreak } from '../utils/time';
import { resolveTheaterId } from '../utils/theaterAliases';
import type { MovieResponse, ScheduleResponse, SolveSchedulesRequest } from '../types/schemas';

export async function solveSchedulesService(
  req: SolveSchedulesRequest
): Promise<ScheduleResponse[]> {
  const providerId = 'amc';
  const theaterId = resolveTheaterId(req.theater_id || '');
  const dateStr = req.date;

  let rawMovies: MovieResponse[];
  if (Array.isArray(req.movies) && req.movies.length > 0) {
    rawMovies = req.movies;
  } else {
    const cachedShowtimes = await cacheRepo.getShowtimes(providerId, theaterId, dateStr, 0);
    if (!cachedShowtimes || !cachedShowtimes.movies) {
      return [];
    }
    rawMovies = cachedShowtimes.movies;
  }
  const daySelections = await preferencesRepo.getDaySelectionsForDate(dateStr);
  const { seen_movies, wont_watch_movies } = await preferencesRepo.getAllMovieStatuses();
  const excludeTitles = new Set([...seen_movies, ...wont_watch_movies].map((t) => t.toLowerCase()));

  const requiredTitles = new Set<string>();
  const activeShowings: MovieShowing[] = [];

  for (const m of rawMovies) {
    const titleLower = m.title.toLowerCase();
    const conf = daySelections[titleLower];
    const status: MovieDayStatus = excludeTitles.has(titleLower)
      ? MovieDayStatus.EXCLUDE
      : conf?.status || MovieDayStatus.INCLUDE;

    if (status === MovieDayStatus.EXCLUDE) continue;
    if (status === MovieDayStatus.MUST_SEE) requiredTitles.add(m.title);

    const availableFmts =
      m.all_formats && m.all_formats.length > 0
        ? m.all_formats
        : Object.keys(m.showings_by_format || {});
    const requestedFmts = req.movie_formats?.[m.title];
    const allowedFmts = resolveAllowedFormats(
      availableFmts,
      requestedFmts && requestedFmts.length > 0 ? requestedFmts : conf?.allowed_formats
    );
    const allowedSet = new Set(allowedFmts.map(normalizeFormatName));
    const userAllowsAccessibility = Array.from(allowedSet).some((f) => isAccessibilityFormat(f));

    for (const [fmt, items] of Object.entries(m.showings_by_format || {})) {
      const isAllowedFormat = allowedSet.has(normalizeFormatName(fmt));
      if (!isAllowedFormat) {
        // Never fallback into accessibility formats unless user already opted into one for this movie
        if (!userAllowsAccessibility && isAccessibilityFormat(fmt)) {
          continue;
        }
      }
      for (const item of items) {
        const isSoldOut = typeof item === 'string' ? false : !!item.is_sold_out;
        if (isSoldOut) continue;

        const timeStr = typeof item === 'string' ? item : item.time || (item as any)[0];
        const startMin = parseMarathonTime(timeStr);
        const bookingUrl = typeof item === 'string' ? undefined : item.url || (item as any)[1];
        const bookingUrls =
          typeof item === 'string' ? [] : item.booking_urls || (bookingUrl ? [bookingUrl] : []);

        activeShowings.push(
          createMovieShowing({
            title: m.title,
            theater: theaterId,
            format_name: fmt,
            start_time_str: timeStr,
            start_min: startMin,
            runtime_min: m.runtime_min,
            trailer_min: req.trailer_min ?? 25,
            poster_url: m.poster_url,
            is_a_list_eligible: m.is_a_list_eligible,
            booking_url: bookingUrl,
            booking_urls: bookingUrls,
            is_format_fallback: !isAllowedFormat,
          })
        );
      }
    }
  }

  let pinnedObj: MovieShowing | null = null;
  if (req.pinned_showing && !excludeTitles.has(req.pinned_showing.title.toLowerCase())) {
    pinnedObj = createMovieShowing({
      title: req.pinned_showing.title,
      theater: theaterId,
      format_name: req.pinned_showing.format_name,
      start_time_str: req.pinned_showing.time,
      start_min: parseMarathonTime(req.pinned_showing.time),
      runtime_min:
        rawMovies.find((m) => m.title === req.pinned_showing!.title)?.runtime_min || 120,
      trailer_min: req.trailer_min ?? 25,
    });
    requiredTitles.add(pinnedObj.title);
    if (
      !activeShowings.some(
        (s) =>
          s.title === pinnedObj!.title &&
          s.start_min === pinnedObj!.start_min &&
          s.format_name === pinnedObj!.format_name
      )
    ) {
      activeShowings.push(pinnedObj);
    }
  }

  if (activeShowings.length === 0) {
    return [];
  }

  const earliestMin = req.earliest_start
    ? parseMarathonTime(req.earliest_start)
    : parseMarathonTime('9:30am');
  const latestMin = req.latest_end
    ? parseMarathonTime(req.latest_end)
    : parseMarathonTime('10:30pm');

  let itineraryBreaks: ActivityBreak[] = [];
  if (req.breaks && req.breaks.length > 0) {
    const evalBreaks = evaluateConfiguredBreaks(
      req.breaks,
      earliestMin,
      latestMin,
      req.num_movies || 3
    );
    itineraryBreaks = evalBreaks.filter((b) => b.is_active).map((b) => b.activity_break);
  }

  const optimizer = new ScheduleOptimizer({
    showings: activeShowings,
    num_movies: req.num_movies || 3,
    activity_breaks: itineraryBreaks,
    required_titles: requiredTitles,
    pinned_showing: pinnedObj,
    earliest_start_min: earliestMin,
    latest_end_min: latestMin,
    min_consecutive_wait_min: req.min_wait_min ?? 5,
    max_consecutive_wait_min: req.max_wait_min ?? 45,
    prefer_premium_formats: req.prefer_premium_formats ?? true,
    require_all_breaks: true,
  });

  const schedules = optimizer.findSchedulesWithFallback(20, 5);

  return schedules.map((sched, idx) => serializeSchedule(sched, idx + 1));
}
