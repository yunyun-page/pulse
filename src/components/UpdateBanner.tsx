"use client";

import { useEffect, useRef, type FocusEvent } from "react";
import { RefreshCw, X } from "lucide-react";
import {
  getExternalFocusTarget,
  scheduleFocusHandoff,
  type FocusTarget,
  type FocusableElement,
} from "@/lib/focusHandoff";
import { Button, IconButton } from "./ui";
import type { Dictionary } from "@/lib/i18n/dictionaries";

const DEFAULT_DISMISS_FOCUS_TARGETS: readonly FocusTarget[] = ["#main-content"];

export function UpdateBanner({
  onDismiss,
  dismissFocusTargets = DEFAULT_DISMISS_FOCUS_TARGETS,
  dict,
}: {
  onDismiss: () => void;
  dismissFocusTargets?: readonly FocusTarget[];
  dict: Dictionary;
}) {
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<FocusableElement | null>(null);

  useEffect(() => {
    const external = getExternalFocusTarget(
      typeof document !== "undefined" ? document.activeElement : null,
      bannerRef.current
    );
    if (external) {
      previousFocusRef.current = external;
    }
  }, []);

  const handleFocusCapture = (event: FocusEvent<HTMLDivElement>) => {
    const external = getExternalFocusTarget(
      event.relatedTarget,
      bannerRef.current
    );
    if (external) {
      previousFocusRef.current = external;
    }
  };

  const handleDismiss = () => {
    const returnTarget = previousFocusRef.current;
    onDismiss();
    scheduleFocusHandoff([returnTarget, ...dismissFocusTargets]);
  };

  return (
    <div
      ref={bannerRef}
      role="region"
      aria-label={dict.banner.newVersion}
      onFocusCapture={handleFocusCapture}
      className="fixed bottom-24 left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 sm:bottom-6"
    >
      <div className="surface-modal rail-signal flex items-center justify-between gap-3 rounded-sm px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-tone-negative-bg text-tone-negative-fg">
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">{dict.banner.newVersion}</p>
            <p className="text-xs text-ink-muted">
              {dict.banner.refreshHint}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="primary"
            density="compact"
            onClick={() => window.location.reload()}
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{dict.banner.refresh}</span>
          </Button>
          <IconButton onClick={handleDismiss} aria-label={dict.banner.dismiss}>
            <X aria-hidden="true" className="h-4 w-4" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
