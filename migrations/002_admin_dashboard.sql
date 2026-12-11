-- 002 · Admin dashboard
-- Lets the owner's account read the anonymous admin views from /admin.html.
-- Run once in Supabase → SQL Editor. Then add yourself as an admin (last line).

-- Who counts as an admin. Lives in the private admin schema the app can't reach.
create table if not exists admin.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table admin.admins enable row level security;   -- no policies: only the owner (and the function below) can read it

-- One call returns every dashboard number as JSON.
-- SECURITY DEFINER lets it read the admin views on the caller's behalf, but it
-- first checks the caller is in admin.admins, so testers get "not authorized".
-- Everything it returns is a count, an average or a feedback message: no journals.
create or replace function public.admin_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not exists (select 1 from admin.admins where user_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'generated_at', now(),
    'overview',     (select to_jsonb(o) from admin.overview o),
    'daily',        coalesce((select jsonb_agg(d) from (select * from admin.daily limit 30) d), '[]'),
    'habits_daily', coalesce((select jsonb_agg(h) from (select * from admin.habits_daily limit 30) h), '[]'),
    'retention',    coalesce((select jsonb_agg(r) from admin.retention r), '[]'),
    'results',      (select to_jsonb(r) from (
                       select
                         round(avg((data->'day0'->>'energy')::numeric), 1)   as energy_day0,
                         round(avg((data->'latest'->>'energy')::numeric), 1) as energy_latest,
                         round(avg((data->'day0'->>'stress')::numeric), 1)   as stress_day0,
                         round(avg((data->'latest'->>'stress')::numeric), 1) as stress_latest,
                         round(avg((data->'day0'->>'mood')::numeric), 1)     as mood_day0,
                         round(avg((data->'latest'->>'mood')::numeric), 1)   as mood_latest,
                         round(avg((data->'day0'->>'belief')::numeric), 1)   as belief_day0,
                         round(avg((data->'latest'->>'belief')::numeric), 1) as belief_latest,
                         -- only people who've re-scored since Day 0 (onboarding saves Day 0 as "latest" too)
                         count(*) filter (where data->'latest'->>'date' is distinct from data->'day0'->>'date') as people_rescored
                       from public.user_docs where key = 'checkins'
                         and data->'latest'->>'date' is distinct from data->'day0'->>'date') r),
    'checkins_total', (select count(*) from public.user_docs where key = 'checkins'),
    'whys',         coalesce((select jsonb_agg(w) from (
                       select reason, count(*) as people
                       from public.user_docs, jsonb_array_elements_text(data->'whys') reason
                       where key = 'onboarding' group by reason order by 2 desc) w), '[]'),
    'colors',       coalesce((select jsonb_agg(c) from (
                       select coalesce(data->>'accent', '#12b6f8') as color, count(*) as people
                       from public.user_docs where key = 'onboarding' group by 1 order by 2 desc) c), '[]'),
    'tones',        coalesce((select jsonb_agg(t) from (
                       select data->>'tone' as tone, count(*) as people
                       from public.user_docs where key = 'onboarding' group by 1 order by 2 desc) t), '[]'),
    'feedback',     coalesce((select jsonb_agg(f) from (select * from admin.feedback_inbox limit 50) f), '[]')
  ) into result;

  return result;
end;
$$;

revoke all on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_dashboard() to authenticated;

-- Make yourself an admin: put the email you sign in to OTW Daily with.
-- insert into admin.admins (user_id) select id from auth.users where email = 'YOUR-EMAIL-HERE';
