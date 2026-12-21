import { Button } from "./ui";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Track } from "@/lib/types";

export function FeedEmptyState({
  activeTrack,
  activeCount,
  searchQuery,
  onReset,
  dict,
}: {
  activeTrack: Track;
  /** Number of items in the active track before filtering. */
  activeCount: number;
  searchQuery: string;
  onReset: () => void;
  dict: Dictionary;
}) {
  const isEmptyTrack = activeCount === 0;
  return (
    <div className="surface-card rounded-xl p-10 text-center">
      <p className="text-sm font-semibold text-ink">
        {isEmptyTrack
          ? activeTrack === "official"
            ? dict.empty.noOfficialYet
            : dict.empty.noSignalsYet
          : dict.empty.noMatch}
      </p>
      <p className="mt-1.5 text-xs text-ink-subtle">
        {isEmptyTrack ? dict.empty.collectedAuto : dict.empty.resetHint}
      </p>
      {searchQuery && (
        <p className="mt-2 text-xs text-ink-subtle">
          {dict.empty.noResultsFor(searchQuery)}
        </p>
      )}
      {!isEmptyTrack && (
        <Button onClick={onReset} className="mt-4">
          {dict.empty.resetFilters}
        </Button>
      )}
    </div>
  );
}
