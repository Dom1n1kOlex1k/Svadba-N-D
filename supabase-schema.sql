-- Svadba N&D: databáza pre svadobnú aplikáciu.
-- Spustite celé naraz v Supabase: SQL Editor > New query > vložiť > Run.

create table if not exists public.docs (
  col        text        not null,
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid                 default auth.uid(),
  primary key (col, id)
);

-- Pri každej zmene zapíše čas a kto ju urobil.
create or replace function public.docs_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before insert or update on public.docs
  for each row execute function public.docs_touch();

-- Prístup len pre prihlásených. Registrácia nových ľudí bude vypnutá,
-- takže prihlásiť sa vedia len pozvaní (Nikoletka a Dominik).
alter table public.docs enable row level security;
drop policy if exists docs_select on public.docs;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;
create policy docs_select on public.docs for select to authenticated using (true);
create policy docs_insert on public.docs for insert to authenticated with check (true);
create policy docs_update on public.docs for update to authenticated using (true) with check (true);
create policy docs_delete on public.docs for delete to authenticated using (true);
revoke all on public.docs from anon;
grant select, insert, update, delete on public.docs to authenticated;

-- Čiastočná úprava jedného záznamu (zlúči polia).
create or replace function public.docs_merge(p_col text, p_id text, p_patch jsonb) returns void
language sql security invoker set search_path = public as $$
  insert into public.docs (col, id, data) values (p_col, p_id, p_patch)
  on conflict (col, id) do update set data = public.docs.data || excluded.data;
$$;
revoke all on function public.docs_merge(text, text, jsonb) from public, anon;
grant execute on function public.docs_merge(text, text, jsonb) to authenticated;

-- Živá synchronizácia medzi zariadeniami.
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;


-- Svadba N&D: odpovede hostí cez QR kód (doplnok, spustite raz v Supabase: SQL Editor > New query > vložiť > Run).
-- Hostia nevidia žiadne údaje. Vedia len odoslať jednu odpoveď cez funkciu rsvp_submit,
-- a to iba so správnym kódom z oznámenia. Odpovede sa uložia do aplikácie (zbierka 'rsvp').

-- Overenie kódu z oznámenia (vracia len áno/nie).
create or replace function public.rsvp_check(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select length(coalesce(data->>'rsvpCode','')) >= 4
       and upper(trim(p_code)) = upper(data->>'rsvpCode')
       and coalesce((data->>'rsvpOpen')::boolean, true)
    from public.docs where col = 'settings' and id = 'main'), false);
$$;

-- Odoslanie odpovede hosťa.
create or replace function public.rsvp_submit(p_code text, p_data jsonb) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_id   text := 'r' || replace(gen_random_uuid()::text, '-', '');
  v_name text := left(trim(coalesce(p_data->>'name','')), 120);
  v_ans  text := p_data->>'attend';
  n      int;
begin
  if not public.rsvp_check(p_code) then raise exception 'bad_code' using errcode = 'P0001'; end if;
  if length(v_name) < 2 then raise exception 'bad_name' using errcode = 'P0001'; end if;
  if v_ans not in ('yes','no') then raise exception 'bad_attend' using errcode = 'P0001'; end if;
  if pg_column_size(p_data) > 6000 then raise exception 'too_big' using errcode = 'P0001'; end if;
  -- ochrana proti zahlteniu
  select count(*) into n from public.docs where col = 'rsvp' and updated_at > now() - interval '10 minutes';
  if n >= 40 then raise exception 'busy' using errcode = 'P0001'; end if;
  select count(*) into n from public.docs where col = 'rsvp';
  if n >= 2000 then raise exception 'full' using errcode = 'P0001'; end if;
  insert into public.docs (col, id, data) values ('rsvp', v_id, jsonb_build_object(
    'name',      v_name,
    'attend',    v_ans,
    'adults',    least(greatest(coalesce((p_data->>'adults')::int, 1), 0), 20),
    'kids',      least(greatest(coalesce((p_data->>'kids')::int, 0), 0), 20),
    'companions',left(coalesce(p_data->>'companions',''), 400),
    'stay',      case when p_data->>'stay' = 'yes' then 'yes' else 'no' end,
    'transport', case when p_data->>'transport' = 'yes' then 'yes' else 'no' end,
    'diet',      left(coalesce(p_data->>'diet',''), 400),
    'contact',   left(coalesce(p_data->>'contact',''), 120),
    'message',   left(coalesce(p_data->>'message',''), 1000),
    'at',        to_char(now() at time zone 'Europe/Bratislava', 'YYYY-MM-DD"T"HH24:MI'),
    'status',    'new'));
  return 'ok';
end $$;

revoke all on function public.rsvp_check(text)          from public;
revoke all on function public.rsvp_submit(text, jsonb)  from public;
grant execute on function public.rsvp_check(text)         to anon, authenticated;
grant execute on function public.rsvp_submit(text, jsonb) to anon, authenticated;
