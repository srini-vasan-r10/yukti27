-- ====================================================================
-- YUKTI '27 — the 12-hour pending sweep.
--
-- A docket that is still Pending Payment twelve hours after it was created,
-- with no payment screenshot on it, is removed: it takes the console's own
-- void path (status 'Voided', who and why on the row, a console_audit entry),
-- so the record and the reason survive exactly as a committee void would.
-- The team name it held is released, because taken_team_names() counts every
-- docket whatever its status.
--
-- Above Rs 2,000 the docket waits on the committee's quotation, not on the
-- delegate, so those dockets are NOT swept until the committee says otherwise.
-- That is one switch: site_config.sweep_quotation_dockets. 'false' (and the
-- absence of the row) leaves them alone; 'true' sweeps them too.
--
-- The clock starts at registrations.created_at.
-- ====================================================================

insert into public.site_config (key, value)
values ('sweep_quotation_dockets', 'false')
on conflict (key) do nothing;

insert into public.site_config (key, value)
values ('pending_sweep_secret', encode(gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

create or replace function public.sweep_stale_pending_dockets(
  p_limit integer default 200,
  p_dry_run boolean default false,
  p_reg_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_switch  text := lower(btrim(coalesce((select value from public.site_config where key = 'sweep_quotation_dockets'), 'false')));
  v_quotes  boolean := v_switch in ('true', 'on', 'yes', '1');
  v_row     public.registrations;
  v_rows    jsonb := '[]'::jsonb;
  v_count   integer := 0;
begin
  for v_row in
    select *
      from public.registrations r
     where coalesce(r.status, '') = 'Pending Payment'
       and coalesce(btrim(r.payment_proof_path), '') = ''
       and r.paid_at is null
       and r.created_at <= now() - interval '12 hours'
       -- the quotation switch: while it is off, a docket above Rs 2,000 waits
       -- on the committee and is never swept
       and (v_quotes or coalesce(r.payable_amount, r.total_amount, 0) <= 2000)
       -- one docket only, when a test or the committee asks for exactly that
       and (p_reg_id is null or r.reg_id = p_reg_id)
     order by r.created_at
     limit greatest(1, least(coalesce(p_limit, 200), 500))
     for update skip locked
  loop
    v_count := v_count + 1;
    v_rows := v_rows || jsonb_build_object(
      'reg_id', v_row.reg_id,
      'code', v_row.payment_code,
      'name', v_row.lead_name,
      'email', v_row.email,
      'amount', coalesce(v_row.payable_amount, v_row.total_amount, 0),
      'team_name', v_row.team_name,
      'event_title', v_row.event_title,
      'created_at', v_row.created_at
    );

    if not p_dry_run then
      update public.registrations
         set status          = 'Voided',
             voided_at       = now(),
             voided_by       = 'pending-sweep',
             voided_by_name  = 'Automatic sweep',
             void_reason     = 'No payment within 12 hours of registering',
             team_name       = null,
             updated_at      = now()
       where reg_id = v_row.reg_id;

      insert into public.console_audit (actor_email, actor_name, actor_role, action, target, detail)
      values (
        'system',
        'Automatic sweep',
        'system',
        'void_docket',
        v_row.reg_id,
        jsonb_build_object(
          'code', v_row.payment_code,
          'delegate', v_row.lead_name,
          'email', v_row.email,
          'amount', coalesce(v_row.payable_amount, v_row.total_amount, 0),
          'status_before', v_row.status,
          'reason', 'No payment within 12 hours of registering',
          'team_name_released', nullif(btrim(coalesce(v_row.team_name, '')), ''),
          'automatic', true
        )
      );
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'dry_run', p_dry_run,
    'quotation_dockets_swept', v_quotes,
    'count', v_count,
    'dockets', v_rows
  );
end;
$function$;

revoke all on function public.sweep_stale_pending_dockets(integer, boolean, text) from public;
revoke all on function public.sweep_stale_pending_dockets(integer, boolean, text) from anon;
revoke all on function public.sweep_stale_pending_dockets(integer, boolean, text) from authenticated;
grant execute on function public.sweep_stale_pending_dockets(integer, boolean, text) to service_role;

-- One row per sweep run, so the committee can see what went out and when.
create table if not exists public.pending_sweep_runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  swept integer not null default 0,
  mailed integer not null default 0,
  failed integer not null default 0,
  quotation_dockets_swept boolean not null default false,
  detail jsonb not null default '{}'::jsonb
);
alter table public.pending_sweep_runs enable row level security;

-- Hourly. The 12-hour rule lives in the function, so the job only asks.
select cron.unschedule('pending-sweep-hourly')
where exists (select 1 from cron.job where jobname = 'pending-sweep-hourly');

select cron.schedule(
  'pending-sweep-hourly',
  '13 * * * *',
  $$
  select net.http_post(
    url := 'https://ospfuodcoyybtdgxbhar.supabase.co/functions/v1/pending-sweep',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9zcGZ1b2Rjb3l5YnRkZ3hiaGFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5MjQ2ODksImV4cCI6MjExMjUwMDY4OX0.QCp_x3Odpw3GBY8PAH2qTdNV4J0dmRC4HGCk-AuMVW8'
    ),
    body := jsonb_build_object(
      'sweep', true,
      'secret', (select value from public.site_config where key = 'pending_sweep_secret')
    ),
    timeout_milliseconds := 120000
  );
  $$
);
