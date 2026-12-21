-- YUKTI '27 — the coupon count is the docket's paid member count
--
-- The first cut summed each arena line's team size, which counts a team of
-- three entering three arenas as nine coupons. The rule he gave is simpler:
-- the count follows the paid members on the docket, and a docket that holds
-- only hackathon arenas gets none, because the hackathon has no token system.
--
-- So: does this docket hold any arena whose fee carries a coupon? If yes, one
-- coupon per paid member; if no, zero.
--
-- Safe to run twice.

create or replace function public.food_eligible(p_reg_id text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_members integer;
  v_any     boolean;
begin
  select greatest(1, coalesce(participants, 1)) into v_members
    from public.registrations where reg_id = p_reg_id;

  select coalesce(bool_or(coalesce(r.includes_coupon, true)), false)
    into v_any
    from public.registration_items i
    left join public.food_coupon_rules r on r.event_id = i.event_id
   where i.reg_id = p_reg_id;

  -- a docket with no line items carries its arena on the registration row
  if not exists (select 1 from public.registration_items i where i.reg_id = p_reg_id) then
    select coalesce(r.includes_coupon, true)
      into v_any
      from public.registrations g
      left join public.food_coupon_rules r on r.event_id = g.event_id
     where g.reg_id = p_reg_id;
  end if;

  return case when coalesce(v_any, false) then coalesce(v_members, 1) else 0 end;
end;
$function$;

revoke all on function public.food_eligible(text) from public;
grant execute on function public.food_eligible(text) to authenticated;
