import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
} from "react";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";

/** Component layer helper — never use raw colors in components. */
export function cn(
  ...parts: Array<string | false | null | undefined>
): string {
  return parts.filter(Boolean).join(" ");
}

export type Tone =
  | "info"
  | "caution"
  | "positive"
  | "negative"
  | "neutral"
  | "moss"
  | "pine"
  | "eucalyptus";

export const TONE_CLASS: Record<Tone, string> = {
  info: "bg-tone-info-bg text-tone-info-fg ring-1 ring-tone-info-ring",
  caution: "bg-tone-caution-bg text-tone-caution-fg ring-1 ring-tone-caution-ring",
  positive: "bg-tone-positive-bg text-tone-positive-fg ring-1 ring-tone-positive-ring",
  negative: "bg-tone-negative-bg text-tone-negative-fg ring-1 ring-tone-negative-ring",
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg ring-1 ring-tone-neutral-ring",
  moss: "bg-tone-moss-bg text-tone-moss-fg ring-1 ring-tone-moss-ring",
  pine: "bg-tone-pine-bg text-tone-pine-fg ring-1 ring-tone-pine-ring",
  eucalyptus: "bg-tone-eucalyptus-bg text-tone-eucalyptus-fg ring-1 ring-tone-eucalyptus-ring",
};

export function toneClass(tone: Tone): string {
  return TONE_CLASS[tone];
}

export const TONE_CONTROL_CLASS: Record<Tone, string> = {
  info: "bg-tone-info-bg text-tone-info-fg ring-1 ring-tone-info-fg",
  caution: "bg-tone-caution-bg text-tone-caution-fg ring-1 ring-tone-caution-fg",
  positive: "bg-tone-positive-bg text-tone-positive-fg ring-1 ring-tone-positive-fg",
  negative: "bg-tone-negative-bg text-tone-negative-fg ring-1 ring-tone-negative-fg",
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg ring-1 ring-tone-neutral-fg",
  moss: "bg-tone-moss-bg text-tone-moss-fg ring-1 ring-tone-moss-fg",
  pine: "bg-tone-pine-bg text-tone-pine-fg ring-1 ring-tone-pine-fg",
  eucalyptus: "bg-tone-eucalyptus-bg text-tone-eucalyptus-fg ring-1 ring-tone-eucalyptus-fg",
};

export function toneControlClass(tone: Tone): string {
  return TONE_CONTROL_CLASS[tone];
}

export function Badge({
  tone = "neutral",
  wrap = false,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone; wrap?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] font-semibold leading-4 tabular-nums",
        !wrap && "whitespace-nowrap",
        TONE_CLASS[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "accent" | "signal";
type ButtonDensity = "default" | "compact";

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-strong",
  secondary: "bg-surface text-ink ring-1 ring-line-control hover:bg-surface-subtle hover:ring-ink-subtle",
  ghost: "text-ink-muted hover:bg-surface-subtle hover:text-ink",
  accent: "bg-tone-info-bg text-tone-info-fg ring-1 ring-tone-info-fg hover:bg-accent/20",
  signal: "bg-tone-caution-bg text-tone-caution-fg ring-1 ring-tone-caution-fg hover:bg-signal/12",
};

export function Button({
  variant = "secondary",
  density = "default",
  className,
  type = "button",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  density?: ButtonDensity;
}) {
  return (
    <button
      type={type}
      className={cn(
        density === "compact"
          ? "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 sm:min-h-8"
          : "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 sm:min-h-9",
        BUTTON_VARIANT[variant],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function IconButton({
  className,
  type = "button",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink sm:h-9 sm:w-9",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

type SurfaceVariant = "card" | "dock" | "inset" | "modal" | "bar";

const SURFACE_CLASS: Record<SurfaceVariant, string> = {
  card: "surface-card",
  dock: "surface-dock",
  inset: "inset-panel",
  modal: "surface-modal",
  bar: "command-bar",
};

export function Surface({
  variant = "card",
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: SurfaceVariant }) {
  return (
    <div className={cn(SURFACE_CLASS[variant], className)} {...props}>
      {children}
    </div>
  );
}

/** Shared wrapper classes for a selectable pill chip (label button + optional action). */
export function chipClasses(
  selected: boolean,
  tone: "accent" | "signal" = "accent"
): string {
  return cn(
    "inline-flex min-h-10 items-center rounded-full text-xs font-medium transition-colors duration-150 sm:min-h-8",
    selected
      ? tone === "accent"
        ? "bg-accent text-on-accent ring-1 ring-accent"
        : "bg-signal text-on-signal ring-1 ring-signal"
      : "bg-surface text-ink-muted ring-1 ring-line-control hover:text-ink hover:ring-ink-subtle"
  );
}

/** Segmented control item — used by both links (domain/locale) and buttons (theme). */
export function segmentClass(
  active: boolean,
  tone: "accent" | "signal" = "accent",
  compact = false
): string {
  return cn(
    compact
      ? "inline-flex min-h-10 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold transition-colors duration-150 sm:min-h-8"
      : "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors duration-150 sm:min-h-8",
    active
      ? tone === "accent"
        ? "bg-accent text-on-accent shadow-card"
        : "bg-signal text-on-signal shadow-card"
      : "text-ink-muted hover:text-ink"
  );
}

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
  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <Icon
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
      />
      <input
        className="h-11 w-full rounded-md border border-line-control bg-canvas pl-9 pr-11 text-xs text-ink placeholder:text-ink-subtle transition-colors duration-150 focus:border-accent sm:h-9"
        {...props}
        value={value}
      />
      {onClear && value ? (
        <IconButton
          onClick={onClear}
          aria-label={clearLabel}
          className="absolute right-0.5 top-1/2 h-10 w-10 -translate-y-1/2 sm:h-8 sm:w-8"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </IconButton>
      ) : null}
    </div>
  );
}

export function SectionLabel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "text-[11px] font-semibold uppercase tracking-wider text-ink-subtle",
        className
      )}
    >
      {children}
    </p>
  );
}

export type LiveStatusPoliteness = "polite" | "assertive";

export interface LiveStatusRegionProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "role" | "aria-live" | "aria-atomic"> {
  /** Status message announced by assistive technologies; empty string stays silent. */
  message: string;
  /**
   * Politeness level for assistive technology announcements:
   * - `"polite"` renders `role="status"` + `aria-live="polite"` + `aria-atomic="true"` (WCAG ARIA22).
   * - `"assertive"` renders `role="alert"` + `aria-live="assertive"` + `aria-atomic="true"` (WCAG ARIA19).
   */
  politeness?: LiveStatusPoliteness;
}

/**
 * Persistently mounted, visually hidden ARIA live region for announcing dynamic
 * status updates without moving keyboard focus (WCAG 2.2 SC 4.1.3).
 */
export function LiveStatusRegion({
  message,
  politeness = "polite",
  className,
  ...props
}: LiveStatusRegionProps) {
  const isAssertive = politeness === "assertive";
  return (
    <div
      role={isAssertive ? "alert" : "status"}
      aria-live={politeness}
      aria-atomic="true"
      className={cn("sr-only", className)}
      {...props}
    >
      {message}
    </div>
  );
}
