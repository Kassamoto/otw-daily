-- OTW Daily · pilot database setup
-- Paste this whole file into Supabase → SQL Editor → New query, then click Run.
-- Safe to run once. It creates 2 tables, locks every row to its owner, and adds
-- anonymous summary views that only you (the project owner) can query.

-- 1) Each user's app data, stored the same way your personal app stores it:
--    one row per "doc" (settings, habits, program, foods, onboarding, one per day).
create table if not exists public.user_docs (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  key        text        not null check (char_length(key) between 1 and 40),
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.user_docs enable row level security;

drop policy if exists "own docs: read"   on public.user_docs;
drop policy if exists "own docs: insert" on public.user_docs;
drop policy if exists "own docs: update" on public.user_docs;
drop policy if exists "own docs: delete" on public.user_docs;
create policy "own docs: read"   on public.user_docs for select to authenticated using (user_id = (select auth.uid()));
create policy "own docs: insert" on public.user_docs for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own docs: update" on public.user_docs for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own docs: delete" on public.user_docs for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.user_docs from anon;
grant select, insert, update, delete on public.user_docs to authenticated;

-- keep updated_at fresh
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists user_docs_touch on public.user_docs;
create trigger user_docs_touch before update on public.user_docs
  for each row execute function public.touch_updated_at();

-- 2) Feedback from the in-app Feedback button. Testers can send, never read.
create table if not exists public.feedback (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  screen     text        check (char_length(screen) <= 40),
  message    text        not null check (char_length(message) between 1 and 4000)
);
alter table public.feedback enable row level security;
drop policy if exists "feedback: send own" on public.feedback;
create policy "feedback: send own" on public.feedback for insert to authenticated with check (user_id = (select auth.uid()));
revoke all on public.feedback from anon;
grant insert on public.feedback to authenticated;

-- 3) Pilot stats: anonymous totals for you. They live in a private "admin" schema
--    that the app can't reach. Read them in SQL Editor, e.g.  select * from admin.overview;
create schema if not exists admin;
revoke all on schema admin from anon, authenticated;

create or replace view admin.overview as
select
  (select count(*) from auth.users)                                                        as signed_up,
  (select count(*) from public.user_docs where key = 'onboarding')                         as finished_onboarding,
  (select count(*) from public.user_docs where key = 'onboarding' and data->>'level' = 'reset')   as level_reset,
  (select count(*) from public.user_docs where key = 'onboarding' and data->>'level' = 'rebuild') as level_rebuild,
  (select count(*) from public.user_docs where key = 'onboarding' and data->>'level' = 'allin')   as level_allin,
  (select count(distinct user_id) from public.user_docs where key like 'd-%' and updated_at > now() - interval '24 hours') as active_last_24h,
  (select count(distinct user_id) from public.user_docs where key like 'd-%' and updated_at > now() - interval '7 days')   as active_last_7d;

-- One row per calendar day: how many people logged, and how complete their days were.
create or replace view admin.daily as
select
  substring(key from 3)::date                                                               as day,
  count(*)                                                                                  as people_logged,
  round(avg((select count(*) from jsonb_array_elements(coalesce(data->'mr','[]')) e where e = 'true'::jsonb)), 1) as avg_rhythm_steps_of_6,
  round(100.0 * avg(case when coalesce(data->>'evidence','') <> '' then 1 else 0 end))     as pct_night_log,
  round(100.0 * avg(case when jsonb_array_length(coalesce(data->'food','[]')) > 0 then 1 else 0 end)) as pct_food_logged,
  round(avg(coalesce((data->>'water')::numeric, 0)), 1)                                     as avg_water_cups,
  round(100.0 * avg(case when coalesce(data->>'proof','') <> '' then 1 else 0 end))        as pct_proof_action
from public.user_docs
where key ~ '^d-\d{4}-\d{2}-\d{2}$'
group by 1
order by 1 desc;

-- Habit completion per day across everyone (checks ÷ active habits), anonymous.
create or replace view admin.habits_daily as
with h as (
  select user_id, data from public.user_docs where key = 'habits'
), per as (
  select h.user_id, d.key::date as day, jsonb_array_length(d.value) as done,
         (select count(*) from jsonb_array_elements(h.data->'list') x
            where (x->>'created')::date <= d.key::date
              and (x->>'archived' is null or (x->>'archived')::date > d.key::date)) as active
  from h, jsonb_each(coalesce(h.data->'log','{}')) d
)
select day, count(*) as people, round(100.0 * sum(done) / nullif(sum(active), 0)) as pct_habits_done
from per group by day order by day desc;

-- How many days each tester has logged, as a distribution (no names).
create or replace view admin.retention as
select days_logged, count(*) as people
from (select user_id, count(*) as days_logged from public.user_docs where key like 'd-%' group by user_id) t
group by days_logged order by days_logged;

-- Day 0 vs latest self-scores from the Starting Line check-in (averages only).
create or replace view admin.results as
select
  round(avg((data->'day0'->>'energy')::numeric), 1)    as energy_day0,
  round(avg((data->'latest'->>'energy')::numeric), 1)  as energy_latest,
  round(avg((data->'day0'->>'stress')::numeric), 1)    as stress_day0,
  round(avg((data->'latest'->>'stress')::numeric), 1)  as stress_latest,
  round(avg((data->'day0'->>'mood')::numeric), 1)      as mood_day0,
  round(avg((data->'latest'->>'mood')::numeric), 1)    as mood_latest,
  round(avg((data->'day0'->>'belief')::numeric), 1)    as belief_day0,
  round(avg((data->'latest'->>'belief')::numeric), 1)  as belief_latest,
  count(*) filter (where data ? 'latest')               as people_rescored
from public.user_docs where key = 'checkins';

-- Feedback, newest first (you read this one in full; testers know it goes to you).
create or replace view admin.feedback_inbox as
select created_at, screen, message from public.feedback order by created_at desc;
