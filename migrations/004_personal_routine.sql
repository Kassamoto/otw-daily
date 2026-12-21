-- 004 · Personal routines
-- Routines are now editable, so "steps out of 6" becomes "% of their own routine done".
-- New day logs store done step ids in data->'rd' and the routine length in data->'rt';
-- older logs stored true/false for the original six in data->'mr'.
-- Run once in Supabase → SQL Editor (it replaces one dashboard view; no user data changes).

drop view if exists admin.daily;
create view admin.daily as
select
  substring(key from 3)::date                                                               as day,
  count(*)                                                                                  as people_logged,
  round(100.0 * avg(
    case
      when data ? 'rd' then jsonb_array_length(data->'rd')::numeric / nullif((data->>'rt')::numeric, 0)
      else (select count(*) from jsonb_array_elements(coalesce(data->'mr', '[]')) e where e = 'true'::jsonb)::numeric / 6
    end))                                                                                   as pct_rhythm,
  round(100.0 * avg(case when coalesce(data->>'evidence','') <> '' then 1 else 0 end))     as pct_night_log,
  round(100.0 * avg(case when jsonb_array_length(coalesce(data->'food','[]')) > 0 then 1 else 0 end)) as pct_food_logged,
  round(avg(coalesce((data->>'water')::numeric, 0)), 1)                                     as avg_water_cups,
  round(100.0 * avg(case when coalesce(data->>'proof','') <> '' then 1 else 0 end))        as pct_proof_action
from public.user_docs
where key ~ '^d-\d{4}-\d{2}-\d{2}$'
group by 1
order by 1 desc;
