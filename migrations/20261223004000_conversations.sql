-- One row per chat. "state" holds limits, dishes already shown, the bill waiting for a yes, and a short history.
create table commerce.conversations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references commerce.users (id) on delete cascade,
  state      jsonb not null,
  busy_until timestamptz,                              -- set while one message is being answered
  updated_at timestamptz not null default now()
);
create index conversations_user_idx on commerce.conversations (user_id, updated_at desc);
alter table commerce.conversations enable row level security;
