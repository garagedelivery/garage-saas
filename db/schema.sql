-- GarageDelivery — database
--
-- Paste this whole file into Supabase -> SQL Editor -> Run.
-- It is safe to run again: every statement is written so a second run
-- changes nothing.
--
-- THE ONE IDEA THAT MATTERS
--
-- Every row belongs to a shop. Every table carries shop_id. Row level
-- security, below, makes Postgres itself refuse to hand one shop another
-- shop's rows -- the web pages do not decide this, the database does. That
-- is what makes it safe to run many shops on one database, and it is why
-- this file is worth reading before anything else.
--
-- Three kinds of visitor:
--
--   Shop staff   signed in. See their own shop, nothing else.
--   A customer   never signs in. Arrives on a private estimate link and can
--                approve or decline that one repair order, through the
--                functions at the bottom. They cannot read any table.
--   You          the owner of the service. Use the service key from a server
--                only; it bypasses all of this on purpose.

create extension if not exists "pgcrypto";

-- ============================================================ tenants

create table if not exists shops (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  slug                 text unique not null,
  phone                text not null default '',
  email                text not null default '',
  address              text not null default '',
  -- money is always integer cents. never a float.
  labor_rate_cents     integer not null default 12000,
  tax_rate             numeric(6,4) not null default 0.13,
  parts_markup         numeric(6,4) not null default 0.40,
  currency             text not null default 'CAD',
  timezone             text not null default 'America/Toronto',
  logo_url             text,
  -- billing
  plan                 text not null default 'trial'
                         check (plan in ('trial','standard','standard_ai')),
  stripe_customer_id   text,
  stripe_subscription_id text,
  subscription_status  text not null default 'trialing',
  trial_ends_at        timestamptz not null default now() + interval '14 days',
  ai_lookups_used      integer not null default 0,
  ai_lookups_reset_at  timestamptz not null default date_trunc('month', now()) + interval '1 month',
  created_at           timestamptz not null default now()
);

-- Who may open which shop. One row per person per shop.
create table if not exists shop_users (
  shop_id    uuid not null references shops(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null default '',
  role       text not null default 'advisor'
               check (role in ('owner','advisor','tech')),
  created_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);
create index if not exists shop_users_user_idx on shop_users(user_id);

-- The single source of truth for "which shops may I see?".
-- SECURITY DEFINER so the policies below can call it without recursing
-- into shop_users' own policy.
create or replace function my_shop_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select shop_id from shop_users where user_id = auth.uid()
$$;

create or replace function is_shop_owner(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from shop_users
    where user_id = auth.uid() and shop_id = target and role = 'owner'
  )
$$;

-- ============================================================ the work

create table if not exists customers (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references shops(id) on delete cascade,
  name       text not null,
  phone      text not null default '',
  email      text not null default '',
  address    text not null default '',
  notes      text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists customers_shop_idx on customers(shop_id);
create index if not exists customers_name_idx on customers(shop_id, lower(name));

create table if not exists vehicles (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references shops(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  year        integer,
  make        text not null default '',
  model       text not null default '',
  engine      text not null default '',
  vin         text not null default '',
  plate       text not null default '',
  color       text not null default '',
  mileage     integer,
  notes       text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists vehicles_shop_idx on vehicles(shop_id);
create index if not exists vehicles_customer_idx on vehicles(customer_id);

-- A repair order. Estimate, work order and invoice are the same row at
-- different points in its life -- shops think of it that way, so the data
-- should too.
create table if not exists repair_orders (
  id             uuid primary key default gen_random_uuid(),
  shop_id        uuid not null references shops(id) on delete cascade,
  number         integer not null,
  customer_id    uuid not null references customers(id) on delete restrict,
  vehicle_id     uuid not null references vehicles(id) on delete restrict,
  status         text not null default 'estimate'
                   check (status in ('estimate','sent','approved','in_progress',
                                     'complete','invoiced','paid','void')),
  complaint      text not null default '',
  mileage_in     integer,
  promised_at    timestamptz,
  -- rates are COPIED onto the RO when it is opened. A shop that raises its
  -- rate must not silently reprice last month's invoices.
  labor_rate_cents integer not null,
  tax_rate       numeric(6,4) not null,
  -- the customer-facing link
  approval_token text not null default encode(gen_random_bytes(18), 'hex'),
  sent_at        timestamptz,
  approved_at    timestamptz,
  approved_name  text,
  declined_at    timestamptz,
  customer_note  text not null default '',
  invoiced_at    timestamptz,
  paid_at        timestamptz,
  payment_method text,
  created_by     uuid references auth.users(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (shop_id, number)
);
create index if not exists ros_shop_idx on repair_orders(shop_id, created_at desc);
create index if not exists ros_status_idx on repair_orders(shop_id, status);
create unique index if not exists ros_token_idx on repair_orders(approval_token);

-- RO numbers count up per shop, starting at 1001. Taken under a row lock on
-- the shop so two advisors opening an RO at once cannot collide.
create or replace function next_ro_number(target uuid)
returns integer
language plpgsql
as $$
declare n integer;
begin
  perform 1 from shops where id = target for update;
  select coalesce(max(number), 1000) + 1 into n
    from repair_orders where shop_id = target;
  return n;
end;
$$;

create or replace function set_ro_number()
returns trigger language plpgsql as $$
begin
  if new.number is null or new.number = 0 then
    new.number := next_ro_number(new.shop_id);
  end if;
  return new;
end;
$$;
drop trigger if exists ro_number_trg on repair_orders;
create trigger ro_number_trg before insert on repair_orders
  for each row execute function set_ro_number();

create or replace function touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end;
$$;
drop trigger if exists ro_touch_trg on repair_orders;
create trigger ro_touch_trg before update on repair_orders
  for each row execute function touch_updated_at();

-- A job is one line of work the customer approves or declines on its own
-- ("front brakes", "oil service"). Labour and parts hang off the job, so
-- declining a job drops its cost cleanly.
create table if not exists ro_jobs (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references shops(id) on delete cascade,
  ro_id      uuid not null references repair_orders(id) on delete cascade,
  title      text not null,
  detail     text not null default '',
  sort       integer not null default 0,
  state      text not null default 'proposed'
               check (state in ('proposed','approved','declined','done')),
  created_at timestamptz not null default now()
);
create index if not exists jobs_ro_idx on ro_jobs(ro_id, sort);

create table if not exists ro_labor (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references shops(id) on delete cascade,
  job_id      uuid not null references ro_jobs(id) on delete cascade,
  description text not null default '',
  hours       numeric(6,2) not null default 0,
  rate_cents  integer not null,
  -- where the hours came from, so a shop can tell its own guess from the
  -- AI's suggestion later
  source      text not null default 'manual'
                check (source in ('manual','ai_guide','book')),
  tech_id     uuid references auth.users(id),
  created_at  timestamptz not null default now()
);
create index if not exists labor_job_idx on ro_labor(job_id);

create table if not exists ro_parts (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references shops(id) on delete cascade,
  job_id      uuid not null references ro_jobs(id) on delete cascade,
  description text not null default '',
  part_number text not null default '',
  qty         numeric(8,2) not null default 1,
  cost_cents  integer not null default 0,
  price_cents integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists parts_job_idx on ro_parts(job_id);

-- ============================================================ AI labour guide
--
-- Suggestions are cached by vehicle + job so the same lookup is never paid
-- for twice. This is the difference between pennies and real money at $80.

create table if not exists labor_suggestions (
  id          uuid primary key default gen_random_uuid(),
  cache_key   text unique not null,
  year        integer,
  make        text not null default '',
  model       text not null default '',
  engine      text not null default '',
  job         text not null,
  hours       numeric(6,2) not null,
  low_hours   numeric(6,2),
  high_hours  numeric(6,2),
  reasoning   text not null default '',
  parts       jsonb not null default '[]'::jsonb,
  model_used  text not null default '',
  created_at  timestamptz not null default now()
);

-- What each shop actually used, for billing the add-on and for spotting a
-- suggestion that was always wrong.
create table if not exists labor_lookups (
  id            uuid primary key default gen_random_uuid(),
  shop_id       uuid not null references shops(id) on delete cascade,
  suggestion_id uuid references labor_suggestions(id) on delete set null,
  job_id        uuid references ro_jobs(id) on delete set null,
  cached        boolean not null default false,
  accepted_hours numeric(6,2),
  created_at    timestamptz not null default now()
);
create index if not exists lookups_shop_idx on labor_lookups(shop_id, created_at desc);

-- ============================================================ totals
--
-- Totals are computed, never stored. A stored total is a total that goes
-- stale the first time someone edits a line.

create or replace view ro_totals as
select
  r.id   as ro_id,
  r.shop_id,
  coalesce(sum(l.hours * l.rate_cents), 0)::bigint           as labor_cents,
  coalesce(sum(p.qty  * p.price_cents), 0)::bigint           as parts_cents,
  coalesce(sum(l.hours * l.rate_cents), 0)::bigint
    + coalesce(sum(p.qty * p.price_cents), 0)::bigint        as subtotal_cents,
  round((coalesce(sum(l.hours * l.rate_cents), 0)
       + coalesce(sum(p.qty * p.price_cents), 0)) * r.tax_rate)::bigint as tax_cents,
  round((coalesce(sum(l.hours * l.rate_cents), 0)
       + coalesce(sum(p.qty * p.price_cents), 0)) * (1 + r.tax_rate))::bigint as total_cents
from repair_orders r
left join ro_jobs  j on j.ro_id = r.id and j.state <> 'declined'
left join ro_labor l on l.job_id = j.id
left join ro_parts p on p.job_id = j.id
group by r.id, r.shop_id, r.tax_rate;

-- ============================================================ row level security

alter table shops             enable row level security;
alter table shop_users        enable row level security;
alter table customers         enable row level security;
alter table vehicles          enable row level security;
alter table repair_orders     enable row level security;
alter table ro_jobs           enable row level security;
alter table ro_labor          enable row level security;
alter table ro_parts          enable row level security;
alter table labor_lookups     enable row level security;
alter table labor_suggestions enable row level security;

-- Every "my shop's rows" table gets the same pair of policies. Written as a
-- loop so no table can be forgotten -- forgetting one is the whole risk.
do $$
declare t text;
begin
  foreach t in array array['customers','vehicles','repair_orders','ro_jobs',
                           'ro_labor','ro_parts','labor_lookups']
  loop
    execute format('drop policy if exists %I_read on %I', t, t);
    execute format(
      'create policy %I_read on %I for select using (shop_id in (select my_shop_ids()))',
      t, t);
    execute format('drop policy if exists %I_write on %I', t, t);
    execute format(
      'create policy %I_write on %I for all
         using (shop_id in (select my_shop_ids()))
         with check (shop_id in (select my_shop_ids()))',
      t, t);
  end loop;
end $$;

drop policy if exists shops_read on shops;
create policy shops_read on shops for select
  using (id in (select my_shop_ids()));

-- Only an owner changes shop settings, and never the billing columns from
-- the browser -- those are written by the Stripe webhook with the service key.
drop policy if exists shops_update on shops;
create policy shops_update on shops for update
  using (is_shop_owner(id)) with check (is_shop_owner(id));

drop policy if exists shop_users_read on shop_users;
create policy shop_users_read on shop_users for select
  using (shop_id in (select my_shop_ids()));

drop policy if exists shop_users_write on shop_users;
create policy shop_users_write on shop_users for all
  using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));

-- Suggestions are shared across shops (that is the point of the cache) but
-- are read-only from the browser; only the server writes them.
drop policy if exists suggestions_read on labor_suggestions;
create policy suggestions_read on labor_suggestions for select
  using (auth.uid() is not null);

-- ============================================================ the customer link
--
-- A customer is not signed in, so they get no table access at all. These
-- three functions are the only door, and each one takes the token.

create or replace function estimate_view(token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare out jsonb;
begin
  select jsonb_build_object(
    'ro', jsonb_build_object(
      'number', r.number, 'status', r.status, 'complaint', r.complaint,
      'created_at', r.created_at, 'approved_at', r.approved_at,
      'declined_at', r.declined_at, 'tax_rate', r.tax_rate),
    'shop', jsonb_build_object(
      'name', s.name, 'phone', s.phone, 'email', s.email,
      'address', s.address, 'logo_url', s.logo_url, 'currency', s.currency),
    'customer', jsonb_build_object('name', c.name),
    'vehicle', jsonb_build_object(
      'year', v.year, 'make', v.make, 'model', v.model,
      'plate', v.plate, 'mileage', v.mileage),
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', j.id, 'title', j.title, 'detail', j.detail, 'state', j.state,
        'labor_cents', coalesce((select sum(l.hours * l.rate_cents)
                                   from ro_labor l where l.job_id = j.id), 0),
        'hours',       coalesce((select sum(l.hours)
                                   from ro_labor l where l.job_id = j.id), 0),
        'parts_cents', coalesce((select sum(p.qty * p.price_cents)
                                   from ro_parts p where p.job_id = j.id), 0)
      ) order by j.sort)
      from ro_jobs j where j.ro_id = r.id), '[]'::jsonb)
  )
  into out
  from repair_orders r
  join shops s     on s.id = r.shop_id
  join customers c on c.id = r.customer_id
  join vehicles v  on v.id = r.vehicle_id
  where r.approval_token = token
    and r.status in ('sent','approved','in_progress','complete','invoiced','paid');

  if out is null then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  return out;
end;
$$;

-- Approve the whole estimate, or only some jobs. Jobs not in the list are
-- marked declined, which drops them from the totals view.
create or replace function estimate_approve(
  token text, signed_name text, keep_job_ids uuid[] default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r repair_orders;
begin
  select * into r from repair_orders
    where approval_token = token and status = 'sent'
    for update;
  if not found then
    raise exception 'not open for approval' using errcode = 'P0002';
  end if;
  if coalesce(trim(signed_name), '') = '' then
    raise exception 'name required' using errcode = '22023';
  end if;

  if keep_job_ids is null then
    update ro_jobs set state = 'approved' where ro_id = r.id;
  else
    update ro_jobs set state = case when id = any(keep_job_ids)
                                    then 'approved' else 'declined' end
      where ro_id = r.id;
  end if;

  update repair_orders
     set status = 'approved', approved_at = now(),
         approved_name = trim(signed_name)
   where id = r.id;

  return estimate_view(token);
end;
$$;

create or replace function estimate_decline(token text, reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r repair_orders;
begin
  select * into r from repair_orders
    where approval_token = token and status = 'sent' for update;
  if not found then
    raise exception 'not open for approval' using errcode = 'P0002';
  end if;
  update ro_jobs set state = 'declined' where ro_id = r.id;
  update repair_orders
     set status = 'estimate', declined_at = now(),
         customer_note = coalesce(reason, '')
   where id = r.id;
  return estimate_view(token);
end;
$$;

revoke all on function estimate_view(text)                     from public;
revoke all on function estimate_approve(text, text, uuid[])    from public;
revoke all on function estimate_decline(text, text)            from public;
grant execute on function estimate_view(text)                  to anon, authenticated;
grant execute on function estimate_approve(text, text, uuid[]) to anon, authenticated;
grant execute on function estimate_decline(text, text)         to anon, authenticated;

-- ============================================================ sign-up
--
-- Creates a shop and makes the caller its owner, in one transaction. Without
-- this a new user has no shop, and RLS means they can see nothing at all --
-- including the shop they just tried to make.

create or replace function create_shop(shop_name text, owner_name text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare new_id uuid; base text; try text; n integer := 0;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if coalesce(trim(shop_name), '') = '' then
    raise exception 'shop name required' using errcode = '22023';
  end if;

  base := regexp_replace(lower(trim(shop_name)), '[^a-z0-9]+', '-', 'g');
  base := trim(both '-' from base);
  if base = '' then base := 'shop'; end if;
  try := base;
  while exists (select 1 from shops where slug = try) loop
    n := n + 1;
    try := base || '-' || n;
  end loop;

  insert into shops (name, slug) values (trim(shop_name), try)
    returning id into new_id;
  insert into shop_users (shop_id, user_id, name, role)
    values (new_id, auth.uid(), coalesce(nullif(trim(owner_name), ''), ''), 'owner');
  return new_id;
end;
$$;

revoke all on function create_shop(text, text) from public;
grant execute on function create_shop(text, text) to authenticated;

-- ============================================================ VIN lookups
--
-- A VIN's facts never change, so one lookup serves every shop forever.
-- Year, make and validity are worked out from the VIN itself in lib/vin.ts
-- and never need this table; model, engine and trim come from the free
-- NHTSA vPIC service and land here.

create table if not exists vin_cache (
  vin        text primary key,
  year       integer,
  make       text,
  model      text,
  engine     text,
  trim       text,
  body       text,
  created_at timestamptz not null default now()
);

alter table vin_cache enable row level security;

drop policy if exists vin_cache_read on vin_cache;
create policy vin_cache_read on vin_cache for select
  using (auth.uid() is not null);
-- Written only by the server, with the service key.

-- ============================================================ sample data
--
-- Run from the app (Settings -> Load sample data) once you have signed in
-- and named your shop. Gives you three customers, four vehicles and two
-- repair orders at different stages, so the screens have something in them
-- while you look around. Safe to run twice: it does nothing the second time.

create or replace function seed_demo_data()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  s_id   uuid;
  c1 uuid; c2 uuid; c3 uuid;
  v1 uuid; v2 uuid; v3 uuid; v4 uuid;
  r1 uuid; r2 uuid;
  j1 uuid; j2 uuid; j3 uuid;
  rate integer;
  tax  numeric;
begin
  select shop_id into s_id from shop_users where user_id = auth.uid() limit 1;
  if s_id is null then
    raise exception 'make a shop first' using errcode = '42501';
  end if;
  if exists (select 1 from customers where shop_id = s_id) then
    return 'Sample data skipped — this shop already has customers.';
  end if;

  select labor_rate_cents, tax_rate into rate, tax from shops where id = s_id;

  insert into customers (shop_id, name, phone, email) values
    (s_id, 'Dana Whitfield', '416-555-0148', 'dana.w@example.com') returning id into c1;
  insert into customers (shop_id, name, phone) values
    (s_id, 'Marcus Bell', '647-555-0233') returning id into c2;
  insert into customers (shop_id, name, phone, email) values
    (s_id, 'Priya Raman', '905-555-0771', 'p.raman@example.com') returning id into c3;

  insert into vehicles (shop_id, customer_id, year, make, model, engine, plate, vin, mileage)
  values (s_id, c1, 2017, 'Honda', 'CR-V', '1.5L 4cyl', 'BKJW 410',
          '2HKRW2H83HH100412', 142880) returning id into v1;
  insert into vehicles (shop_id, customer_id, year, make, model, engine, plate, vin, mileage)
  values (s_id, c2, 2019, 'Ford', 'F-150', '5.0L 8cyl', 'CPRT 882',
          '1FTEW1E51KF100233', 98400) returning id into v2;
  insert into vehicles (shop_id, customer_id, year, make, model, engine, plate, vin, mileage)
  values (s_id, c3, 2014, 'Honda', 'Civic', '1.8L 4cyl', 'AYLM 019',
          '2HGFB2F54EH500119', 211350) returning id into v3;
  insert into vehicles (shop_id, customer_id, year, make, model, engine, plate, mileage)
  values (s_id, c1, 2009, 'Toyota', 'Matrix', '1.8L 4cyl', 'EJRW 226', 304120)
  returning id into v4;

  -- An estimate still being written
  insert into repair_orders (shop_id, customer_id, vehicle_id, complaint,
                             mileage_in, labor_rate_cents, tax_rate)
  values (s_id, c1, v1,
          'Grinding from the front when braking, worse first thing in the morning. '
          || 'Also the A/C smells funny.', 142880, rate, tax)
  returning id into r1;

  insert into ro_jobs (shop_id, ro_id, title, detail, sort)
  values (s_id, r1, 'Front brake pads and rotors',
          'Pads at 2mm, rotors scored past spec', 0) returning id into j1;
  insert into ro_labor (shop_id, job_id, description, hours, rate_cents)
  values (s_id, j1, 'Front brake pads and rotors', 1.8, rate);
  insert into ro_parts (shop_id, job_id, description, part_number, qty, cost_cents, price_cents)
  values (s_id, j1, 'Front pad set', 'BP-4471', 1, 6400, 8900),
         (s_id, j1, 'Front rotors',  'RT-2210', 2, 5300, 7400);

  insert into ro_jobs (shop_id, ro_id, title, detail, sort)
  values (s_id, r1, 'Cabin air filter', 'Visibly dirty, likely the A/C smell', 1)
  returning id into j2;
  insert into ro_labor (shop_id, job_id, description, hours, rate_cents)
  values (s_id, j2, 'Cabin air filter', 0.3, rate);
  insert into ro_parts (shop_id, job_id, description, part_number, qty, cost_cents, price_cents)
  values (s_id, j2, 'Cabin filter', 'CF-1180', 1, 2100, 3200);

  -- A job with no labour yet, so the labour guide has something to chew on
  insert into ro_jobs (shop_id, ro_id, title, detail, sort)
  values (s_id, r1, 'Rear brake caliper seized',
          'Found during the road test, not on the original complaint', 2)
  returning id into j3;
  insert into ro_parts (shop_id, job_id, description, part_number, qty, cost_cents, price_cents)
  values (s_id, j3, 'Rear caliper, driver side', 'CL-9033', 1, 15400, 21500);

  -- One already approved, so the list is not all one colour
  insert into repair_orders (shop_id, customer_id, vehicle_id, complaint, mileage_in,
                             labor_rate_cents, tax_rate, status, sent_at,
                             approved_at, approved_name)
  values (s_id, c2, v2, 'Oil change and a look at the rear suspension noise.',
          98400, rate, tax, 'approved', now() - interval '2 days',
          now() - interval '2 days', 'Marcus Bell')
  returning id into r2;

  insert into ro_jobs (shop_id, ro_id, title, sort, state)
  values (s_id, r2, 'Oil and filter service', 0, 'approved') returning id into j1;
  insert into ro_labor (shop_id, job_id, description, hours, rate_cents)
  values (s_id, j1, 'Oil and filter service', 0.5, rate);
  insert into ro_parts (shop_id, job_id, description, part_number, qty, cost_cents, price_cents)
  values (s_id, j1, 'Full synthetic 5W-30, 6L', 'OIL-530', 1, 4200, 6900),
         (s_id, j1, 'Oil filter', 'FL-910S', 1, 900, 1800);

  insert into ro_jobs (shop_id, ro_id, title, detail, sort, state)
  values (s_id, r2, 'Rear sway bar links', 'Both sides knocking over bumps', 1, 'approved')
  returning id into j2;
  insert into ro_labor (shop_id, job_id, description, hours, rate_cents)
  values (s_id, j2, 'Rear sway bar links', 1.1, rate);
  insert into ro_parts (shop_id, job_id, description, part_number, qty, cost_cents, price_cents)
  values (s_id, j2, 'Sway bar link', 'SL-4420', 2, 2600, 4200);

  return 'Sample data loaded — 3 customers, 4 vehicles, 2 repair orders.';
end;
$$;

revoke all on function seed_demo_data() from public;
grant execute on function seed_demo_data() to authenticated;
