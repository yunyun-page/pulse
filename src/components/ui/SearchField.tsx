"use client";

import { useEffect, useRef, type InputHTMLAttributes } from "react";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import { scheduleFocusHandoff } from "@/lib/focusHandoff";
import { IconButton, cn } from "./index";

export function SearchField({
  icon: Icon,
  className,
  value,
  onClear,
  clearLabel = "Clear search",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & {
  icon: LucideIcon;
  className?: string;
  onClear?: () => void;
  clearLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cancelFocusRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cancelFocusRef.current?.();
      cancelFocusRef.current = null;
    };
  }, []);

  const handleClear = () => {
    onClear?.();
    cancelFocusRef.current?.();
    cancelFocusRef.current = scheduleFocusHandoff([() => inputRef.current]);
  };

  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <Icon
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
      />
      <input
        ref={inputRef}
        className="h-11 w-full rounded-md border border-line-control bg-canvas pl-9 pr-11 text-xs text-ink placeholder:text-ink-subtle transition-colors duration-150 focus:border-accent sm:h-9"
        {...props}
        value={value}
      />
      {onClear && value ? (
        <IconButton
          onClick={handleClear}
          aria-label={clearLabel}
          className="absolute right-0.5 top-1/2 h-10 w-10 -translate-y-1/2 sm:h-8 sm:w-8"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </IconButton>
      ) : null}
    </div>
  );
}
