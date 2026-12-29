"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, RotateCw, X } from "lucide-react";
import type { Domain } from "@/lib/types";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { getFocusTrapTarget, isolateModalSiblings } from "@/lib/modalFocus";
import {
  fetchDomainSources,
  getCachedSources,
  summarizeSources,
  type SourceWithReport,
} from "@/lib/sourcesClient";
import { Badge, Button, IconButton, SectionLabel } from "./ui";

interface SourcesModalProps {
  domain: Domain;
  lastSyncedAt: string | null;
  sourcesCount: number;
  dict: Dictionary;
  onClose: () => void;
}

export function SourcesModal({
  domain,
  lastSyncedAt,
  sourcesCount,
  dict,
  onClose,
}: SourcesModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const [sources, setSources] = useState<SourceWithReport[] | null>(() =>
    getCachedSources(domain, lastSyncedAt)
  );
  const [status, setStatus] = useState<"loading" | "ready" | "error">(() =>
    getCachedSources(domain, lastSyncedAt) ? "ready" : "loading"
  );
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const cached = getCachedSources(domain, lastSyncedAt);
    if (cached) {
      setSources(cached);
      setStatus("ready");
      return undefined;
    }

    const controller = new AbortController();
    setStatus("loading");

    void (async () => {
      try {
        const nextSources = await fetchDomainSources({
          domain,
          lastSyncedAt,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setSources(nextSources);
        setStatus("ready");
      } catch {
        if (controller.signal.aborted) return;
        setStatus("error");
      }
    })();

    return () => {
      controller.abort();
    };
  }, [domain, lastSyncedAt, retryCount]);

  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modal = modalRef.current;
    const getFocusable = () =>
      Array.from(
        modal?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      );

    (getFocusable()[0] ?? modal)?.focus();
    const restoreSiblings = isolateModalSiblings(modal, document.body);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      const activeIndex = focusable.indexOf(active as HTMLElement);
      const target = getFocusTrapTarget(
        modal?.contains(active) ? activeIndex : event.shiftKey ? 0 : focusable.length - 1,
        focusable.length,
        event.shiftKey,
      );
      if (target !== null) {
        event.preventDefault();
        focusable[target].focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreSiblings();
      previous?.focus();
    };
  }, [onClose]);

  const { officialSources, rumorSources, okSourceCount, hasSyncRuns } = useMemo(
    () => summarizeSources(sources ?? []),
    [sources]
  );

  if (typeof document === "undefined") return null;

  const displayedCount = sources ? sources.length : sourcesCount;
  const subtitle =
    status === "loading"
      ? dict.sourcesModal.loading
      : status === "error"
        ? dict.sourcesModal.loadError
        : hasSyncRuns
          ? dict.sourcesModal.latestSync(okSourceCount, displayedCount)
          : dict.sourcesModal.noSyncRuns;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-overlay p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sources-title"
        aria-busy={status === "loading"}
        tabIndex={-1}
        className="surface-modal masthead-stripe max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-t-sm p-5 sm:rounded-sm sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b-2 border-ink pb-3.5">
          <div>
            <h2
              id="sources-title"
              className="font-display text-2xl font-bold text-ink"
            >
              {dict.sourcesModal.title} (<span translate="no">{displayedCount}</span>)
            </h2>
            <p className="mt-1 font-mono text-xs text-ink-muted">{subtitle}</p>
          </div>
          <IconButton onClick={onClose} aria-label={dict.aria.close}>
            <X aria-hidden="true" className="h-4 w-4" />
          </IconButton>
        </div>

        {status === "loading" ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted"
          >
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            <span>{dict.sourcesModal.loading}</span>
          </div>
        ) : status === "error" ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center gap-3 py-10 text-center"
          >
            <p className="text-sm text-danger">{dict.sourcesModal.loadError}</p>
            <Button
              variant="secondary"
              density="compact"
              onClick={() => setRetryCount((c) => c + 1)}
            >
              <RotateCw aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{dict.sourcesModal.retry}</span>
            </Button>
          </div>
        ) : (
          [
            { title: dict.sourcesModal.officialSources(officialSources.length), items: officialSources },
            { title: dict.sourcesModal.signalSources(rumorSources.length), items: rumorSources },
          ].map((group) => (
            <div key={group.title} className="mt-5">
              <div className="border-b border-ink/20 pb-1.5">
                <SectionLabel>{group.title}</SectionLabel>
              </div>
              <div className="divide-y divide-line">
                {group.items.map((src) => {
                  const report = src.lastReport;
                  return (
                    <div key={src.id} className="flex items-start justify-between gap-3 py-3.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span translate="no" className="text-sm font-semibold text-ink">
                            {src.name}
                          </span>
                          <Badge tone="neutral">
                            <span translate="no">{src.vendor}</span>
                          </Badge>
                          <Badge tone="info">{dict.sourcesModal.types[src.type]}</Badge>
                        </div>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 flex min-h-11 items-center font-mono text-xs text-ink-subtle transition-colors hover:text-accent sm:min-h-8"
                        >
                          <span className="truncate">{src.url}</span>
                        </a>
                        {report?.error ? (
                          <p className="mt-1 text-xs text-danger">{report.error}</p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-subtle">
                          {report?.durationMs !== undefined ? (
                            <span translate="no" className="font-mono">
                              {dict.sourcesModal.tookMs(report.durationMs)}
                            </span>
                          ) : null}
                          {report?.lastSuccessAt ? (
                            <span translate="no" className="font-mono">
                              {dict.sourcesModal.lastSuccess(report.lastSuccessAt)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        {report ? (
                          <Badge tone={report.status === "ok" ? "positive" : "negative"}>
                            {report.status === "ok"
                              ? dict.sourcesModal.ok(report.fetchedCount)
                              : dict.sourcesModal.error}
                          </Badge>
                        ) : (
                          <Badge tone="neutral">{dict.sourcesModal.pending}</Badge>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>,
    document.body,
  );
}
