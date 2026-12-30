-- ====================================================================
-- YUKTI '27 — the pending sweep, with a window per kind of docket.
--
-- Two windows, both configurable in site_config:
--   sweep_hours_under_2000  (set to 12)  a docket at or below Rs 2,000 that is
--                                        still unpaid with no screenshot is
--                                        voided after this many hours;
--   sweep_hours_over_2000   (set to 48)  a docket above Rs 2,000 waits on the
--                                        committee's quotation, not on the
--                                        delegate, so it gets the longer window.
-- The clock starts at registrations.created_at in both cases.
--
-- The void takes the console's own path (status 'Voided', who and why on the
-- row, a console_audit entry as a system action) and releases the team name,
-- because taken_team_names() counts every docket whatever its status.
--
-- Each docket comes back with a 'kind' - 'payment' or 'quotation' - and the
-- hours that applied, so the mail can say the right thing: a quotation docket
-- was not waiting on the delegate's payment.
--
-- The old boolean switch (sweep_quotation_dockets) is gone: the over-2000
-- window replaces it.
-- ====================================================================

insert into public.site_config (key, value)
values ('sweep_hours_under_2000', '12')
on conflict (key) do nothing;

insert into public.site_config (key, value)
values ('sweep_hours_over_2000', '48')
on conflict (key) do nothing;

delete from public.site_config where key = 'sweep_quotation_dockets';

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
  v_small  numeric := coalesce(nullif(btrim(coalesce((select value from public.site_config where key = 'sweep_hours_under_2000'), '')), '')::numeric, 12);
  v_big    numeric := coalesce(nullif(btrim(coalesce((select value from public.site_config where key = 'sweep_hours_over_2000'), '')), '')::numeric, 48);
  v_row    public.registrations;
  v_rows   jsonb := '[]'::jsonb;
  v_count  integer := 0;
  v_kind   text;
  v_hours  numeric;
  v_amount numeric;
  v_reason text;
begin
  -- A window of zero or less would sweep everything at once; keep them sane.
  if v_small < 1 then v_small := 12; end if;
  if v_big < 1 then v_big := 48; end if;

  for v_row in
    select *
      from public.registrations r
     where coalesce(r.status, '') = 'Pending Payment'
       and coalesce(btrim(r.payment_proof_path), '') = ''
       and r.paid_at is null
       and r.created_at <= now() - make_interval(hours => (case
             when coalesce(r.payable_amount, r.total_amount, 0) > 2000 then v_big
             else v_small
           end)::integer)
       and (p_reg_id is null or r.reg_id = p_reg_id)
     order by r.created_at
     limit greatest(1, least(coalesce(p_limit, 200), 500))
     for update skip locked
  loop
    v_amount := coalesce(v_row.payable_amount, v_row.total_amount, 0);
    if v_amount > 2000 then
      v_kind  := 'quotation';
      v_hours := v_big;
      v_reason := format('Quotation request closed after %s hours without a payment', trim_scale(v_big)::text);
    else
      v_kind  := 'payment';
      v_hours := v_small;
      v_reason := format('No payment within %s hours of registering', trim_scale(v_small)::text);
    end if;

    v_count := v_count + 1;
    v_rows := v_rows || jsonb_build_object(
      'reg_id', v_row.reg_id,
      'code', v_row.payment_code,
      'name', v_row.lead_name,
      'email', v_row.email,
      'amount', v_amount,
      'kind', v_kind,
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
          'amount', v_amount,
          'status_before', v_row.status,
          'reason', v_reason,
          'kind', v_kind,
          'window_hours', v_hours,
          'team_name_released', nullif(btrim(coalesce(v_row.team_name, '')), ''),
          'automatic', true
        )
      );
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'dry_run', p_dry_run,
    'hours_under_2000', v_small,
    'hours_over_2000', v_big,
    'count', v_count,
    'dockets', v_rows
  );
end;
$function$;

revoke all on function public.sweep_stale_pending_dockets(integer, boolean, text) from public;
revoke all on function public.sweep_stale_pending_dockets(integer, boolean, text) from anon;
revoke all on function public.sweep_stale_pending_dockets(integer, boolean, text) from authenticated;
grant execute on function public.sweep_stale_pending_dockets(integer, boolean, text) to service_role;
