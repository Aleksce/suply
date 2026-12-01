-- Выполните этот SQL-скрипт в Supabase (SQL Editor -> New query)
-- Он обновит таблицы под товары внутри кейса с фото и статусами, заметки по товарам и базу поставщиков с поиском.

alter table public.cases
  add column if not exists priority text default 'Средний',
  add column if not exists deadline date,
  add column if not exists description text,
  add column if not exists manager_notes text;

create table if not exists public.case_items (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references public.cases(id) on delete cascade,
  name text not null,
  description text,
  quantity numeric default 1,
  target_price numeric default 0,
  currency text default 'USD',
  photo_url text,
  work_status text default 'Не приступал',
  supplier_notes text,
  quotes_notes text,
  chat_notes text,
  sort_order int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.case_items
  add column if not exists quantity numeric default 1,
  add column if not exists currency text default 'USD',
  add column if not exists photo_url text,
  add column if not exists work_status text default 'Не приступал',
  add column if not exists supplier_notes text,
  add column if not exists quotes_notes text,
  add column if not exists chat_notes text,
  add column if not exists sort_order int default 0;

alter table public.suppliers
  add column if not exists searched_items text,
  add column if not exists price_response text,
  add column if not exists supplier_notes text;

alter table public.files
  add column if not exists item_id uuid references public.case_items(id) on delete set null;

insert into storage.buckets (id, name, public)
values ('supplyflow-files', 'supplyflow-files', true)
on conflict (id) do update set public = true;

alter table public.case_items enable row level security;

drop policy if exists "auth_all_case_items" on public.case_items;
create policy "auth_all_case_items" on public.case_items
for all to authenticated using (true) with check (true);

drop policy if exists "storage_supplyflow_all" on storage.objects;
create policy "storage_supplyflow_all" on storage.objects
for all to authenticated using (bucket_id = 'supplyflow-files') with check (bucket_id = 'supplyflow-files');
