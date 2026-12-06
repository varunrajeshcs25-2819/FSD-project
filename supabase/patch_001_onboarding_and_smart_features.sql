-- =============================================================================
-- Sparsh patch 001: onboarding, user tour, smart suggestions, weekly insights
-- Run this in the Supabase SQL Editor AFTER schema.sql. Safe to run more than once.
--
-- What it changes
--  1. New accounts start EMPTY and go through onboarding (only demo@sparsh.app is seeded).
--  2. settings.tour_done remembers whether the user's first-time tour was shown.
--  3. usage_by_hour and word_triples feed next-word prediction (time of day, 2-word context).
--  4. log_tap also records those two things.
--  5. complete_onboarding() creates the first person, contacts, routine and PIN in one call.
--  6. The demo account also gets a week of routine history for the dashboard chart.
-- =============================================================================

-- 1. Columns and tables ------------------------------------------------------
ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS tour_done boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.account_flags (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  onboarded boolean NOT NULL DEFAULT false,
  is_demo boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.usage_by_hour (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  bucket text NOT NULL CHECK (bucket IN ('morning', 'afternoon', 'evening', 'night')),
  tile_id text NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (profile_id, bucket, tile_id)
);

CREATE TABLE IF NOT EXISTS public.word_triples (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  prev2_id text NOT NULL,
  prev_id text NOT NULL,
  tile_id text NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (profile_id, prev2_id, prev_id, tile_id)
);

ALTER TABLE public.account_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_by_hour ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.word_triples ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "account_flags_owner_select" ON public.account_flags;
DROP POLICY IF EXISTS "usage_by_hour_owner_all" ON public.usage_by_hour;
DROP POLICY IF EXISTS "word_triples_owner_all" ON public.word_triples;

-- Flags are read by the owner; they are only written by the functions below.
CREATE POLICY "account_flags_owner_select" ON public.account_flags
  FOR SELECT TO authenticated USING (owner_id = auth.uid());
CREATE POLICY "usage_by_hour_owner_all" ON public.usage_by_hour
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id)) WITH CHECK (public.is_profile_owner(profile_id));
CREATE POLICY "word_triples_owner_all" ON public.word_triples
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id)) WITH CHECK (public.is_profile_owner(profile_id));

-- 2. log_tap now also records the time-of-day bucket and the 2-word context ----
DROP FUNCTION IF EXISTS public.log_tap(uuid, text, text, date);
CREATE OR REPLACE FUNCTION public.log_tap(
  p_profile_id uuid,
  p_tile_id text,
  p_prev_id text DEFAULT NULL,
  p_day date DEFAULT current_date,
  p_prev2_id text DEFAULT NULL,
  p_bucket text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_profile_owner(p_profile_id) THEN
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
GRANT EXECUTE ON FUNCTION public.log_tap(uuid, text, text, date, text, text) TO authenticated;

-- 3. Demo-only sample data ---------------------------------------------------
-- Adds the time-of-day habits, 2-word history and a week of routine history
-- on top of what seed_owner_data() already creates.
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

  INSERT INTO public.account_flags (owner_id, onboarded, is_demo)
  VALUES (p_owner_id, true, true)
  ON CONFLICT (owner_id) DO UPDATE SET onboarded = true, is_demo = true;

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

    -- Routine history for the previous 6 days: the first N items (by time) were done each day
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

-- 4. Signup and seeding rules ------------------------------------------------
-- demo@sparsh.app gets the sample people. Everybody else starts empty and onboards.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF lower(NEW.email) = 'demo@sparsh.app' THEN
    PERFORM public.seed_demo_owner(NEW.id, false);
  ELSE
    INSERT INTO public.account_flags (owner_id, onboarded, is_demo)
    VALUES (NEW.id, false, false)
    ON CONFLICT (owner_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_user_seeded()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
  IF v_email = 'demo@sparsh.app' THEN
    PERFORM public.seed_demo_owner(v_uid, false);
  ELSE
    -- Accounts created before this patch that already have people count as onboarded.
    INSERT INTO public.account_flags (owner_id, onboarded, is_demo)
    VALUES (v_uid, EXISTS (SELECT 1 FROM public.profiles WHERE owner_id = v_uid), false)
    ON CONFLICT (owner_id) DO NOTHING;
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_demo_data()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_uid AND lower(email) = 'demo@sparsh.app') THEN
    RAISE EXCEPTION 'Reset is only available for the demo account';
  END IF;
  PERFORM public.seed_demo_owner(v_uid, true);
  RETURN true;
END;
$$;

-- 5. Caregiver onboarding in one call ----------------------------------------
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
  v_profile uuid;
  v_item jsonb;
  v_pos smallint := 0;
  v_name text;
  v_phone text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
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

  INSERT INTO public.account_flags (owner_id, onboarded, is_demo)
  VALUES (v_uid, true, false)
  ON CONFLICT (owner_id) DO UPDATE SET onboarded = true;

  RETURN v_profile;
END;
$$;
GRANT EXECUTE ON FUNCTION public.complete_onboarding(text, text, jsonb, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_user_seeded() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_demo_data() TO authenticated;

-- 6. Make sure the existing demo account (if any) gets the new sample data ------
DO $$
DECLARE
  v_demo uuid;
BEGIN
  SELECT id INTO v_demo FROM auth.users WHERE lower(email) = 'demo@sparsh.app' LIMIT 1;
  IF v_demo IS NOT NULL THEN
    PERFORM public.seed_demo_owner(v_demo, false);
  END IF;
END $$;
