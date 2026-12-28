import { cn } from "./ui";

/**
 * Link to the Yunyun service hub (https://yunyun.page), current-tab navigation.
 * Dark headers use the transparent logo-mark; light headers use favicon.svg
 * (dark rounded tile) so the mark stays legible on light surfaces.
 * `responsive` matches the header brand lockup: 28px on mobile (<640px),
 * 32px from sm up (width/height attributes stay 32, CSS scales it down).
 */
export function YunyunHubLink({
  label,
  size = 22,
  responsive = false,
  className,
}: {
  label: string;
  size?: 22 | 28 | 32;
  responsive?: boolean;
  className?: string;
}) {
  const dimension = responsive ? 32 : size;
  const imgClass = responsive
    ? "h-7 w-7 rounded-[6px] sm:h-8 sm:w-8"
    : size === 32
      ? "h-8 w-8 rounded-[6px]"
      : size === 28
        ? "h-7 w-7 rounded-[6px]"
        : "h-[22px] w-[22px] rounded-[6px]";
  return (
    <a
      href="https://yunyun.page"
      aria-label={label}
      draggable={false}
      className={cn(
        "flex shrink-0 items-center justify-center min-h-11 min-w-11 sm:min-h-10 sm:min-w-10 opacity-[0.78] transition-opacity duration-150 hover:opacity-100",
        className
      )}
    >
      <img
        src="https://yunyun.page/favicon.svg"
        alt=""
        width={dimension}
        height={dimension}
        draggable={false}
        className={cn("dark:hidden", imgClass)}
      />
      <img
        src="https://yunyun.page/logo-mark.svg"
        alt=""
        width={dimension}
        height={dimension}
        draggable={false}
        className={cn("hidden dark:block", imgClass)}
      />
    </a>
  );
}
