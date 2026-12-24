// Supabase Edge Function to process the notifications queue (Deno runtime).
// Delegates batch delivery to `src/services/notificationProcessor`.
// Access via globalThis so the file also type-checks with the app's tsc.

import { processNotificationsBatch } from "../../../src/services/notificationProcessor.ts";

const env = (name: string): string =>
  (globalThis as any).Deno?.env?.get(name) ??
  (globalThis as any).process?.env?.[name] ??
  "";

const timingSafeEqual = (a: string, b: string): boolean => {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
};

const isAuthorized = (req: Request, serviceKey: string): boolean => {
  const auth = req.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!auth.startsWith(prefix)) return false;
  const token = auth.slice(prefix.length);
  return token.length > 0 && timingSafeEqual(token, serviceKey);
};

const jsonResponse = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const serve = (globalThis as any).Deno?.serve;

export const handler = async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  const SUPABASE_URL =
    env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL");
  const SERVICE_KEY =
    env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  const EXPO_PUSH_ENDPOINT =
    env("EXPO_PUSH_ENDPOINT") || "https://exp.host/--/api/v2/push/send";

  if (!SUPABASE_URL || !SERVICE_KEY) {
    return jsonResponse({ error: "not_configured" }, 500);
  }

  if (!isAuthorized(req, SERVICE_KEY)) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const limit = Math.min(Math.max(Number(body?.limit) || 20, 1), 100);

    const result = await processNotificationsBatch({
      fetchFn: fetch as any,
      supabaseUrl: SUPABASE_URL,
      serviceKey: SERVICE_KEY,
      expoEndpoint: EXPO_PUSH_ENDPOINT,
      limit,
    });

    return jsonResponse(result, 200);
  } catch (err) {
    console.error(
      "processNotifications failed",
      err instanceof Error ? err.message : String(err),
    );
    return jsonResponse({ error: "server_error" }, 500);
  }
};

if (typeof serve === "function") {
  serve(handler);
}
