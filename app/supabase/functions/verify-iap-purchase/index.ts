// Supabase Edge Function: verify-iap-purchase (Deno runtime).
// See README.md in this folder. All logic lives in handler.ts (unit tested).

import { handleVerifyIapRequest } from "./handler.ts";
import { IAP_BUNDLE_ID } from "../_shared/iapProducts.ts";

// Accessed via globalThis so the file also type-checks with the app's tsc.
const env = (name: string): string => (globalThis as any).Deno?.env?.get(name) ?? "";

const config = {
  // Provided automatically by the Supabase Edge Runtime.
  supabaseUrl: env("SUPABASE_URL"),
  anonKey: env("SUPABASE_ANON_KEY"),
  serviceRoleKey: env("SUPABASE_SERVICE_ROLE_KEY"),
  // Optional overrides (supabase secrets set ...).
  bundleId: env("APPLE_BUNDLE_ID") || IAP_BUNDLE_ID,
  // App Review tests production builds with sandbox accounts, so Sandbox must
  // stay accepted in production (Apple's receipt-validation guidance).
  allowedEnvironments: (env("APPLE_IAP_ALLOWED_ENVIRONMENTS") || "Production,Sandbox")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
};

(globalThis as any).Deno.serve(async (req: Request) => {
  if (!config.supabaseUrl || !config.anonKey || !config.serviceRoleKey) {
    return new Response(JSON.stringify({ ok: false, reason: "not_configured" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  try {
    return await handleVerifyIapRequest(req, { config, fetch });
  } catch (e) {
    console.error("verify-iap-purchase failed", e instanceof Error ? e.message : String(e));
    return new Response(JSON.stringify({ ok: false, reason: "server_error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
