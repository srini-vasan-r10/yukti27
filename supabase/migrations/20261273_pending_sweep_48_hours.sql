-- ====================================================================
-- YUKTI '27 — the pending sweep runs on ONE window: 48 hours.
--
-- The 12-hour window and the split that gave a docket above Rs 2,000 a
-- longer one (because it was waiting on the committee's quotation) are gone.
-- Every docket still Pending Payment forty-eight hours after it was created,
-- with no payment screenshot, is voided the same way.
--
-- The window is site_config.sweep_hours (48). The two old keys
-- (sweep_hours_under_2000, sweep_hours_over_2000) are removed.
--
-- A docket the committee restores by hand (registrations.restored_at) gets a
-- fresh window from the moment it was put back: the clock is
-- coalesce(restored_at, created_at), so a reopened docket is not swept again
-- on the very next run.
--
-- The void still takes the console's own path (status 'Voided', who and why
-- on the row, a console_audit entry as a system action) and releases the team
-- name, because taken_team_names() counts every docket whatever its status.
-- ====================================================================

alter table public.registrations add column if not exists restored_at timestamptz;

insert into public.site_config (key, value) values ('sweep_hours', '48')
  on conflict (key) do update set value = '48';
delete from public.site_config where key in ('sweep_hours_under_2000', 'sweep_hours_over_2000');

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
  v_hours  numeric := coalesce(nullif(btrim(coalesce((select value from public.site_config where key = 'sweep_hours'), '')), '')::numeric, 48);
  v_row    public.registrations;
  v_rows   jsonb := '[]'::jsonb;
  v_count  integer := 0;
  v_reason text;
begin
  if v_hours < 1 then v_hours := 48; end if;

  for v_row in
    select *
      from public.registrations r
     where coalesce(r.status, '') = 'Pending Payment'
       and coalesce(btrim(r.payment_proof_path), '') = ''
       and r.paid_at is null
       and coalesce(r.restored_at, r.created_at) <= now() - make_interval(hours => v_hours::integer)
       and (p_reg_id is null or r.reg_id = p_reg_id)
     order by r.created_at
     limit greatest(1, least(coalesce(p_limit, 200), 500))
     for update skip locked
  loop
    v_reason := format('No payment within %s hours of registering', trim_scale(v_hours)::text);
    v_count := v_count + 1;
    v_rows := v_rows || jsonb_build_object(
      'reg_id', v_row.reg_id,
      'code', v_row.payment_code,
      'name', v_row.lead_name,
      'email', v_row.email,
      'amount', coalesce(v_row.payable_amount, v_row.total_amount, 0),
      'hours', v_hours,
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
             void_reason     = v_reason,
             team_name       = null,
             updated_at      = now()
       where reg_id = v_row.reg_id;

      insert into public.console_audit (actor_email, actor_name, actor_role, action, target, detail)
      values ('system','Automatic sweep','system','void_docket', v_row.reg_id,
        jsonb_build_object(
          'code', v_row.payment_code,
          'delegate', v_row.lead_name,
          'email', v_row.email,
          'amount', coalesce(v_row.payable_amount, v_row.total_amount, 0),
          'status_before', v_row.status,
          'reason', v_reason,
          'window_hours', v_hours,
          'team_name_released', nullif(btrim(coalesce(v_row.team_name, '')), ''),
          'automatic', true
        ));
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'dry_run', p_dry_run, 'hours', v_hours, 'count', v_count, 'dockets', v_rows);
end;
$function$;

revoke all on function public.sweep_stale_pending_dockets(integer, boolean, text) from public, anon, authenticated;
grant execute on function public.sweep_stale_pending_dockets(integer, boolean, text) to service_role;

-- The pre-p_reg_id overload was still lying around; a two-argument call could
-- pick it and skip the window. One function now.
drop function if exists public.sweep_stale_pending_dockets(integer, boolean);
