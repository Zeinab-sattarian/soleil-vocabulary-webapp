-- Run this in the Supabase SQL editor.
create table if not exists public.words (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.words enable row level security;
create policy "Users can read their own words" on public.words for select using (auth.uid() = user_id);
create policy "Users can insert their own words" on public.words for insert with check (auth.uid() = user_id);
create policy "Users can update their own words" on public.words for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their own words" on public.words for delete using (auth.uid() = user_id);
create index if not exists words_user_id_idx on public.words(user_id);
