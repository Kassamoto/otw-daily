-- 003 · Messages from Kassam to testers
-- Messages show as a card at the top of Today. Testers can read active messages;
-- only admins can post or end them (through the two functions below).
-- Run once in Supabase → SQL Editor.

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  title      text not null check (char_length(title) between 1 and 80),
  body       text not null check (char_length(body) between 1 and 600),
  active     boolean not null default true
);
alter table public.announcements enable row level security;

-- Signed-in users can read messages that are still active. No one can write directly.
drop policy if exists "read active messages" on public.announcements;
create policy "read active messages" on public.announcements
  for select to authenticated using (active);
revoke all on public.announcements from anon;
grant select on public.announcements to authenticated;

-- Post a message (admins only).
create or replace function public.admin_post_message(p_title text, p_body text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare new_id uuid;
begin
  if not exists (select 1 from admin.admins where user_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  insert into public.announcements (title, body) values (trim(p_title), trim(p_body)) returning id into new_id;
  return new_id;
end; $$;

-- End a message so it stops showing (admins only). It stays in the table for your records.
create or replace function public.admin_end_message(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from admin.admins where user_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.announcements set active = false where id = p_id;
end; $$;

revoke all on function public.admin_post_message(text, text) from public, anon;
revoke all on function public.admin_end_message(uuid) from public, anon;
grant execute on function public.admin_post_message(text, text) to authenticated;
grant execute on function public.admin_end_message(uuid) to authenticated;
