import type { Dictionary } from "@/lib/i18n/dictionaries";

export function LoadingFallback({ dict }: { dict: Dictionary }) {
  return (
    <main aria-busy="true" className="mx-auto max-w-feed px-4 pb-16 pt-8 sm:px-6">
      <p role="status" className="sr-only">
        {dict.loading.loadingUpdates}
      </p>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        <div className="surface-card h-10 w-56 rounded-md" />
        <div className="surface-card mt-4 h-12 rounded-xl" />
        <div className="surface-card mt-4 h-28 rounded-xl" />
        <div className="mt-4 flex flex-col gap-4 sm:gap-5">
          <div className="surface-card h-44 rounded-xl" />
          <div className="surface-card h-44 rounded-xl" />
          <div className="surface-card h-44 rounded-xl" />
        </div>
      </div>
    </main>
  );
}
