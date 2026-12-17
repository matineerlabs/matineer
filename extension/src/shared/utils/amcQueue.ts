export const AMC_QUEUE_ERROR_MESSAGE =
  'AMC waiting room active (Queue-it). Open AMC in a tab to clear the quick check, then retry.';

export function isAmcQueueError(error: string | null | undefined): boolean {
  if (!error) return false;
  return /waiting room|queue-it|queue\.amctheatres\.com/i.test(error);
}

export function isAmcQueueUrl(responseUrl: string | undefined): boolean {
  if (!responseUrl) return false;
  try {
    const parsed = new URL(responseUrl);
    const host = parsed.hostname.toLowerCase();
    if (
      host.startsWith('queue.') ||
      host === 'queue-it.net' ||
      host.endsWith('.queue-it.net')
    ) {
      return true;
    }
    return parsed.searchParams.has('enqueuetoken');
  } catch {
    return /queue\.amctheatres\.com|queue-it\.net|enqueuetoken=/i.test(responseUrl);
  }
}

export function isAmcQueueHtml(html: string): boolean {
  const lowerHtml = html.toLowerCase();
  return (
    lowerHtml.includes('queue-it') ||
    lowerHtml.includes('queue.amctheatres.com') ||
    lowerHtml.includes('globalsafetynet') ||
    lowerHtml.includes('enqueuetoken')
  );
}
