import { Button } from "./ui";
import {
  scheduleFocusHandoff,
  type FocusTarget,
} from "@/lib/focusHandoff";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Track } from "@/lib/types";

const DEFAULT_RESET_FOCUS_TARGETS: readonly FocusTarget[] = [
  "#feed-search",
  "#main-content",
];

export function FeedEmptyState({
  activeTrack,
  activeCount,
  searchQuery,
  onReset,
  resetFocusTargets = DEFAULT_RESET_FOCUS_TARGETS,
  dict,
}: {
  activeTrack: Track;
  /** Number of items in the active track before filtering. */
  activeCount: number;
  searchQuery: string;
  onReset: () => void;
  resetFocusTargets?: readonly FocusTarget[];
  dict: Dictionary;
}) {
  const isEmptyTrack = activeCount === 0;
  const handleReset = () => {
    onReset();
    scheduleFocusHandoff(resetFocusTargets);
  };
  return (
    <div className="surface-card rounded-sm p-8 text-center sm:p-10">
      <p className="font-display text-xl font-semibold text-ink">
        {isEmptyTrack
          ? activeTrack === "official"
            ? dict.empty.noOfficialYet
            : dict.empty.noSignalsYet
          : dict.empty.noMatch}
      </p>
      <p className="mt-2 text-sm text-ink-muted">
        {isEmptyTrack ? dict.empty.collectedAuto : dict.empty.resetHint}
      </p>
      {searchQuery && (
        <p className="mt-2 font-mono text-xs text-ink-subtle">
          {dict.empty.noResultsFor(searchQuery)}
        </p>
      )}
      {!isEmptyTrack && (
        <div className="mt-6 border-t border-line pt-5">
          <Button variant="primary" onClick={handleReset}>
            {dict.empty.resetFilters}
          </Button>
        </div>
      )}
    </div>
  );
}
