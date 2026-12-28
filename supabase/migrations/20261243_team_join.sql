-- ====================================================================
-- YUKTI '27 — team join links
--
-- The lead keeps the docket and edits it. Everyone else fills only their own
-- row through a link the lead copies from the docket. The link carries a random
-- token and nothing about the person who created it.
-- ====================================================================

create table if not exists public.team_invites (
  token       text primary key,
  reg_id      text not null,
  event_id    text not null,
  created_by  text,
  created_at  timestamptz not null default now(),
  revoked     boolean not null default false
);

alter table public.team_invites enable row level security;
-- No policies on purpose: the table is reached only through the functions below.

create or replace function public.create_team_invite(p_reg_id text, p_event_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select token into v_token
    from team_invites
   where reg_id = p_reg_id and event_id = p_event_id and not revoked
   limit 1;
  if v_token is not null then
    return v_token;
  end if;
  -- gen_random_bytes needs pgcrypto on the search_path, which this function
  -- pins to public only. A uuid gives the same 18 hex characters without it.
  v_token := substr(replace(gen_random_uuid()::text, '-', ''), 1, 18);
  insert into team_invites (token, reg_id, event_id, created_by)
  values (v_token, p_reg_id, p_event_id, auth.jwt() ->> 'email');
  return v_token;
end;
$$;

create or replace function public.team_invite_info(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_members text;
begin
  select i.reg_id, i.event_id, g.event_title, g.team_name, g.lead_name,
         coalesce(it.team_members, g.team_members, '') as members
    into r
    from team_invites i
    join registrations g on g.reg_id = i.reg_id
    left join registration_items it
           on it.reg_id = i.reg_id and it.event_id = i.event_id
   where i.token = p_token and not i.revoked
   limit 1;
  if not found then
    return null;
  end if;
  v_members := r.members;
  return jsonb_build_object(
    'reg_id', r.reg_id,
    'event_id', r.event_id,
    'event_title', r.event_title,
    'team_name', r.team_name,
    'lead_name', r.lead_name,
    'members', v_members
  );
end;
$$;

create or replace function public.join_team(p_token text, p_name text, p_phone text, p_college text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_next text;
begin
  if v_name is null then
    raise exception 'name is required';
  end if;
  select i.reg_id, i.event_id, coalesce(it.team_members, '') as members
    into r
    from team_invites i
    left join registration_items it
           on it.reg_id = i.reg_id and it.event_id = i.event_id
   where i.token = p_token and not i.revoked
   limit 1;
  if not found then
    raise exception 'this link is not valid any more';
  end if;
  -- One row per member: the same name never lands twice.
  if position(lower(v_name) in lower(r.members)) > 0 then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  v_next := case when coalesce(r.members, '') = '' then v_name else r.members || ', ' || v_name end;
  update registration_items
     set team_members = v_next
   where reg_id = r.reg_id and event_id = r.event_id;
  update registrations
     set team_members = v_next
   where reg_id = r.reg_id and event_id = r.event_id;
  return jsonb_build_object('ok', true, 'members', v_next);
end;
$$;

grant execute on function public.create_team_invite(text, text) to anon, authenticated;
grant execute on function public.team_invite_info(text) to anon, authenticated;
grant execute on function public.join_team(text, text, text, text) to anon, authenticated;
