-- TacticTap Supabase schema. Run in the Supabase SQL editor.
-- Also enable: Authentication → Providers → Email, and Authentication → Settings → "Allow anonymous sign-ins" (for Guest).

create table if not exists public.matches (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  game text not null check (game in ('chess','ludo','property-tycoon','cipher-grid','carrom')),
  mode text not null check (mode in ('ai','local','online')),
  ai_level smallint check (ai_level between 1 and 5),
  outcome text not null check (outcome in ('win','loss','draw','resigned','completed','abandoned')),
  winner text,
  duration_sec integer not null default 0,
  moves integer,
  score text,
  details jsonb,
  room_code text,
  created_at timestamptz not null default now()
);
create index if not exists matches_user_created_idx on public.matches (user_id, created_at desc);

create table if not exists public.saved_games (
  user_id uuid not null references auth.users (id) on delete cascade,
  game text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, game)
);

alter table public.matches enable row level security;
alter table public.saved_games enable row level security;

drop policy if exists "own matches" on public.matches;
create policy "own matches" on public.matches for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own saves" on public.saved_games;
create policy "own saves" on public.saved_games for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Realtime: rooms use Broadcast + Presence channels (no table needed).
