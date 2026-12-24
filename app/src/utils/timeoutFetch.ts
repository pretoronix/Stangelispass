const REST_TIMEOUT_MS = 15_000;
// Edge functions (e.g. IAP receipt verification) may wait on upstream verification.
const EDGE_FUNCTION_TIMEOUT_MS = 25_000;
// Server functions such as account deletion may work longer.
const RPC_TIMEOUT_MS = 30_000;

export const TIMEOUT_ERROR_NAME = "TimeoutError";

/** No limit for file transfers and realtime. */
const getTimeoutMs = (url: string): number | null => {
  if (url.includes("/rest/v1/rpc/")) return RPC_TIMEOUT_MS;
  if (url.includes("/functions/v1/")) return EDGE_FUNCTION_TIMEOUT_MS;
  if (url.includes("/rest/v1/") || url.includes("/auth/v1/")) {
    return REST_TIMEOUT_MS;
  }
  return null;
};

/** fetch that gives up on a server that accepts requests but never answers. */
export const fetchWithTimeout: typeof fetch = async (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : ((input as Request).url ?? String(input));
  const timeoutMs = getTimeoutMs(url);
  if (timeoutMs === null) return fetch(input, init);

  const controller = new AbortController();
  const callerSignal = init?.signal;
  const abort = () => controller.abort();
  if (callerSignal?.aborted) abort();
  callerSignal?.addEventListener?.("abort", abort);

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fetch(input, { ...init, signal: controller.signal }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error("The server did not answer in time");
          error.name = TIMEOUT_ERROR_NAME;
          reject(error);
          controller.abort();
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener?.("abort", abort);
  }
};

/** Also recognizes the plain object supabase-js makes of a fetch error. */
export const isTimeoutError = (error: unknown): boolean => {
  const { name, message } = (error ?? {}) as {
    name?: string;
    message?: string;
  };
  return (
    name === TIMEOUT_ERROR_NAME || !!message?.startsWith(TIMEOUT_ERROR_NAME)
  );
};
