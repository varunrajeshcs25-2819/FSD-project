-- =============================================================================
-- Sparsh patch 002: separate accounts for the CAREGIVER and the USER (the person who talks).
-- Run AFTER schema.sql and patch_001. Safe to run more than once.
--
--  * account_flags.role      'caregiver' or 'user', chosen once at sign up (never changes).
--  * profile_members         links a user account to a person's board.
--  * board_codes             one-time codes (valid 7 days) a caregiver gives to the user.
--  * join_board(code)        the user's account joins the board with that code (5 wrong tries = 60 s lock).
--  * Users get READ access to the board data and may: tick plan items, log taps, create SOS events,
--    and change their own display settings. They can NOT edit contacts, plan, tiles, PIN, or codes.
-- =============================================================================

-- 1. Role on the account -----------------------------------------------------
ALTER TABLE public.account_flags ADD COLUMN IF NOT EXISTS role text;
ALTER TABLE public.account_flags DROP CONSTRAINT IF EXISTS account_flags_role_check;
ALTER TABLE public.account_flags ADD CONSTRAINT account_flags_role_check CHECK (role IS NULL OR role IN ('caregiver', 'user'));

-- Accounts that already existed are caregivers.
UPDATE public.account_flags f SET role = 'caregiver'
WHERE f.role IS NULL
  AND (f.onboarded OR f.is_demo OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.owner_id = f.owner_id));

-- 2. Tables ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profile_members (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, user_id)
);
CREATE INDEX IF NOT EXISTS profile_members_user_idx ON public.profile_members (user_id);

CREATE TABLE IF NOT EXISTS public.board_codes (
  code text PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by uuid
);

CREATE TABLE IF NOT EXISTS public.code_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  fails integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);

ALTER TABLE public.profile_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.board_codes ENABLE ROW LEVEL SECURITY;      -- no policies: only the functions below touch it
ALTER TABLE public.code_attempts ENABLE ROW LEVEL SECURITY;    -- no policies

-- 3. Helper -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_profile_member(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profile_members WHERE profile_id = p_profile_id AND user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.can_use_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_profile_owner(p_profile_id) OR public.is_profile_member(p_profile_id);
$$;

-- 4. Policies for linked users (added next to the owner policies, which stay as they are) -------
DROP POLICY IF EXISTS "members_select_self_or_owner" ON public.profile_members;
CREATE POLICY "members_select_self_or_owner" ON public.profile_members
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_profile_owner(profile_id));

DROP POLICY IF EXISTS "profiles_member_select" ON public.profiles;
CREATE POLICY "profiles_member_select" ON public.profiles
  FOR SELECT TO authenticated USING (public.is_profile_member(id));

DROP POLICY IF EXISTS "settings_member_select" ON public.settings;
DROP POLICY IF EXISTS "settings_member_update" ON public.settings;
CREATE POLICY "settings_member_select" ON public.settings
  FOR SELECT TO authenticated USING (public.is_profile_member(profile_id));
CREATE POLICY "settings_member_update" ON public.settings
  FOR UPDATE TO authenticated USING (public.is_profile_member(profile_id)) WITH CHECK (public.is_profile_member(profile_id));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['custom_tiles', 'usage', 'word_pairs', 'word_triples', 'usage_by_hour', 'daily_counts', 'schedule_items', 'contacts']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_profile_member(profile_id))', t || '_member_select', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "schedule_done_member_all" ON public.schedule_done;
CREATE POLICY "schedule_done_member_all" ON public.schedule_done
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.schedule_items si WHERE si.id = schedule_done.item_id AND public.is_profile_member(si.profile_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.schedule_items si WHERE si.id = schedule_done.item_id AND public.is_profile_member(si.profile_id)));

DROP POLICY IF EXISTS "emergency_events_member_select" ON public.emergency_events;
DROP POLICY IF EXISTS "emergency_events_member_insert" ON public.emergency_events;
DROP POLICY IF EXISTS "emergency_events_member_update" ON public.emergency_events;
CREATE POLICY "emergency_events_member_select" ON public.emergency_events
  FOR SELECT TO authenticated USING (public.is_profile_member(profile_id));
CREATE POLICY "emergency_events_member_insert" ON public.emergency_events
  FOR INSERT TO authenticated WITH CHECK (public.is_profile_member(profile_id));
CREATE POLICY "emergency_events_member_update" ON public.emergency_events
  FOR UPDATE TO authenticated USING (public.is_profile_member(profile_id)) WITH CHECK (public.is_profile_member(profile_id));

-- 5. log_tap: owners and linked users may log taps -------------------------------
CREATE OR REPLACE FUNCTION public.log_tap(
  p_profile_id uuid,
  p_tile_id text,
  p_prev_id text DEFAULT NULL,
  p_day date DEFAULT current_date,
  p_prev2_id text DEFAULT NULL,
  p_bucket text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.can_use_profile(p_profile_id) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  INSERT INTO public.usage (profile_id, tile_id, count)
  VALUES (p_profile_id, p_tile_id, 1)
  ON CONFLICT (profile_id, tile_id) DO UPDATE SET count = public.usage.count + 1;

  IF p_prev_id IS NOT NULL AND p_prev_id <> '' THEN
    INSERT INTO public.word_pairs (profile_id, prev_id, tile_id, count)
    VALUES (p_profile_id, p_prev_id, p_tile_id, 1)
    ON CONFLICT (profile_id, prev_id, tile_id) DO UPDATE SET count = public.word_pairs.count + 1;

    IF p_prev2_id IS NOT NULL AND p_prev2_id <> '' THEN
      INSERT INTO public.word_triples (profile_id, prev2_id, prev_id, tile_id, count)
      VALUES (p_profile_id, p_prev2_id, p_prev_id, p_tile_id, 1)
      ON CONFLICT (profile_id, prev2_id, prev_id, tile_id) DO UPDATE SET count = public.word_triples.count + 1;
    END IF;
  END IF;

  IF p_bucket IN ('morning', 'afternoon', 'evening', 'night') THEN
    INSERT INTO public.usage_by_hour (profile_id, bucket, tile_id, count)
    VALUES (p_profile_id, p_bucket, p_tile_id, 1)
    ON CONFLICT (profile_id, bucket, tile_id) DO UPDATE SET count = public.usage_by_hour.count + 1;
  END IF;

  INSERT INTO public.daily_counts (profile_id, day, count)
  VALUES (p_profile_id, coalesce(p_day, current_date), 1)
  ON CONFLICT (profile_id, day) DO UPDATE SET count = public.daily_counts.count + 1;

  RETURN true;
END;
$$;

-- 6. Role, codes and membership functions -------------------------------------
-- The role is chosen once. Calling it again with the same role is fine; a different role is refused.
CREATE OR REPLACE FUNCTION public.set_account_role(p_role text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cur text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF p_role IS NULL OR p_role NOT IN ('caregiver', 'user') THEN RAISE EXCEPTION 'Unknown role'; END IF;

  INSERT INTO public.account_flags (owner_id, onboarded, is_demo) VALUES (v_uid, false, false) ON CONFLICT (owner_id) DO NOTHING;
  SELECT role INTO v_cur FROM public.account_flags WHERE owner_id = v_uid FOR UPDATE;

  IF v_cur IS NULL THEN
    UPDATE public.account_flags SET role = p_role WHERE owner_id = v_uid;
    RETURN p_role;
  ELSIF v_cur <> p_role THEN
    RAISE EXCEPTION 'This email is already a % account.', v_cur;
  END IF;
  RETURN v_cur;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_board_code(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- no 0/O/1/I
  v_code text;
  v_exp timestamptz := now() + interval '7 days';
  i int;
BEGIN
  IF NOT public.is_profile_owner(p_profile_id) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  DELETE FROM public.board_codes WHERE profile_id = p_profile_id AND used_at IS NULL;
  LOOP
    v_code := '';
    FOR i IN 1..8 LOOP
      v_code := v_code || substr(v_alpha, 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.board_codes WHERE code = v_code);
  END LOOP;
  INSERT INTO public.board_codes (code, profile_id, created_by, expires_at) VALUES (v_code, p_profile_id, auth.uid(), v_exp);
  RETURN jsonb_build_object('code', v_code, 'expires_at', v_exp);
END;
$$;

-- Returns {ok, profile_id} or {ok:false, message}. Failures are RETURNED, not raised, so the attempt counter is kept.
CREATE OR REPLACE FUNCTION public.join_board(p_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_role text;
  v_try public.code_attempts%ROWTYPE;
  v_bc public.board_codes%ROWTYPE;
  v_owner uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT role INTO v_role FROM public.account_flags WHERE owner_id = v_uid;
  IF v_role IS DISTINCT FROM 'user' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Only a user account can join a board with a code.');
  END IF;

  INSERT INTO public.code_attempts (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_try FROM public.code_attempts WHERE user_id = v_uid FOR UPDATE;
  IF v_try.locked_until IS NOT NULL AND v_try.locked_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Too many wrong codes. Wait a minute, then try again.');
  END IF;

  SELECT * INTO v_bc FROM public.board_codes WHERE code = v_code AND used_at IS NULL AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN
    IF v_try.fails + 1 >= 5 THEN
      UPDATE public.code_attempts SET fails = 0, locked_until = now() + interval '60 seconds' WHERE user_id = v_uid;
    ELSE
      UPDATE public.code_attempts SET fails = v_try.fails + 1 WHERE user_id = v_uid;
    END IF;
    RETURN jsonb_build_object('ok', false, 'message', 'That code is not valid. Check it, or ask your caregiver for a new one.');
  END IF;

  SELECT owner_id INTO v_owner FROM public.profiles WHERE id = v_bc.profile_id;
  IF v_owner = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'message', 'This is your own caregiver board.');
  END IF;

  INSERT INTO public.profile_members (profile_id, user_id) VALUES (v_bc.profile_id, v_uid) ON CONFLICT DO NOTHING;
  UPDATE public.board_codes SET used_at = now(), used_by = v_uid WHERE code = v_bc.code;
  UPDATE public.code_attempts SET fails = 0, locked_until = NULL WHERE user_id = v_uid;
  RETURN jsonb_build_object('ok', true, 'profile_id', v_bc.profile_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_members(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_profile_owner(p_profile_id) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'user_id', m.user_id,
             'email', u.email,
             'name', coalesce(to_jsonb(u) -> 'raw_user_meta_data' ->> 'name', to_jsonb(u) -> 'raw_user_meta_data' ->> 'full_name'),
             'joined_at', m.created_at) ORDER BY m.created_at)
    FROM public.profile_members m JOIN auth.users u ON u.id = m.user_id
    WHERE m.profile_id = p_profile_id
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_member(p_profile_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_profile_owner(p_profile_id) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  DELETE FROM public.profile_members WHERE profile_id = p_profile_id AND user_id = p_user_id;
  RETURN true;
END;
$$;

-- 7. Grants: only signed in people may call these --------------------------------
REVOKE ALL ON FUNCTION public.set_account_role(text), public.create_board_code(uuid), public.join_board(text),
  public.list_members(uuid), public.remove_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_account_role(text), public.create_board_code(uuid), public.join_board(text),
  public.list_members(uuid), public.remove_member(uuid, uuid) TO authenticated;
