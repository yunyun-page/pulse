"use client";

import type { Dispatch, KeyboardEvent as ReactKeyboardEvent, SetStateAction } from "react";
import {
  Filter,
  Radar,
  Search,
  ShieldCheck,
  Star,
  Terminal,
  User,
} from "lucide-react";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { CredibilityFilter } from "@/lib/filter";
import { isRumorType, type FeedFilterState } from "@/lib/feedFilterParams";
import type { Audience, Domain, RumorType, Track } from "@/lib/types";
import {
  SearchField,
  Surface,
  chipClasses,
  cn,
  toneControlClass,
} from "./ui";

export interface FilterDockActions {
  setAudienceFilter: Dispatch<SetStateAction<"all" | Audience>>;
  setMajorOnly: Dispatch<SetStateAction<boolean>>;
  setSubscribedOnly: Dispatch<SetStateAction<boolean>>;
  toggleIncludePrereleases: () => void;
  setCredibilityFilter: Dispatch<SetStateAction<CredibilityFilter>>;
  setRumorTypeFilter: Dispatch<SetStateAction<"all" | RumorType>>;
  setSelectedVendor: (vendor: string) => void;
  togglePinVendor: (vendor: string) => void;
}

interface FeedCommandBarProps {
  domain: Domain;
  dict: Dictionary;
  activeTrack: Track;
  searchQuery: string;
  setActiveTrack: Dispatch<SetStateAction<Track>>;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  handleTrackTabKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  officialCount: number;
  rumorCount: number;
}

export function FeedCommandBar({
  domain,
  dict,
  activeTrack,
  searchQuery,
  setActiveTrack,
  setSearchQuery,
  handleTrackTabKeyDown,
  officialCount,
  rumorCount,
}: FeedCommandBarProps) {
  return (
    <section aria-label={dict.aria.feedControls} className="command-bar">
      <div className="mx-auto flex max-w-feed flex-col gap-2 px-4 py-1.5 sm:flex-row sm:items-center sm:gap-2.5">
        <div
          className="inset-panel inline-flex shrink-0 items-center gap-1 rounded-lg p-1"
          role="tablist"
          aria-label={dict.aria.feedTracks}
        >
          <button
            type="button"
            onClick={() => setActiveTrack("official")}
            role="tab"
            id="track-tab-official"
            aria-selected={activeTrack === "official"}
            aria-controls="feed-panel"
            tabIndex={activeTrack === "official" ? 0 : -1}
            onKeyDown={handleTrackTabKeyDown}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors duration-150 sm:min-h-10",
              activeTrack === "official"
                ? "bg-accent text-on-accent shadow-card"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{dict.filter.officialTab}</span>
            <span
              translate="no"
              className="hidden font-mono text-[11px] tabular-nums min-[480px]:inline-flex"
            >
              {officialCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTrack("rumor")}
            role="tab"
            id="track-tab-rumor"
            aria-selected={activeTrack === "rumor"}
            aria-controls="feed-panel"
            tabIndex={activeTrack === "rumor" ? 0 : -1}
            onKeyDown={handleTrackTabKeyDown}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors duration-150 sm:min-h-10",
              activeTrack === "rumor"
                ? "bg-signal text-on-signal shadow-card"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <Radar aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{dict.filter.signalsTab}</span>
            <span
              translate="no"
              className="hidden font-mono text-[11px] opacity-90 tabular-nums min-[480px]:inline-flex"
            >
              {rumorCount}
            </span>
          </button>
        </div>

        <search
          role="search"
          aria-label={dict.aria.searchUpdates}
          className="min-w-0 flex-1 sm:ml-auto sm:max-w-72"
        >
          <label htmlFor="feed-search" className="sr-only">
            {dict.aria.searchUpdates}
          </label>
          <SearchField
            icon={Search}
            id="feed-search"
            type="search"
            aria-label={dict.aria.searchUpdates}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery("")}
            clearLabel={dict.aria.clearSearch}
            placeholder={
              domain === "hardware"
                ? activeTrack === "official"
                  ? dict.filter.searchPlaceholderOfficialHw
                  : dict.filter.searchPlaceholderRumorHw
                : activeTrack === "official"
                  ? dict.filter.searchPlaceholderOfficialAi
                  : dict.filter.searchPlaceholderRumorAi
            }
          />
        </search>
      </div>
    </section>
  );
}

interface FilterDockProps {
  dict: Dictionary;
  filters: FeedFilterState;
  actions: FilterDockActions;
  pinnedVendors: string[];
  hiddenPrereleaseCount: number;
  activeVendors: string[];
}

const FILTER_BUTTON =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors duration-150 sm:min-h-10";
const INACTIVE_FILTER =
  "bg-surface text-ink-muted ring-1 ring-line-control hover:text-ink hover:ring-ink-subtle";
const SEGMENT_BTN =
  "inline-flex min-h-11 items-center gap-1.5 rounded-sm px-2.5 text-xs font-semibold transition-colors duration-150 sm:min-h-10";

export function FilterDock({
  dict,
  filters,
  actions,
  pinnedVendors,
  hiddenPrereleaseCount,
  activeVendors,
}: FilterDockProps) {
  const {
    track: activeTrack,
    vendor: selectedVendor,
    audience: audienceFilter,
    majorOnly,
    subscribedOnly,
    includePrereleases,
    credibility: credibilityFilter,
    rumorType: rumorTypeFilter,
  } = filters;
  const {
    setAudienceFilter,
    setMajorOnly,
    setSubscribedOnly,
    toggleIncludePrereleases,
    setCredibilityFilter,
    setRumorTypeFilter,
    setSelectedVendor,
    togglePinVendor,
  } = actions;

  const tone: "accent" | "signal" =
    activeTrack === "official" ? "accent" : "signal";

  return (
    <section aria-label={dict.aria.feedFilters} className="mx-auto mt-4 max-w-feed px-4">
      <Surface variant="dock" className="rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {activeTrack === "official" ? (
            <>
              <div
                role="group"
                aria-label={dict.aria.audienceFilter}
                className="inline-flex items-center gap-0.5 rounded-md border border-line-control bg-surface p-0.5"
              >
                {(
                  [
                    { id: "all", label: dict.filter.audienceAll, icon: Filter },
                    { id: "developer", label: dict.filter.audienceDeveloper, icon: Terminal },
                    { id: "general", label: dict.filter.audienceGeneral, icon: User },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAudienceFilter(id)}
                    aria-pressed={audienceFilter === id}
                    className={cn(
                      SEGMENT_BTN,
                      audienceFilter === id
                        ? "bg-accent text-on-accent"
                        : "text-ink-muted hover:text-ink"
                    )}
                  >
                    <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setMajorOnly((v) => !v)}
                aria-pressed={majorOnly}
                className={cn(
                  FILTER_BUTTON,
                  majorOnly ? toneControlClass("negative") : INACTIVE_FILTER
                )}
              >
                <span>{dict.filter.majorOnly}</span>
              </button>

              <button
                type="button"
                onClick={() => setSubscribedOnly((v) => !v)}
                aria-pressed={subscribedOnly}
                className={cn(
                  FILTER_BUTTON,
                  subscribedOnly ? toneControlClass("caution") : INACTIVE_FILTER
                )}
              >
                <Star
                  aria-hidden="true"
                  className={cn(
                    "h-3.5 w-3.5",
                    subscribedOnly
                      ? "fill-current"
                      : "fill-current text-tone-caution-fg"
                  )}
                />
                <span>{dict.filter.pinned(pinnedVendors.length)}</span>
              </button>

              <button
                type="button"
                onClick={toggleIncludePrereleases}
                aria-pressed={includePrereleases}
                title={
                  includePrereleases
                    ? dict.filter.hidePrereleases
                    : dict.filter.showPrereleases
                }
                className={cn(
                  FILTER_BUTTON,
                  includePrereleases ? toneControlClass("moss") : INACTIVE_FILTER
                )}
              >
                <span>{dict.filter.prereleases}</span>
                {hiddenPrereleaseCount > 0 ? (
                  <span
                    translate="no"
                    className={cn(
                      "font-mono font-semibold tabular-nums",
                      includePrereleases ? "text-current" : "text-ink-subtle"
                    )}
                  >
                    {hiddenPrereleaseCount}
                  </span>
                ) : null}
              </button>
            </>
          ) : (
            <>
              <div
                role="group"
                aria-label={dict.aria.credibilityFilter}
                className="flex flex-wrap items-center gap-2"
              >
                {(
                  [
                    { id: "all", label: dict.filter.credibilityAll },
                    { id: "high", label: dict.filter.credibilityHigh },
                    { id: "medium_plus", label: dict.filter.credibilityMediumPlus },
                    { id: "unverified_low", label: dict.filter.credibilityUnverifiedLow },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCredibilityFilter(id)}
                    aria-pressed={credibilityFilter === id}
                    className={cn(
                      FILTER_BUTTON,
                      credibilityFilter === id
                        ? "bg-signal text-on-signal ring-1 ring-signal"
                        : INACTIVE_FILTER
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                value={rumorTypeFilter}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "all" || isRumorType(value)) {
                    setRumorTypeFilter(value);
                  }
                }}
                aria-label={dict.filter.signalTypeFilter}
                className="h-12 rounded-md border border-line-control bg-surface px-2.5 text-sm font-medium text-ink transition-colors focus:border-signal sm:ml-auto sm:h-10"
              >
                <option value="all" className="bg-surface text-ink">
                  {dict.filter.allSignalTypes}
                </option>
                {(
                  [
                    "unreleased_leak",
                    "insider_report",
                    "community_buzz",
                    "early_research",
                  ] as const
                ).map((value) => (
                  <option key={value} value={value} className="bg-surface text-ink">
                    {dict.labels.rumorTypes[value]}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div
          role="group"
          aria-label={dict.aria.vendorFilter}
          className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3"
        >
          <button
            type="button"
            onClick={() => setSelectedVendor("all")}
            aria-pressed={selectedVendor === "all"}
            className={cn(chipClasses(selectedVendor === "all", tone), "px-3")}
          >
            {dict.filter.allVendors}
          </button>

          {activeVendors.map((vendor) => {
            const isSelected = selectedVendor === vendor;
            const isPinned = pinnedVendors.includes(vendor);
            return (
              <div
                key={vendor}
                className={chipClasses(isSelected, tone)}
              >
                <button
                  type="button"
                  translate="no"
                  onClick={() => setSelectedVendor(isSelected ? "all" : vendor)}
                  aria-pressed={isSelected}
                  className="inline-flex h-full min-h-11 items-center py-1 pl-3 pr-1.5 sm:min-h-10"
                >
                  {vendor}
                </button>
                {activeTrack === "official" ? (
                  <button
                    type="button"
                    onClick={() => togglePinVendor(vendor)}
                    title={
                      isPinned
                        ? dict.filter.unpinVendor(vendor)
                        : dict.filter.pinVendor(vendor)
                    }
                    aria-label={dict.aria.toggleSubscription(vendor)}
                    aria-pressed={isPinned}
                    className="inline-flex h-full min-h-11 items-center px-2.5 opacity-85 transition-opacity hover:opacity-100 sm:min-h-10"
                  >
                    <Star
                      aria-hidden="true"
                      className={cn(
                        "h-3 w-3",
                        isPinned &&
                          (isSelected
                            ? "fill-current"
                            : "fill-current text-tone-caution-fg")
                      )}
                    />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </Surface>
    </section>
  );
}
