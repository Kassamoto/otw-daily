-- 005 · Habit schedules (every day / weekdays / weekends)
-- Each habit can now carry "on": "weekdays" | "weekends" (missing = every day).
-- The dashboard's habit % should only count habits that were scheduled that day.
-- Run once in Supabase → SQL Editor. Replaces one dashboard view; no user data changes.

create or replace view admin.habits_daily as
with h as (
  select user_id, data from public.user_docs where key = 'habits'
), per as (
  select h.user_id, d.key::date as day, jsonb_array_length(d.value) as done,
         (select count(*) from jsonb_array_elements(h.data->'list') x
            where (x->>'created')::date <= d.key::date
              and (x->>'archived' is null or (x->>'archived')::date > d.key::date)
              and (coalesce(x->>'on', 'all') = 'all'
                   or (x->>'on' = 'weekdays' and extract(isodow from d.key::date) < 6)
                   or (x->>'on' = 'weekends' and extract(isodow from d.key::date) >= 6))) as active
  from h, jsonb_each(coalesce(h.data->'log','{}')) d
)
select day, count(*) as people, round(100.0 * sum(done) / nullif(sum(active), 0)) as pct_habits_done
from per group by day order by day desc;
