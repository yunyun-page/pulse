import { memo } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { RelativeTime } from "./FeedTime";
import { isGenericDevImpact } from "@/lib/devimpact";
import { isPrereleaseItem } from "@/lib/prerelease";
import { sanitizeHttpUrl } from "@/lib/url";
import type { LocalizedUpdateItem } from "@/lib/localize";
import { Badge, cn } from "./ui";
import type {
  CredibilityLevel,
  Importance,
} from "@/lib/types";
import type { Dictionary } from "@/lib/i18n/dictionaries";

const IMPORTANCE_TONE: Record<
  Importance,
  "negative" | "info" | "neutral"
> = {
  major: "negative",
  minor: "info",
  patch: "neutral",
};

const CREDIBILITY: Record<
  CredibilityLevel,
  { tone: "positive" | "caution" | "negative" | "neutral"; icon: typeof ShieldCheck }
> = {
  high: { tone: "positive", icon: ShieldCheck },
  medium: { tone: "caution", icon: AlertTriangle },
  low: { tone: "negative", icon: ShieldAlert },
  unverified: { tone: "neutral", icon: AlertCircle },
};

const CARD_CLASS =
  "rounded-sm border border-line bg-surface p-5 shadow-card transition-[border-color,box-shadow] duration-150 hover:border-line-strong hover:shadow-raised sm:p-6";
const BULLET_CLASS =
  "mt-4 space-y-2 text-sm leading-relaxed text-ink-muted";
const FOOTER_CLASS =
  "mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5";
const SOURCE_LINK =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-xs font-semibold text-accent transition-colors duration-150 hover:bg-tone-info-bg hover:text-accent-strong sm:min-h-9";
const RUMOR_SOURCE_LINK =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-xs font-semibold text-tone-negative-fg transition-colors duration-150 hover:bg-tone-negative-bg sm:min-h-9";
const CORROBORATION_LINK =
  "inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-sm px-2.5 text-xs font-semibold text-tone-pine-fg transition-colors duration-150 hover:bg-tone-pine-bg sm:min-h-9";

function resolveLinkContext(
  ...candidates: Array<string | undefined>
): string | undefined {
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

export function ExternalSourceLink({
  href,
  label,
  context,
  opensInNewTab,
  className,
  iconClassName = "h-3.5 w-3.5",
  title,
  noTranslateLabel = false,
}: {
  href: string;
  label: string;
  context?: string;
  opensInNewTab: string;
  className: string;
  iconClassName?: string;
  title?: string;
  noTranslateLabel?: boolean;
}) {
  const trimmedLabel = label.trim();
  const trimmedContext = context?.trim();
  const srContext =
    trimmedContext && trimmedContext !== trimmedLabel
      ? `: ${trimmedContext} (${opensInNewTab})`
      : ` (${opensInNewTab})`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title?.trim() || undefined}
      className={className}
    >
      <span translate={noTranslateLabel ? "no" : undefined}>{label}</span>
      <span className="sr-only">{srContext}</span>
      <ExternalLink aria-hidden="true" className={iconClassName} />
    </a>
  );
}

function Headline({ item }: { item: LocalizedUpdateItem }) {
  return (
    <>
      <h2
        lang={item.fieldLangs?.headline}
        className="mt-3 font-display text-xl font-semibold leading-[1.28] tracking-[-0.015em] text-ink sm:text-[1.4rem]"
      >
        {item.headline}
      </h2>
      {item.headline !== item.title ? (
        <p
          lang={item.fieldLangs?.title}
          className="mt-1.5 font-mono text-xs text-ink-subtle"
        >
          {item.title}
        </p>
      ) : null}
    </>
  );
}

function Bullets({
  lines,
  tone,
  lang,
}: {
  lines: string[];
  tone: "accent" | "signal";
  lang?: "en";
}) {
  if (lines.length === 0) return null;
  const seen = new Map<string, number>();
  const keyFor = (line: string) => {
    const count = seen.get(line) ?? 0;
    seen.set(line, count + 1);
    return count === 0 ? line : `${line}#${count}`;
  };
  return (
    <ul lang={lang} className={BULLET_CLASS}>
      {lines.map((line) => (
        <li key={keyFor(line)} className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              "mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-none",
              tone === "accent" ? "bg-accent" : "bg-signal"
            )}
          />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
}

export const RumorCard = memo(function RumorCard({
  item,
  evaluatorModel,
  dict,
}: {
  item: LocalizedUpdateItem;
  evaluatorModel: string;
  dict: Dictionary;
}) {
  const rumor = item.rumor;
  if (!rumor) return null;
  const cred = CREDIBILITY[rumor.credibility];
  const CredIcon = cred.icon;
  const corroborations = item.corroboratingSources ?? [];
  const safeItemUrl = sanitizeHttpUrl(item.url);

  return (
    <article
      data-update-id={item.id}
      tabIndex={-1}
      className={cn(CARD_CLASS, "rail-signal")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={cred.tone} className="font-mono">
            <CredIcon aria-hidden="true" className="h-3 w-3" />
            <span translate="no">
              {dict.labels.credibility[rumor.credibility]} · {rumor.credibilityScore}/100
            </span>
          </Badge>
          <Badge tone="neutral">
            <span translate="no">{item.vendor}</span>
          </Badge>
          {item.vendor !== item.sourceName ? (
            <span translate="no" className="font-mono text-xs text-ink-subtle">
              {item.sourceName}
            </span>
          ) : null}
          <span aria-hidden="true" className="text-line-strong">
            /
          </span>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-tone-caution-fg">
            {dict.labels.rumorTypes[rumor.rumorType]}
          </span>
          <span aria-hidden="true" className="text-line-strong">
            /
          </span>
          <span className="text-[11px] text-ink-subtle">
            {dict.labels.evidence[rumor.evidenceBasis]}
          </span>
          {corroborations.length > 1 ? (
            <Badge tone="pine">
              <span translate="no">{dict.cards.corroborated(corroborations.length)}</span>
            </Badge>
          ) : null}
        </div>
        <RelativeTime
          iso={item.publishedAt}
          className="font-mono text-[11px] text-ink-subtle"
        />
      </div>

      <Headline item={item} />
      <Bullets
        lines={item.summary}
        tone="signal"
        lang={item.fieldLangs?.summary}
      />

      <div className="mt-4 grid grid-cols-1 divide-y divide-line border border-line bg-surface-inset text-xs text-ink-muted sm:grid-cols-2 sm:divide-y-0">
        <div className="space-y-1 p-3.5 sm:border-b sm:border-r sm:border-line">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-accent">
            {dict.cards.coreClaim}
          </p>
          <p lang={item.fieldLangs?.claim} className="leading-relaxed">
            {rumor.claim}
          </p>
        </div>
        {rumor.impact ? (
          <div className="space-y-1 p-3.5 sm:border-b sm:border-line">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-accent">
              {dict.cards.whyItMatters}
            </p>
            <p lang={item.fieldLangs?.impact} className="leading-relaxed">
              {rumor.impact}
            </p>
          </div>
        ) : null}
        <div className="space-y-1 p-3.5 sm:border-r sm:border-line">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-tone-caution-fg">
            {dict.cards.evidenceBasis}
          </p>
          <p lang={item.fieldLangs?.evidenceSummary} className="leading-relaxed">
            {rumor.evidenceSummary}
          </p>
        </div>
        <div className="space-y-1 p-3.5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-tone-info-fg">
            {dict.cards.caveat}
          </p>
          <p
            lang={item.fieldLangs?.caveat}
            className="leading-relaxed text-ink-subtle"
          >
            {rumor.caveat}
          </p>
        </div>
      </div>

      <div className={FOOTER_CLASS}>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral">{dict.labels.categories[item.category]}</Badge>
          <Badge
            tone={rumor.evaluatedBy !== "rule" ? "positive" : "neutral"}
            wrap
            className="min-w-0 font-mono"
          >
            <Sparkles aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span translate="no" className="min-w-0 break-all">
              {rumor.evaluatedBy === "openrouter"
                ? dict.cards.evaluatedByOpenRouter(rumor.model ?? evaluatorModel)
                : rumor.evaluatedBy === "gemini"
                  ? dict.cards.evaluatedByGemini(rumor.model ?? evaluatorModel)
                  : dict.cards.heuristicEval}
            </span>
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {corroborations.length > 1 ? (
            <details className="group w-full sm:w-auto">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-sm px-2.5 text-xs font-semibold text-tone-pine-fg hover:bg-tone-pine-bg sm:min-h-9">
                <span>{dict.cards.moreSources(corroborations.length)}</span>
                <span aria-hidden="true" className="transition-transform group-open:rotate-180">
                  ▾
                </span>
              </summary>
              <ul
                aria-label={dict.cards.sourceListLabel}
                className="mt-1 flex flex-col gap-1 border-t border-line pt-1"
              >
                {corroborations.map((src) => {
                  const safeHref = sanitizeHttpUrl(src.url);
                  if (!safeHref) {
                    return (
                      <li key={`${src.sourceId}:${src.url}`}>
                        <span
                          translate="no"
                          title={src.title}
                          className="inline-flex min-h-11 items-center gap-1 rounded-sm px-2.5 text-xs font-semibold text-ink-subtle sm:min-h-9"
                        >
                          <span>{src.sourceName}</span>
                        </span>
                      </li>
                    );
                  }
                  return (
                    <li key={`${src.sourceId}:${src.url}`}>
                      <ExternalSourceLink
                        href={safeHref}
                        label={src.sourceName}
                        context={resolveLinkContext(
                          src.title,
                          item.headline,
                          item.title,
                          item.sourceName
                        )}
                        opensInNewTab={dict.cards.opensInNewTab}
                        title={src.title}
                        className={CORROBORATION_LINK}
                        iconClassName="h-3 w-3"
                        noTranslateLabel
                      />
                    </li>
                  );
                })}
              </ul>
            </details>
          ) : safeItemUrl ? (
            <ExternalSourceLink
              href={safeItemUrl}
              label={dict.cards.readSource}
              context={resolveLinkContext(
                item.headline,
                item.title,
                item.sourceName
              )}
              opensInNewTab={dict.cards.opensInNewTab}
              className={RUMOR_SOURCE_LINK}
            />
          ) : null}
        </div>
      </div>
    </article>
  );
});

export const OfficialCard = memo(function OfficialCard({
  item,
  dict,
}: {
  item: LocalizedUpdateItem;
  dict: Dictionary;
}) {
  const safeItemUrl = sanitizeHttpUrl(item.url);

  return (
    <article
      data-update-id={item.id}
      tabIndex={-1}
      className={cn(CARD_CLASS, "rail-accent")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={IMPORTANCE_TONE[item.importance]}>
            <span translate="no">{dict.labels.importance[item.importance]}</span>
          </Badge>
          {isPrereleaseItem(item) ? (
            <Badge tone="moss">{dict.cards.preRelease}</Badge>
          ) : null}
          <Badge tone="neutral">
            <span translate="no">{item.vendor}</span>
          </Badge>
          {item.vendor !== item.sourceName ? (
            <span translate="no" className="font-mono text-xs text-ink-subtle">
              {item.sourceName}
            </span>
          ) : null}
        </div>
        <RelativeTime
          iso={item.publishedAt}
          className="font-mono text-[11px] text-ink-subtle"
        />
      </div>

      <Headline item={item} />
      <Bullets
        lines={item.summary}
        tone="accent"
        lang={item.fieldLangs?.summary}
      />

      {item.devImpact && !isGenericDevImpact(item.devImpact) ? (
        <div className="inset-panel mt-4 rounded-sm px-4 py-3 text-xs text-ink-muted">
          <strong className="font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-ink">
            {dict.cards.developerNote}:{" "}
          </strong>
          <span lang={item.fieldLangs?.devImpact}>{item.devImpact}</span>
        </div>
      ) : null}

      <div className={FOOTER_CLASS}>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral">{dict.labels.categories[item.category]}</Badge>
          {item.audiences.includes("developer") ? (
            <Badge tone="eucalyptus">{dict.cards.developers}</Badge>
          ) : null}
          {item.audiences.includes("general") ? (
            <Badge tone="moss">{dict.cards.general}</Badge>
          ) : null}
        </div>

        {safeItemUrl ? (
          <ExternalSourceLink
            href={safeItemUrl}
            label={dict.cards.readSource}
            context={resolveLinkContext(
              item.headline,
              item.title,
              item.sourceName
            )}
            opensInNewTab={dict.cards.opensInNewTab}
            className={SOURCE_LINK}
          />
        ) : null}
      </div>
    </article>
  );
});
