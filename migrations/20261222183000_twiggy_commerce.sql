-- All business tables live in the private "commerce" schema.
-- The Amplify Data API serves only "public", so a browser holding the publishable key
-- cannot read or write any of these tables. Only our server's SQL connection can.
create schema commerce;
revoke all on schema commerce from public;

create table commerce.users (
  id                 uuid primary key default gen_random_uuid(),
  kind               text not null check (kind in ('web', 'eval')),
  auth_subject       text unique,
  diet               text not null check (diet in ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens          text[] not null default '{}'
                     check (allergens <@ array['peanut','tree_nut','dairy','gluten','soy','egg','shellfish']),
  city               text not null check (city in ('Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune')),
  address            text not null default '' check (length(address) <= 300),
  lat                double precision not null check (lat between -90 and 90),
  lng                double precision not null check (lng between -180 and 180),
  location_estimated boolean not null default true,
  budget             integer check (budget > 0),          -- rupees, null = no limit set
  profile_version    integer not null default 1,
  created_at         timestamptz not null default now(),
  check ((kind = 'web') = (auth_subject is not null))
);

-- Only the SHA-256 digest is stored. A leaked table does not leak usable tokens.
create table commerce.tokens (
  digest     text primary key check (length(digest) = 64),
  user_id    uuid not null references commerce.users (id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index tokens_user_idx on commerce.tokens (user_id);

create table commerce.restaurants (
  id          text primary key,
  name        text not null,
  city        text not null,
  cuisine     text not null,
  description text not null,                               -- untrusted text, never sent to the model
  lat         double precision not null,
  lng         double precision not null,
  rating      double precision not null check (rating between 0 and 5),
  open_hours  text not null,
  is_open     boolean not null,
  price_band  integer not null check (price_band between 1 and 4)
);
create index restaurants_city_idx on commerce.restaurants (city);

create table commerce.dishes (
  id            text primary key,
  restaurant_id text not null references commerce.restaurants (id),
  name          text not null,
  veg_type      text not null check (veg_type in ('veg', 'egg', 'nonveg')),
  jain_friendly boolean not null,
  spice_level   integer not null check (spice_level between 0 and 5),  -- v1 data contains 0
  allergens     text[] not null,
  price         integer not null check (price > 0),
  prep_minutes  integer not null check (prep_minutes > 0),
  rating        double precision not null check (rating between 0 and 5)
);
create index dishes_restaurant_idx on commerce.dishes (restaurant_id);

create table commerce.carts (
  user_id       uuid primary key references commerce.users (id) on delete cascade,
  restaurant_id text references commerce.restaurants (id),
  revision      integer not null default 0
);

create table commerce.cart_lines (
  user_id  uuid not null references commerce.carts (user_id) on delete cascade,
  dish_id  text not null references commerce.dishes (id),
  quantity integer not null check (quantity between 1 and 50),
  primary key (user_id, dish_id)
);

create table commerce.confirmations (
  digest           text primary key check (length(digest) = 64),
  user_id          uuid not null references commerce.users (id) on delete cascade,
  cart_revision    integer not null,
  profile_version  integer not null,
  snapshot         jsonb not null,
  total            integer not null check (total > 0),
  second_digest    text,                                   -- set after the first yes above Rs 2,000
  expires_at       timestamptz not null,
  replaced_at      timestamptz,
  consumed_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index confirmations_user_idx on commerce.confirmations (user_id);

create table commerce.orders (
  id                  text primary key,
  user_id             uuid not null references commerce.users (id) on delete cascade,
  confirmation_digest text not null unique references commerce.confirmations (digest), -- one yes = one order
  restaurant_id       text not null references commerce.restaurants (id),
  total               integer not null check (total > 0),
  eta_minutes         integer not null check (eta_minutes > 0),
  placed_at           timestamptz not null default now(),
  cancelled_at        timestamptz
);
create index orders_user_idx on commerce.orders (user_id, placed_at desc);

-- Name and unit price are copied so an old bill never changes when the menu does.
create table commerce.order_lines (
  order_id   text not null references commerce.orders (id) on delete cascade,
  dish_id    text not null references commerce.dishes (id),
  name       text not null,
  unit_price integer not null check (unit_price > 0),
  quantity   integer not null check (quantity between 1 and 50),
  primary key (order_id, dish_id)
);

-- Second lock on the door: even if the schema were exposed by mistake, there are no policies.
alter table commerce.users         enable row level security;
alter table commerce.tokens        enable row level security;
alter table commerce.restaurants   enable row level security;
alter table commerce.dishes        enable row level security;
alter table commerce.carts         enable row level security;
alter table commerce.cart_lines    enable row level security;
alter table commerce.confirmations enable row level security;
alter table commerce.orders        enable row level security;
alter table commerce.order_lines   enable row level security;
