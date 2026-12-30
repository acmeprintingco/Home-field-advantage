-- Lets a school admin correct a pass (a mistyped email locks the buyer out) or cancel one that shouldn't exist.
create function public.fix_pass(p_pass uuid, p_name text, p_email text, p_team uuid, p_player uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.passes;
begin
  select * into p from public.passes where id = p_pass for update;
  if p.id is null or not app.is_admin(p.school_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p.status <> 'active' then raise exception 'pass is cancelled'; end if;
  if coalesce(trim(p_name), '') = '' or lower(trim(p_email)) !~ '^\S+@\S+\.\S+$' then raise exception 'name and email are required'; end if;
  update public.passes set holder_name = trim(p_name), holder_email = lower(trim(p_email)), team_id = p_team, player_id = p_player where id = p_pass;
  insert into public.audit_log (school_id, pass_id, actor, action) values (p.school_id, p.id, app.email(),
    'Fixed pass: was ' || p.holder_name || ', ' || p.holder_email);
end $$;

create function public.cancel_pass(p_pass uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_school text;
begin
  select school_id into v_school from public.passes where id = p_pass for update;
  if v_school is null or not app.is_admin(v_school) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.passes set status = 'cancelled' where id = p_pass and status = 'active';
  if found then insert into public.audit_log (school_id, pass_id, actor, action) values (v_school, p_pass, app.email(), 'Cancelled pass'); end if;
end $$;

revoke execute on function public.fix_pass(uuid,text,text,uuid,uuid), public.cancel_pass(uuid) from public, anon;
grant execute on function public.fix_pass(uuid,text,text,uuid,uuid), public.cancel_pass(uuid) to authenticated;
