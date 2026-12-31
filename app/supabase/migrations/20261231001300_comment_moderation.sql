-- Migration: 20261231001300_comment_moderation.sql
--
--   1. admin_delete_comment(UUID): body of 20261219002000. The organizers of a round
--      may delete the comments on its drinks, as they may delete its drinks and
--      photos. Operators may delete every comment, as before.
--   2. contains_objectionable_text(TEXT): body of 20261221000800. "retard" is French
--      for a delay and is accepted right after "en", "de", "le", "un" or "au".
--
-- Works with every app version. The app applies the same word rule, so this has to
-- be there before the app version that accepts the new wording.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Comments of the own round
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_delete_comment(p_comment_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event_id UUID;
  v_deleted BOOLEAN;
BEGIN
  SELECT b.event_id INTO v_event_id
    FROM public.comments c
    JOIN public.beers b ON b.id = c.beer_id
   WHERE c.id = p_comment_id;

  IF NOT (
    public.is_admin_identity()
    OR (v_event_id IS NOT NULL AND public.can_manage_event(v_event_id))
  ) THEN
    RAISE EXCEPTION 'only admins can delete other members'' comments' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.comments WHERE id = p_comment_id;
  v_deleted := FOUND;

  UPDATE public.content_reports
     SET status = 'actioned', resolved_at = now(), resolved_by = auth.uid()
   WHERE target_type = 'comment'
     AND target_id = p_comment_id
     AND status = 'open';

  RETURN jsonb_build_object('ok', true, 'deleted', v_deleted);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_comment(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_comment(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Word filter
--
-- Port of checkCommentText() in src/services/contentFilter.ts. Keep both in step:
-- the server must not reject text that the app accepts.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.contains_objectionable_text(p_text TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_words CONSTANT TEXT[] := ARRAY[
    'cunt', 'cunts', 'bitch', 'bitches', 'whore', 'whores', 'slut', 'sluts',
    'fag', 'fags', 'faggot', 'faggots', 'nigger', 'niggers', 'nigga', 'niggas',
    'retard', 'retards', 'retarded', 'kike', 'spic', 'chink', 'tranny', 'twat',
    'wanker', 'asshole', 'assholes', 'dickhead',
    'hure', 'huren', 'nutte', 'schlampe', 'arschloch', 'arschlöcher',
    'missgeburt', 'spast', 'spasti', 'neger', 'kanake', 'kanaken', 'fick',
    'ficken', 'fickt'
  ];
  v_stems CONSTANT TEXT[] := ARRAY[
    'fuck', 'fvck', 'motherf', 'hurensohn', 'wichser', 'fotze', 'schwuchtel'
  ];
  v_normalized TEXT;
  v_part TEXT;
  v_run TEXT := '';
  v_tokens TEXT[] := ARRAY[]::TEXT[];
  v_token TEXT;
  v_previous TEXT := '';
  v_variant TEXT;
  v_stem TEXT;
BEGIN
  -- U+0130 lowercases to "i" plus a combining dot, which ends the word;
  -- U+212A is the Kelvin sign.
  v_normalized := translate(
    replace(COALESCE(p_text, ''), U&'\0130', 'i '),
    'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜẞ' || U&'\212A' || '013457@$',
    'abcdefghijklmnopqrstuvwxyzäöüßk' || 'oieastas'
  );

  -- Re-join words spelled with separators ("f*u*c*k", "f u c k").
  FOREACH v_part IN ARRAY
    regexp_split_to_array(v_normalized, '[^abcdefghijklmnopqrstuvwxyzäöüß]+')
  LOOP
    IF v_part = '' THEN
      CONTINUE;
    END IF;
    IF char_length(v_part) = 1 THEN
      v_run := v_run || v_part;
      CONTINUE;
    END IF;
    v_tokens := v_tokens || v_run || v_part;
    v_run := '';
  END LOOP;
  v_tokens := v_tokens || v_run;

  FOREACH v_token IN ARRAY v_tokens LOOP
    IF v_token = '' THEN
      CONTINUE;
    END IF;
    -- French "retard" (delay): "en retard", "un retard". Not after "du", which is
    -- also German for "you".
    IF v_token = 'retard'
       AND v_previous IN ('en', 'de', 'le', 'un', 'au') THEN
      v_previous := v_token;
      CONTINUE;
    END IF;
    v_previous := v_token;

    FOREACH v_variant IN ARRAY ARRAY[
      v_token,
      regexp_replace(v_token, '(.)\1{2,}', '\1\1', 'g'),
      regexp_replace(v_token, '(.)\1{2,}', '\1', 'g')
    ] LOOP
      IF v_variant = ANY (v_words) THEN
        RETURN true;
      END IF;
      FOREACH v_stem IN ARRAY v_stems LOOP
        IF position(v_stem IN v_variant) > 0 THEN
          RETURN true;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.contains_objectionable_text(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.contains_objectionable_text(TEXT) TO service_role;
