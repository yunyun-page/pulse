import { AlertTriangle } from "lucide-react";
import type { EvaluatorInfo } from "@/hooks/useFeedPolling";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Domain } from "@/lib/types";

export function RumorExplainer({
  domain,
  rumorSourceCount,
  evaluator,
  dict,
}: {
  domain: Domain;
  rumorSourceCount: number;
  evaluator: EvaluatorInfo;
  dict: Dictionary;
}) {
  return (
    <div className="mb-3.5 flex items-start gap-2.5 rounded-xl border border-tone-caution-ring bg-tone-caution-bg px-4 py-3 text-xs text-tone-caution-fg">
      <AlertTriangle
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0 text-tone-caution-fg"
      />
      <div className="space-y-1">
        <p>
          <strong className="font-semibold text-ink">{dict.explainer.title}</strong>{" "}
          {domain === "hardware"
            ? dict.explainer.collectsHw(rumorSourceCount)
            : dict.explainer.collectsAi(rumorSourceCount)}
        </p>
        <p>
          {dict.explainer.body}{" "}
          {evaluator.mode === "openrouter" ? (
            <span translate="no">{dict.explainer.byOpenRouter(evaluator.model)}</span>
          ) : evaluator.mode === "gemini" ? (
            <span translate="no">{dict.explainer.byGemini(evaluator.model)}</span>
          ) : (
            dict.explainer.ruleFallback
          )}
          .
        </p>
      </div>
    </div>
  );
}
