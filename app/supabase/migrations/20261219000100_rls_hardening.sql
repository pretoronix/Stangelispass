-- Migration: 20261219000100_rls_hardening.sql (formerly 017_rls_hardening.sql)
--
-- Renamed from 017_* so it sorts after the live timestamped migrations
-- (newest live: 20260215194500). It depends on tables created there
-- (lifetime_pass_codes, promo_codes, credit columns); as 017 it failed on a
-- fresh DB and made `supabase db push` refuse the out-of-order version.
-- Caller authorization of the RPCs below is tightened in
-- 20261219000500_rpc_caller_verification.sql (anonymous sign-ins).
--
-- Schliesst die Befunde 2.1, 2.2 und 2.3 des Pre-Submission-Audits
-- (docs/deployment/pre-submission-audit.md).
--
-- Ausgangslage: Jede Tabelle trug eine `FOR ALL USING (true) WITH CHECK (true)`
-- Policy. Da der Anon-Key im App-Bundle liegt, war damit die gesamte Datenbank
-- öffentlich les- und schreibbar — inklusive Push-Token, Einlöse-Codes und
-- `users.is_admin`.
--
-- Die App verwendet (Stand 1.0.0) bewusst keine Supabase-Auth-Session.
-- `auth.uid()` ist deshalb immer NULL und taugt nicht als Policy-Grundlage.
-- Strategie stattdessen:
--   * Geteilte Inhalte (Leaderboards, Biere, Events, Kommentare) bleiben für
--     `anon` zugänglich — das ist das Produktverhalten und wird in der
--     Datenschutzerklärung offengelegt.
--   * Geheimnisse und Identitäts-Artefakte (Einlöse-Codes, Push-Token) sind für
--     `anon` vollständig gesperrt und nur noch über SECURITY-DEFINER-RPCs
--     erreichbar, die genau eine Operation erlauben.
--   * Privilegien- und Bezahl-Spalten auf `users` sind gegen direkte Änderung
--     durch `anon` per Trigger geschützt.

-- ---------------------------------------------------------------------------
-- 1. device_tokens: RLS nachziehen (2.2) und für anon vollständig sperren
-- ---------------------------------------------------------------------------

ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public Access" ON public.device_tokens;
DROP POLICY IF EXISTS "Allow all" ON public.device_tokens;
DROP POLICY IF EXISTS "device_tokens_public" ON public.device_tokens;

REVOKE ALL ON public.device_tokens FROM anon, authenticated;

-- Eindeutigkeit pro (user_id, token), damit die Registrierung idempotent ist.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'device_tokens_user_token_unique'
  ) THEN
    DELETE FROM public.device_tokens a
      USING public.device_tokens b
     WHERE a.ctid < b.ctid
       AND a.user_id IS NOT DISTINCT FROM b.user_id
       AND a.token = b.token;
    ALTER TABLE public.device_tokens
      ADD CONSTRAINT device_tokens_user_token_unique UNIQUE (user_id, token);
  END IF;
END$$;

CREATE OR REPLACE FUNCTION public.register_device_token(
  p_user_id UUID,
  p_token TEXT,
  p_platform TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL OR p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RAISE EXCEPTION 'user_id and token are required';
  END IF;

  INSERT INTO public.device_tokens (user_id, token, platform)
  VALUES (p_user_id, trim(p_token), p_platform)
  ON CONFLICT (user_id, token) DO UPDATE
    SET platform = COALESCE(EXCLUDED.platform, public.device_tokens.platform);
END;
$$;

CREATE OR REPLACE FUNCTION public.unregister_device_token(
  p_user_id UUID,
  p_token TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.device_tokens
   WHERE user_id = p_user_id
     AND token = p_token;
END;
$$;

REVOKE ALL ON FUNCTION public.register_device_token(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.unregister_device_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_device_token(UUID, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unregister_device_token(UUID, TEXT) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Einlöse-Codes: für anon sperren, Zugriff nur über RPCs
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public Access" ON public.lifetime_pass_codes;
DROP POLICY IF EXISTS "Public Access" ON public.promo_codes;

REVOKE ALL ON public.lifetime_pass_codes FROM anon, authenticated;
REVOKE ALL ON public.promo_codes FROM anon, authenticated;

-- Einlösen eines Lifetime-Pass-Codes. Prüft, beansprucht und schreibt den
-- Nutzer in einer Transaktion — der Client sieht den Code-Bestand nie.
CREATE OR REPLACE FUNCTION public.redeem_lifetime_pass_code(
  p_code TEXT,
  p_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(trim(COALESCE(p_code, '')));
  v_row public.lifetime_pass_codes%ROWTYPE;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'empty_code');
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_user');
  END IF;

  UPDATE public.lifetime_pass_codes
     SET redeemed_by = p_user_id,
         redeemed_at = v_now
   WHERE code = v_code
     AND redeemed_at IS NULL
     AND (expires_at IS NULL OR expires_at > v_now)
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    SELECT * INTO v_row FROM public.lifetime_pass_codes WHERE code = v_code;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'invalid_code');
    ELSIF v_row.redeemed_at IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_redeemed');
    ELSE
      RETURN jsonb_build_object('ok', false, 'reason', 'expired');
    END IF;
  END IF;

  UPDATE public.users
     SET subscription_tier = 'lifetime',
         lifetime_pass = TRUE,
         lifetime_pass_granted_at = v_now,
         lifetime_pass_code = v_code
   WHERE id = p_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'user', to_jsonb((SELECT u FROM public.users u WHERE u.id = p_user_id))
  );
END;
$$;

-- Einlösen eines Promo-Codes. Schreibt die Credits direkt gut, damit der
-- Client die Bezahl-Spalten nicht selbst setzen muss (siehe Trigger unten).
CREATE OR REPLACE FUNCTION public.redeem_promo_code(
  p_code TEXT,
  p_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(trim(COALESCE(p_code, '')));
  v_row public.promo_codes%ROWTYPE;
  v_now TIMESTAMPTZ := now();
  v_credits INTEGER;
BEGIN
  IF v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
  END IF;

  UPDATE public.promo_codes
     SET redeemed_by = p_user_id,
         redeemed_at = v_now,
         active = FALSE
   WHERE upper(code) = v_code
     AND redeemed_by IS NULL
     AND (expires_at IS NULL OR expires_at > v_now)
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    SELECT * INTO v_row FROM public.promo_codes WHERE upper(code) = v_code;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
    ELSIF v_row.redeemed_by IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_redeemed');
    ELSE
      RETURN jsonb_build_object('ok', false, 'reason', 'expired');
    END IF;
  END IF;

  v_credits := GREATEST(COALESCE(v_row.credits, 1), 1);

  IF v_row.type = 'event_day' THEN
    UPDATE public.users
       SET paid_event_credits_day = COALESCE(paid_event_credits_day, 0) + v_credits
     WHERE id = p_user_id;
  ELSIF v_row.type = 'event_weekend' THEN
    UPDATE public.users
       SET paid_event_credits_weekend = COALESCE(paid_event_credits_weekend, 0) + v_credits
     WHERE id = p_user_id;
  ELSIF v_row.type = 'lifetime' THEN
    UPDATE public.users
       SET subscription_tier = 'lifetime',
           lifetime_pass = TRUE,
           lifetime_pass_granted_at = v_now,
           lifetime_pass_code = v_row.code
     WHERE id = p_user_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'type', v_row.type,
    'credits', v_credits,
    'user', to_jsonb((SELECT u FROM public.users u WHERE u.id = p_user_id))
  );
END;
$$;

-- Code-Ausgabe: nur Admin-Nutzer, und ein Aufrufer sieht ausschliesslich die
-- Codes, die er selbst erzeugt hat. Damit ist kein Bestand mehr abziehbar.
CREATE OR REPLACE FUNCTION public.create_lifetime_pass_code(
  p_created_by UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alphabet TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code TEXT;
  v_row public.lifetime_pass_codes%ROWTYPE;
  i INTEGER;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_created_by AND is_admin) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  FOR attempt IN 1..5 LOOP
    v_code := 'LIFE';
    FOR i IN 1..12 LOOP
      IF i % 4 = 1 THEN
        v_code := v_code || '-';
      END IF;
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::INT, 1);
    END LOOP;

    BEGIN
      INSERT INTO public.lifetime_pass_codes (code, created_by)
      VALUES (v_code, p_created_by)
      RETURNING * INTO v_row;
      RETURN to_jsonb(v_row);
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_promo_code(
  p_type TEXT,
  p_created_by UUID,
  p_credits INTEGER DEFAULT 1
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.promo_codes%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_created_by AND is_admin) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_type NOT IN ('event_day', 'event_weekend', 'lifetime') THEN
    RAISE EXCEPTION 'invalid promo code type';
  END IF;

  FOR attempt IN 1..5 LOOP
    BEGIN
      INSERT INTO public.promo_codes (code, type, credits, created_by)
      VALUES (
        upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8)),
        p_type,
        GREATEST(COALESCE(p_credits, 1), 1),
        p_created_by
      )
      RETURNING * INTO v_row;
      RETURN to_jsonb(v_row);
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_lifetime_pass_codes(
  p_created_by UUID
) RETURNS SETOF public.lifetime_pass_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_created_by AND is_admin) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT * FROM public.lifetime_pass_codes
     WHERE created_by = p_created_by
     ORDER BY created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_promo_codes(
  p_created_by UUID
) RETURNS SETOF public.promo_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_created_by AND is_admin) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT * FROM public.promo_codes
     WHERE created_by = p_created_by
     ORDER BY created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_lifetime_pass_code(TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.redeem_promo_code(TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_lifetime_pass_code(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_promo_code(TEXT, UUID, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_lifetime_pass_codes(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_promo_codes(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.redeem_lifetime_pass_code(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_lifetime_pass_code(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_promo_code(TEXT, UUID, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_lifetime_pass_codes(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_promo_codes(UUID) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. users: Privilegien- und Bezahl-Spalten gegen Client-Schreibzugriff sperren
-- ---------------------------------------------------------------------------
--
-- Der Trigger greift nur für die Rollen `anon`/`authenticated`. SECURITY-DEFINER
-- Funktionen laufen als Tabellen-Owner und dürfen die Spalten weiterhin setzen.

CREATE OR REPLACE FUNCTION public.guard_user_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_client BOOLEAN := current_user IN ('anon', 'authenticated');
  v_first_user BOOLEAN;
BEGIN
  IF NOT v_is_client THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Der allererste Nutzer eines leeren Projekts darf Admin werden, sonst nie.
    SELECT NOT EXISTS (SELECT 1 FROM public.users) INTO v_first_user;
    NEW.is_admin := COALESCE(v_first_user, FALSE);
    NEW.subscription_tier := COALESCE(NEW.subscription_tier, 'pilsner');
    IF NEW.subscription_tier = 'lifetime' THEN
      NEW.subscription_tier := 'pilsner';
    END IF;
    NEW.lifetime_pass := FALSE;
    NEW.lifetime_pass_granted_at := NULL;
    NEW.lifetime_pass_code := NULL;
    NEW.paid_event_credits_day := 0;
    NEW.paid_event_credits_weekend := 0;
    NEW.free_event_credits := COALESCE(NEW.free_event_credits, 1);
    RETURN NEW;
  END IF;

  -- UPDATE: geschützte Spalten unverändert aus OLD übernehmen.
  NEW.is_admin := OLD.is_admin;
  NEW.lifetime_pass := OLD.lifetime_pass;
  NEW.lifetime_pass_granted_at := OLD.lifetime_pass_granted_at;
  NEW.lifetime_pass_code := OLD.lifetime_pass_code;
  NEW.paid_event_credits_day := OLD.paid_event_credits_day;
  NEW.paid_event_credits_weekend := OLD.paid_event_credits_weekend;

  IF OLD.subscription_tier = 'lifetime' OR NEW.subscription_tier = 'lifetime' THEN
    NEW.subscription_tier := OLD.subscription_tier;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_user_privilege_columns_trg ON public.users;
CREATE TRIGGER guard_user_privilege_columns_trg
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_privilege_columns();

-- Weil die Bezahl-Guthaben jetzt gegen direkte Client-Updates geschützt sind,
-- laufen Verbrauch und Gutschrift über RPCs. Nebeneffekt: die Buchung ist in
-- einer Anweisung atomar; die bisherige Compare-and-Swap-Schleife im Client
-- (`app/src/services/eventPasses.ts`) entfällt.

CREATE OR REPLACE FUNCTION public.consume_event_credit(
  p_user_id UUID,
  p_pricing_type TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_used TEXT;
BEGIN
  IF p_pricing_type NOT IN ('day', 'weekend') THEN
    RAISE EXCEPTION 'invalid pricing type';
  END IF;

  -- Gratis-Guthaben zuerst, dann das zum Event passende Bezahl-Guthaben.
  UPDATE public.users
     SET free_event_credits = free_event_credits - 1
   WHERE id = p_user_id
     AND COALESCE(free_event_credits, 0) > 0;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'used', 'free');
  END IF;

  IF p_pricing_type = 'day' THEN
    UPDATE public.users
       SET paid_event_credits_day = paid_event_credits_day - 1
     WHERE id = p_user_id
       AND COALESCE(paid_event_credits_day, 0) > 0;
    v_used := 'day';
  ELSE
    UPDATE public.users
       SET paid_event_credits_weekend = paid_event_credits_weekend - 1
     WHERE id = p_user_id
       AND COALESCE(paid_event_credits_weekend, 0) > 0;
    v_used := 'weekend';
  END IF;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'used', v_used);
  END IF;

  RETURN jsonb_build_object('ok', false, 'reason', 'no_credits');
END;
$$;

CREATE OR REPLACE FUNCTION public.grant_event_credits(
  p_user_id UUID,
  p_pricing_type TEXT,
  p_amount INTEGER DEFAULT 1
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_amount INTEGER := GREATEST(COALESCE(p_amount, 1), 1);
BEGIN
  IF p_pricing_type NOT IN ('day', 'weekend') THEN
    RAISE EXCEPTION 'invalid pricing type';
  END IF;

  IF p_pricing_type = 'day' THEN
    UPDATE public.users
       SET paid_event_credits_day = COALESCE(paid_event_credits_day, 0) + v_amount
     WHERE id = p_user_id;
  ELSE
    UPDATE public.users
       SET paid_event_credits_weekend = COALESCE(paid_event_credits_weekend, 0) + v_amount
     WHERE id = p_user_id;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_user');
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_event_credit(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.grant_event_credits(UUID, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_event_credit(UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_event_credits(UUID, TEXT, INTEGER) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. api.*-Views: RLS der Basistabellen durchsetzen (2.3)
-- ---------------------------------------------------------------------------
--
-- Die Views laufen sonst mit den Rechten des Owners und umgehen jede Policy.
-- Der Client benutzt das `api`-Schema nicht mehr (verifiziert: kein `.schema("api")`
-- und kein `api.`-Zugriff in `app/src/**`), die Views bleiben aber für externe
-- Konsumenten bestehen.

DO $$
DECLARE
  v_view TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'api') THEN
    FOR v_view IN
      SELECT table_name FROM information_schema.views WHERE table_schema = 'api'
    LOOP
      EXECUTE format('ALTER VIEW api.%I SET (security_invoker = on)', v_view);
    END LOOP;
  END IF;
END$$;
