export const en = {
  aria: {
    yunyunHub: "Go to Yunyun service hub",
    skipToMain: "Skip to main content",
    feedDomain: "Feed domain",
    themeMode: "Theme mode",
    feedControls: "Feed controls",
    feedTracks: "Feed tracks",
    searchUpdates: "Search updates",
    feedFilters: "Feed filters",
    audienceFilter: "Filter by audience",
    credibilityFilter: "Filter by credibility",
    vendorFilter: "Filter by vendor",
    breadcrumb: "Breadcrumb",
    clearSearch: "Clear search",
    close: "Close",
    toggleSubscription: (vendor: string) => `Toggle ${vendor} subscription`,
  },
  header: {
    sources: "Sources",
    themeAuto: "Auto",
    themeLight: "Light",
    themeDark: "Dark",
    themeTitle: (label: string) => `Theme: ${label}`,
    lastChecked: "Last checked:",
    autoSync: "Auto-sync 30m · Auto-refresh 5m",
    refreshing: "Refreshing…",
    refreshFailed: "Refresh failed · showing last loaded updates",
    showing: "Showing",
    of: "of",
    language: "Language",
    langEn: "EN",
    langKo: "한글",
    inFeed: (total: number) => `(${total} in feed)`,
  },
  filter: {
    officialTab: "Official",
    signalsTab: "Signals",
    searchPlaceholderOfficialAi: "Search models, features, SDKs...",
    searchPlaceholderRumorAi: "Search signals, leaks, analysis...",
    searchPlaceholderOfficialHw: "Search GPUs, chips, CUDA, ROCm, MLX...",
    searchPlaceholderRumorHw: "Search silicon signals, HBM, benchmarks...",
    audienceAll: "All",
    audienceDeveloper: "Developers",
    audienceGeneral: "General",
    majorOnly: "Major Only",
    pinned: (count: number) => `Pinned (${count})`,
    prereleases: "Pre-releases",
    hidePrereleases: "Hide pre-release builds",
    showPrereleases: "Show hidden pre-release builds",
    credibilityAll: "All Credibility",
    credibilityHigh: "High",
    credibilityMediumPlus: "Medium+",
    credibilityUnverifiedLow: "Unverified / Low",
    signalTypeFilter: "Filter by signal type",
    allSignalTypes: "All Signal Types",
    allVendors: "All Vendors",
    pinVendor: (vendor: string) => `Pin ${vendor}`,
    unpinVendor: (vendor: string) => `Unpin ${vendor}`,
  },
  labels: {
    categories: {
      new_model: "New Model",
      new_feature: "New Feature",
      pricing: "Pricing & Limits",
      deprecation: "Deprecation",
      coding_tool: "Coding Tool / SDK",
      bugfix: "Bug Fix",
      research: "Research",
      gpu_accelerator: "GPU & Accelerators",
      cpu_silicon: "CPU & Silicon",
      memory_foundry: "Memory & Foundry",
      local_ai_hw: "Local AI Compute",
      driver_runtime: "Drivers & Runtimes",
      benchmark: "Benchmarks",
    },
    importance: {
      major: "MAJOR",
      minor: "MINOR",
      patch: "PATCH",
    },
    credibility: {
      high: "HIGH",
      medium: "MEDIUM",
      low: "LOW",
      unverified: "UNVERIFIED",
    },
    rumorTypes: {
      unreleased_leak: "Unreleased Leak",
      insider_report: "Insider Report",
      community_buzz: "Community Buzz",
      early_research: "Early Research",
    },
    evidence: {
      code_or_ui_artifact: "Code / UI Artifact",
      multiple_reports: "Multiple Reports",
      named_insider: "Named Insider",
      single_source: "Single Source",
      speculation: "Speculation",
    },
  },
  cards: {
    coreClaim: "Core Claim",
    whyItMatters: "Why It Matters",
    evidenceBasis: "Evidence / Basis",
    caveat: "Caveat / Unconfirmed",
    developerNote: "Developer Note",
    readSource: "Read Source",
    opensInNewTab: "opens in a new tab",
    corroborated: (count: number) => `Corroborated · ${count} Sources`,
    evaluatedByOpenRouter: (model: string) => `Evaluated by OpenRouter (${model})`,
    evaluatedByGemini: (model: string) => `Evaluated by Gemini (${model})`,
    heuristicEval: "Heuristic Eval",
    preRelease: "PRE-RELEASE",
    developers: "Developers",
    general: "General",
  },
  explainer: {
    title: "How Signals Works:",
    collectsAi: (count: number) =>
      `Collects unconfirmed leaks, press scoops, early papers, and community threads across ${count} sources every hour.`,
    collectsHw: (count: number) =>
      `Collects silicon/GPU leaks, foundry & HBM supply-chain reports, architecture deep dives, and community threads across ${count} sources every hour.`,
    body: "Incoming items pass 2-stage deduplication (canonical URL matching + 72h semantic clustering that merges corroborating sources), spam filtering, and structured briefing synthesis (claim, impact, evidence, caveat) with 0–100 credibility scoring",
    byOpenRouter: (model: string) => `by OpenRouter (${model})`,
    byGemini: (model: string) => `by Gemini (${model})`,
    ruleFallback: "via rule-based fallback",
  },
  empty: {
    noOfficialYet: "No official updates collected yet.",
    noSignalsYet: "No signals collected yet.",
    noMatch: "No items match your active filters.",
    collectedAuto: "Updates are collected automatically every 30 minutes.",
    resetHint: "Reset filters or try a different search query.",
    resetFilters: "Reset Filters",
    noResultsFor: (query: string) => `No results for “${query}”`,
  },
  status: {
    resultsCount: (count: number) =>
      count === 1
        ? "1 update matches your filters."
        : `${count} updates match your filters.`,
    searchResultsCount: (count: number, query: string) =>
      count === 1
        ? `1 update found for “${query}”.`
        : `${count} updates found for “${query}”.`,
    loadingMore: "Loading more updates…",
    loadedMore: (added: number, shown: number, total: number) =>
      added === 1
        ? `Loaded 1 more update. Showing ${shown} of ${total}.`
        : `Loaded ${added} more updates. Showing ${shown} of ${total}.`,
    loadedMoreAll: (added: number, total: number) =>
      added === 1
        ? total === 1
          ? "Loaded 1 more update. All updates loaded (1 update)."
          : `Loaded 1 more update. All ${total} updates loaded.`
        : `Loaded ${added} more updates. All ${total} updates loaded.`,
    allLoaded: (total: number) =>
      total === 1
        ? "All updates loaded (1 update)."
        : `All ${total} updates loaded.`,
    loadMoreError: "Failed to load more updates. Please try again.",
    feedLoadError: "Failed to load updates. Please try again.",
    refreshRecovered: "Feed connection restored. Updates are up to date.",
  },
  loadMore: "Load more updates",
  breadcrumb: {
    viewAll: (label: string) => `View All ${label}`,
    ai: "AI",
    compute: "Compute",
    updatesSuffix: "Updates",
  },
  footer: {
    vendorSitesAi: "AI Vendor Sites",
    vendorSitesHw: "Compute Vendor Sites",
    aiFeed: "AI Feed",
    computeFeed: "Compute Feed",
    aiRss: "AI RSS",
    computeRss: "Compute RSS",
    sitemap: "Sitemap",
    homepageTitle: (vendor: string) => `${vendor} homepage (opens in a new tab)`,
  },
  sourcesModal: {
    title: "Monitored Sources",
    latestSync: (ok: number, total: number) => `Latest sync: ${ok}/${total} healthy`,
    noSyncRuns: "No sync runs recorded yet.",
    officialSources: (count: number) => `Official Sources (${count})`,
    signalSources: (count: number) => `Signal Sources (${count})`,
    pending: "Pending",
    ok: (count: number) => `OK (${count})`,
    error: "Error",
    types: {
      rss: "RSS",
      atom: "GitHub Atom",
      openrouter_models: "Model API",
      html_changelog: "Changelog Diff",
      hn_algolia: "HN API",
      hf_daily_papers: "HF Papers API",
    },
  },
  banner: {
    newVersion: "New version available",
    refreshHint: "Refresh to load the latest interface.",
    refresh: "Refresh",
    dismiss: "Dismiss update notice",
  },
  time: {
    neverSynced: "Never synced",
    unknownTime: "Unknown time",
    unknown: "Unknown",
  },
  loading: {
    loadingUpdates: "Loading updates…",
  },
  errorPage: {
    title: "Something went wrong",
    body: "The feed could not be loaded. Your saved filters and preferences are intact — try again, or head back to the AI feed.",
    tryAgain: "Try again",
    goAiFeed: "Go to AI feed",
  },
  notFound: {
    title: "Page not found",
    body: "This vendor hub or page does not exist. Browse the latest official releases and signals instead.",
    goAiFeed: "Go to AI feed",
    goComputeFeed: "Go to Compute feed",
  },
};

export type Dictionary = typeof en;
