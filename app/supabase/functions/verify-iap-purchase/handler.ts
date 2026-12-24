/**
 * verify-iap-purchase — request handling (runtime-agnostic, unit tested).
 *
 * 1. caller = Supabase user of the request's JWT (anonymous sign-in, ADR 0001)
 * 2. verify the StoreKit 2 signed transaction (JWS) against Apple Root CA - G3
 * 3. check bundle id, product, product type, environment, revocation
 * 4. `process_iap_transaction` with the service role: ownership check,
 *    idempotency by transaction id, grant (event credits / lifetime)
 *
 * The response tells the app whether it may finish the StoreKit transaction:
 * only `ok: true` (granted, already_processed, restored) means "finish".
 */

import { AppleJwsError, verifyAppleSignedPayload } from "./appleJws.ts";
import { findIapProductById } from "../_shared/iapProducts.ts";

export interface VerifyIapConfig {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  bundleId: string;
  /** App Store environments accepted, e.g. ["Production", "Sandbox"]. */
  allowedEnvironments: string[];
}

export interface VerifyIapDeps {
  config: VerifyIapConfig;
  fetch: typeof fetch;
  /** Overridable for tests; defaults to the pinned Apple verification. */
  verifyJws?: (jws: string) => Promise<Record<string, unknown>>;
}

/** Decoded JWSTransactionDecodedPayload (fields we use). */
interface AppleTransactionPayload {
  transactionId?: string;
  originalTransactionId?: string;
  bundleId?: string;
  productId?: string;
  type?: string;
  environment?: string;
  quantity?: number;
  purchaseDate?: number;
  revocationDate?: number;
  appAccountToken?: string;
}

export type TransactionRejection =
  | "malformed_transaction"
  | "wrong_bundle"
  | "unknown_product"
  | "wrong_product_type"
  | "wrong_environment"
  | "revoked";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_JWS_LENGTH = 32_000;
const UPSTREAM_TIMEOUT_MS = 10_000;
const MAX_LOG_BODY_LENGTH = 300;

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs = UPSTREAM_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const APPLE_TYPE_BY_KIND = {
  consumable: "Consumable",
  non_consumable: "Non-Consumable",
} as const;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** Validates a verified payload against our app and catalog. */
export function validateTransaction(
  payload: AppleTransactionPayload,
  config: Pick<VerifyIapConfig, "bundleId" | "allowedEnvironments">,
) {
  if (
    typeof payload.transactionId !== "string" ||
    !payload.transactionId ||
    typeof payload.productId !== "string"
  ) {
    return { ok: false as const, reason: "malformed_transaction" as TransactionRejection };
  }
  if (payload.bundleId !== config.bundleId) {
    return { ok: false as const, reason: "wrong_bundle" as TransactionRejection };
  }
  const product = findIapProductById(payload.productId);
  if (!product) return { ok: false as const, reason: "unknown_product" as TransactionRejection };
  if (payload.type !== APPLE_TYPE_BY_KIND[product.kind]) {
    return { ok: false as const, reason: "wrong_product_type" as TransactionRejection };
  }
  if (!payload.environment || !config.allowedEnvironments.includes(payload.environment)) {
    return { ok: false as const, reason: "wrong_environment" as TransactionRejection };
  }
  if (payload.revocationDate) return { ok: false as const, reason: "revoked" as TransactionRejection };

  let quantity = 1;
  if (payload.quantity !== undefined && payload.quantity !== null) {
    if (
      typeof payload.quantity !== "number" ||
      !Number.isInteger(payload.quantity) ||
      payload.quantity <= 0
    ) {
      return { ok: false as const, reason: "malformed_transaction" as TransactionRejection };
    }
    quantity = payload.quantity;
  }

  let purchasedAt: string | null = null;
  if (payload.purchaseDate !== undefined && payload.purchaseDate !== null) {
    if (typeof payload.purchaseDate !== "number" || !Number.isFinite(payload.purchaseDate)) {
      return { ok: false as const, reason: "malformed_transaction" as TransactionRejection };
    }
    const date = new Date(payload.purchaseDate);
    if (Number.isNaN(date.getTime())) {
      return { ok: false as const, reason: "malformed_transaction" as TransactionRejection };
    }
    purchasedAt = date.toISOString();
  }

  const credits = product.grant.type === "event_credits" ? product.grant.credits * quantity : 0;
  return {
    ok: true as const,
    product,
    credits,
    transactionId: payload.transactionId,
    originalTransactionId: payload.originalTransactionId || payload.transactionId,
    environment: payload.environment,
    purchasedAt,
    appAccountToken:
      typeof payload.appAccountToken === "string" && UUID_RE.test(payload.appAccountToken)
        ? payload.appAccountToken.toLowerCase()
        : null,
  };
}

type CallerResult =
  | { ok: true; uid: string }
  | { ok: false; status: 401 | 502; reason: "unauthenticated" | "server_error" };

async function resolveCaller(token: string, deps: VerifyIapDeps): Promise<CallerResult> {
  try {
    const res = await fetchWithTimeout(deps.fetch, `${deps.config.supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: deps.config.anonKey },
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: 401, reason: "unauthenticated" };
    }
    if (!res.ok) {
      const body = (await res.text().catch(() => "")).slice(0, MAX_LOG_BODY_LENGTH);
      console.error("[verify-iap-purchase] auth lookup failed", { status: res.status, body });
      return { ok: false, status: 502, reason: "server_error" };
    }
    const user = (await res.json()) as { id?: unknown };
    if (typeof user?.id === "string" && UUID_RE.test(user.id)) {
      return { ok: true, uid: user.id };
    }
    return { ok: false, status: 401, reason: "unauthenticated" };
  } catch (err) {
    console.error(
      "[verify-iap-purchase] auth lookup error",
      err instanceof Error ? err.message : String(err),
    );
    return { ok: false, status: 502, reason: "server_error" };
  }
}

const DB_REFUSAL_STATUS: Record<string, number> = {
  not_owner: 403,
  invalid_user: 404,
  revoked: 409,
};

export async function handleVerifyIapRequest(req: Request, deps: VerifyIapDeps): Promise<Response> {
  if (req.method !== "POST") return json(405, { ok: false, reason: "method_not_allowed" });

  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json(401, { ok: false, reason: "unauthenticated" });

  let body: { signedTransaction?: unknown; profileId?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, reason: "invalid_body" });
  }
  const signedTransaction = body?.signedTransaction;
  const profileId = body?.profileId;
  if (
    typeof signedTransaction !== "string" ||
    !signedTransaction ||
    signedTransaction.length > MAX_JWS_LENGTH ||
    typeof profileId !== "string" ||
    !UUID_RE.test(profileId)
  ) {
    return json(400, { ok: false, reason: "invalid_body" });
  }

  const caller = await resolveCaller(token, deps);
  if (!caller.ok) return json(caller.status, { ok: false, reason: caller.reason });
  const authUid = caller.uid;

  let payload: AppleTransactionPayload;
  try {
    const verify = deps.verifyJws ?? ((jws: string) => verifyAppleSignedPayload(jws));
    payload = (await verify(signedTransaction)) as AppleTransactionPayload;
  } catch (e) {
    if (e instanceof AppleJwsError) return json(422, { ok: false, reason: "invalid_signature" });
    throw e;
  }

  const tx = validateTransaction(payload, deps.config);
  if (!tx.ok) return json(422, { ok: false, reason: tx.reason });

  const processFor = async (
    targetProfileId: string,
  ): Promise<{ ok?: boolean; status?: string; reason?: string } | null> => {
    try {
      const res = await fetchWithTimeout(
        deps.fetch,
        `${deps.config.supabaseUrl}/rest/v1/rpc/process_iap_transaction`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            // The REST API's first exposed schema is `api` (views); without this
            // PostgREST looks for api.process_iap_transaction and returns 404.
            "Content-Profile": "public",
            apikey: deps.config.serviceRoleKey,
            Authorization: `Bearer ${deps.config.serviceRoleKey}`,
          },
          body: JSON.stringify({
            p_auth_uid: authUid,
            p_profile_id: targetProfileId,
            p_transaction_id: tx.transactionId,
            p_original_transaction_id: tx.originalTransactionId,
            p_product_id: tx.product.id,
            p_product_kind: tx.product.kind,
            p_credits: tx.credits,
            p_environment: tx.environment,
            p_purchased_at: tx.purchasedAt,
          }),
        },
      );
      if (!res.ok) {
        const body = (await res.text().catch(() => "")).slice(0, MAX_LOG_BODY_LENGTH);
        console.error("[verify-iap-purchase] process_iap_transaction failed", {
          status: res.status,
          body,
        });
        return null;
      }
      return await res.json();
    } catch (err) {
      console.error(
        "[verify-iap-purchase] process_iap_transaction error",
        err instanceof Error ? err.message : String(err),
      );
      return null;
    }
  };

  // A purchase made for a specific profile (appAccountToken) is credited to
  // that profile, also when it is replayed later while another one is active.
  const requested = profileId.toLowerCase();
  let result = await processFor(tx.appAccountToken ?? requested);
  // Restore of a non-consumable after a reinstall: the original profile may
  // belong to an old installation, so fall back to the caller's own profile.
  if (
    result &&
    !result.ok &&
    (result.reason === "not_owner" || result.reason === "invalid_user") &&
    tx.product.kind === "non_consumable" &&
    tx.appAccountToken &&
    tx.appAccountToken !== requested
  ) {
    result = await processFor(requested);
  }

  if (!result) return json(502, { ok: false, reason: "server_error" });
  if (!result.ok) {
    const reason = result.reason ?? "refused";
    return json(DB_REFUSAL_STATUS[reason] ?? 422, { ok: false, reason });
  }
  return json(200, {
    ok: true,
    status: result.status,
    transactionId: tx.transactionId,
    productId: tx.product.id,
  });
}
