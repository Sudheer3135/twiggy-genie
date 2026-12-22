-- Counts requests per key in one-minute windows. Shared by all server processes.
create table commerce.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  count        integer not null,
  primary key (key, window_start)
);
create index rate_limits_window_idx on commerce.rate_limits (window_start);
alter table commerce.rate_limits enable row level security;
