-- ====================================================================
-- YUKTI '27 — video submissions for Meltyrag and Riff Rumbles
-- ====================================================================
-- A delegate pays, the committee verifies the payment, and only then does the
-- upload box open on their docket. The file itself never touches Supabase: the
-- browser sends it straight to the committee's Drive folder through a small
-- Apps Script endpoint, because a 1 GB video does not fit Vercel's request
-- limit or Supabase free's 1 GB of storage.
--
-- This table is the record, not the file. It exists so the profile can say
-- "uploaded, 214 MB, 3 Jan" and the console can say which teams are still
-- missing theirs.
--
-- The delegate never sees a Drive link or a file id. Reading is through
-- my_video_submissions(), which returns size and date only; the console reads
-- the table itself under a committee policy.

create table if not exists public.video_submissions (
  id                uuid primary key default gen_random_uuid(),
  reg_id            text not null references public.registrations(reg_id) on delete cascade,
  event_id          text not null check (event_id in ('meltyrag', 'riff-rumbles')),
  team_name         text,
  file_name         text not null,
  drive_file_id     text not null,
  size_bytes        bigint not null check (size_bytes > 0 and size_bytes <= 1073741824),
  mime_type         text,
  uploaded_by       uuid,
  uploaded_by_email text,
  uploaded_at       timestamptz not null default now(),
  replaced_count    integer not null default 0,
  unique (reg_id, event_id)
);

create index if not exists video_submissions_event_idx on public.video_submissions (event_id);

alter table public.video_submissions enable row level security;

-- No delegate policy at all: a delegate cannot select this table, so a file id
-- cannot leak through a stray query in the browser. The console reads it.
drop policy if exists video_submissions_committee_read on public.video_submissions;
create policy video_submissions_committee_read
  on public.video_submissions
  for select
  to authenticated
  using (
    exists (
      select 1 from public.roles r
      where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        and r.is_active
        and r.role in ('super_admin', 'president', 'vice_president', 'treasurer', 'joint_treasurer', 'finance', 'events', 'operations', 'volunteer')
    )
  );

/* ── the delegate's own view: no ids, no links ─────────────────── */

create or replace function public.my_video_submissions()
returns table (
  reg_id      text,
  event_id    text,
  file_name   text,
  size_bytes  bigint,
  uploaded_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select v.reg_id, v.event_id, v.file_name, v.size_bytes, v.uploaded_at
    from public.video_submissions v
    join public.registrations r on r.reg_id = v.reg_id
   where lower(coalesce(r.email, '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

revoke all on function public.my_video_submissions() from public;
grant execute on function public.my_video_submissions() to authenticated;

/* ── recording an upload ───────────────────────────────────────── */

-- Called by the browser once the last chunk has landed in Drive. Everything it
-- checks is checked again server-side: the docket is the caller's, the payment
-- is verified, the event is on the docket, and the window is open.
create or replace function public.record_video_submission(
  p_reg_id        text,
  p_event_id      text,
  p_file_name     text,
  p_drive_file_id text,
  p_size_bytes    bigint,
  p_mime_type     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_reg   public.registrations;
  v_row   public.video_submissions;
begin
  if v_email = '' then
    raise exception 'Sign in again before uploading.';
  end if;

  if p_event_id not in ('meltyrag', 'riff-rumbles') then
    raise exception 'This event does not take a video.';
  end if;

  if p_size_bytes is null or p_size_bytes <= 0 or p_size_bytes > 1073741824 then
    raise exception 'The video must be 1 GB or smaller.';
  end if;

  if now() > timestamptz '2027-01-20 23:59:59+05:30' then
    raise exception 'The video window closed on 20 January.';
  end if;

  select * into v_reg
    from public.registrations
   where reg_id = p_reg_id
     and lower(coalesce(email, '')) = v_email;

  if v_reg.reg_id is null then
    raise exception 'That reference is not on your account.';
  end if;

  if coalesce(v_reg.status, '') <> 'Payment Verified & Confirmed' then
    raise exception 'The committee has not approved this payment yet.';
  end if;

  if not exists (
    select 1 from public.registration_items i
     where i.reg_id = p_reg_id and i.event_id = p_event_id
  ) then
    raise exception 'That event is not on this reference.';
  end if;

  insert into public.video_submissions
    (reg_id, event_id, team_name, file_name, drive_file_id, size_bytes, mime_type, uploaded_by, uploaded_by_email)
  values
    (p_reg_id, p_event_id, v_reg.team_name, p_file_name, p_drive_file_id, p_size_bytes, p_mime_type, auth.uid(), v_email)
  on conflict (reg_id, event_id) do update
    set file_name         = excluded.file_name,
        drive_file_id     = excluded.drive_file_id,
        size_bytes        = excluded.size_bytes,
        mime_type         = excluded.mime_type,
        uploaded_at       = now(),
        uploaded_by       = excluded.uploaded_by,
        uploaded_by_email = excluded.uploaded_by_email,
        replaced_count    = public.video_submissions.replaced_count + 1
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'reg_id', v_row.reg_id,
    'event_id', v_row.event_id,
    'file_name', v_row.file_name,
    'size_bytes', v_row.size_bytes,
    'uploaded_at', v_row.uploaded_at
  );
end;
$function$;

revoke all on function public.record_video_submission(text, text, text, text, bigint, text) from public;
grant execute on function public.record_video_submission(text, text, text, text, bigint, text) to authenticated;
