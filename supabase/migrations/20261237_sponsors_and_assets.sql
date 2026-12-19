-- ====================================================================
-- YUKTI - sponsors and the share image, as data with uploads
--
-- Logos and the share image live in a public storage bucket, and the rows
-- point at them. The console uploads and reorders; the home page reads the
-- table. The shipped array stays as the fallback.
--
-- Safe to run twice.
-- ====================================================================

insert into storage.buckets (id, name, public)
values ('site-assets', 'site-assets', true)
on conflict (id) do update set public = true;

drop policy if exists site_assets_public_read on storage.objects;
create policy site_assets_public_read on storage.objects
  for select to anon, authenticated using (bucket_id = 'site-assets');

drop policy if exists site_assets_console_insert on storage.objects;
create policy site_assets_console_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'site-assets' and public.is_console_member());

drop policy if exists site_assets_console_update on storage.objects;
create policy site_assets_console_update on storage.objects
  for update to authenticated using (bucket_id = 'site-assets' and public.is_console_member());

drop policy if exists site_assets_console_delete on storage.objects;
create policy site_assets_console_delete on storage.objects
  for delete to authenticated using (bucket_id = 'site-assets' and public.is_console_member());

create table if not exists public.sponsors (
  id          text primary key,
  name        text not null,
  partner_type text default '',
  logo_url    text default '',
  tint        text default '',
  sort_order  integer not null default 0,
  archived    boolean not null default false,
  updated_by  text,
  updated_at  timestamptz not null default now()
);

alter table public.sponsors enable row level security;

drop policy if exists sponsors_public_read on public.sponsors;
create policy sponsors_public_read on public.sponsors
  for select to anon, authenticated using (true);

drop policy if exists sponsors_console_write on public.sponsors;
create policy sponsors_console_write on public.sponsors
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

insert into public.sponsors (id, name, partner_type, logo_url, tint, sort_order)
values
('thangamayil', 'Thangamayil', 'Gold Partner', '/sponsors/thangamayil.webp', '#F5D77F', 0),
('hdfc-credila', 'HDFC Credila', 'Education Loan Partner', '/sponsors/hdfc credilla.webp', '#FFF2A6', 1),
('bank-of-baroda', 'Bank of Baroda', 'Banking Partner', '/sponsors/bob.webp', '#C59B3C', 2),
('federal-bank', 'Federal Bank', 'Associate Partner', '/sponsors/federal.webp', '#FFF2A6', 3),
('state-bank-of-india', 'State Bank of India', 'Banking Partner', '/sponsors/sbi.webp', '#F5D77F', 4),
('pepsi', 'Pepsi', 'Beverage Partner', '/sponsors/pepsi.webp', '#FFF2A6', 5),
('red-taxi', 'Red Taxi', 'Mobility Partner', '/sponsors/red taxi.webp', '#F5D77F', 6),
('greenlight', 'Greenlight', 'Photography Partner', '/sponsors/greenlight.webp', '#C59B3C', 7),
('hotel-arasan-sapthagiri', 'Hotel Arasan Sapthagiri', 'Hospitality Partner', '/sponsors/hotel arasan saptagiri.webp', '#F5D77F', 8),
('tapl', 'TAPL', 'Corporate Sponsor', '/sponsors/tapl.webp', '#FFF2A6', 9),
('star-guru', 'Star Guru', 'Talent Partner', '/sponsors/starguru.webp', '#F5D77F', 10),
('ars-hta', 'ARS HTA', 'Logistics Partner', '/sponsors/ars hta.webp', '#C59B3C', 11),
('ramachandra', 'Ramachandra', 'Retail Partner', '/sponsors/ramachandra.webp', '#F5D77F', 12),
('anuj', 'Anuj', 'Merchandise Partner', '/sponsors/anuj.webp', '#FFF2A6', 13)
on conflict (id) do nothing;

-- The share image is part of the edition record.
alter table public.edition add column if not exists og_image_url text;
