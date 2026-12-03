/** Run the primary AI provider within its own time budget, then the fallback.
 * A cancelled request never starts the fallback. */
export async function analyzeWithFallback<T>(options: {
  primary: ((signal: AbortSignal) => Promise<T>) | undefined;
  fallback: () => Promise<T>;
  requestSignal: AbortSignal;
  primaryTimeoutMs: number;
  onFallback: (error: unknown) => void;
}): Promise<T> {
  if (!options.primary) return options.fallback();
  try {
    return await options.primary(AbortSignal.any([
      options.requestSignal,
      AbortSignal.timeout(options.primaryTimeoutMs),
    ]));
  } catch (error) {
    if (options.requestSignal.aborted) throw error;
    options.onFallback(error);
    return options.fallback();
  }
}
