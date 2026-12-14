-- YUKTI '27 — a pool of UPI handles with rolling caps
--
-- A personal UPI handle can take only so much before the bank or the app stops
-- it, and the committee's own accounts carry their own spending. So the site
-- keeps a pool: every handle has a cap of 15 payments and Rs 80,000 inside a
-- rolling 24 hours, and the backend hands a delegate the handle that still has
-- room. Nothing switches early: one handle is filled until it reaches its cap,
-- and only then does the next delegate get another one.
--
-- An arena may prefer a handle. The cap still wins. Everything here is data the
-- committee edits from the console, because these handles are temporary.

create table if not exists public.upi_handles (
  id            uuid primary key default gen_random_uuid(),
  handle        text not null,
  member_name   text,
  label         text,
  payment_cap   integer not null default 15,
  amount_cap    numeric(12, 2) not null default 80000,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index if not exists upi_handles_handle_idx on public.upi_handles (lower(handle));

create table if not exists public.upi_handle_arenas (
  handle_id uuid not null references public.upi_handles (id) on delete cascade,
  event_id  text not null,
  primary key (handle_id, event_id)
);

alter table public.registrations
  add column if not exists paid_to_handle text,
  add column if not exists paid_to_member text;

alter table public.upi_handles enable row level security;
alter table public.upi_handle_arenas enable row level security;

drop policy if exists upi_handles_console on public.upi_handles;
create policy upi_handles_console on public.upi_handles
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

drop policy if exists upi_handle_arenas_console on public.upi_handle_arenas;
create policy upi_handle_arenas_console on public.upi_handle_arenas
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

/* ── how full each handle is, right now ──────────────────────── */

-- The window is rolling: a payment stops counting exactly 24 hours after it was
-- taken, so a slot frees up through the day instead of at midnight.
create or replace function public.upi_handle_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_rows jsonb;
begin
  if not public.is_console_member() then
    raise exception 'only the committee can read the handle totals';
  end if;

  select coalesce(jsonb_agg(row order by row ->> 'handle'), '[]'::jsonb)
    into v_rows
    from (
      select jsonb_build_object(
               'id', h.id,
               'handle', h.handle,
               'member_name', h.member_name,
               'label', h.label,
               'payment_cap', h.payment_cap,
               'amount_cap', h.amount_cap,
               'is_active', h.is_active,
               'used_count', coalesce(u.used_count, 0),
               'used_amount', coalesce(u.used_amount, 0),
               'full', coalesce(u.used_count, 0) >= h.payment_cap
                       or coalesce(u.used_amount, 0) >= h.amount_cap
             ) as row
        from public.upi_handles h
        left join (
          select lower(r.paid_to_handle) as handle,
                 count(*) as used_count,
                 sum(coalesce(r.payable_amount, 0)) as used_amount
            from public.registrations r
           where coalesce(r.paid_to_handle, '') <> ''
             and r.created_at > now() - interval '24 hours'
           group by lower(r.paid_to_handle)
        ) u on u.handle = lower(h.handle)
    ) q;

  return v_rows;
end;
$function$;

revoke all on function public.upi_handle_usage() from public;
grant execute on function public.upi_handle_usage() to authenticated;

/* ── which handle this delegate pays into ────────────────────── */

-- Idempotent: once a docket holds a handle it keeps it, so a delegate who
-- refreshes the page never sees the QR change under them.
create or replace function public.claim_upi_handle(p_reg_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email  text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_reg    record;
  v_handle record;
begin
  select r.reg_id, r.email, r.event_id, r.payable_amount, r.paid_to_handle, r.paid_to_member
    into v_reg
    from public.registrations r
   where r.reg_id = p_reg_id;

  if not found then raise exception 'no such docket'; end if;
  if lower(coalesce(v_reg.email, '')) <> v_email and not public.is_console_member() then
    raise exception 'that is not your docket';
  end if;

  if coalesce(v_reg.paid_to_handle, '') <> '' then
    select h.* into v_handle from public.upi_handles h where lower(h.handle) = lower(v_reg.paid_to_handle);
    if found then
      return jsonb_build_object('handle', v_handle.handle, 'member_name', v_handle.member_name,
                                'payment_cap', v_handle.payment_cap, 'amount_cap', v_handle.amount_cap,
                                'reused', true);
    end if;
  end if;

  select h.*, coalesce(u.used_count, 0) as used_count, coalesce(u.used_amount, 0) as used_amount
    into v_handle
    from public.upi_handles h
    left join (
      select lower(r.paid_to_handle) as handle,
             count(*) as used_count,
             sum(coalesce(r.payable_amount, 0)) as used_amount
        from public.registrations r
       where coalesce(r.paid_to_handle, '') <> ''
         and r.created_at > now() - interval '24 hours'
       group by lower(r.paid_to_handle)
    ) u on u.handle = lower(h.handle)
   where h.is_active
     and coalesce(u.used_count, 0) < h.payment_cap
     and coalesce(u.used_amount, 0) + coalesce(v_reg.payable_amount, 0) <= h.amount_cap
   order by exists (select 1 from public.upi_handle_arenas a where a.handle_id = h.id and a.event_id = v_reg.event_id) desc,
            coalesce(u.used_count, 0) desc,
            coalesce(u.used_amount, 0) desc,
            h.created_at asc
   limit 1;

  if not found then
    raise exception 'every UPI handle is at its limit for the last 24 hours';
  end if;

  update public.registrations
     set paid_to_handle = v_handle.handle,
         paid_to_member = v_handle.member_name,
         updated_at = now()
   where reg_id = p_reg_id;

  return jsonb_build_object('handle', v_handle.handle, 'member_name', v_handle.member_name,
                            'payment_cap', v_handle.payment_cap, 'amount_cap', v_handle.amount_cap,
                            'used_count', v_handle.used_count, 'used_amount', v_handle.used_amount,
                            'reused', false);
end;
$function$;

revoke all on function public.claim_upi_handle(text) from public;
grant execute on function public.claim_upi_handle(text) to authenticated;

/* ── the handle that is live today ───────────────────────────── */

-- The committee's final collection QR. It is bank-issued and takes unlimited
-- payments, so it is seeded with caps far above what the fest can collect
-- rather than the 15-payment default: the cap exists only to make the pool
-- switch handles, and there is nothing to switch to.
insert into public.upi_handles (handle, member_name, label, payment_cap, amount_cap)
values ('20261214000042-qrp@cbin', 'YUKTI 27 TSM', 'Final collection QR (no daily cap)', 1000000, 100000000)
on conflict (lower(handle)) do nothing;
