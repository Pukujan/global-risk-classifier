-- Optional Temporary Supabase Schema for Global Risk Guide
-- Paste into Supabase SQL Editor (Dashboard -> SQL Editor -> Run)

create table if not exists public.chat_sessions (
  id text primary key,
  title text not null,
  mode text not null default 'guest',
  selected_product_json jsonb,
  facts_json jsonb not null default '{}'::jsonb,
  selected_locations_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id text primary key,
  session_id text not null references public.chat_sessions(id) on delete cascade,
  role text not null,
  kind text not null default 'text',
  content text not null default '',
  payload_json jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_session_id on public.chat_messages(session_id, created_at);

create table if not exists public.certificates (
  id text primary key,
  session_id text not null references public.chat_sessions(id) on delete cascade,
  standard text not null,
  model_number text not null,
  issuer text not null,
  filename text not null,
  verified boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.bi_events (
  id text primary key,
  event_type text not null,
  session_id text,
  jurisdiction_id text,
  product_id text,
  outcome text,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.review_queue (
  id text primary key,
  session_id text not null,
  jurisdiction_id text not null,
  concept text not null,
  status text not null default 'pending',
  reason text not null default '',
  created_at timestamptz not null default now()
);
