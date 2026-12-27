export function parseValidDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export function ifNoneMatchMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(",").some((candidate) => {
    const value = candidate.trim();
    return value === "*" || value === etag || value === etag.replace(/^W\//, "");
  });
}

export function ifModifiedSinceMatches(
  header: string | null,
  lastModified: Date | string | number | null | undefined
): boolean {
  if (!header || lastModified == null) return false;
  const headerMs = Date.parse(header.trim());
  if (!Number.isFinite(headerMs)) return false;

  const resourceMs =
    lastModified instanceof Date
      ? lastModified.getTime()
      : typeof lastModified === "number"
        ? lastModified
        : Date.parse(lastModified);
  if (!Number.isFinite(resourceMs)) return false;

  return Math.floor(resourceMs / 1000) <= Math.floor(headerMs / 1000);
}

export function resolveRootLocale(cookieHeader: string | null): "ko" | "en" {
  const language = cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("pulse-lang="))
    ?.slice("pulse-lang=".length);
  return language === "ko" ? "ko" : "en";
}
