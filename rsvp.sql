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
