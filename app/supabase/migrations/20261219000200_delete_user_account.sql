-- Migration: 20261219000200_delete_user_account.sql (formerly 018_delete_user_account.sql)
--
-- Schliesst Befund 1.1 des Pre-Submission-Audits: App Store Guideline 5.1.1(v)
-- verlangt für jede App, die Account-Erstellung unterstützt, eine In-App-Löschung
-- des Accounts.
--
-- Die meisten Fremdschlüssel auf `users` sind bereits `ON DELETE CASCADE`
-- (beers.user_id, achievements, wall_of_fame.winner_id, toasts, beer_stamps.user_id,
-- comments, device_tokens, event_game_stats, event_memberships, notifications).
-- Diese Funktion räumt zusätzlich die `ON DELETE SET NULL`-Referenzen auf, damit
-- nach der Löschung keine personenbezogene Spur mehr übrig bleibt, und löscht
-- Einträge, die sonst als anonyme Leichen zurückblieben.
--
-- Bewusst NICHT gelöscht werden Events, die der Nutzer erstellt hat: daran hängen
-- die Daten aller anderen Teilnehmenden. Der Bezug zur Person wird stattdessen
-- entfernt (`events.created_by = NULL`). Das ist in der Datenschutzerklärung
-- ausgewiesen.

CREATE OR REPLACE FUNCTION public.delete_user_account(
  p_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_exists BOOLEAN;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_user');
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) INTO v_exists;
  IF NOT v_exists THEN
    -- Idempotent: ein bereits gelöschter Account gilt als erfolgreich gelöscht.
    RETURN jsonb_build_object('ok', true, 'reason', 'already_deleted');
  END IF;

  -- 1. Push-Token zuerst — danach erreicht den Nutzer keine Benachrichtigung mehr.
  DELETE FROM public.device_tokens WHERE user_id = p_user_id;

  -- 2. Ausstehende Benachrichtigungen an oder über diesen Nutzer.
  DELETE FROM public.notifications WHERE target_user = p_user_id;

  -- 3. Referenzen, die per FK nur auf NULL gesetzt würden, explizit bereinigen.
  UPDATE public.beers SET added_by = NULL WHERE added_by = p_user_id;
  UPDATE public.events SET created_by = NULL WHERE created_by = p_user_id;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'current_leader'
  ) THEN
    UPDATE public.events SET current_leader = NULL WHERE current_leader = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'beer_stamps') THEN
    UPDATE public.beer_stamps SET issued_by = NULL WHERE issued_by = p_user_id;
    UPDATE public.beer_stamps SET consumed_by = NULL WHERE consumed_by = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'event_memberships') THEN
    UPDATE public.event_memberships SET invited_by = NULL WHERE invited_by = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'event_leader_state') THEN
    DELETE FROM public.event_leader_state WHERE user_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'event_leader_snapshots') THEN
    DELETE FROM public.event_leader_snapshots WHERE leader_id = p_user_id;
  END IF;

  -- 4. Eingelöste Codes vom Nutzer entkoppeln, aber als verbraucht belassen.
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'lifetime_pass_codes') THEN
    UPDATE public.lifetime_pass_codes SET redeemed_by = NULL WHERE redeemed_by = p_user_id;
    UPDATE public.lifetime_pass_codes SET created_by = NULL WHERE created_by = p_user_id;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'promo_codes') THEN
    UPDATE public.promo_codes SET redeemed_by = NULL WHERE redeemed_by = p_user_id;
    UPDATE public.promo_codes SET created_by = NULL WHERE created_by = p_user_id;
  END IF;

  -- 5. Profil löschen. Alles mit ON DELETE CASCADE geht hier mit:
  --    beers, achievements, wall_of_fame, toasts, beer_stamps, comments,
  --    event_game_stats, event_memberships.
  DELETE FROM public.users WHERE id = p_user_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_account(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_user_account(UUID) TO anon, authenticated;

COMMENT ON FUNCTION public.delete_user_account(UUID) IS
  'Löscht ein Nutzerprofil samt aller personenbezogenen Daten (Guideline 5.1.1(v)).';
