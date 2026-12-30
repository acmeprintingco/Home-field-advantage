-- Sign-in by emailed code. NOT YET APPLIED to the hosted project: needs Jared's yes first.

-- Every access rule trusts this address, so only count it when the person proved it with an emailed code.
-- Without this, turning off "Confirm email" in Supabase would let anyone sign up as any address.
create or replace function app.email() returns text language sql stable set search_path = '' as
$$ select case when auth.jwt() -> 'amr' @> '[{"method":"otp"}]' then lower(nullif(auth.jwt() ->> 'email', '')) end $$;

-- What the signed-in person can open. Security definer so names still show before a school is published;
-- every row is matched to the caller's own address.
create function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'email', app.email(),
    'owner', app.is_platform_admin(),
    'schools', coalesce((
      select jsonb_agg(jsonb_build_object('school_id', s.id, 'school', s.name || ' ' || s.mascot) order by s.name)
      from public.school_staff x join public.schools s on s.id = x.school_id
      where x.role = 'admin' and x.email = app.email()), '[]'),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object('team_id', t.id, 'team', t.name, 'school_id', s.id, 'school', s.name || ' ' || s.mascot) order by s.name, t.sort, t.name)
      from public.school_staff x join public.teams t on t.id = x.team_id join public.schools s on s.id = t.school_id
      where x.role = 'coach' and x.email = app.email()), '[]'),
    'businesses', coalesce((
      select jsonb_agg(jsonb_build_object('business_id', b.id, 'business', b.name, 'status', b.status, 'school_id', s.id, 'school', s.name || ' ' || s.mascot) order by b.name)
      from public.business_contacts c join public.businesses b on b.id = c.business_id join public.schools s on s.id = b.school_id
      where c.email = app.email()), '[]'),
    'passes', coalesce((
      select jsonb_agg(jsonb_build_object('pass_id', p.id, 'pass_no', p.pass_no, 'team', t.name, 'school_id', s.id, 'school', s.name || ' ' || s.mascot,
          'ends', p.ends, 'active', p.status = 'active' and p.ends >= (now() at time zone s.time_zone)::date,
          'household', p.holder_email <> app.email()) order by p.ends desc, p.pass_no)
      from public.passes p join public.teams t on t.id = p.team_id join public.schools s on s.id = p.school_id
      where app.email() in (p.holder_email, p.member_email)), '[]')
  ) $$;

revoke execute on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;
