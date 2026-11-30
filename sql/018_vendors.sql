-- Shared vendors list (quotation + Settings). Run once in Supabase SQL editor.
-- Required so mobile and laptop share the same vendor list.

create table if not exists public.vendors (
  id text primary key,
  name text not null,
  legal_name text default '',
  location text default '',
  brands text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists vendors_name_idx on public.vendors (name);

alter table public.vendors enable row level security;

drop policy if exists "vendors_authenticated_all" on public.vendors;
create policy "vendors_authenticated_all"
  on public.vendors
  for all
  to authenticated
  using (true)
  with check (true);
