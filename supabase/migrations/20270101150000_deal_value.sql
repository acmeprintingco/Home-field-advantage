-- Lets a business or school say about how much a deal saves (deals.value_cents, there since the start but never filled in),
-- so the app can add up what a pass could save. Raising it on a live deal waits for a school admin, like any claim fans see.
alter table public.deal_changes add column value_cents int check (value_cents >= 0);

-- Same as before plus p_value_cents. Leaving it out keeps the amount, so the site that's live now still works.
drop function public.save_deal(uuid,uuid,text,text,text,uuid[]);
create function public.save_deal(p_business uuid, p_deal uuid, p_text text, p_limit text, p_fine text, p_teams uuid[], p_value_cents int default null)
returns text language plpgsql security definer set search_path = '' as $$
declare d public.deals; v_value int; v_school text := app.business_school(p_business); rank jsonb := '{"once":0,"monthly":1,"unlimited":2}';
begin
  if not (app.owns_business(p_business) or app.is_admin(v_school)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_limit is null or not rank ? p_limit then raise exception 'unknown limit'; end if;
  if p_value_cents not between 0 and 100000 then raise exception 'amount is out of range'; end if;
  if exists (select 1 from unnest(p_teams) t where app.team_school(t) is distinct from v_school) then raise exception 'team is not at this school'; end if;
  if p_deal is null then
    insert into public.deals (business_id, deal, use_limit, fine_print, team_ids, value_cents) values (p_business, trim(p_text), p_limit, coalesce(p_fine, ''), p_teams, coalesce(p_value_cents, 0));
    return 'pending';
  end if;
  select * into d from public.deals where id = p_deal and business_id = p_business and status <> 'removed' for update;
  if d.id is null then raise exception 'deal not found'; end if;
  v_value := coalesce(p_value_cents, d.value_cents);
  if d.status = 'pending' then
    update public.deals set deal = trim(p_text), use_limit = p_limit, fine_print = coalesce(p_fine, ''), team_ids = p_teams, value_cents = v_value where id = d.id;
    return 'pending';
  end if;
  update public.deals set fine_print = coalesce(p_fine, '') where id = d.id;
  delete from public.deal_changes where deal_id = d.id;
  if trim(p_text) = d.deal and v_value <= d.value_cents and (rank ->> p_limit)::int >= (rank ->> d.use_limit)::int
     and (p_teams is null or (d.team_ids is not null and p_teams @> d.team_ids)) then
    update public.deals set use_limit = p_limit, team_ids = p_teams, value_cents = v_value where id = d.id;
    return 'live';
  end if;
  insert into public.deal_changes (deal_id, deal, use_limit, team_ids, value_cents) values (d.id, trim(p_text), p_limit, p_teams, v_value);
  return 'change_pending';
end $$;

create or replace function public.review_deal(p_deal uuid, p_approve boolean)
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
  else update public.deals set deal = c.deal, use_limit = c.use_limit, team_ids = c.team_ids, value_cents = coalesce(c.value_cents, value_cents) where id = d.id; end if;
end $$;

revoke execute on function public.save_deal(uuid,uuid,text,text,text,uuid[],int) from public, anon;
grant execute on function public.save_deal(uuid,uuid,text,text,text,uuid[],int) to authenticated;
