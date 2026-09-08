// Bound the whole operation, including waiting for an authentication token.
// Aborting only fetch would leave a stalled token lookup pending indefinitely.
export async function assessmentRequest<T>(
  request: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  parentSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const interruption = new Promise<never>((_, reject) => {
    onAbort = () => {
      const reason = parentSignal?.reason ?? new DOMException("Request cancelled", "AbortError");
      controller.abort(reason);
      reject(reason);
    };
    parentSignal?.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => {
      const reason = new Error("The assessment request took too long. Please try again.");
      controller.abort(reason);
      reject(reason);
    }, timeoutMs);
  });
  try {
    if (parentSignal?.aborted) onAbort?.();
    return await Promise.race([
      interruption,
      Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return request(controller.signal);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    if (onAbort) parentSignal?.removeEventListener("abort", onAbort);
  }
}

export function assessmentErrorMessage(error: unknown): string {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401) return "Please sign in to continue, then try again.";
  if (status === 402) return "Please check your subscription, then try again.";
  if (status === 404) return "This assessment could not be found. Return to Assessments and choose it again.";
  if (error instanceof Error && error.message.includes("took too long")) return error.message;
  return "We couldn’t load your assessment. Please try again. Your completed assessments have not been changed.";
}