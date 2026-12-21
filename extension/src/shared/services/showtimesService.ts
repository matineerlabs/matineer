import { MovieDayStatus, UserMovieStatus, isPremiumFormat } from '../types/movie';
import { resolveAllowedFormats } from '../types/formats';
import { normalizeMpaRating } from '../utils/movie';
import { resolveTheaterId } from '../utils/theaterAliases';
import theaters from '../data/amc_theaters.json';
import { cacheRepo } from '../db/repositories/cacheRepo';
import { preferencesRepo } from '../db/repositories/preferencesRepo';
import type { MovieResponse, ShowtimesResponse } from '../types/schemas';
import {
  AMC_ORIGIN,
  hasAmcShowtimesHtml,
  isAmcBotChallengeHtml,
  isAmcQueueHtml,
  isAmcQueueUrl,
  isAmcShowtimesUrl,
} from '../utils/amcQueue';

export type FetchAmcHtmlResult =
  | { status: 'ok'; html: string; showtimes_url: string }
  | { status: 'queue_required'; reason: 'queue' | 'bot_challenge'; showtimes_url: string };

function isExternalRedirect(responseUrl: string | undefined): boolean {
  if (!responseUrl) return false;
  try {
    return new URL(responseUrl).origin !== AMC_ORIGIN;
  } catch {
    return false;
  }
}

export async function fetchAmcShowtimesHtml(url: string): Promise<FetchAmcHtmlResult> {
  if (!isAmcShowtimesUrl(url)) {
    throw new Error('Invalid AMC showtimes URL.');
  }

  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      referrerPolicy: 'no-referrer',
      headers: {
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
  } catch (err) {
    try {
      const probeRes = await fetch(url, {
        credentials: 'include',
        referrerPolicy: 'no-referrer',
        redirect: 'manual',
      });
      if (probeRes.type === 'opaqueredirect') {
        return { status: 'queue_required', reason: 'queue', showtimes_url: url };
      }
    } catch {
      // Probe also failed; rethrow the original fetch error below.
    }
    throw err;
  }

  if (isAmcQueueUrl(res.url) || isExternalRedirect(res.url)) {
    return { status: 'queue_required', reason: 'queue', showtimes_url: url };
  }

  const html = await res.text();

  if (res.ok && hasAmcShowtimesHtml(html)) {
    return { status: 'ok', html, showtimes_url: res.url || url };
  }

  if (isAmcQueueHtml(html)) {
    return { status: 'queue_required', reason: 'queue', showtimes_url: url };
  }

  if (
    isAmcBotChallengeHtml(html) ||
    res.status === 403 ||
    res.status === 202 ||
    res.status === 429
  ) {
    return { status: 'queue_required', reason: 'bot_challenge', showtimes_url: url };
  }

  if (!res.ok) {
    throw new Error(`AMC returned HTTP ${res.status}`);
  }

  return { status: 'ok', html, showtimes_url: res.url || url };
}

export function buildInitialMovieMetadataFromAmc(m: MovieResponse): Record<string, any> | null {
  if (!(m.rt_score || m.audience_score || m.rated || m.genre || m.plot)) {
    return null;
  }
  return {
    title: m.title,
    rt_score: m.rt_score ?? null,
    audience_score: m.audience_score ?? null,
    rated: normalizeMpaRating(m.rated) ?? null,
    genre: m.genre ?? null,
    plot: m.plot ?? null,
    poster_url: m.poster_url ?? null,
    rt_fetch_attempted: Boolean(m.rt_score && m.audience_score),
    rt_lookup_done: Boolean(m.rt_score && m.audience_score),
    imdb_fetch_attempted: false,
    cached_at: Date.now(),
  };
}

export async function enrichMoviesWithPreferences(
  rawMovies: MovieResponse[],
  dateStr: string
): Promise<{ movies: MovieResponse[]; total_showings: number }> {
  const [daySelections, userPreferences] = await Promise.all([
    preferencesRepo.getDaySelectionsForDate(dateStr),
    preferencesRepo.getAllMovieStatuses(),
  ]);
  const seenSet = new Set(userPreferences.seen_movies.map((t) => t.toLowerCase()));
  const wontWatchSet = new Set(userPreferences.wont_watch_movies.map((t) => t.toLowerCase()));

  // Fetch cached metadata in parallel so cached ratings & details are populated immediately
  const metadataList = await Promise.all(
    rawMovies.map((m) => cacheRepo.getMovieMetadata(m.title))
  );

  let total_showings = 0;
  const movies: MovieResponse[] = [];

  for (let i = 0; i < rawMovies.length; i++) {
    const m = rawMovies[i]!;
    let meta = metadataList[i];

    // If no metadata record exists yet, but raw AMC showtime already has RT scores or details,
    // seed the cache record with details.
    if (!meta) {
      const seeded = buildInitialMovieMetadataFromAmc(m);
      if (seeded) {
        meta = seeded;
        cacheRepo.saveMovieMetadata(m.title, meta).catch(() => {});
      }
    }

    const formats =
      m.all_formats && m.all_formats.length > 0
        ? m.all_formats
        : Object.keys(m.showings_by_format || {});

    for (const formatShowings of Object.values(m.showings_by_format || {})) {
      total_showings += formatShowings.length;
    }

    const titleLower = m.title.toLowerCase();
    let user_status: UserMovieStatus = UserMovieStatus.ACTIVE;
    if (seenSet.has(titleLower)) {
      user_status = UserMovieStatus.SEEN;
    } else if (wontWatchSet.has(titleLower)) {
      user_status = UserMovieStatus.WONT_WATCH;
    }

    const savedDay = daySelections[titleLower];
    let status: MovieDayStatus = MovieDayStatus.INCLUDE;
    let allowed_formats = formats;
    if (savedDay) {
      status =
        savedDay.status ||
        (user_status === UserMovieStatus.ACTIVE ? MovieDayStatus.INCLUDE : MovieDayStatus.EXCLUDE);
      allowed_formats = resolveAllowedFormats(formats, savedDay.allowed_formats);
    } else if (user_status !== UserMovieStatus.ACTIVE) {
      status = MovieDayStatus.EXCLUDE;
    }

    const has_premium_format = formats.some((fmt) => isPremiumFormat(fmt));

    movies.push({
      ...m,
      all_formats: formats,
      allowed_formats,
      status,
      user_status,
      has_premium_format,
      rt_score: meta?.rt_score ?? m.rt_score,
      audience_score: meta?.audience_score ?? m.audience_score,
      imdb_rating: meta?.imdb_rating ?? m.imdb_rating,
      imdb_id: meta?.imdb_id ?? m.imdb_id,
      rated: normalizeMpaRating(m.rated) ?? normalizeMpaRating(meta?.rated) ?? null,
      genre: meta?.genre ?? m.genre,
      year: meta?.year ?? m.year,
      released: meta?.released ?? m.released,
      backdrop_url: meta?.backdrop_url ?? m.backdrop_url,
      plot: meta?.plot ?? m.plot,
      poster_url: meta?.poster_url ?? m.poster_url,
    });
  }

  return { movies, total_showings };
}

function getTheaterShowtimesUrl(theaterId: string): {
  theaterObj: any;
  baseUrl: string | undefined;
} {
  const theaterObj = theaters.find((t: any) => t.id === theaterId);
  let baseUrl = theaterObj?.showtimes_url;
  if (!baseUrl && theaterObj?.city_slug) {
    baseUrl = `https://www.amctheatres.com/movie-theatres/${theaterObj.city_slug}/${theaterId}/showtimes`;
  }
  return { theaterObj, baseUrl };
}

export interface GetCachedShowtimesParams {
  theater_id: string;
  date_str: string;
}

export async function getCachedShowtimesService(
  params: GetCachedShowtimesParams
): Promise<ShowtimesResponse | null> {
  const providerId = 'amc';
  const theater_id = resolveTheaterId(params.theater_id);
  const { date_str } = params;
  if (!theater_id || !date_str) return null;

  const cachedShowtimes = await cacheRepo.getShowtimes(providerId, theater_id, date_str);
  if (!cachedShowtimes || !Array.isArray(cachedShowtimes.movies) || cachedShowtimes.movies.length === 0) {
    return null;
  }

  const { theaterObj, baseUrl } = getTheaterShowtimesUrl(theater_id);
  const cleanCachedBase = baseUrl ? baseUrl.split('?')[0] : undefined;

  const enriched = await enrichMoviesWithPreferences(cachedShowtimes.movies, date_str);
  return {
    theater_id: cachedShowtimes.theater_id || theater_id,
    theater_name: cachedShowtimes.theater_name || theaterObj?.name || 'AMC Theatre',
    date: cachedShowtimes.date || date_str,
    movies: enriched.movies,
    total_showings: enriched.total_showings,
    showtimes_url: cleanCachedBase ? `${cleanCachedBase}?date=${date_str}` : undefined,
    fetched_at: typeof cachedShowtimes.fetched_at === 'number' ? cachedShowtimes.fetched_at : undefined,
  };
}

export interface IngestShowtimesParams {
  theater_id: string;
  theater_name: string;
  date_str: string;
  showtimes_url: string;
  movies: MovieResponse[];
}

export async function ingestShowtimesService(
  params: IngestShowtimesParams
): Promise<ShowtimesResponse> {
  const providerId = 'amc';
  const theater_id = resolveTheaterId(params.theater_id);
  const { date_str, showtimes_url } = params;
  const rawMovies: MovieResponse[] = params.movies || [];

  const theaterObj = theaters.find((t: any) => t.id === theater_id);
  const theater_name = params.theater_name || theaterObj?.name || 'AMC Theatre';

  const fetched_at = Date.now();

  // Only persist non-empty schedules into IndexedDB so unposted future dates never
  // overwrite a full-day cache.
  if (theater_id && date_str && rawMovies.length > 0) {
    await cacheRepo.saveShowtimes(providerId, theater_id, date_str, {
      theater_id,
      theater_name,
      date: date_str,
      movies: rawMovies,
      fetched_at,
    }, fetched_at);
  }

  const enriched = await enrichMoviesWithPreferences(rawMovies, date_str);

  return {
    theater_id,
    theater_name,
    date: date_str,
    movies: enriched.movies,
    total_showings: enriched.total_showings,
    showtimes_url,
    fetched_at,
  };
}
