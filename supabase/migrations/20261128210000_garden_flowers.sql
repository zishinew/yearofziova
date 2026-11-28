-- Flowers that visitors draw and plant on the hill. Anyone can see the garden;
-- planting goes through the server, which checks the drawing, words and pace.
create table public.garden_flowers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  x real not null check (x >= 0 and x <= 1),
  depth real not null check (depth >= 0 and depth <= 1),
  drawing jsonb not null check (jsonb_typeof(drawing) = 'object' and pg_column_size(drawing) <= 65536),
  name text check (char_length(name) between 1 and 24),
  message text check (char_length(message) between 1 and 120),
  -- A keyed hash of the planter's network address, only used to pace planting.
  planter_hash text not null
);

create index garden_flowers_recent on public.garden_flowers (created_at desc);
create index garden_flowers_planter on public.garden_flowers (planter_hash, created_at desc);

alter table public.garden_flowers enable row level security;
revoke all on public.garden_flowers from anon, authenticated;
grant select (id, created_at, x, depth, drawing, name, message) on public.garden_flowers to anon, authenticated;
grant all on public.garden_flowers to service_role;
create policy "Anyone can see the garden" on public.garden_flowers for select to anon, authenticated using (true);
