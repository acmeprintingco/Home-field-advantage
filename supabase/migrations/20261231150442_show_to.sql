-- Lets a business pick who pass holders show their phone to, such as the wait staff at a sit-down restaurant.
alter table public.businesses add column show_to text not null default 'cashier'
  check (show_to in ('cashier','waitstaff','bartender','frontdesk','staff'));

create function public.set_show_to(p_business uuid, p_show_to text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (app.owns_business(p_business) or app.is_admin(app.business_school(p_business))) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.businesses set show_to = p_show_to where id = p_business;
end $$;

revoke execute on function public.set_show_to(uuid,text) from public, anon;
grant execute on function public.set_show_to(uuid,text) to authenticated;
