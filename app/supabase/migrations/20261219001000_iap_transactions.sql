-- Migration: 20261219001000_iap_transactions.sql
--
-- App Store in-app purchases (StoreKit 2) for event passes and the lifetime
-- pass (App Store Guideline 3.1.1).
--
-- Flow: app -> StoreKit -> signed transaction (JWS) -> edge function
-- `verify-iap-purchase` (verifies the JWS against Apple Root CA - G3, bundle
-- id, product, environment, resolves the caller from the Supabase JWT) ->
-- `process_iap_transaction` (this file, service_role only) which records the
-- transaction and grants the purchase in ONE database transaction.
--
--   * `iap_transactions` is the idempotency ledger: one row per App Store
--     transaction id. A retried / re-delivered transaction never grants twice.
--   * Clients (anon / authenticated) can neither read nor write the table nor
--     call the function. RLS is on without policies and the grants are revoked.
--   * Consumable passes are credited through `grant_event_credits`
--     (service_role only since 20261219000500). They land on
--     `paid_event_credits_day`; the app spends paid credits on any day.
--   * Non-consumable (lifetime) transactions may be replayed by "Restore
--     Purchases": the first replay per profile re-applies the lifetime pass to
--     the (owned) target profile, nothing else.
--   * `profile_id` is set NULL when the profile is deleted
--     (delete_user_account); the row itself is kept as a purchase record
--     without personal data so refunds can still be matched.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / re-runnable grants.

CREATE TABLE IF NOT EXISTS public.iap_transactions (
  transaction_id TEXT PRIMARY KEY,
  original_transaction_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_kind TEXT NOT NULL CHECK (product_kind IN ('consumable', 'non_consumable')),
  credits INTEGER NOT NULL DEFAULT 0 CHECK (credits >= 0),
  profile_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  environment TEXT NOT NULL CHECK (environment IN ('Production', 'Sandbox', 'Xcode', 'LocalTesting')),
  purchased_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_iap_transactions_original
  ON public.iap_transactions(original_transaction_id);
CREATE INDEX IF NOT EXISTS idx_iap_transactions_profile
  ON public.iap_transactions(profile_id);

COMMENT ON TABLE public.iap_transactions IS
  'App Store purchases verified by the verify-iap-purchase edge function. Server-only (no client access).';

ALTER TABLE public.iap_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.iap_transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.iap_transactions TO service_role;

-- ---------------------------------------------------------------------------
-- process_iap_transaction
-- ---------------------------------------------------------------------------
--
-- Called by the edge function with the service role AFTER the JWS has been
-- verified. `p_auth_uid` is the caller's auth.uid() taken from the verified
-- Supabase JWT; the target profile must be owned by it.
--
-- Returns:
--   {ok: true,  status: 'granted'}            first time this transaction is seen
--   {ok: true,  status: 'already_processed'}  replay of a consumable
--   {ok: true,  status: 'restored'}           replay of a non-consumable
--   {ok: false, reason: 'not_owner' | 'revoked' | 'invalid_user'}
CREATE OR REPLACE FUNCTION public.process_iap_transaction(
  p_auth_uid UUID,
  p_profile_id UUID,
  p_transaction_id TEXT,
  p_original_transaction_id TEXT,
  p_product_id TEXT,
  p_product_kind TEXT,
  p_credits INTEGER,
  p_environment TEXT,
  p_purchased_at TIMESTAMPTZ DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.iap_transactions%ROWTYPE;
  v_grant JSONB;
  v_credits INTEGER := GREATEST(COALESCE(p_credits, 0), 0);
BEGIN
  -- Defence in depth: EXECUTE is only granted to service_role.
  IF COALESCE(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'process_iap_transaction is server-only' USING ERRCODE = '42501';
  END IF;
  IF p_auth_uid IS NULL OR p_profile_id IS NULL
     OR COALESCE(p_transaction_id, '') = '' OR COALESCE(p_original_transaction_id, '') = ''
     OR COALESCE(p_product_id, '') = '' THEN
    RAISE EXCEPTION 'missing argument' USING ERRCODE = '22023';
  END IF;
  IF p_product_kind NOT IN ('consumable', 'non_consumable') THEN
    RAISE EXCEPTION 'invalid product kind' USING ERRCODE = '22023';
  END IF;
  IF p_product_kind = 'consumable' AND v_credits < 1 THEN
    RAISE EXCEPTION 'consumable without credits' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_profile_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_user');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = p_profile_id AND owner_auth_id = p_auth_uid
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_owner');
  END IF;

  INSERT INTO public.iap_transactions (
    transaction_id, original_transaction_id, product_id, product_kind,
    credits, profile_id, environment, purchased_at
  ) VALUES (
    p_transaction_id, p_original_transaction_id, p_product_id, p_product_kind,
    CASE WHEN p_product_kind = 'consumable' THEN v_credits ELSE 0 END,
    p_profile_id, p_environment, p_purchased_at
  )
  ON CONFLICT (transaction_id) DO NOTHING;

  IF FOUND THEN
    IF p_product_kind = 'consumable' THEN
      v_grant := public.grant_event_credits(p_profile_id, 'day', v_credits);
      IF NOT COALESCE((v_grant ->> 'ok')::BOOLEAN, false) THEN
        -- Undo the ledger row so a later retry can still grant.
        RAISE EXCEPTION 'grant_event_credits failed: %', v_grant USING ERRCODE = 'P0001';
      END IF;
    ELSE
      UPDATE public.users
         SET subscription_tier = 'lifetime',
             lifetime_pass = TRUE,
             lifetime_pass_granted_at = COALESCE(lifetime_pass_granted_at, now())
       WHERE id = p_profile_id;
    END IF;
    RETURN jsonb_build_object('ok', true, 'status', 'granted');
  END IF;

  SELECT * INTO v_existing FROM public.iap_transactions WHERE transaction_id = p_transaction_id;

  IF v_existing.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'revoked');
  END IF;

  IF v_existing.product_kind = 'non_consumable' THEN
    UPDATE public.users
       SET subscription_tier = 'lifetime',
           lifetime_pass = TRUE,
           lifetime_pass_granted_at = COALESCE(lifetime_pass_granted_at, now())
     WHERE id = p_profile_id
       AND NOT COALESCE(lifetime_pass, false);
    RETURN jsonb_build_object('ok', true, 'status', 'restored');
  END IF;

  RETURN jsonb_build_object('ok', true, 'status', 'already_processed');
END;
$$;

COMMENT ON FUNCTION public.process_iap_transaction(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ) IS
  'Records a verified App Store transaction and grants it exactly once. service_role only (verify-iap-purchase edge function).';

REVOKE ALL ON FUNCTION public.process_iap_transaction(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_iap_transaction(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ)
  TO service_role;
