export async function getCloudflareEnv(): Promise<Record<string, unknown> | null> {
  try {
    const mod = await import("cloudflare:workers");
    return (mod?.env as unknown as Record<string, unknown>) ?? null;
  } catch {
    return null;
  }
}

/**
 * Batch-only env lookup (GitHub Actions runner / local CLI sync). The Worker
 * runtime must not read LLM provider keys: evaluator display info is
 * persisted into the KV store by the sync runner (see storage.ts).
 */
export async function getEnvVar(name: string): Promise<string | undefined> {
  const nodeVal = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return typeof nodeVal === "string" && nodeVal.trim() ? nodeVal.trim() : undefined;
}
