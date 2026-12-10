import { TimelineItemType } from '../types/movie';
import type {
  SaveScheduleRequest,
  SavedBreakV1,
  SavedScheduleRecord,
  SavedScheduleResponse,
  SavedShowingV1,
  ScheduleRelaxation,
  ScheduleResponse,
} from '../types/schemas';
import { normalizeMovieKey } from './movie';
import { Schedule, createMovieShowing } from './scheduleSolver';
import { ActivityBreak, minutesToTimeStr } from './time';

export const CURRENT_SAVED_SCHEDULE_SCHEMA_VERSION = 1;

/**
 * Generates a deterministic fingerprint for a schedule at a specific theater and date
 * based on its ordered movie showings and break blocks.
 */
export function getScheduleFingerprint(
  theaterId: string,
  dateStr: string,
  schedule: ScheduleResponse
): string {
  const items = Array.isArray(schedule.timeline_items) ? schedule.timeline_items : [];

  const movieSig = items
    .filter((item) => item.item_type === TimelineItemType.MOVIE && item.showing)
    .map((item) => {
      const s = item.showing!;
      const formatKey = (s.format_name || 'Digital').trim().toLowerCase();
      const trailerMin = typeof s.trailer_min === 'number' && Number.isFinite(s.trailer_min) ? s.trailer_min : 25;
      return `${normalizeMovieKey(s.title)}@${s.start_min}:${formatKey}:${trailerMin}`;
    })
    .join('|');

  const breakSig = items
    .filter((item) => item.item_type === TimelineItemType.BREAK)
    .map((b) => `${(b.label || '').trim().toLowerCase()}@${b.start_min}-${b.end_min}`)
    .join('|');

  return `${theaterId}|${dateStr}|m:${movieSig}|b:${breakSig}`;
}

/**
 * Converts a live ScheduleResponse into a minimal canonical SavedScheduleRecord
 * for persistent storage while preserving relaxation and fallback indicators.
 */
export function dehydrateScheduleToRecord(
  req: SaveScheduleRequest,
  nowMs: number = Date.now()
): SavedScheduleRecord {
  const items = Array.isArray(req.schedule.timeline_items) ? req.schedule.timeline_items : [];

  const showings: SavedShowingV1[] = items
    .filter((item) => item.item_type === TimelineItemType.MOVIE && item.showing)
    .map((item) => {
      const s = item.showing!;
      return {
        title: s.title,
        format_name: s.format_name || 'Digital',
        start_time_str: s.start_time_str,
        start_min: s.start_min,
        runtime_min: s.runtime_min,
        trailer_min: typeof s.trailer_min === 'number' && Number.isFinite(s.trailer_min) ? s.trailer_min : 25,
        booking_url: s.booking_url ?? null,
        booking_urls: Array.isArray(s.booking_urls) ? [...s.booking_urls] : [],
        poster_url: s.poster_url ?? null,
        is_a_list_eligible: s.is_a_list_eligible,
        program_label: s.program_label ?? null,
        is_format_fallback: s.is_format_fallback ? true : undefined,
      };
    });

  const breaks: SavedBreakV1[] = items
    .filter((item) => item.item_type === TimelineItemType.BREAK)
    .map((b) => ({
      label: b.label,
      start_min: b.start_min,
      end_min: b.end_min,
      duration_min: b.duration_min,
    }));

  const id = getScheduleFingerprint(req.theater_id, req.date_str, req.schedule);
  const relaxations = Array.isArray(req.schedule.relaxations) && req.schedule.relaxations.length > 0
    ? req.schedule.relaxations.map((r) => ({ ...r }))
    : undefined;

  return {
    id,
    schema_version: CURRENT_SAVED_SCHEDULE_SCHEMA_VERSION,
    theater_id: req.theater_id,
    theater_name: req.theater_name || req.theater_id,
    date_str: req.date_str,
    saved_at: nowMs,
    showings,
    breaks,
    is_relaxed: req.schedule.is_relaxed ? true : undefined,
    relaxations,
  };
}

/**
 * Validates and migrates a raw persisted record into the current SavedScheduleRecord shape.
 * Returns null if the record is malformed so invalid entries are isolated gracefully.
 */
export function migrateSavedScheduleRecord(raw: unknown): SavedScheduleRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (
    typeof obj.id !== 'string' ||
    !obj.id.trim() ||
    typeof obj.theater_id !== 'string' ||
    !obj.theater_id.trim() ||
    typeof obj.date_str !== 'string' ||
    !obj.date_str.trim() ||
    !Array.isArray(obj.showings) ||
    obj.showings.length === 0
  ) {
    return null;
  }

  const showings: SavedShowingV1[] = [];
  for (const sRaw of obj.showings) {
    if (!sRaw || typeof sRaw !== 'object') return null;
    const s = sRaw as Record<string, unknown>;
    if (
      typeof s.title !== 'string' ||
      !s.title.trim() ||
      typeof s.start_min !== 'number' ||
      !Number.isFinite(s.start_min) ||
      typeof s.runtime_min !== 'number' ||
      !Number.isFinite(s.runtime_min)
    ) {
      return null;
    }

    const trailerMin =
      typeof s.trailer_min === 'number' && Number.isFinite(s.trailer_min) ? s.trailer_min : 25;
    const formatName =
      typeof s.format_name === 'string' && s.format_name.trim() ? s.format_name : 'Digital';
    const startTimeStr =
      typeof s.start_time_str === 'string' && s.start_time_str.trim()
        ? s.start_time_str
        : minutesToTimeStr(s.start_min);

    const bookingUrls = Array.isArray(s.booking_urls)
      ? s.booking_urls.filter((u): u is string => typeof u === 'string')
      : undefined;

    showings.push({
      title: s.title,
      format_name: formatName,
      start_time_str: startTimeStr,
      start_min: s.start_min,
      runtime_min: s.runtime_min,
      trailer_min: trailerMin,
      booking_url: typeof s.booking_url === 'string' ? s.booking_url : null,
      booking_urls: bookingUrls,
      poster_url: typeof s.poster_url === 'string' ? s.poster_url : null,
      is_a_list_eligible: typeof s.is_a_list_eligible === 'boolean' ? s.is_a_list_eligible : undefined,
      program_label: typeof s.program_label === 'string' ? s.program_label : null,
      is_format_fallback: typeof s.is_format_fallback === 'boolean' ? s.is_format_fallback : undefined,
    });
  }

  const breaks: SavedBreakV1[] = [];
  if (Array.isArray(obj.breaks)) {
    for (const bRaw of obj.breaks) {
      if (!bRaw || typeof bRaw !== 'object') return null;
      const b = bRaw as Record<string, unknown>;
      if (
        typeof b.label !== 'string' ||
        typeof b.start_min !== 'number' ||
        !Number.isFinite(b.start_min) ||
        typeof b.end_min !== 'number' ||
        !Number.isFinite(b.end_min) ||
        typeof b.duration_min !== 'number' ||
        !Number.isFinite(b.duration_min)
      ) {
        return null;
      }
      breaks.push({
        label: b.label,
        start_min: b.start_min,
        end_min: b.end_min,
        duration_min: b.duration_min,
      });
    }
  }

  const theaterName =
    typeof obj.theater_name === 'string' && obj.theater_name.trim()
      ? obj.theater_name
      : obj.theater_id;
  const savedAt =
    typeof obj.saved_at === 'number' && Number.isFinite(obj.saved_at) ? obj.saved_at : 0;

  const relaxations: ScheduleRelaxation[] | undefined = Array.isArray(obj.relaxations)
    ? obj.relaxations
        .filter((r): r is ScheduleRelaxation => {
          if (!r || typeof r !== 'object') return false;
          const rec = r as Record<string, unknown>;
          return typeof rec.type === 'string' && typeof rec.description === 'string';
        })
        .map((r) => ({ ...r }))
    : undefined;

  const isRelaxed =
    typeof obj.is_relaxed === 'boolean'
      ? obj.is_relaxed
      : Boolean(relaxations && relaxations.length > 0);

  return {
    id: obj.id,
    schema_version: CURRENT_SAVED_SCHEDULE_SCHEMA_VERSION,
    theater_id: obj.theater_id,
    theater_name: theaterName,
    date_str: obj.date_str,
    saved_at: savedAt,
    showings,
    breaks,
    is_relaxed: isRelaxed || undefined,
    relaxations: relaxations && relaxations.length > 0 ? relaxations : undefined,
  };
}

/**
 * Hydrates a canonical SavedScheduleRecord into a full SavedScheduleResponse
 * suitable for ScheduleCard rendering.
 */
export function hydrateSavedSchedule(record: SavedScheduleRecord): SavedScheduleResponse {
  const movieShowings = record.showings.map((s) =>
    createMovieShowing({
      title: s.title,
      theater: record.theater_id,
      format_name: s.format_name,
      start_time_str: s.start_time_str,
      start_min: s.start_min,
      runtime_min: s.runtime_min,
      trailer_min: s.trailer_min,
      booking_url: s.booking_url,
      booking_urls: s.booking_urls,
      poster_url: s.poster_url,
      is_a_list_eligible: s.is_a_list_eligible,
      program_label: s.program_label,
      is_format_fallback: Boolean(s.is_format_fallback),
    })
  );

  const breakTuples: [ActivityBreak, number, number][] = record.breaks.map((b) => [
    new ActivityBreak(b.label, b.start_min, b.end_min, b.duration_min, b.duration_min, b.duration_min),
    b.start_min,
    b.end_min,
  ]);

  let totalWastedWaitMin = 0;
  for (let i = 0; i < movieShowings.length - 1; i++) {
    const curr = movieShowings[i]!;
    const next = movieShowings[i + 1]!;
    const gapStart = curr.end_min;
    const gapEnd = next.start_min;

    const matchedBreak = breakTuples.find(
      ([, bStart, bEnd]) => bStart >= gapStart && bEnd <= gapEnd
    );

    if (matchedBreak) {
      const [, bStart, bEnd] = matchedBreak;
      totalWastedWaitMin += Math.max(0, bStart - gapStart) + Math.max(0, gapEnd - bEnd);
    } else {
      totalWastedWaitMin += Math.max(0, gapEnd - gapStart);
    }
  }

  const isRelaxed = Boolean(record.is_relaxed || (record.relaxations && record.relaxations.length > 0));
  const relaxations = record.relaxations ? record.relaxations.map((r) => ({ ...r })) : [];

  const totalBreakMin = record.breaks.reduce((acc, b) => acc + b.duration_min, 0);
  const sched = new Schedule(
    movieShowings,
    breakTuples,
    totalWastedWaitMin,
    0,
    totalBreakMin,
    '',
    0,
    isRelaxed,
    0,
    relaxations
  );

  const timeline_items = sched.timeline_items.map((item) => ({
    item_type: item.item_type,
    label: item.label,
    start_min: item.start_min,
    end_min: item.end_min,
    start_str: item.start_str,
    end_str: item.end_str,
    duration_min: item.duration_min,
    showing: item.showing
      ? {
          title: item.showing.title,
          format_name: item.showing.format_name,
          start_time_str: item.showing.start_time_str,
          feature_start_str: item.showing.feature_start_str,
          end_time_str: item.showing.end_time_str,
          start_min: item.showing.start_min,
          end_min: item.showing.end_min,
          runtime_min: item.showing.runtime_min,
          trailer_min: item.showing.trailer_min,
          booking_url: item.showing.booking_url,
          booking_urls: item.showing.booking_urls,
          poster_url: item.showing.poster_url,
          is_a_list_eligible: item.showing.is_a_list_eligible,
          is_premium: item.showing.is_premium,
          program_label: item.showing.program_label,
          is_format_fallback: Boolean(item.showing.is_format_fallback),
        }
      : undefined,
  }));

  const scheduleResponse: ScheduleResponse = {
    schedule_id: 1,
    pattern_description: sched.pattern_description,
    start_time_str: sched.start_time_str,
    end_time_str: sched.end_time_str,
    start_min: sched.start_min,
    end_min: sched.end_min,
    total_wasted_wait_min: sched.total_wasted_wait_min,
    has_premium: sched.has_premium,
    premium_movie_count: sched.premium_showing_count,
    fast_connection_count: sched.fast_connection_count,
    movie_count: sched.showings.length,
    timeline_items,
    is_relaxed: isRelaxed,
    penalty_score: 0,
    relaxations,
  };

  return {
    id: record.id,
    theater_id: record.theater_id,
    theater_name: record.theater_name,
    date_str: record.date_str,
    saved_at: record.saved_at,
    schedule: scheduleResponse,
  };
}
