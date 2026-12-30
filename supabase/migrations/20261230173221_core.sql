-- Home Field Advantage: core tables, access rules and redemption logic.
-- Payments are not included. Until Stripe is added, only a school admin can issue a pass.

create schema if not exists app;

-- ---------- Tables ----------
create table public.platform_admins (
  email text primary key check (email = lower(email))
);

create table public.schools (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  mascot text not null,
  town text,
  colors jsonb not null default '{}',
  pass_price_cents int not null default 2500 check (pass_price_cents >= 0),
  season_name text not null default '2026–27',
  season_ends date not null default '2027-08-31',
  time_zone text not null default 'America/Chicago',
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  school_id text not null references public.schools on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  icon text,
  goal_passes int not null default 60 check (goal_passes > 0),
  colors jsonb,
  sort int not null default 0,
  unique (school_id, slug),
  unique (id, school_id)
);

-- Who can sign in as staff. A coach row names one team; an admin row names none.
create table public.school_staff (
  id uuid primary key default gen_random_uuid(),
  school_id text not null references public.schools on delete cascade,
  team_id uuid,
  email text not null check (email = lower(email)),
  name text,
  role text not null check (role in ('admin','coach')),
  created_at timestamptz not null default now(),
  foreign key (team_id, school_id) references public.teams (id, school_id) on delete cascade,
  check ((role = 'coach') = (team_id is not null)),
  unique nulls not distinct (school_id, team_id, email)
);

-- Students. Staff see the full row; the public only sees public_players below.
create table public.players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  jersey text not null check (jersey ~ '^[0-9]{1,3}$'),
  name text not null,
  active boolean not null default true,
  unique (id, team_id)
);
create unique index players_active_jersey on public.players (team_id, jersey) where active;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  school_id text not null references public.schools on delete cascade,
  name text not null,
  category text not null check (category in ('Food','Fun','Shopping','Services')),
  address text,
  color text,
  status text not null default 'invited' check (status in ('invited','live','closed')),
  paused_until date,
  created_at timestamptz not null default now(),
  unique (id, school_id)
);

create table public.business_contacts (
  business_id uuid not null references public.businesses on delete cascade,
  email text not null check (email = lower(email)),
  name text,
  phone text,
  primary key (business_id, email)
);

create table public.business_contracts (
  business_id uuid primary key references public.businesses on delete cascade,
  level text not null,
  ends date not null,
  file_path text
);

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  deal text not null check (length(trim(deal)) between 1 and 200),
  use_limit text not null default 'monthly' check (use_limit in ('once','monthly','unlimited')),
  fine_print text not null default '',
  value_cents int not null default 0 check (value_cents >= 0),
  team_ids uuid[],                       -- null means every team at the school
  status text not null default 'pending' check (status in ('pending','live','removed')),
  created_at timestamptz not null default now(),
  check (team_ids is null or cardinality(team_ids) > 0)
);

create table public.deal_changes (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals on delete cascade,
  remove boolean not null default false,
  deal text,
  use_limit text check (use_limit in ('once','monthly','unlimited')),
  team_ids uuid[],
  requested_at timestamptz not null default now(),
  unique (deal_id)
);

create table public.passes (
  id uuid primary key default gen_random_uuid(),
  school_id text not null references public.schools,
  pass_no int not null,
  team_id uuid not null,
  player_id uuid,
  holder_name text not null,
  holder_email text not null check (holder_email = lower(holder_email)),
  amount_cents int not null check (amount_cents >= 0),
  source text not null default 'manual' check (source in ('manual','stripe')),
  ends date not null,
  status text not null default 'active' check (status in ('active','cancelled')),
  member_name text,
  member_email text check (member_email = lower(member_email) and member_email <> holder_email),
  member_changes int not null default 0,
  created_at timestamptz not null default now(),
  foreign key (team_id, school_id) references public.teams (id, school_id),
  foreign key (player_id, team_id) references public.players (id, team_id),
  unique (school_id, pass_no)
);
create index passes_holder on public.passes (holder_email);
create index passes_member on public.passes (member_email);
create index passes_team on public.passes (team_id);

create table public.redemptions (
  id uuid primary key default gen_random_uuid(),
  pass_id uuid not null references public.passes,
  deal_id uuid not null references public.deals,
  redeemed_at timestamptz not null default now(),
  redeemed_by text not null,
  undone_at timestamptz,
  undone_reason text
);
create index redemptions_pass_deal on public.redemptions (pass_id, deal_id);
create index redemptions_deal on public.redemptions (deal_id);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  event_date date not null,
  event_time time,
  opponent text not null,
  home_away text check (home_away in ('Home','Away','Neutral')),
  event_type text not null default 'Game',
  location text,
  result text,
  notes text
);
create index events_team_date on public.events (team_id, event_date);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  contact text not null check (length(contact) between 3 and 200),
  school text check (length(school) <= 200),
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  school_id text not null references public.schools on delete cascade,
  pass_id uuid references public.passes,
  actor text not null,
  action text not null,
  at timestamptz not null default now()
);

-- ---------- Who is asking ----------
create function app.email() returns text language sql stable set search_path = '' as
$$ select lower(nullif(auth.jwt() ->> 'email', '')) $$;

create function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.platform_admins where email = app.email()) $$;

create function app.is_admin(p_school text) returns boolean
language sql stable security definer set search_path = '' as
$$ select app.is_platform_admin() or exists (
     select 1 from public.school_staff
     where school_id = p_school and role = 'admin' and email = app.email()) $$;

create function app.team_school(p_team uuid) returns text
language sql stable security definer set search_path = '' as
$$ select school_id from public.teams where id = p_team $$;

create function app.can_run_team(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select app.is_admin(app.team_school(p_team)) or exists (
     select 1 from public.school_staff
     where team_id = p_team and role = 'coach' and email = app.email()) $$;

create function app.business_school(p_business uuid) returns text
language sql stable security definer set search_path = '' as
$$ select school_id from public.businesses where id = p_business $$;

create function app.owns_business(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.business_contacts
     where business_id = p_business and email = app.email()) $$;

create function app.is_published(p_school text) returns boolean
language sql stable security definer set search_path = '' as
$$ select coalesce((select published from public.schools where id = p_school), false) $$;

create function app.deal_business(p_deal uuid) returns uuid
language sql stable security definer set search_path = '' as
$$ select business_id from public.deals where id = p_deal $$;

create function app.uses_pass(p_pass uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.passes
     where id = p_pass and app.email() in (holder_email, member_email)) $$;

-- ---------- Row access ----------
alter table public.platform_admins    enable row level security;
alter table public.schools            enable row level security;
alter table public.teams              enable row level security;
alter table public.school_staff       enable row level security;
alter table public.players            enable row level security;
alter table public.businesses         enable row level security;
alter table public.business_contacts  enable row level security;
alter table public.business_contracts enable row level security;
alter table public.deals              enable row level security;
alter table public.deal_changes       enable row level security;
alter table public.passes             enable row level security;
alter table public.redemptions        enable row level security;
alter table public.events             enable row level security;
alter table public.leads              enable row level security;
alter table public.audit_log          enable row level security;

create policy read_schools on public.schools for select using (published or app.is_admin(id));
create policy add_schools on public.schools for insert with check (app.is_platform_admin());
create policy edit_schools on public.schools for update using (app.is_admin(id)) with check (app.is_admin(id));

create policy read_teams on public.teams for select using (app.is_published(school_id) or app.can_run_team(id));
create policy add_teams on public.teams for insert with check (app.is_admin(school_id));
create policy edit_teams on public.teams for update using (app.can_run_team(id)) with check (app.can_run_team(id));

create policy staff_read on public.school_staff for select using (app.is_admin(school_id) or email = app.email());
create policy staff_write on public.school_staff for all using (app.is_admin(school_id)) with check (app.is_admin(school_id));

create policy players_staff on public.players for all using (app.can_run_team(team_id)) with check (app.can_run_team(team_id));

create policy read_businesses on public.businesses for select
  using ((status = 'live' and app.is_published(school_id)) or app.is_admin(school_id) or app.owns_business(id));
create policy admin_businesses on public.businesses for all using (app.is_admin(school_id)) with check (app.is_admin(school_id));

create policy contacts_read on public.business_contacts for select
  using (email = app.email() or app.is_admin(app.business_school(business_id)));
create policy contacts_admin on public.business_contacts for all
  using (app.is_admin(app.business_school(business_id))) with check (app.is_admin(app.business_school(business_id)));

create policy contracts_read on public.business_contracts for select
  using (app.owns_business(business_id) or app.is_admin(app.business_school(business_id)));
create policy contracts_admin on public.business_contracts for all
  using (app.is_admin(app.business_school(business_id))) with check (app.is_admin(app.business_school(business_id)));

create policy read_deals on public.deals for select
  using ((status = 'live' and exists (select 1 from public.businesses b where b.id = business_id and b.status = 'live'))
         or app.owns_business(business_id) or app.is_admin(app.business_school(business_id)));

create policy read_changes on public.deal_changes for select
  using (app.owns_business(app.deal_business(deal_id)) or app.is_admin(app.business_school(app.deal_business(deal_id))));

create policy read_passes on public.passes for select
  using (app.email() in (holder_email, member_email) or app.is_admin(school_id));

create policy read_redemptions on public.redemptions for select
  using (app.uses_pass(pass_id) or app.is_admin(app.business_school(app.deal_business(deal_id))));

create policy read_events on public.events for select
  using (app.is_published(app.team_school(team_id)) or app.can_run_team(team_id));
create policy staff_events on public.events for all using (app.can_run_team(team_id)) with check (app.can_run_team(team_id));

create policy send_lead on public.leads for insert with check (true);
create policy read_leads on public.leads for select using (app.is_platform_admin());
create policy read_log on public.audit_log for select using (app.is_admin(school_id));

-- ---------- Public view of students: first name and last initial only ----------
create view public.public_players with (security_barrier = true) as
  select p.id, p.team_id, p.jersey,
         split_part(trim(p.name), ' ', 1) ||
         case when trim(p.name) like '% %'
              then ' ' || left(regexp_replace(trim(p.name), '^.*\s', ''), 1) || '.' else '' end as display_name
  from public.players p
  where p.active and app.is_published(app.team_school(p.team_id));

-- ---------- Actions ----------
create function public.issue_pass(p_school text, p_team uuid, p_player uuid, p_name text, p_email text, p_amount_cents int default null)
returns public.passes language plpgsql security definer set search_path = '' as $$
declare s public.schools; r public.passes;
begin
  if not app.is_admin(p_school) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from public.schools where id = p_school for update;
  insert into public.passes (school_id, pass_no, team_id, player_id, holder_name, holder_email, amount_cents, ends)
  values (p_school, coalesce((select max(pass_no) from public.passes where school_id = p_school), 100) + 1,
          p_team, p_player, trim(p_name), lower(trim(p_email)), coalesce(p_amount_cents, s.pass_price_cents), s.season_ends)
  returning * into r;
  insert into public.audit_log (school_id, pass_id, actor, action) values (p_school, r.id, app.email(), 'Issued pass');
  return r;
end $$;

create function public.redeem_deal(p_pass uuid, p_deal uuid)
returns public.redemptions language plpgsql security definer set search_path = '' as $$
declare p public.passes; d public.deals; b public.businesses; s public.schools; today date; r public.redemptions;
begin
  -- Locking the pass stops two phones from using the same deal at once.
  select * into p from public.passes where id = p_pass for update;
  if p.id is null or app.email() is null or app.email() not in (p.holder_email, coalesce(p.member_email, p.holder_email)) then
    raise exception 'not your pass' using errcode = '42501'; end if;
  select * into s from public.schools where id = p.school_id;
  today := (now() at time zone s.time_zone)::date;
  if p.status <> 'active' or p.ends < today then raise exception 'pass is not active'; end if;
  select * into d from public.deals where id = p_deal;
  select * into b from public.businesses where id = d.business_id;
  if d.id is null or d.status <> 'live' or b.status <> 'live' or b.school_id <> p.school_id then
    raise exception 'deal is not available'; end if;
  if b.paused_until > today then raise exception 'deal is paused'; end if;
  if d.team_ids is not null and not p.team_id = any (d.team_ids) then
    raise exception 'deal is for other teams'; end if;
  if exists (select 1 from public.redemptions x
      where x.pass_id = p.id and x.deal_id = d.id and x.undone_at is null
        and (d.use_limit = 'once' or (d.use_limit = 'monthly' and
             date_trunc('month', x.redeemed_at at time zone s.time_zone) = date_trunc('month', now() at time zone s.time_zone)))) then
    raise exception 'deal already used'; end if;
  insert into public.redemptions (pass_id, deal_id, redeemed_by)
  values (p.id, d.id, case when app.email() = p.holder_email then p.holder_name else p.member_name end)
  returning * into r;
  return r;
end $$;

create function public.undo_redemption(p_redemption uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_school text; v_pass uuid;
begin
  select p.school_id, p.id into v_school, v_pass from public.redemptions r join public.passes p on p.id = r.pass_id where r.id = p_redemption;
  if v_school is null or not app.is_admin(v_school) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.redemptions set undone_at = now(), undone_reason = p_reason where id = p_redemption and undone_at is null;
  insert into public.audit_log (school_id, pass_id, actor, action) values (v_school, v_pass, app.email(), 'Undid a redemption: ' || coalesce(p_reason, ''));
end $$;

-- One household member per pass. Removing one counts, and only one change is allowed per season.
create function public.set_household(p_pass uuid, p_name text, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.passes; v_email text := nullif(lower(trim(p_email)), '');
begin
  select * into p from public.passes where id = p_pass for update;
  if p.id is null or app.email() is distinct from p.holder_email then raise exception 'not your pass' using errcode = '42501'; end if;
  if p.member_email is not distinct from v_email then return; end if;
  if p.member_email is not null and p.member_changes >= 1 then raise exception 'household change already used this season'; end if;
  if v_email is not null and coalesce(trim(p_name), '') = '' then raise exception 'name is required'; end if;
  update public.passes set member_name = case when v_email is null then null else trim(p_name) end, member_email = v_email,
    member_changes = member_changes + (p.member_email is not null)::int where id = p_pass;
end $$;

-- Adds or edits a deal. Anything that makes a live deal worse waits for a school admin.
create function public.save_deal(p_business uuid, p_deal uuid, p_text text, p_limit text, p_fine text, p_teams uuid[])
returns text language plpgsql security definer set search_path = '' as $$
declare d public.deals; v_school text := app.business_school(p_business); rank jsonb := '{"once":0,"monthly":1,"unlimited":2}';
begin
  if not (app.owns_business(p_business) or app.is_admin(v_school)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_limit is null or not rank ? p_limit then raise exception 'unknown limit'; end if;
  if exists (select 1 from unnest(p_teams) t where app.team_school(t) is distinct from v_school) then raise exception 'team is not at this school'; end if;
  if p_deal is null then
    insert into public.deals (business_id, deal, use_limit, fine_print, team_ids) values (p_business, trim(p_text), p_limit, coalesce(p_fine, ''), p_teams);
    return 'pending';
  end if;
  select * into d from public.deals where id = p_deal and business_id = p_business and status <> 'removed' for update;
  if d.id is null then raise exception 'deal not found'; end if;
  if d.status = 'pending' then
    update public.deals set deal = trim(p_text), use_limit = p_limit, fine_print = coalesce(p_fine, ''), team_ids = p_teams where id = d.id;
    return 'pending';
  end if;
  update public.deals set fine_print = coalesce(p_fine, '') where id = d.id;
  delete from public.deal_changes where deal_id = d.id;
  if trim(p_text) = d.deal and (rank ->> p_limit)::int >= (rank ->> d.use_limit)::int
     and (p_teams is null or (d.team_ids is not null and p_teams @> d.team_ids)) then
    update public.deals set use_limit = p_limit, team_ids = p_teams where id = d.id;
    return 'live';
  end if;
  insert into public.deal_changes (deal_id, deal, use_limit, team_ids) values (d.id, trim(p_text), p_limit, p_teams);
  return 'change_pending';
end $$;

create function public.request_deal_removal(p_deal uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_business uuid := app.deal_business(p_deal);
begin
  if not (app.owns_business(v_business) or app.is_admin(app.business_school(v_business))) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.deals set status = 'removed' where id = p_deal and status = 'pending';
  if found then return; end if;
  delete from public.deal_changes where deal_id = p_deal;
  insert into public.deal_changes (deal_id, remove) values (p_deal, true);
end $$;

create function public.review_deal(p_deal uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.deals; c public.deal_changes;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or not app.is_admin(app.business_school(d.business_id)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if d.status = 'pending' then
    update public.deals set status = case when p_approve then 'live' else 'removed' end where id = d.id;
    if p_approve then update public.businesses set status = 'live' where id = d.business_id and status = 'invited'; end if;
    return;
  end if;
  delete from public.deal_changes where deal_id = d.id returning * into c;
  if c.id is null or not p_approve then return; end if;
  if c.remove then update public.deals set status = 'removed' where id = d.id;
  else update public.deals set deal = c.deal, use_limit = c.use_limit, team_ids = c.team_ids where id = d.id; end if;
end $$;

create function public.update_business(p_business uuid, p_address text, p_paused_until date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (app.owns_business(p_business) or app.is_admin(app.business_school(p_business))) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.businesses set address = trim(p_address), paused_until = p_paused_until where id = p_business;
end $$;

-- Totals only: no buyer names or emails.
create function public.team_totals(p_school text)
returns table (team_id uuid, passes bigint, raised_cents bigint)
language sql stable security definer set search_path = '' as $$
  select t.id, count(p.id), coalesce(sum(p.amount_cents), 0)
  from public.teams t left join public.passes p on p.team_id = t.id and p.status = 'active'
  where t.school_id = p_school and (app.is_published(p_school) or app.is_admin(p_school)) group by t.id $$;

create function public.player_totals(p_team uuid)
returns table (player_id uuid, passes bigint)
language sql stable security definer set search_path = '' as $$
  select p.player_id, count(*) from public.passes p
  where p.team_id = p_team and p.status = 'active' and app.can_run_team(p_team) group by p.player_id $$;

create function public.business_totals(p_business uuid)
returns table (deal_id uuid, this_month bigint, all_time bigint)
language sql stable security definer set search_path = '' as $$
  select d.id, count(r.id) filter (where r.redeemed_at >= date_trunc('month', now())), count(r.id)
  from public.deals d left join public.redemptions r on r.deal_id = d.id and r.undone_at is null
  where d.business_id = p_business and (app.owns_business(p_business) or app.is_admin(app.business_school(p_business))) group by d.id $$;

-- ---------- Privileges ----------
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant usage on schema app to anon, authenticated;
grant execute on all functions in schema app to anon, authenticated;

grant select on public.schools, public.teams, public.businesses, public.deals, public.events, public.public_players to anon, authenticated;
grant insert on public.leads to anon, authenticated;
grant select on public.school_staff, public.players, public.business_contacts, public.business_contracts,
  public.deal_changes, public.passes, public.redemptions, public.leads, public.audit_log to authenticated;
grant insert, delete on public.school_staff, public.players, public.business_contacts, public.business_contracts, public.events to authenticated;
grant update on public.players, public.business_contacts, public.business_contracts, public.events to authenticated;
grant insert, update on public.schools, public.businesses to authenticated;
grant insert on public.teams to authenticated;
grant update (name, icon, goal_passes, colors, sort) on public.teams to authenticated;
grant execute on function public.team_totals(text) to anon, authenticated;
grant execute on function public.issue_pass(text,uuid,uuid,text,text,int), public.redeem_deal(uuid,uuid), public.undo_redemption(uuid,text),
  public.set_household(uuid,text,text), public.save_deal(uuid,uuid,text,text,text,uuid[]), public.request_deal_removal(uuid),
  public.review_deal(uuid,boolean), public.update_business(uuid,text,date), public.player_totals(uuid), public.business_totals(uuid) to authenticated;
