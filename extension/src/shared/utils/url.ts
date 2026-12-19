/**
 * Returns the trimmed URL if it uses http: or https:, otherwise null.
 */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Returns true if the string is a valid IMDb title ID (e.g. "tt1375666").
 */
export function isValidImdbId(id: string | null | undefined): id is string {
  return typeof id === "string" && /^tt\d+$/.test(id.trim());
}
