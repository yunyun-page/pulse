import type { Dictionary } from "@/lib/i18n/dictionaries";

export function LoadingFallback({ dict }: { dict: Dictionary }) {
  return (
    <main aria-busy="true" className="mx-auto max-w-feed px-4 pb-16 pt-8 sm:px-6">
      <p role="status" className="sr-only">
        {dict.loading.loadingUpdates}
      </p>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        <div className="surface-card h-16 w-full rounded-sm" />
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[17.5rem_minmax(0,1fr)]">
          <div className="surface-card h-64 rounded-sm" />
          <div className="flex flex-col gap-4 sm:gap-5">
            <div className="surface-card h-48 rounded-sm" />
            <div className="surface-card h-48 rounded-sm" />
            <div className="surface-card h-48 rounded-sm" />
          </div>
        </div>
      </div>
    </main>
  );
}
