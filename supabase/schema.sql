-- Surau Hidup - Supabase schema.
-- Run once in Supabase -> SQL Editor, then run seed_places.sql.
-- Safe to re-run (idempotent where practical).
--
-- Design:
--  * Everything is publicly READABLE (aggregates power the map).
--  * All WRITES go through security-definer RPC functions that enforce:
--    Google login, being near the place (GPS), one report per prayer/day, rate limits.
--  * Who reported what is kept in schema "private" (not exposed by the API),
--    so public report rows carry no user id.
--  * REPORT_RADIUS_M (250) must match js/config.js.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------- tables
create table if not exists public.places (
  id         bigint generated always as identity primary key,
  osm_ref    text unique,
  name       text not null check (char_length(name) between 3 and 120),
  kind       text not null check (kind in ('surau', 'masjid')),
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  capacity   int check (capacity between 1 and 100000),
  added_by   uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id          bigint generated always as identity primary key,
  place_id    bigint not null references public.places (id) on delete cascade,
  prayer      text not null check (prayer in ('subuh', 'zohor', 'asar', 'maghrib', 'isyak', 'jumaat', 'terawih')),
  jemaah      int not null check (jemaah between 1 and 20000),
  female_pct  smallint check (female_pct between 0 and 100),
  kids        int check (kids between 0 and 5000),
  vibe        smallint check (vibe between 1 and 5),
  hygiene     smallint check (hygiene between 1 and 5),
  tags        text[] not null default '{}',
  report_date date not null,
  created_at  timestamptz not null default now()
);
create index if not exists reports_place_date on public.reports (place_id, report_date);
create index if not exists reports_created on public.reports (created_at desc);

create table if not exists public.donations (
  id         bigint generated always as identity primary key,
  place_id   bigint not null references public.places (id) on delete cascade,
  week_start date not null,
  amount     numeric(10, 2) not null check (amount between 0 and 1000000),
  created_at timestamptz not null default now()
);
create index if not exists donations_place_week on public.donations (place_id, week_start);

create table if not exists public.reviews (
  id          bigint generated always as identity primary key,
  place_id    bigint not null references public.places (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  author_name text not null,
  rating      smallint not null check (rating between 1 and 5),
  body        text check (char_length(body) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (place_id, user_id)
);

create table if not exists private.report_keys (
  user_id     uuid not null,
  place_id    bigint not null,
  prayer      text not null,
  report_date date not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, place_id, prayer, report_date)
);

create table if not exists private.donation_keys (
  user_id     uuid not null,
  place_id    bigint not null,
  week_start  date not null,
  donation_id bigint not null references public.donations (id) on delete cascade,
  primary key (user_id, place_id, week_start)
);

-- ---------------------------------------------------------------- RLS (read-only for clients)
-- Newer Supabase projects no longer grant table access to the API roles by default.
grant usage on schema public to anon, authenticated;
grant select on public.places, public.reports, public.donations, public.reviews to anon, authenticated;
grant delete on public.reviews to authenticated;

alter table public.places    enable row level security;
alter table public.reports   enable row level security;
alter table public.donations enable row level security;
alter table public.reviews   enable row level security;

drop policy if exists "read places" on public.places;
create policy "read places" on public.places for select to anon, authenticated using (true);
drop policy if exists "read reports" on public.reports;
create policy "read reports" on public.reports for select to anon, authenticated using (true);
drop policy if exists "read donations" on public.donations;
create policy "read donations" on public.donations for select to anon, authenticated using (true);
drop policy if exists "read reviews" on public.reviews;
create policy "read reviews" on public.reviews for select to anon, authenticated using (true);
drop policy if exists "delete own review" on public.reviews;
create policy "delete own review" on public.reviews for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- helpers
create or replace function private.distance_m(lat1 double precision, lng1 double precision,
                                              lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

create or replace function private.kl_today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Kuala_Lumpur')::date
$$;

create or replace function private.kl_week_start() returns date language sql stable as $$
  select date_trunc('week', now() at time zone 'Asia/Kuala_Lumpur')::date
$$;

create or replace function private.require_near(p_place_id bigint, p_lat double precision, p_lng double precision)
returns void language plpgsql stable set search_path = '' as $$
declare v_lat double precision; v_lng double precision;
begin
  select lat, lng into v_lat, v_lng from public.places where id = p_place_id;
  if not found then raise exception 'PLACE_NOT_FOUND'; end if;
  if p_lat is null or p_lng is null
     or private.distance_m(p_lat, p_lng, v_lat, v_lng) > 250 then
    raise exception 'TOO_FAR';
  end if;
end $$;

create or replace function private.upsert_donation(p_uid uuid, p_place_id bigint, p_amount numeric)
returns void language plpgsql set search_path = '' as $$
declare v_week date := private.kl_week_start(); v_id bigint;
begin
  if p_amount is null or p_amount < 0 or p_amount > 1000000 then raise exception 'BAD_AMOUNT'; end if;
  select donation_id into v_id from private.donation_keys
   where user_id = p_uid and place_id = p_place_id and week_start = v_week;
  if found then
    update public.donations set amount = p_amount, created_at = now() where id = v_id;
  else
    insert into public.donations (place_id, week_start, amount) values (p_place_id, v_week, p_amount)
      returning id into v_id;
    insert into private.donation_keys (user_id, place_id, week_start, donation_id)
      values (p_uid, p_place_id, v_week, v_id);
  end if;
end $$;

-- ---------------------------------------------------------------- RPCs (the only write paths)
create or replace function public.submit_report(
  p_place_id bigint, p_prayer text, p_jemaah int,
  p_female_pct int default null, p_kids int default null,
  p_vibe int default null, p_hygiene int default null,
  p_tags text[] default '{}', p_lat double precision default null, p_lng double precision default null,
  p_donation numeric default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_today date := private.kl_today();
  v_id bigint;
  v_allowed text[] := array['clean_toilet','cool','friendly','kids_friendly','parking','oku','kuliah',
                            'moreh','iftar','tadarus','bubur_lambuk'];
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  perform private.require_near(p_place_id, p_lat, p_lng);
  if (select count(*) from private.report_keys where user_id = v_uid and report_date = v_today) >= 15 then
    raise exception 'DAILY_LIMIT';
  end if;
  begin
    insert into private.report_keys (user_id, place_id, prayer, report_date)
      values (v_uid, p_place_id, p_prayer, v_today);
  exception when unique_violation then
    raise exception 'ALREADY_REPORTED';
  end;
  insert into public.reports (place_id, prayer, jemaah, female_pct, kids, vibe, hygiene, tags, report_date)
  values (p_place_id, p_prayer, p_jemaah, p_female_pct, p_kids, p_vibe, p_hygiene,
          coalesce(array(select distinct t from unnest(coalesce(p_tags, '{}')) t where t = any (v_allowed)), '{}'),
          v_today)
  returning id into v_id;
  if p_donation is not null then
    perform private.upsert_donation(v_uid, p_place_id, p_donation);
  end if;
  return v_id;
end $$;

create or replace function public.submit_donation(p_place_id bigint, p_amount numeric,
                                                  p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  perform private.require_near(p_place_id, p_lat, p_lng);
  perform private.upsert_donation(auth.uid(), p_place_id, p_amount);
end $$;

create or replace function public.add_review(p_place_id bigint, p_rating int, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_name text; v_first text; v_second text;
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if not exists (select 1 from public.places where id = p_place_id) then raise exception 'PLACE_NOT_FOUND'; end if;
  select coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name', 'Jemaah')
    into v_name from auth.users where id = v_uid;
  -- privacy: "Ahmad Rahman" -> "Ahmad R."
  v_first := split_part(trim(v_name), ' ', 1);
  v_second := split_part(trim(v_name), ' ', 2);
  v_name := v_first || case when v_second <> '' then ' ' || left(v_second, 1) || '.' else '' end;
  insert into public.reviews (place_id, user_id, author_name, rating, body)
  values (p_place_id, v_uid, v_name, p_rating, nullif(trim(p_body), ''))
  on conflict (place_id, user_id) do update
    set rating = excluded.rating, body = excluded.body, author_name = excluded.author_name, updated_at = now();
end $$;

create or replace function public.add_place(p_name text, p_kind text, p_lat double precision, p_lng double precision,
                                            p_capacity int default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_id bigint;
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if (select count(*) from public.places where added_by = v_uid and created_at > now() - interval '1 day') >= 3 then
    raise exception 'DAILY_LIMIT';
  end if;
  if exists (select 1 from public.places
             where abs(lat - p_lat) < 0.001 and abs(lng - p_lng) < 0.001
               and private.distance_m(lat, lng, p_lat, p_lng) < 30) then
    raise exception 'DUPLICATE_NEARBY';
  end if;
  insert into public.places (name, kind, lat, lng, capacity, added_by)
  values (trim(p_name), p_kind, p_lat, p_lng, p_capacity, v_uid)
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.submit_report, public.submit_donation, public.add_review, public.add_place from public, anon;
grant execute on function public.submit_report, public.submit_donation, public.add_review, public.add_place to authenticated;

-- ---------------------------------------------------------------- anonymous visit counter
-- One row per random browser id per KL day (no personal data). Only readable by the owner (tools/stats.py).
create table if not exists private.visits (
  day        date not null,
  visitor    uuid not null,
  source     text,
  created_at timestamptz not null default now(),
  primary key (day, visitor)
);

create or replace function public.log_visit(p_visitor uuid, p_source text default null)
returns void language sql security definer set search_path = '' as $$
  insert into private.visits (day, visitor, source)
  values (private.kl_today(), p_visitor, left(nullif(trim(p_source), ''), 40))
  on conflict do nothing
$$;
revoke execute on function public.log_visit from public;
grant execute on function public.log_visit to anon, authenticated;

-- ---------------------------------------------------------------- read views
-- One row per place that has any activity. Keep in sync with buildStats() in js/store.js (demo mode).
create or replace view public.place_stats with (security_invoker = true) as
with p as (
  select place_id, prayer, count(*) as n,
         percentile_cont(0.5) within group (order by jemaah) as med,
         avg(female_pct) as fem, avg(kids) as kids, max(created_at) as last_at
  from public.reports
  where report_date >= (now() at time zone 'Asia/Kuala_Lumpur')::date - 14
  group by place_id, prayer
), pj as (
  select place_id, max(last_at) as last_at, sum(n)::int as report_n,
         jsonb_object_agg(prayer, jsonb_build_object(
           'n', n, 'median', round(med::numeric, 1), 'female_pct', round(fem),
           'kids', round(kids::numeric, 1), 'last_at', last_at)) as prayers
  from p group by place_id
), r as (
  select place_id, round(avg(vibe)::numeric, 2) as vibe, round(avg(hygiene)::numeric, 2) as hygiene,
         count(*) filter (where vibe is not null or hygiene is not null)::int as rating_n
  from public.reports where created_at > now() - interval '28 days' group by place_id
), t as (
  select place_id, jsonb_object_agg(tag, c) as tags
  from (select place_id, tag, count(*)::int as c
        from public.reports, unnest(tags) as tag
        where created_at > now() - interval '28 days' group by place_id, tag) x
  group by place_id
), d as (
  select distinct on (place_id) place_id, week_start, med, n
  from (select place_id, week_start, percentile_cont(0.5) within group (order by amount) as med, count(*)::int as n
        from public.donations
        where week_start >= date_trunc('week', now() at time zone 'Asia/Kuala_Lumpur')::date - 7
        group by place_id, week_start) w
  order by place_id, week_start desc
), rv as (
  select place_id, round(avg(rating)::numeric, 2) as rating, count(*)::int as n from public.reviews group by place_id
)
select pl.id as place_id, pj.prayers, pj.last_at, coalesce(pj.report_n, 0) as report_n,
       r.vibe, r.hygiene, coalesce(r.rating_n, 0) as rating_n, t.tags,
       d.week_start as donation_week, round(d.med::numeric, 2) as donation_median, coalesce(d.n, 0) as donation_n,
       rv.rating as review_rating, coalesce(rv.n, 0) as review_n
from public.places pl
left join pj on pj.place_id = pl.id
left join r  on r.place_id  = pl.id
left join t  on t.place_id  = pl.id
left join d  on d.place_id  = pl.id
left join rv on rv.place_id = pl.id
where pj.place_id is not null or r.place_id is not null or d.place_id is not null or rv.place_id is not null;

create or replace view public.recent_reports with (security_invoker = true) as
select id, place_id, prayer, jemaah, created_at
from public.reports
where created_at > now() - interval '2 days'
order by created_at desc
limit 50;

grant select on public.place_stats, public.recent_reports to anon, authenticated;

-- ---------------------------------------------------------------- realtime (live map)
do $$ begin
  alter publication supabase_realtime add table public.reports;
exception when duplicate_object then null;
end $$;
