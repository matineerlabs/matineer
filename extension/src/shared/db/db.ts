import Dexie, { type Table } from 'dexie';
import { MovieDayStatus, UserMovieStatus } from '../types/movie';
import { normalizeMovieKey } from '../utils/movie';
import type { SavedScheduleRecord } from '../types/schemas';

// --- Database Interfaces ---

export interface MovieStatus {
  movie_title: string;
  movie_title_lower: string; // for case-insensitive querying
  status: UserMovieStatus;
  updated_at: number; // timestamp
}

export interface DayMovieSelection {
  id?: string; // Compound primary key format: date_str|movie_title_lower
  date_str: string;
  movie_title: string;
  movie_title_lower: string;
  status: MovieDayStatus;
  allowed_formats?: string[] | null;
  updated_at: number;
}

export interface ShowtimeCache {
  id?: string; // provider_id|theater_id|date_str
  provider_id: string;
  theater_id: string;
  date_str: string;
  movies_json: any; // Store as parsed JSON for efficiency
  fetched_at: number;
}

export interface MovieMetadata {
  movie_title: string;
  movie_title_lower: string;
  normalized_key?: string;
  metadata_json: any;
  fetched_at: number;
}

// --- Database Implementation ---

export class MatineerDB extends Dexie {
  movieStatus!: Table<MovieStatus, string>;
  dayMovieSelections!: Table<DayMovieSelection, string>;
  showtimeCache!: Table<ShowtimeCache, string>;
  movieMetadata!: Table<MovieMetadata, string>;
  savedSchedules!: Table<SavedScheduleRecord, string>;

  constructor() {
    super('MatineerDatabase');

    this.version(1).stores({
      movieStatus: 'movie_title_lower, movie_title, status',
      dayMovieSelections: 'id, [date_str+movie_title_lower], date_str, movie_title_lower, status',
      showtimeCache: 'id, [provider_id+theater_id+date_str], provider_id, theater_id, date_str',
      movieMetadata: 'movie_title_lower, movie_title'
    });

    this.version(2).stores({
      movieStatus: 'movie_title_lower, movie_title, status',
      dayMovieSelections: 'id, date_str, movie_title_lower, status',
      showtimeCache: 'id, provider_id, theater_id, date_str, fetched_at',
      movieMetadata: 'movie_title_lower, movie_title, fetched_at'
    });

    this.version(3)
      .stores({
        movieStatus: 'movie_title_lower, movie_title, status',
        dayMovieSelections: 'id, date_str, movie_title_lower, status',
        showtimeCache: 'id, provider_id, theater_id, date_str, fetched_at',
        movieMetadata: 'movie_title_lower, movie_title, normalized_key, fetched_at'
      })
      .upgrade((tx) => {
        return tx
          .table('movieMetadata')
          .toCollection()
          .modify((record: MovieMetadata) => {
            record.normalized_key = normalizeMovieKey(record.movie_title) || record.movie_title_lower;
          });
      });

    this.version(4).stores({
      movieStatus: 'movie_title_lower, movie_title, status',
      dayMovieSelections: 'id, date_str, movie_title_lower, status',
      showtimeCache: 'id, provider_id, theater_id, date_str, fetched_at',
      movieMetadata: 'movie_title_lower, movie_title, normalized_key, fetched_at',
      savedSchedules: 'id, date_str, theater_id, saved_at'
    });
  }
}

export const db = new MatineerDB();
