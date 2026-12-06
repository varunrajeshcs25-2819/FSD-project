-- =============================================================================
-- Sparsh — Supabase PostgreSQL Schema, RLS Policies, RPCs, Storage & Realtime
-- Project: FSD-project (Sparsh AAC Communication Board + Caregiver Portal)
-- =============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 2. Clean slate for Sparsh tables (safe for fresh setup)
DROP TABLE IF EXISTS
  public.emergency_events,
  public.contacts,
  public.schedule_done,
  public.schedule_items,
  public.daily_counts,
  public.word_pairs,
  public.usage,
  public.custom_tiles,
  public.settings,
  public.profiles,
  public.pin
CASCADE;

-- 3. Core Tables
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_profiles_owner_id ON public.profiles(owner_id);

CREATE TABLE IF NOT EXISTS public.settings (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  lang text NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'hi', 'kn')),
  symbols boolean NOT NULL DEFAULT true,
  wait_ms integer NOT NULL DEFAULT 1000 CHECK (wait_ms BETWEEN 0 AND 3000),
  size text NOT NULL DEFAULT 'medium' CHECK (size IN ('small', 'medium', 'large')),
  contrast text NOT NULL DEFAULT 'normal' CHECK (contrast IN ('normal', 'high')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.custom_tiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cat text NOT NULL CHECK (cat IN ('core', 'food', 'feel', 'people', 'places', 'body')),
  colour text NOT NULL DEFAULT 'n' CHECK (colour IN ('y', 'g', 'o', 'p', 'r', 'n')),
  en text NOT NULL CHECK (char_length(trim(en)) BETWEEN 1 AND 40),
  hi text NOT NULL,
  kn text NOT NULL,
  photo_url text,
  symbol_id integer,
  audio_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_custom_tiles_profile_id ON public.custom_tiles(profile_id);

CREATE TABLE IF NOT EXISTS public.usage (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tile_id text NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (profile_id, tile_id)
);

CREATE TABLE IF NOT EXISTS public.word_pairs (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  prev_id text NOT NULL,
  tile_id text NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (profile_id, prev_id, tile_id)
);

CREATE TABLE IF NOT EXISTS public.daily_counts (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (profile_id, day)
);

CREATE TABLE IF NOT EXISTS public.schedule_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  time text NOT NULL CHECK (time ~ '^\d{2}:\d{2}$'),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  icon text NOT NULL DEFAULT chr(128138),
  lang text NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'hi', 'kn')),
  repeat text NOT NULL DEFAULT 'daily' CHECK (repeat IN ('daily', 'weekdays', 'date')),
  on_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (repeat <> 'date' OR on_date IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_schedule_items_profile_time ON public.schedule_items(profile_id, time);

CREATE TABLE IF NOT EXISTS public.schedule_done (
  item_id uuid NOT NULL REFERENCES public.schedule_items(id) ON DELETE CASCADE,
  day date NOT NULL,
  done_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, day)
);

CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 50),
  phone text NOT NULL CHECK (phone ~ '^\+?[0-9]{7,16}$'),
  relation text NOT NULL DEFAULT '',
  UNIQUE (profile_id, position)
);

CREATE TABLE IF NOT EXISTS public.emergency_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  ts timestamptz NOT NULL DEFAULT now(),
  lat double precision,
  lng double precision,
  accuracy_m integer,
  note text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_emergency_events_profile_ts ON public.emergency_events(profile_id, ts DESC);

CREATE TABLE IF NOT EXISTS public.pin (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  hash text NOT NULL,
  fails integer NOT NULL DEFAULT 0 CHECK (fails >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Ownership Helper for RLS
CREATE OR REPLACE FUNCTION public.is_profile_owner(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_profile_id
      AND owner_id = auth.uid()
  );
$$;

-- 4. Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_tiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.word_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_done ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pin ENABLE ROW LEVEL SECURITY;

-- Drop existing policies cleanly so script is idempotent
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'profiles', 'settings', 'custom_tiles', 'usage', 'word_pairs',
        'daily_counts', 'schedule_items', 'schedule_done', 'contacts',
        'emergency_events', 'pin'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- Profiles policies
CREATE POLICY "profiles_owner_all" ON public.profiles
  FOR ALL TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- Settings policies
CREATE POLICY "settings_owner_all" ON public.settings
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id))
  WITH CHECK (public.is_profile_owner(profile_id));

-- Custom tiles policies
CREATE POLICY "custom_tiles_owner_all" ON public.custom_tiles
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id))
  WITH CHECK (public.is_profile_owner(profile_id));

-- Usage / Word pairs / Daily counts policies
CREATE POLICY "usage_owner_all" ON public.usage
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id))
  WITH CHECK (public.is_profile_owner(profile_id));

CREATE POLICY "word_pairs_owner_all" ON public.word_pairs
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id))
  WITH CHECK (public.is_profile_owner(profile_id));

CREATE POLICY "daily_counts_owner_all" ON public.daily_counts
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id))
  WITH CHECK (public.is_profile_owner(profile_id));

-- Schedule items policies
CREATE POLICY "schedule_items_owner_all" ON public.schedule_items
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id))
  WITH CHECK (public.is_profile_owner(profile_id));

-- Schedule done policies
CREATE POLICY "schedule_done_owner_all" ON public.schedule_done
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.schedule_items si
      WHERE si.id = schedule_done.item_id
        AND public.is_profile_owner(si.profile_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.schedule_items si
      WHERE si.id = schedule_done.item_id
        AND public.is_profile_owner(si.profile_id)
    )
  );

-- Contacts policies
CREATE POLICY "contacts_owner_all" ON public.contacts
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id))
  WITH CHECK (public.is_profile_owner(profile_id));

-- Emergency events policies
CREATE POLICY "emergency_events_owner_all" ON public.emergency_events
  FOR ALL TO authenticated
  USING (public.is_profile_owner(profile_id))
  WITH CHECK (public.is_profile_owner(profile_id));

-- Note: public.pin intentionally has NO client-facing policies.
-- All PIN verification & updates go through verify_pin() and change_pin() RPCs.

-- 5. RPC Functions

-- 5a. Server-side PIN verification with 3-try / 30-second lockout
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

  INSERT INTO public.pin (owner_id, hash)
  VALUES (v_uid, crypt('1234', gen_salt('bf')))
  ON CONFLICT (owner_id) DO NOTHING;

  SELECT * INTO v_row FROM public.pin WHERE owner_id = v_uid FOR UPDATE;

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

-- 5b. Server-side PIN change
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

  INSERT INTO public.pin (owner_id, hash)
  VALUES (v_uid, crypt('1234', gen_salt('bf')))
  ON CONFLICT (owner_id) DO NOTHING;

  SELECT * INTO v_row FROM public.pin WHERE owner_id = v_uid FOR UPDATE;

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

-- 5c. Atomic tap logging (usage + word_pairs + daily_counts)
CREATE OR REPLACE FUNCTION public.log_tap(
  p_profile_id uuid,
  p_tile_id text,
  p_prev_id text DEFAULT NULL,
  p_day date DEFAULT current_date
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
  ON CONFLICT (profile_id, tile_id)
  DO UPDATE SET count = public.usage.count + 1;

  IF p_prev_id IS NOT NULL AND p_prev_id <> '' THEN
    INSERT INTO public.word_pairs (profile_id, prev_id, tile_id, count)
    VALUES (p_profile_id, p_prev_id, p_tile_id, 1)
    ON CONFLICT (profile_id, prev_id, tile_id)
    DO UPDATE SET count = public.word_pairs.count + 1;
  END IF;

  INSERT INTO public.daily_counts (profile_id, day, count)
  VALUES (p_profile_id, coalesce(p_day, current_date), 1)
  ON CONFLICT (profile_id, day)
  DO UPDATE SET count = public.daily_counts.count + 1;

  RETURN true;
END;
$$;

-- 5d. Atomic contacts replacement (max 3 contacts)
CREATE OR REPLACE FUNCTION public.save_contacts(
  p_profile_id uuid,
  p_contacts jsonb
)
RETURNS SETOF public.contacts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_len integer;
  v_item jsonb;
  v_idx smallint := 1;
  v_name text;
  v_phone text;
  v_rel text;
BEGIN
  IF NOT public.is_profile_owner(p_profile_id) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF jsonb_typeof(p_contacts) <> 'array' THEN
    RAISE EXCEPTION 'Contacts must be an array';
  END IF;

  v_len := jsonb_array_length(p_contacts);
  IF v_len > 3 THEN
    RAISE EXCEPTION 'At most 3 contacts';
  END IF;

  DELETE FROM public.contacts WHERE profile_id = p_profile_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_contacts)
  LOOP
    v_name := trim(coalesce(v_item->>'name', ''));
    v_phone := regexp_replace(coalesce(v_item->>'phone', ''), '[ ()-]', '', 'g');
    v_rel := trim(coalesce(v_item->>'relation', ''));

    IF v_name = '' OR v_phone !~ '^\+?[0-9]{7,16}$' THEN
      RAISE EXCEPTION 'Check name and phone number for contact %', v_idx;
    END IF;

    INSERT INTO public.contacts (profile_id, position, name, phone, relation)
    VALUES (p_profile_id, v_idx, v_name, v_phone, v_rel);

    v_idx := v_idx + 1;
  END LOOP;

  RETURN QUERY
  SELECT * FROM public.contacts
  WHERE profile_id = p_profile_id
  ORDER BY position ASC;
END;
$$;

-- 5e. Seed / Reset Starter Data for an Owner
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

  -- Daily counts for last 7 days
  FOR v_i IN 0..6 LOOP
    INSERT INTO public.daily_counts (profile_id, day, count) VALUES
      (v_ravi, v_today - (6 - v_i), v_ravi_counts[v_i + 1]),
      (v_ananya, v_today - (6 - v_i), v_ananya_counts[v_i + 1]);
  END LOOP;

  -- Starter usage counts
  INSERT INTO public.usage (profile_id, tile_id, count)
  SELECT p_id, t_id, cnt
  FROM unnest(ARRAY[v_ravi, v_ananya]) AS p_id,
       (VALUES
         ('water', 18), ('want', 16), ('i', 14), ('pain', 9), ('biscuit', 8),
         ('amma', 7), ('toilet', 6), ('tired', 4), ('milk', 3), ('go', 3)
       ) AS v(t_id, cnt);

  -- Starter word pairs
  INSERT INTO public.word_pairs (profile_id, prev_id, tile_id, count)
  SELECT p_id, prev_t, next_t, cnt
  FROM unnest(ARRAY[v_ravi, v_ananya]) AS p_id,
       (VALUES
         ('i', 'want', 10), ('i', 'feel', 7), ('i', 'go', 3),
         ('want', 'water', 9), ('want', 'biscuit', 6), ('want', 'milk', 4), ('want', 'toilet', 3),
         ('feel', 'pain', 5), ('feel', 'tired', 3), ('feel', 'happy', 2),
         ('go', 'school', 3), ('go', 'home', 2), ('pain', 'stomach', 2)
       ) AS v(prev_t, next_t, cnt);

  -- Starter daily schedule items (using chr() so SQL stays encoding-safe)
  INSERT INTO public.schedule_items (profile_id, time, title, icon, lang, repeat)
  SELECT p_id, tm, ttl, ic, 'en', rep
  FROM unnest(ARRAY[v_ravi, v_ananya]) AS p_id,
       (VALUES
         ('07:30', 'Brush teeth', chr(129706), 'daily'),
         ('08:00', 'Breakfast', chr(127869) || chr(65039), 'daily'),
         ('09:00', 'Take morning medicine', chr(128138), 'daily'),
         ('10:30', 'Speech therapy with Meera ma''am', chr(129496), 'weekdays'),
         ('13:00', 'Lunch', chr(127869) || chr(65039), 'daily'),
         ('16:30', 'Walk in the park with Amma', chr(128694), 'daily'),
         ('20:30', 'Take night medicine', chr(128138), 'daily'),
         ('21:30', 'Bedtime', chr(128564), 'daily')
       ) AS v(tm, ttl, ic, rep);

  -- Starter emergency contacts
  INSERT INTO public.contacts (profile_id, position, name, phone, relation) VALUES
    (v_ravi, 1, 'Amma', '+919845000001', 'Mother'),
    (v_ravi, 2, 'Dr. Rao', '+918025000002', 'Doctor'),
    (v_ananya, 1, 'Appa', '+919845000003', 'Father');
END;
$$;

-- 5f. Client-callable RPCs for ensuring/resetting user data
CREATE OR REPLACE FUNCTION public.ensure_user_seeded()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  PERFORM public.seed_owner_data(auth.uid(), false);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_demo_data()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  PERFORM public.seed_owner_data(auth.uid(), true);
  RETURN true;
END;
$$;

-- Auto-seed whenever a new user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.seed_owner_data(NEW.id, false);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Lock down internal helper permissions; grant RPCs to authenticated users
REVOKE ALL ON FUNCTION public.seed_owner_data(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_pin(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.change_pin(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_tap(uuid, text, text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_contacts(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_user_seeded() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_demo_data() TO authenticated;

-- 6. Storage Bucket for Custom Tile Photos & Voice Recordings
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sparsh-media',
  'sparsh-media',
  true,
  5242880,
  ARRAY['image/*', 'audio/*']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "sparsh_media_public_read" ON storage.objects;
DROP POLICY IF EXISTS "sparsh_media_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "sparsh_media_owner_update" ON storage.objects;
DROP POLICY IF EXISTS "sparsh_media_owner_delete" ON storage.objects;

CREATE POLICY "sparsh_media_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'sparsh-media');

CREATE POLICY "sparsh_media_owner_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sparsh-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "sparsh_media_owner_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'sparsh-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "sparsh_media_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'sparsh-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 7. Realtime Publication for Live Sync (Caregiver <-> Communication Board)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles', 'settings', 'custom_tiles', 'schedule_items',
    'schedule_done', 'contacts', 'emergency_events'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
