function parseSafeHttpUrl(
  rawUrl: string | undefined | null,
  baseUrl?: string
): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates that a URL uses an explicit `http:` or `https:` protocol.
 * When `baseUrl` is provided, relative paths are resolved against it before
 * checking the resulting protocol. Falls back to `fallbackUrl` (also validated)
 * or an empty string if invalid.
 */
export function sanitizeHttpUrl(
  rawUrl: string | undefined | null,
  fallbackUrl?: string,
  baseUrl?: string
): string {
  const safe = parseSafeHttpUrl(rawUrl, baseUrl);
  if (safe) return safe;
  if (fallbackUrl) {
    return parseSafeHttpUrl(fallbackUrl) ?? "";
  }
  return "";
}
