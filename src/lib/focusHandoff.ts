export interface FocusableElement {
  isConnected?: boolean;
  disabled?: boolean;
  inert?: boolean;
  focus(options?: FocusOptions): void;
}

export interface FocusLookupDocument {
  getElementById(id: string): FocusableElement | null;
  body?: unknown;
  documentElement?: unknown;
}

export interface FocusContainerElement {
  contains(node: unknown): boolean;
}

export type FocusTarget =
  | FocusableElement
  | string
  | (() => FocusableElement | null | undefined)
  | null
  | undefined;

export interface FocusHandoffOptions {
  /**
   * Passed to `element.focus({ preventScroll })`. Defaults to `true` so
   * focusing fallback targets such as `#main-content` does not trigger
   * unexpected scroll jumps.
   */
  preventScroll?: boolean;
  /** Optional document override for unit tests or non-global lookups. */
  doc?: FocusLookupDocument | null;
  /** Optional scheduler override (defaults to `window.requestAnimationFrame`). */
  schedule?: (cb: () => void) => () => void;
}

function isFocusableTarget(
  element: FocusableElement | null | undefined
): element is FocusableElement {
  if (!element || typeof element.focus !== "function") return false;
  if (element.isConnected === false) return false;
  if (element.disabled === true || element.inert === true) return false;
  return true;
}

function resolveFocusTarget(
  target: FocusTarget,
  doc?: FocusLookupDocument | null
): FocusableElement | null {
  if (!target) return null;
  if (typeof target === "string") {
    const lookup =
      doc !== undefined
        ? doc
        : typeof document !== "undefined"
          ? (document as unknown as FocusLookupDocument)
          : null;
    if (!lookup || typeof lookup.getElementById !== "function") return null;
    const id = target.startsWith("#") ? target.slice(1) : target;
    return id ? lookup.getElementById(id) : null;
  }
  if (typeof target === "function") {
    return target() ?? null;
  }
  return target;
}

/**
 * Returns `candidate` if it is a connected, focusable element located outside
 * `container` and is not `document.body` or `document.documentElement`.
 */
export function getExternalFocusTarget(
  candidate: unknown,
  container: FocusContainerElement | null,
  doc?: FocusLookupDocument | null
): FocusableElement | null {
  if (!candidate || typeof candidate !== "object") return null;
  const lookup =
    doc !== undefined
      ? doc
      : typeof document !== "undefined"
        ? (document as unknown as FocusLookupDocument)
        : null;
  if (lookup && (candidate === lookup.body || candidate === lookup.documentElement)) {
    return null;
  }
  if (container && container.contains(candidate)) {
    return null;
  }
  const element = candidate as FocusableElement;
  return isFocusableTarget(element) ? element : null;
}

/**
 * Focuses the first connected, focusable element in `targets` and returns it,
 * or `null` if no candidate is currently focusable.
 */
export function focusFirstConnected(
  targets: readonly FocusTarget[],
  options?: Omit<FocusHandoffOptions, "schedule">
): FocusableElement | null {
  const preventScroll = options?.preventScroll ?? true;
  for (const target of targets) {
    const resolved = resolveFocusTarget(target, options?.doc);
    if (isFocusableTarget(resolved)) {
      resolved.focus({ preventScroll });
      return resolved;
    }
  }
  return null;
}

/**
 * Schedules focus transfer to the first connected target on the next animation
 * frame so React can commit unmounts of self-removing controls first.
 * Returns a cancellation callback.
 */
export function scheduleFocusHandoff(
  targets: readonly FocusTarget[],
  options?: FocusHandoffOptions
): () => void {
  const run = () => {
    focusFirstConnected(targets, options);
  };

  if (options?.schedule) {
    return options.schedule(run);
  }

  if (
    typeof window !== "undefined" &&
    typeof window.requestAnimationFrame === "function"
  ) {
    const frameId = window.requestAnimationFrame(run);
    return () => {
      if (typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(frameId);
      }
    };
  }

  run();
  return () => {};
}
