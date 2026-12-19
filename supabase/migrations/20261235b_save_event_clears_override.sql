-- Saving an event from the event list clears any older per-field override for it,
-- so the row just saved is what the site shows.

create or replace function public.save_event(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_row public.events%rowtype;
begin
  if not public.is_console_member() then raise exception 'not a console member'; end if;
  if coalesce(trim(p->>'id'),'') = '' then raise exception 'an event needs an id'; end if;
  if coalesce(trim(p->>'title'),'') = '' then raise exception 'an event needs a title'; end if;

  insert into public.events (
    id, edition_number, type, num, title, domain, description, rounds,
    team_label, team_min, team_max, fee_amount, prize, poc, eligibility,
    event_date, archived, sort_order, updated_by, updated_at
  ) values (
    trim(p->>'id'),
    coalesce(nullif(p->>'edition_number','')::int, 29),
    coalesce(nullif(p->>'type',''), 'man'),
    coalesce(p->>'num',''),
    trim(p->>'title'),
    coalesce(p->>'domain',''),
    coalesce(p->>'description',''),
    coalesce(p->'rounds', '[]'::jsonb),
    coalesce(p->>'team_label',''),
    coalesce(nullif(p->>'team_min','')::int, 1),
    coalesce(nullif(p->>'team_max','')::int, 1),
    coalesce(nullif(p->>'fee_amount','')::numeric, 0),
    coalesce(p->>'prize',''),
    coalesce(p->>'poc',''),
    coalesce(p->'eligibility', '{}'::jsonb),
    nullif(p->>'event_date','')::date,
    coalesce((p->>'archived')::boolean, false),
    coalesce(nullif(p->>'sort_order','')::int, 0),
    nullif(trim(coalesce(p->>'updated_by','')), ''),
    now()
  )
  on conflict (id) do update set
    edition_number = excluded.edition_number,
    type           = excluded.type,
    num            = excluded.num,
    title          = excluded.title,
    domain         = excluded.domain,
    description    = excluded.description,
    rounds         = excluded.rounds,
    team_label     = excluded.team_label,
    team_min       = excluded.team_min,
    team_max       = excluded.team_max,
    fee_amount     = excluded.fee_amount,
    prize          = excluded.prize,
    poc            = excluded.poc,
    eligibility    = excluded.eligibility,
    event_date     = excluded.event_date,
    archived       = excluded.archived,
    sort_order     = excluded.sort_order,
    updated_by     = excluded.updated_by,
    updated_at     = now()
  returning * into v_row;

  -- this row is the truth now: drop any per-field override that would mask it
  delete from public.event_overrides where event_id = trim(p->>'id');

  return to_jsonb(v_row);
end;
$function$;

revoke all on function public.save_event(jsonb) from public;
grant execute on function public.save_event(jsonb) to authenticated;
