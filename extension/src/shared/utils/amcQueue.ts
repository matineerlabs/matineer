export const AMC_QUEUE_ERROR_MESSAGE =
  'AMC waiting room active (Queue-it). Open AMC in a tab to clear the quick check, then retry.';

export function isAmcQueueError(error: string | null | undefined): boolean {
  if (!error) return false;
  return /waiting room|queue-it|queue\.amctheatres\.com/i.test(error);
}
