-- Migration: 20270102000100_extend_round.sql
--
-- extend_round(event): a one-day round becomes a round of 3 days, as if it had
-- been started for the weekend (start_round: 'day' = 1 day, 'week' = 3 days).
--
--   * For everybody who may manage the round, until the third day is over.
--   * It costs nothing: a round costs one pass, however long it is.
--   * Repeating it (lost answer, double tap) changes nothing.
--
-- Returns {ok: true, event} or {ok: false, reason: 'not_extendable'}.
--
-- Run it before the app that calls it goes live. Older apps show the new end.
--
-- Idempotent: safe to re-run.

CREATE OR REPLACE FUNCTION public.extend_round(
  p_event_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_expires_at TIMESTAMPTZ;
BEGIN
  IF NOT public.can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'not allowed to extend this round' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not allowed to extend this round' USING ERRCODE = '42501';
  END IF;

  IF v_event.is_active AND v_event.pass_type = 'week' THEN
    RETURN jsonb_build_object('ok', true, 'event', to_jsonb(v_event));
  END IF;

  -- The first of the 3 days is part of expires_at already.
  v_expires_at := v_event.expires_at + interval '2 days';
  IF v_event.is_active AND v_event.pass_type = 'day' AND v_expires_at > now() THEN
    UPDATE public.events
       SET pass_type = 'week',
           expires_at = v_expires_at
     WHERE id = p_event_id
    RETURNING * INTO v_event;
    RETURN jsonb_build_object('ok', true, 'event', to_jsonb(v_event));
  END IF;

  RETURN jsonb_build_object('ok', false, 'reason', 'not_extendable');
END;
$$;

REVOKE ALL ON FUNCTION public.extend_round(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extend_round(UUID) TO authenticated, service_role;
