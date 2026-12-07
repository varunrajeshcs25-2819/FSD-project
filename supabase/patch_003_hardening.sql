-- =============================================================================
-- Sparsh patch 003: security & seed hardening
-- Run AFTER schema.sql, patch_001_onboarding_and_smart_features.sql, and
-- patch_002_user_accounts.sql. Safe to run more than once (100% idempotent).
--
-- What it fixes / hardens:
--  1. Toothbrush codepoint in seed_owner_data: chr(129701) (U+1FAA5), plus
--     in-place repair of any existing chr(129706) schedule_items rows.
--  2. Role consistency with patch_002: seed_demo_owner and complete_onboarding
--     always set account_flags.role = 'caregiver' (and complete_onboarding /
--     profiles INSERT reject role = 'user' accounts). Backfills account_flags
--     for any pre-existing auth.users rows.
--  3. PIN hardening: verify_pin and change_pin no longer silently auto-create
--     a default '1234' PIN for un-onboarded or user-role accounts.
--  4. Storage RLS tightening: replaces sparsh_media_public_read with
--     sparsh_media_owner_select so bucket files remain public-read by direct
--     URL (bucket public = true), while anon and other users cannot list folders.
--  5. Preserves patch_002's log_tap(6 args) and all *_member_* RLS policies.
-- =============================================================================

-- 1. Fix toothbrush emoji codepoint (U+1FAA5 = 129701) in seed_owner_data -----
CREATE OR REPLACE FUNCTION public.seed_owner_data(
  p_owner_id uuid,
  p_reset boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_existing integer;
  v_ravi uuid;
  v_ananya uuid;
  v_today date := current_date;
  v_ravi_counts integer[] := ARRAY[14, 22, 18, 27, 21, 31, 12];
  v_ananya_counts integer[] := ARRAY[9, 12, 15, 11, 18, 14, 7];
  v_i integer;
BEGIN
  IF p_owner_id IS NULL THEN
    RETURN;
  END IF;

  IF p_reset THEN
    DELETE FROM public.profiles WHERE owner_id = p_owner_id;
    INSERT INTO public.pin (owner_id, hash, fails, locked_until, updated_at)
    VALUES (p_owner_id, crypt('1234', gen_salt('bf')), 0, NULL, now())
    ON CONFLICT (owner_id) DO UPDATE
      SET hash = crypt('1234', gen_salt('bf')),
          fails = 0,
          locked_until = NULL,
          updated_at = now();
  ELSE
    INSERT INTO public.pin (owner_id, hash)
    VALUES (p_owner_id, crypt('1234', gen_salt('bf')))
    ON CONFLICT (owner_id) DO NOTHING;

    SELECT count(*) INTO v_existing FROM public.profiles WHERE owner_id = p_owner_id;
    IF v_existing > 0 THEN
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.profiles (owner_id, name) VALUES (p_owner_id, 'Ravi') RETURNING id INTO v_ravi;
  INSERT INTO public.profiles (owner_id, name) VALUES (p_owner_id, 'Ananya') RETURNING id INTO v_ananya;

  INSERT INTO public.settings (profile_id, lang, symbols, wait_ms, size, contrast) VALUES
    (v_ravi, 'en', true, 1000, 'medium', 'normal'),
    (v_ananya, 'en', true, 1000, 'medium', 'normal');

  FOR v_i IN 0..6 LOOP
    INSERT INTO public.daily_counts (profile_id, day, count) VALUES
      (v_ravi, v_today - (6 - v_i), v_ravi_counts[v_i + 1]),
      (v_ananya, v_today - (6 - v_i), v_ananya_counts[v_i + 1]);
  END LOOP;

  INSERT INTO public.usage (profile_id, tile_id, count)
  SELECT p_id, t_id, cnt
  FROM unnest(ARRAY[v_ravi, v_ananya]) AS p_id,
       (VALUES
         ('water', 18), ('want', 16), ('i', 14), ('pain', 9), ('biscuit', 8),
         ('amma', 7), ('toilet', 6), ('tired', 4), ('milk', 3), ('go', 3)
       ) AS v(t_id, cnt);

  INSERT INTO public.word_pairs (profile_id, prev_id, tile_id, count)
  SELECT p_id, prev_t, next_t, cnt
  FROM unnest(ARRAY[v_ravi, v_ananya]) AS p_id,
       (VALUES
         ('i', 'want', 10), ('i', 'feel', 7), ('i', 'go', 3),
         ('want', 'water', 9), ('want', 'biscuit', 6), ('want', 'milk', 4), ('want', 'toilet', 3),
         ('feel', 'pain', 5), ('feel', 'tired', 3), ('feel', 'happy', 2),
         ('go', 'school', 3), ('go', 'home', 2), ('pain', 'stomach', 2)
       ) AS v(prev_t, next_t, cnt);

  INSERT INTO public.schedule_items (profile_id, time, title, icon, lang, repeat)
  SELECT p_id, tm, ttl, ic, 'en', rep
  FROM unnest(ARRAY[v_ravi, v_ananya]) AS p_id,
       (VALUES
         ('07:30', 'Brush teeth', chr(129701), 'daily'),
         ('08:00', 'Breakfast', chr(127869) || chr(65039), 'daily'),
         ('09:00', 'Take morning medicine', chr(128138), 'daily'),
         ('10:30', 'Speech therapy with Meera ma''am', chr(129496), 'weekdays'),
         ('13:00', 'Lunch', chr(127869) || chr(65039), 'daily'),
         ('16:30', 'Walk in the park with Amma', chr(128694), 'daily'),
         ('20:30', 'Take night medicine', chr(128138), 'daily'),
         ('21:30', 'Bedtime', chr(128564), 'daily')
       ) AS v(tm, ttl, ic, rep);

  INSERT INTO public.contacts (profile_id, position, name, phone, relation) VALUES
    (v_ravi, 1, 'Amma', '+919845000001', 'Mother'),
    (v_ravi, 2, 'Dr. Rao', '+918025000002', 'Doctor'),
    (v_ananya, 1, 'Appa', '+919845000003', 'Father');
END;
$$;
REVOKE ALL ON FUNCTION public.seed_owner_data(uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Repair any existing rows seeded with the old 129706 codepoint
UPDATE public.schedule_items
SET icon = chr(129701)
WHERE icon = chr(129706);

-- 2. Role consistency for demo seeding, caregiver onboarding & profile creation
CREATE OR REPLACE FUNCTION public.seed_demo_owner(p_owner_id uuid, p_reset boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_profile uuid;
  v_counts integer[] := ARRAY[8, 6, 7, 5, 8, 6];
  v_i integer;
BEGIN
  PERFORM public.seed_owner_data(p_owner_id, p_reset);

  INSERT INTO public.account_flags (owner_id, onboarded, is_demo, role)
  VALUES (p_owner_id, true, true, 'caregiver')
  ON CONFLICT (owner_id) DO UPDATE
    SET onboarded = true,
        is_demo = true,
        role = 'caregiver';

  FOR v_profile IN SELECT id FROM public.profiles WHERE owner_id = p_owner_id LOOP
    UPDATE public.settings SET tour_done = true WHERE profile_id = v_profile;

    INSERT INTO public.usage_by_hour (profile_id, bucket, tile_id, count)
    SELECT v_profile, b, t, c FROM (VALUES
      ('morning', 'water', 6), ('morning', 'biscuit', 5), ('morning', 'brush', 4), ('morning', 'i', 5), ('morning', 'want', 5), ('morning', 'milk', 3),
      ('afternoon', 'water', 7), ('afternoon', 'toilet', 4), ('afternoon', 'school', 3), ('afternoon', 'want', 6), ('afternoon', 'i', 5), ('afternoon', 'pain', 3),
      ('evening', 'amma', 5), ('evening', 'tired', 3), ('evening', 'pain', 4), ('evening', 'i', 5), ('evening', 'want', 4), ('evening', 'water', 5),
      ('night', 'sleep', 4), ('night', 'tired', 3), ('night', 'pain', 2), ('night', 'amma', 2), ('night', 'i', 3)
    ) AS v(b, t, c)
    ON CONFLICT (profile_id, bucket, tile_id) DO NOTHING;

    INSERT INTO public.word_triples (profile_id, prev2_id, prev_id, tile_id, count)
    SELECT v_profile, a, b, c, n FROM (VALUES
      ('i', 'want', 'water', 6), ('i', 'want', 'biscuit', 4), ('i', 'want', 'milk', 3), ('i', 'want', 'toilet', 3),
      ('i', 'feel', 'pain', 4), ('i', 'feel', 'tired', 3), ('i', 'go', 'school', 3), ('i', 'go', 'home', 2)
    ) AS v(a, b, c, n)
    ON CONFLICT (profile_id, prev2_id, prev_id, tile_id) DO NOTHING;

    FOR v_i IN 1..6 LOOP
      INSERT INTO public.schedule_done (item_id, day)
      SELECT id, current_date - v_i
      FROM (
        SELECT id, row_number() OVER (ORDER BY time) AS rn
        FROM public.schedule_items WHERE profile_id = v_profile
      ) x
      WHERE x.rn <= v_counts[v_i]
      ON CONFLICT (item_id, day) DO NOTHING;
    END LOOP;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.seed_demo_owner(uuid, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.complete_onboarding(
  p_name text,
  p_lang text,
  p_contacts jsonb,
  p_plan jsonb,
  p_pin text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_profile uuid;
  v_item jsonb;
  v_pos smallint := 0;
  v_name text;
  v_phone text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT role INTO v_role FROM public.account_flags WHERE owner_id = v_uid FOR UPDATE;
  IF v_role = 'user' THEN
    RAISE EXCEPTION 'User accounts cannot create a caregiver board';
  END IF;

  IF char_length(trim(coalesce(p_name, ''))) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'Enter the name of the person who will use Sparsh';
  END IF;
  IF coalesce(p_lang, 'en') NOT IN ('en', 'hi', 'kn') THEN
    RAISE EXCEPTION 'Unknown language';
  END IF;
  IF coalesce(p_pin, '') !~ '^\d{4}$' THEN
    RAISE EXCEPTION 'The PIN must be 4 digits';
  END IF;
  IF jsonb_typeof(p_contacts) <> 'array' OR jsonb_array_length(p_contacts) NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'Add between 1 and 3 emergency contacts';
  END IF;
  IF p_plan IS NOT NULL AND (jsonb_typeof(p_plan) <> 'array' OR jsonb_array_length(p_plan) > 20) THEN
    RAISE EXCEPTION 'The routine can have at most 20 items';
  END IF;

  INSERT INTO public.profiles (owner_id, name) VALUES (v_uid, trim(p_name)) RETURNING id INTO v_profile;
  INSERT INTO public.settings (profile_id, lang, tour_done) VALUES (v_profile, coalesce(p_lang, 'en'), false);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_contacts) LOOP
    v_pos := v_pos + 1;
    v_name := trim(coalesce(v_item->>'name', ''));
    v_phone := regexp_replace(coalesce(v_item->>'phone', ''), '[ ()-]', '', 'g');
    IF v_name = '' OR v_phone !~ '^\+?[0-9]{7,16}$' THEN
      RAISE EXCEPTION 'Check the name and phone number for contact %', v_pos;
    END IF;
    INSERT INTO public.contacts (profile_id, position, name, phone, relation)
    VALUES (v_profile, v_pos, v_name, v_phone, trim(coalesce(v_item->>'relation', '')));
  END LOOP;

  IF p_plan IS NOT NULL THEN
    INSERT INTO public.schedule_items (profile_id, time, title, icon, lang, repeat)
    SELECT v_profile, x->>'time', trim(x->>'title'), coalesce(nullif(x->>'icon', ''), chr(128138)), coalesce(p_lang, 'en'), 'daily'
    FROM jsonb_array_elements(p_plan) AS x;
  END IF;

  INSERT INTO public.pin (owner_id, hash, fails, locked_until, updated_at)
  VALUES (v_uid, crypt(p_pin, gen_salt('bf')), 0, NULL, now())
  ON CONFLICT (owner_id) DO UPDATE
    SET hash = crypt(p_pin, gen_salt('bf')), fails = 0, locked_until = NULL, updated_at = now();

  INSERT INTO public.account_flags (owner_id, onboarded, is_demo, role)
  VALUES (v_uid, true, false, 'caregiver')
  ON CONFLICT (owner_id) DO UPDATE
    SET onboarded = true,
        role = 'caregiver';

  RETURN v_profile;
END;
$$;
GRANT EXECUTE ON FUNCTION public.complete_onboarding(text, text, jsonb, jsonb, text) TO authenticated;

-- Prevent role = 'user' accounts from inserting profiles directly via PostgREST
DROP POLICY IF EXISTS "profiles_owner_all" ON public.profiles;
CREATE POLICY "profiles_owner_all" ON public.profiles
  FOR ALL TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (
    owner_id = auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.account_flags f
      WHERE f.owner_id = auth.uid() AND f.role = 'user'
    )
  );

-- Backfill account_flags for any pre-existing auth.users and enforce role = 'caregiver' on onboarded/demo owners
INSERT INTO public.account_flags (owner_id, onboarded, is_demo, role)
SELECT
  u.id,
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.owner_id = u.id),
  (lower(u.email) = 'demo@sparsh.app'),
  CASE
    WHEN lower(u.email) = 'demo@sparsh.app'
      OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.owner_id = u.id)
    THEN 'caregiver'
    ELSE NULL
  END
FROM auth.users u
ON CONFLICT (owner_id) DO NOTHING;

UPDATE public.account_flags f
SET role = 'caregiver'
WHERE f.role IS NULL
  AND (f.onboarded OR f.is_demo OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.owner_id = f.owner_id));

-- 3. PIN hardening: do not silently auto-create default '1234' PIN ------------
CREATE OR REPLACE FUNCTION public.verify_pin(p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.pin%ROWTYPE;
  v_now timestamptz := now();
  v_lock_ms bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_row FROM public.pin WHERE owner_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'lockedForMs', 0);
  END IF;

  IF v_row.locked_until IS NOT NULL AND v_row.locked_until > v_now THEN
    v_lock_ms := CEIL(EXTRACT(EPOCH FROM (v_row.locked_until - v_now)) * 1000);
    RETURN jsonb_build_object('ok', false, 'lockedForMs', v_lock_ms);
  END IF;

  IF crypt(coalesce(p_pin, ''), v_row.hash) = v_row.hash THEN
    UPDATE public.pin
    SET fails = 0, locked_until = NULL, updated_at = v_now
    WHERE owner_id = v_uid;
    RETURN jsonb_build_object('ok', true, 'lockedForMs', 0);
  END IF;

  IF v_row.fails + 1 >= 3 THEN
    UPDATE public.pin
    SET fails = 0, locked_until = v_now + interval '30 seconds', updated_at = v_now
    WHERE owner_id = v_uid;
    RETURN jsonb_build_object('ok', false, 'lockedForMs', 30000);
  ELSE
    UPDATE public.pin
    SET fails = v_row.fails + 1, locked_until = NULL, updated_at = v_now
    WHERE owner_id = v_uid;
    RETURN jsonb_build_object('ok', false, 'lockedForMs', 0);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.change_pin(p_current text, p_next text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.pin%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF coalesce(p_next, '') !~ '^\d{4}$' THEN
    RAISE EXCEPTION 'PIN must be 4 digits';
  END IF;

  SELECT * INTO v_row FROM public.pin WHERE owner_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No PIN set for this account';
  END IF;

  IF crypt(coalesce(p_current, ''), v_row.hash) <> v_row.hash THEN
    RAISE EXCEPTION 'Current PIN is wrong';
  END IF;

  UPDATE public.pin
  SET hash = crypt(p_next, gen_salt('bf')),
      fails = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE owner_id = v_uid;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_pin(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.change_pin(text, text) TO authenticated;

-- 4. Storage RLS tightening: public-read for direct file URLs only ------------
DROP POLICY IF EXISTS "sparsh_media_public_read" ON storage.objects;
DROP POLICY IF EXISTS "sparsh_media_owner_select" ON storage.objects;

CREATE POLICY "sparsh_media_owner_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'sparsh-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
