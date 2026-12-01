-- Svadba N&D: odpovede hostí cez QR kód (verzia 3). Spustite celé v Supabase: SQL Editor > New query > vložiť > Run.
-- Dá sa spustiť aj opakovane, údaje sa nezmenia.
-- Hostia nevidia žiadne vaše údaje. Vedia len načítať nastavenie formulára a odoslať odpoveď,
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

-- Verejné nastavenie formulára (termín, ktoré otázky zobraziť, poznámka). Len so správnym kódom.
create or replace function public.rsvp_info(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.rsvp_check(p_code)
    then coalesce((select data->'rsvpCfg' from public.docs where col = 'settings' and id = 'main'), '{}'::jsonb)
    else null end;
$$;

-- Odoslanie odpovede hosťa.
create or replace function public.rsvp_submit(p_code text, p_data jsonb) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_id      text := 'r' || replace(gen_random_uuid()::text, '-', '');
  v_name    text := left(trim(coalesce(p_data->>'name','')), 120);
  v_church  text := case when p_data->>'church' = 'yes' then 'yes' else 'no' end;
  v_party   text := case when p_data->>'party'  = 'yes' then 'yes' else 'no' end;
  v_persons jsonb := '[]'::jsonb;
  v_cat     text;
  v_side    text := case when p_data->>'side' in ('groom','bride','friends') then p_data->>'side' else '' end;
  p         jsonb;
  v_age     int;
  n         int;
begin
  if not public.rsvp_check(p_code) then raise exception 'bad_code' using errcode = 'P0001'; end if;
  if length(v_name) < 2 then raise exception 'bad_name' using errcode = 'P0001'; end if;
  if pg_column_size(p_data) > 12000 then raise exception 'too_big' using errcode = 'P0001'; end if;
  -- ochrana proti zahlteniu
  select count(*) into n from public.docs where col = 'rsvp' and updated_at > now() - interval '10 minutes';
  if n >= 40 then raise exception 'busy' using errcode = 'P0001'; end if;
  select count(*) into n from public.docs where col = 'rsvp';
  if n >= 2000 then raise exception 'full' using errcode = 'P0001'; end if;

  if jsonb_typeof(p_data->'persons') = 'array' then
    for p in select value from jsonb_array_elements(p_data->'persons') limit 15 loop
      continue when jsonb_typeof(p) <> 'object' or length(trim(coalesce(p->>'name',''))) = 0;
      v_cat := case when p->>'cat' in ('adult','teen','kid') then p->>'cat'
                    when coalesce(p->>'kid','') = 'true' then 'kid' else 'adult' end;
      v_age := case when v_cat <> 'adult' and coalesce(p->>'age','') ~ '^\d{1,2}$' then (p->>'age')::int end;
      v_persons := v_persons || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'name',    left(trim(p->>'name'), 120),
        'cat',     v_cat,
        'kid',     v_cat <> 'adult',
        'age',     v_age,
        'needs',   case when v_cat = 'kid' and jsonb_typeof(p->'needs') = 'array' then
                     (select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from (select value #>> '{}' as x from jsonb_array_elements(p->'needs')) q where x in ('menu','chair','cot'))
                   else '[]'::jsonb end,
        'allergy', left(coalesce(p->>'allergy',''), 300))));
    end loop;
  end if;
  if jsonb_array_length(v_persons) = 0 and (v_church = 'yes' or v_party = 'yes') then
    v_persons := jsonb_build_array(jsonb_build_object('name', v_name, 'cat', 'adult', 'kid', false));
  end if;
  insert into public.docs (col, id, data) values ('rsvp', v_id, jsonb_build_object(
    'v',         3,
    'side',      v_side,
    'name',      v_name,
    'church',    v_church,
    'party',     v_party,
    'attend',    case when v_church = 'yes' or v_party = 'yes' then 'yes' else 'no' end,
    'persons',   v_persons,
    'adults',    (select count(*) from jsonb_array_elements(v_persons) e where not (e.value->>'kid')::boolean),
    'kids',      (select count(*) from jsonb_array_elements(v_persons) e where (e.value->>'kid')::boolean),
    'stay',      case when p_data->>'stay' = 'yes' then 'yes' when p_data->>'stay' = 'no' then 'no' else '' end,
    'contact',   left(coalesce(p_data->>'contact',''), 120),
    'at',        to_char(now() at time zone 'Europe/Bratislava', 'YYYY-MM-DD"T"HH24:MI'),
    'status',    'new'));
  return 'ok';
end $$;

revoke all on function public.rsvp_check(text)          from public;
revoke all on function public.rsvp_info(text)           from public;
revoke all on function public.rsvp_submit(text, jsonb)  from public;
grant execute on function public.rsvp_check(text)         to anon, authenticated;
grant execute on function public.rsvp_info(text)          to anon, authenticated;
grant execute on function public.rsvp_submit(text, jsonb) to anon, authenticated;
