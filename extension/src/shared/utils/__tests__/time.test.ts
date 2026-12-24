import { describe, it, expect } from 'vitest';
import { parseRuntimeStr, getAvailableDates, formatDurationMinutes, formatTimestampTime } from '../time';

describe('formatTimestampTime', () => {
  it('formats a valid local timestamp and returns empty string for invalid numbers', () => {
    const d = new Date(2026, 11, 24, 9, 5, 0);
    expect(formatTimestampTime(d.getTime())).toBe('9:05am');
    expect(formatTimestampTime(Number.NaN)).toBe('');
  });
});

describe('formatDurationMinutes', () => {
  it('formats minutes compactly across hour boundaries', () => {
    expect(formatDurationMinutes(0)).toBe('0m');
    expect(formatDurationMinutes(45)).toBe('45m');
    expect(formatDurationMinutes(60)).toBe('1h');
    expect(formatDurationMinutes(75)).toBe('1h 15m');
    expect(formatDurationMinutes(59.6)).toBe('1h');
    expect(formatDurationMinutes(-10)).toBe('0m');
  });
});

describe('parseRuntimeStr', () => {
  it('parses runtime strings', () => {
    expect(parseRuntimeStr('1 HR 43 MIN')).toBe(103);
    expect(parseRuntimeStr('2h')).toBe(120);
    expect(parseRuntimeStr('45m')).toBe(45);
    expect(parseRuntimeStr('1h45m')).toBe(105);
    expect(parseRuntimeStr('120')).toBe(120);
  });
});

describe('getAvailableDates', () => {
  it('generates 8 available dates by default with Today as first element', () => {
    const dates = getAvailableDates();
    expect(dates).toHaveLength(8);
    expect(dates[0]!.display_label).toBe('Today');
    expect(dates[0]!.date_str).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('generates arbitrary window size if requested', () => {
    const dates = getAvailableDates(14);
    expect(dates).toHaveLength(14);
    expect(dates[0]!.display_label).toBe('Today');
    expect(dates[13]!.date_str).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
