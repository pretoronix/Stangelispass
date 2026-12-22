-- Migration: 20261221000800_membership_removal_and_comment_filter.sql
--
--   1. event_memberships: one server-side rule for leaving and being removed,
--      independent of whether the app sends a DELETE (installed versions) or an
--      UPDATE to status = 'removed' (newer versions):
--        * own profile        -> the member leaves; the row is deleted and the
--                                member can join again later;
--        * someone else's row -> an event manager removes the member; the row
--                                stays with status = 'removed', and only an
--                                event manager can admit the member again.
--      Joining a round keeps the role of an existing membership.
--   2. comments: the objectionable-content filter of the app
--      (src/services/contentFilter.ts) also applies on the server.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. event_memberships
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "event_memberships_delete" ON public.event_memberships;
CREATE POLICY "event_memberships_delete" ON public.event_memberships
  FOR DELETE TO authenticated
  USING (
    public.can_manage_event(event_id)
    OR (public.owns_profile(user_id) AND status <> 'removed')
  );

-- SECURITY INVOKER so that `current_user` is the client role. RPCs (SECURITY
-- DEFINER), foreign-key cascades (table owner) and service_role pass through,
-- so deleting an account or an event still deletes its memberships.
CREATE OR REPLACE FUNCTION public.guard_event_membership_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF public.owns_profile(OLD.user_id) THEN
      RETURN OLD;
    END IF;
    UPDATE public.event_memberships
       SET status = 'removed'
     WHERE id = OLD.id
       AND status <> 'removed';
    RETURN NULL;
  END IF;

  IF public.owns_profile(OLD.user_id) AND OLD.status <> 'removed' THEN
    IF NEW.status = 'removed' THEN
      DELETE FROM public.event_memberships WHERE id = OLD.id;
      RETURN NULL;
    END IF;
    -- Joining upserts role 'member' without an inviter; role changes made in
    -- the event settings always name the manager in invited_by.
    IF NEW.role = 'member' AND OLD.role <> 'member' AND NEW.invited_by IS NULL THEN
      NEW.role := OLD.role;
      NEW.invited_by := OLD.invited_by;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_event_membership_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_event_membership_changes_trg ON public.event_memberships;
CREATE TRIGGER guard_event_membership_changes_trg
  BEFORE UPDATE OR DELETE ON public.event_memberships
  FOR EACH ROW EXECUTE FUNCTION public.guard_event_membership_changes();

-- ---------------------------------------------------------------------------
-- 2. comments: objectionable-content filter
-- ---------------------------------------------------------------------------

-- Port of checkCommentText() in src/services/contentFilter.ts. Keep the word
-- lists and the tokenizer in step: the server must not reject text that the
-- app accepts. Letters are mapped explicitly instead of with lower(), whose
-- result for non-ASCII letters depends on the database locale.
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

CREATE OR REPLACE FUNCTION public.check_comment_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.contains_objectionable_text(NEW.text) THEN
    RAISE EXCEPTION 'comment contains language that is not allowed' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.contains_objectionable_text(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_comment_text() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.contains_objectionable_text(TEXT) TO service_role;

-- Existing comments are not re-checked, only new and edited text.
DROP TRIGGER IF EXISTS check_comment_text_trg ON public.comments;
CREATE TRIGGER check_comment_text_trg
  BEFORE INSERT OR UPDATE OF text ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.check_comment_text();
