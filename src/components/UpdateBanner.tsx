"use client";

import { RefreshCw, X } from "lucide-react";
import { Button, IconButton } from "./ui";
import type { Dictionary } from "@/lib/i18n/dictionaries";

export function UpdateBanner({
  onDismiss,
  dict,
}: {
  onDismiss: () => void;
  dict: Dictionary;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 sm:bottom-6"
    >
      <div className="surface-modal flex items-center justify-between gap-3 rounded-xl px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-tone-info-bg text-tone-info-fg">
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink">{dict.banner.newVersion}</p>
            <p className="truncate text-[11px] text-ink-subtle">
              {dict.banner.refreshHint}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="primary"
            onClick={() => window.location.reload()}
            className="min-h-10 sm:min-h-8"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{dict.banner.refresh}</span>
          </Button>
          <IconButton onClick={onDismiss} aria-label={dict.banner.dismiss}>
            <X aria-hidden="true" className="h-4 w-4" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
