import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AmcQueueRequiredError } from '../../../../shared/utils/amcQueue';

const sendCommandMock = vi.fn();
const parseMock = vi.fn();

vi.mock('../../../../shared/api/ipcClient', () => ({
  sendCommand: (...args: any[]) => sendCommandMock(...args),
}));

vi.mock('../../../../shared/utils/parser', () => ({
  AmcHtmlParser: class {
    parse(html: string) {
      return parseMock(html);
    }
  },
}));

import { fetchShowtimes, parseAndIngestAmcHtml, verifyMdblistKey } from '../client';

describe('verifyMdblistKey', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('should return error for empty or whitespace-only key', async () => {
    const resEmpty = await verifyMdblistKey('');
    expect(resEmpty.valid).toBe(false);
    expect(resEmpty.message).toContain('empty');

    const resWhitespace = await verifyMdblistKey('   ');
    expect(resWhitespace.valid).toBe(false);
    expect(resWhitespace.message).toContain('empty');
  });

  it('should return valid true when MDBList responds with movie title', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        title: 'Inception',
        score: 85,
      }),
    } as any);

    const res = await verifyMdblistKey('valid-key-123');
    expect(res.valid).toBe(true);
    expect(res.message).toContain('verified successfully');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('https://api.mdblist.com/imdb/movie/tt1375666?apikey=valid-key-123')
    );
  });

  it('should return valid true when MDBList responds with ids or response=True', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ids: { imdb: 'tt1375666' },
      }),
    } as any);

    const res = await verifyMdblistKey('valid-key-123');
    expect(res.valid).toBe(true);
    expect(res.message).toContain('verified successfully');
  });

  it('should return valid false when MDBList returns 401 with error message', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({
        error: 'Invalid API key or token',
      }),
    } as any);

    const res = await verifyMdblistKey('bad-key');
    expect(res.valid).toBe(false);
    expect(res.message).toBe('Invalid API key or token');
  });

  it('should return default invalid message when 401/403 body is unparseable', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => {
        throw new Error('Not JSON');
      },
    } as any);

    const res = await verifyMdblistKey('bad-key');
    expect(res.valid).toBe(false);
    expect(res.message).toBe('Invalid MDBList API key.');
  });

  it('should return valid false when 200 response contains an error property', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        error: 'Movie not found',
      }),
    } as any);

    const res = await verifyMdblistKey('some-key');
    expect(res.valid).toBe(false);
    expect(res.message).toBe('Movie not found');
  });

  it('should handle HTTP error status from server', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as any);

    const res = await verifyMdblistKey('bad-key');
    expect(res.valid).toBe(false);
    expect(res.message).toContain('HTTP error: 500');
  });

  it('should handle fetch rejection / network error', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network offline'));

    const res = await verifyMdblistKey('any-key');
    expect(res.valid).toBe(false);
    expect(res.message).toContain('Network offline');
  });
});

describe('fetchShowtimes & parseAndIngestAmcHtml', () => {
  const SAMPLE_URL =
    'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes?date=2026-12-20';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws AmcQueueRequiredError when FETCH_AMC_HTML returns queue_required', async () => {
    sendCommandMock.mockResolvedValueOnce({
      status: 'queue_required',
      reason: 'queue',
      showtimes_url: SAMPLE_URL,
    });

    await expect(
      fetchShowtimes({
        theaterId: 'amc-1',
        theaterName: 'AMC 1',
        dateStr: '2026-12-20',
        showtimesUrl: SAMPLE_URL,
      })
    ).rejects.toBeInstanceOf(AmcQueueRequiredError);
  });

  it('parses HTML via AmcHtmlParser and ingests via INGEST_AMC_SHOWTIMES on ok', async () => {
    const parsedMovies = [{ title: 'Dune', runtime_min: 155, showings_by_format: {} }];
    const ingested = {
      theater_id: 'amc-1',
      theater_name: 'AMC 1',
      date: '2026-12-20',
      total_showings: 0,
      showtimes_url: SAMPLE_URL,
      movies: parsedMovies,
    };
    sendCommandMock
      .mockResolvedValueOnce({
        status: 'ok',
        html: '<html>showtimes</html>',
        showtimes_url: SAMPLE_URL,
      })
      .mockResolvedValueOnce(ingested);
    parseMock.mockReturnValueOnce(parsedMovies);

    const res = await fetchShowtimes({
      theaterId: 'amc-1',
      theaterName: 'AMC 1',
      dateStr: '2026-12-20',
      showtimesUrl: SAMPLE_URL,
    });

    expect(parseMock).toHaveBeenCalledWith('<html>showtimes</html>');
    expect(sendCommandMock).toHaveBeenNthCalledWith(
      1,
      'FETCH_AMC_HTML',
      { url: SAMPLE_URL },
      undefined
    );
    expect(sendCommandMock).toHaveBeenNthCalledWith(
      2,
      'INGEST_AMC_SHOWTIMES',
      {
        theater_id: 'amc-1',
        theater_name: 'AMC 1',
        date_str: '2026-12-20',
        showtimes_url: SAMPLE_URL,
        movies: parsedMovies,
      },
      undefined
    );
    expect(res).toEqual(ingested);
  });

  it('throws AbortError when signal aborts after FETCH_AMC_HTML resolves', async () => {
    const controller = new AbortController();
    sendCommandMock.mockImplementationOnce(async () => {
      controller.abort();
      return { status: 'ok', html: '<html>showtimes</html>', showtimes_url: SAMPLE_URL };
    });

    await expect(
      fetchShowtimes(
        {
          theaterId: 'amc-1',
          theaterName: 'AMC 1',
          dateStr: '2026-12-20',
          showtimesUrl: SAMPLE_URL,
        },
        controller.signal
      )
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(parseMock).not.toHaveBeenCalled();
  });

  it('parseAndIngestAmcHtml forwards parsed movies to INGEST_AMC_SHOWTIMES', async () => {
    const parsedMovies = [{ title: 'Arrival', runtime_min: 116, showings_by_format: {} }];
    parseMock.mockReturnValueOnce(parsedMovies);
    sendCommandMock.mockResolvedValueOnce({ theater_id: 'amc-1', movies: parsedMovies });

    await parseAndIngestAmcHtml({
      theaterId: 'amc-1',
      theaterName: 'AMC 1',
      dateStr: '2026-12-20',
      showtimesUrl: SAMPLE_URL,
      html: '<html>arrival</html>',
    });

    expect(parseMock).toHaveBeenCalledWith('<html>arrival</html>');
    expect(sendCommandMock).toHaveBeenCalledWith(
      'INGEST_AMC_SHOWTIMES',
      expect.objectContaining({ movies: parsedMovies, showtimes_url: SAMPLE_URL }),
      undefined
    );
  });
});
