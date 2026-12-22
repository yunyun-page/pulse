export function buildUpdatesEtag(
  lastSyncedAt: string | null,
  itemCount: number,
  buildId: string
): string {
  return `W/"${lastSyncedAt ?? "none"}-${itemCount}-${buildId}"`;
}

export function ifNoneMatchMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(",").some((candidate) => {
    const value = candidate.trim();
    return value === "*" || value === etag || value === etag.replace(/^W\//, "");
  });
}

export function resolveRootLocale(cookieHeader: string | null): "ko" | "en" {
  const language = cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("pulse-lang="))
    ?.slice("pulse-lang=".length);
  return language === "ko" ? "ko" : "en";
}
