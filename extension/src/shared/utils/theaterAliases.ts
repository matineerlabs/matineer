import theaterAliases from '../data/theater_aliases.json';

const ALIAS_MAP: Record<string, string> = theaterAliases;

/**
 * Resolves a potentially outdated/rebranded theater ID to its current canonical ID.
 * Follows chained aliases defensively with a cycle guard.
 */
export function resolveTheaterId(
  id: string,
  aliases: Record<string, string> = ALIAS_MAP
): string {
  let current = id;
  const seen = new Set<string>();
  while (current && Object.prototype.hasOwnProperty.call(aliases, current) && !seen.has(current)) {
    const next = aliases[current];
    if (!next) break;
    seen.add(current);
    current = next;
  }
  return current;
}

/**
 * Resolves and deduplicates a list of favorite theater IDs, preserving order.
 */
export function resolveFavoriteTheaterIds(
  ids: string[],
  aliases: Record<string, string> = ALIAS_MAP
): string[] {
  const seen = new Set<string>();
  const resolved: string[] = [];
  for (const id of ids) {
    const canonical = resolveTheaterId(id, aliases);
    if (canonical && !seen.has(canonical)) {
      seen.add(canonical);
      resolved.push(canonical);
    }
  }
  return resolved;
}
