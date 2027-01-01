\set ON_ERROR_STOP on
create schema t;
create table t.results(ok boolean, what text);
create function t.ok(b boolean, what text) returns void language sql security definer as $$ insert into t.results values (coalesce(b,false), what) $$;
-- Runs a statement and passes only if it is refused with the expected words.
create function t.fails(q text, expect text, what text) returns void language plpgsql as $$
begin execute q; perform t.ok(false, what || ' (was allowed)');
exception when others then perform t.ok(sqlerrm ilike '%'||expect||'%', what || case when sqlerrm ilike '%'||expect||'%' then '' else ' (got: '||sqlerrm||')' end); end $$;
create function t.n(q text) returns bigint language plpgsql as $$ declare r bigint; begin execute q into r; return r; end $$;
grant usage on schema t to anon, authenticated; grant execute on all functions in schema t to anon, authenticated;
create function t.who(e text) returns void language sql as $$ select set_config('request.jwt.claims', case when e is null then '' else json_build_object('email', e, 'amr', json_build_array(json_build_object('method','otp')))::text end, false) $$;
grant execute on function t.who(text) to anon, authenticated;

insert into platform_admins values ('owner@x.test');
insert into schools (id,name,mascot,published) values ('alpha','Alpha High','Lions',true),('beta','Beta High','Bears',true),('draft','Draft High','Owls',false);
insert into teams (id,school_id,slug,name) values
 ('00000000-0000-0000-0000-0000000000a1','alpha','football','Football'),('00000000-0000-0000-0000-0000000000a2','alpha','volleyball','Volleyball'),
 ('00000000-0000-0000-0000-0000000000b1','beta','football','Football'),('00000000-0000-0000-0000-0000000000d1','draft','football','Football');
insert into school_staff (school_id,team_id,email,role) values ('alpha',null,'admin@a.test','admin'),('beta',null,'admin@b.test','admin'),
 ('alpha','00000000-0000-0000-0000-0000000000a1','coach@a.test','coach');
insert into players (id,team_id,jersey,name) values ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-0000000000a1','22','Sam Van Dyke'),
 ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-0000000000a2','8','Kim Poe');
insert into businesses (id,school_id,name,category,status) values ('00000000-0000-0000-0000-0000000000c1','alpha','Pizza Place','Food','live'),
 ('00000000-0000-0000-0000-0000000000c2','alpha','New Shop','Shopping','invited'),('00000000-0000-0000-0000-0000000000c3','beta','Beta Diner','Food','live');
insert into business_contacts values ('00000000-0000-0000-0000-0000000000c1','pizza@biz.test','Pat','308'),('00000000-0000-0000-0000-0000000000c2','shop@biz.test','Sue',null);
insert into deals (id,business_id,deal,use_limit,status,team_ids) values
 ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000c1','$5 off','monthly','live',null),
 ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000c1','Once only','once','live',null),
 ('00000000-0000-0000-0000-0000000000e3','00000000-0000-0000-0000-0000000000c1','Volleyball only','unlimited','live',array['00000000-0000-0000-0000-0000000000a2']::uuid[]),
 ('00000000-0000-0000-0000-0000000000e4','00000000-0000-0000-0000-0000000000c3','Beta deal','unlimited','live',null),
 ('00000000-0000-0000-0000-0000000000e5','00000000-0000-0000-0000-0000000000c1','Every visit','unlimited','live',null);

-- Visitor who isn't signed in
set role anon; select t.who(null);
select t.ok(t.n('select count(*) from schools')=2,'visitor sees only published schools');
select t.ok(t.n('select count(*) from teams')=3,'visitor sees only published teams');
select t.ok((select display_name from public_players where jersey='22')='Sam D.','visitor sees a shortened student name');
select t.fails('select * from players','permission denied','visitor cannot read full student names');
select t.fails('select * from passes','permission denied','visitor cannot read passes');
select t.fails('select * from business_contacts','permission denied','visitor cannot read business contacts');
select t.fails('select * from platform_admins','permission denied','visitor cannot read the owner list');
select t.fails($$select issue_pass('alpha','00000000-0000-0000-0000-0000000000a1',null,'x','x@x.test')$$,'permission denied','visitor cannot issue a pass');
insert into leads(name,contact) values ('Lee','lee@x.test');
select t.fails('select * from leads','permission denied','visitor cannot read leads');
reset role;

-- School admin
set role authenticated; select t.who('admin@a.test');
select t.ok((issue_pass('alpha','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000022','Fan One','Fan1@x.test')).pass_no=101,'admin issues the first pass');
select t.ok((issue_pass('alpha','00000000-0000-0000-0000-0000000000a2',null,'Fan Two','fan2@x.test')).pass_no=102,'pass numbers go up');
select t.fails($$select issue_pass('beta','00000000-0000-0000-0000-0000000000b1',null,'x','x@x.test')$$,'not allowed','admin cannot issue a pass at another school');
select t.fails($$select issue_pass('alpha','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000008','x','x@x.test')$$,'foreign key','player must be on the credited team');
select t.fails($$insert into passes(school_id,pass_no,team_id,holder_name,holder_email,amount_cents,ends) values('alpha',900,'00000000-0000-0000-0000-0000000000a1','x','x@x.test',0,'2030-01-01')$$,'permission denied','passes cannot be added around issue_pass');
select t.fails($$insert into school_staff(school_id,email,role) values('beta','me@x.test','admin')$$,'row-level security','admin cannot add staff at another school');
select t.fails($$insert into schools(id,name,mascot) values('gamma','G','G')$$,'row-level security','school admin cannot create a school');
select t.ok(t.n('select count(*) from passes')=2,'admin sees their passes');
select t.who('admin@b.test'); select t.ok(t.n('select count(*) from passes')=0,'other school admin sees none of them');
select t.ok(t.n('select count(*) from players')=0,'other school admin sees no students');

-- Coach
select t.who('coach@a.test');
select t.ok(t.n('select count(*) from players')=1,'coach sees only their own roster');
select t.ok(t.n('select count(*) from passes')=0,'coach cannot see buyer details');
select t.ok((select passes from player_totals('00000000-0000-0000-0000-0000000000a1') where player_id is not null)=1,'coach sees player totals');
select t.ok((select count(*) from player_totals('00000000-0000-0000-0000-0000000000a2'))=0,'coach cannot see another team''s totals');
select t.fails($$insert into players(team_id,jersey,name) values('00000000-0000-0000-0000-0000000000a2','9','x')$$,'row-level security','coach cannot edit another roster');
insert into players(team_id,jersey,name) values('00000000-0000-0000-0000-0000000000a1','7','New Kid');
select t.fails($$update teams set school_id='beta'$$,'permission denied','coach cannot move a team');
with u as (update teams set goal_passes=200 returning 1) select t.ok((select count(*) from u)=1,'coach changes only their own team');

-- Pass holder
select t.who('fan1@x.test');
select t.ok(t.n('select count(*) from passes')=1,'fan sees only their own pass');
create temp table p as select id from passes;
select t.ok((redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e1')).redeemed_by='Fan One','fan redeems a monthly deal');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e1')$$,'already used','monthly deal works once a month');
select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e2');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e2')$$,'already used','one-time deal works once');
select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5'); select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5');
select t.ok(t.n('select count(*) from redemptions')=4,'every-visit deal can repeat');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e3')$$,'other teams','team-only deal is refused for other teams');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e4')$$,'not available','another school''s deal is refused');
select t.fails($$insert into redemptions(pass_id,deal_id,redeemed_by) select id,'00000000-0000-0000-0000-0000000000e1','x' from p$$,'permission denied','redemptions cannot be added directly');
select t.fails($$select undo_redemption((select id from redemptions limit 1),'x')$$,'not allowed','fan cannot undo a redemption');
select t.fails($$select set_household((select id from p),'Me','FAN1@x.test')$$,'check constraint','fan cannot add themselves as household');
select set_household((select id from p),'Spouse One','spouse@x.test');
select t.who('spouse@x.test');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e1')$$,'already used','household shares the limit');
select t.ok((redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5')).redeemed_by='Spouse One','spouse redeems under their own name');
select t.fails($$select set_household((select id from p),'X','x@x.test')$$,'not your pass','spouse cannot change the household');
select t.who('fan1@x.test');
select set_household((select id from p),null,null);
select set_household((select id from p),'Spouse Two','two@x.test');
select t.fails($$select set_household((select id from p),null,null)$$,'already used','only one household change a season');
select t.who('spouse@x.test');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5')$$,'not your pass','removed spouse loses access');
select t.who('fan2@x.test');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5')$$,'not your pass','fan cannot use someone else''s pass');
select t.who(null);
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5')$$,'not your pass','sign-in without an email is refused');

-- Business owner
select t.who('pizza@biz.test');
select t.ok(save_deal('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e1','$5 off','unlimited','ok',null)='live','better deal updates right away');
select t.ok(save_deal('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e1','$3 off','unlimited','ok',null)='change_pending','smaller deal waits for approval');
select t.ok((select deal from deals where id='00000000-0000-0000-0000-0000000000e1')='$5 off','fans keep the current deal while it waits');
select t.ok(save_deal('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e1','$5 off','unlimited','ok',null,500)='change_pending','a bigger savings amount waits for approval');
select t.ok((select value_cents from deals where id='00000000-0000-0000-0000-0000000000e1')=0,'fans keep the old amount while it waits');
select t.fails($$select save_deal('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e1','$5 off','unlimited','ok',null,-1)$$,'out of range','an amount cannot be negative');
select t.ok(save_deal('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e1','$3 off','unlimited','ok',null,300)='change_pending','a new deal and amount wait together');
select t.ok(save_deal('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e5','Every visit','unlimited','',array['00000000-0000-0000-0000-0000000000a1']::uuid[])='change_pending','fewer teams waits for approval');
select t.fails($$select review_deal('00000000-0000-0000-0000-0000000000e1',true)$$,'not allowed','business cannot approve its own change');
select t.fails($$select save_deal('00000000-0000-0000-0000-0000000000c3',null,'x','once','',null)$$,'not allowed','business cannot edit another business');
select t.fails($$select save_deal('00000000-0000-0000-0000-0000000000c1',null,'x','once','',array['00000000-0000-0000-0000-0000000000b1']::uuid[])$$,'not at this school','deal cannot target another school''s team');
select t.fails($$select save_deal('00000000-0000-0000-0000-0000000000c1',null,'x',null,'',null)$$,'unknown limit','a deal needs a limit');
select t.ok(t.n('select count(*) from passes')=0 and t.n('select count(*) from redemptions')=0,'business sees no pass holder details');
select t.ok((select sum(all_time) from business_totals('00000000-0000-0000-0000-0000000000c1'))=5,'business sees its totals');
select update_business('00000000-0000-0000-0000-0000000000c1','1 Main St',current_date+7);
select t.who('fan1@x.test');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5')$$,'paused','paused business cannot be redeemed');
select t.who('shop@biz.test');
select t.ok(save_deal('00000000-0000-0000-0000-0000000000c2',null,'10% off','monthly','',null)='pending','new business submits its deal');

-- Admin reviews
select t.who('admin@a.test');
select review_deal('00000000-0000-0000-0000-0000000000e1',true);
select t.ok((select deal from deals where id='00000000-0000-0000-0000-0000000000e1')='$3 off','approved change goes live');
select t.ok((select value_cents from deals where id='00000000-0000-0000-0000-0000000000e1')=300,'its amount goes live with it');
select t.who('pizza@biz.test');
select t.ok(save_deal('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e1','$3 off','unlimited','ok',null)='live','an unchanged deal stays live');
select t.ok((select value_cents from deals where id='00000000-0000-0000-0000-0000000000e1')=300,'leaving the amount out keeps it');
select t.ok(save_deal('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e1','$3 off','unlimited','ok',null,200)='live','a smaller amount does not wait');
select t.ok((select value_cents from deals where id='00000000-0000-0000-0000-0000000000e1')=200,'a smaller amount goes live right away');
select t.who('admin@a.test');
select review_deal('00000000-0000-0000-0000-0000000000e5',false);
select t.ok((select team_ids is null from deals where id='00000000-0000-0000-0000-0000000000e5'),'declined change leaves the deal alone');
select review_deal((select id from deals where deal='10% off'),true);
select t.ok((select status from businesses where id='00000000-0000-0000-0000-0000000000c2')='live','approving the first deal puts the business live');
select undo_redemption((select r.id from redemptions r where deal_id='00000000-0000-0000-0000-0000000000e2'),'Used by mistake');
select update_business('00000000-0000-0000-0000-0000000000c1','1 Main St',null);
select t.ok(t.n('select count(*) from audit_log')=3,'admin actions are logged');
select t.who('fan1@x.test');
select t.ok((redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e2')).id is not null,'undone deal can be used again');
reset role;
update passes set ends=current_date-2 where holder_email='fan1@x.test';
set role authenticated;
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5')$$,'not active','expired pass is refused');
reset role;
-- Fixing and cancelling a pass
update passes set ends=current_date+30 where holder_email='fan1@x.test';
set role authenticated;
select t.who('fan1@x.test');
select t.fails($$select fix_pass((select id from p),'Me','me@x.test',(select team_id from passes limit 1),null)$$,'not allowed','a fan cannot fix a pass');
select t.fails($$select cancel_pass((select id from p))$$,'not allowed','a fan cannot cancel a pass');
select t.who('admin@a.test');
select fix_pass((select id from p),' Fan One ','NEW@x.test',(select team_id from passes where id=(select id from p)),null);
select t.ok((select holder_name||holder_email from passes where id=(select id from p))='Fan Onenew@x.test','admin fixes a name and email');
select t.fails($$select fix_pass((select id from p),'x','nope',(select team_id from passes where id=(select id from p)),null)$$,'required','a bad email is refused');
select t.who('fan1@x.test'); select t.ok(t.n('select count(*) from passes')=0,'the old email loses the pass');
select t.who('new@x.test'); select t.ok(t.n('select count(*) from passes')=1,'the new email has it');
select t.who('admin@a.test'); select cancel_pass((select id from p));
select t.who('new@x.test');
select t.fails($$select redeem_deal((select id from p),'00000000-0000-0000-0000-0000000000e5')$$,'not active','a cancelled pass is refused');
reset role;
update passes set status='active', holder_email='fan1@x.test', ends=current_date-2 where id=(select id from p);
-- Sign-in: what each person can open
set role anon; select t.who(null);
select t.fails('select my_access()','permission denied','visitor cannot ask for access details');
reset role;
insert into school_staff (school_id,team_id,email,role) values ('draft','00000000-0000-0000-0000-0000000000d1','coach@d.test','coach');
set role authenticated;
select t.who('owner@x.test'); select t.ok((my_access()->>'owner')::boolean,'owner is recognised');
select t.who('admin@a.test');
select t.ok(my_access()->'schools' = '[{"school_id":"alpha","school":"Alpha High Lions"}]' and not (my_access()->>'owner')::boolean,'admin gets only their school');
select t.ok(my_access()->'teams'='[]' and my_access()->'businesses'='[]' and my_access()->'passes'='[]','admin gets no one else''s roles');
select t.who('coach@d.test'); select t.ok(my_access()#>>'{teams,0,school}'='Draft High Owls','coach sees their school before it is published');
select t.who('pizza@biz.test'); select set_show_to('00000000-0000-0000-0000-0000000000c1','waitstaff'); select t.ok((select show_to from businesses where id='00000000-0000-0000-0000-0000000000c1')='waitstaff','a business picks who pass holders show');
select t.fails($$select set_show_to('00000000-0000-0000-0000-0000000000c1','anyone')$$,'check','only the listed choices are allowed'); select t.fails($$select set_show_to('00000000-0000-0000-0000-0000000000c3','staff')$$,'not allowed','a business cannot change another one');
select t.ok(my_access()#>>'{businesses,0,business}'='Pizza Place','business owner gets their business');
select t.who('two@x.test'); select t.ok((my_access()#>>'{passes,0,household}')::boolean,'household member gets the shared pass');
select t.who('fan1@x.test'); select t.fails($$select set_show_to('00000000-0000-0000-0000-0000000000c1','staff')$$,'not allowed','a fan cannot change who a business has them show'); select t.ok(jsonb_array_length(my_access()->'passes')=1 and not (my_access()#>>'{passes,0,active}')::boolean,'expired pass is marked inactive');
select t.who('nobody@x.test');
select t.ok(my_access() = '{"email":"nobody@x.test","owner":false,"schools":[],"teams":[],"businesses":[],"passes":[]}','unknown email gets nothing');
-- An address that wasn't proven with an emailed code counts for nothing
select set_config('request.jwt.claims','{"email":"owner@x.test","amr":[{"method":"password"}]}',false);
select t.ok(not (my_access()->>'owner')::boolean and my_access()->>'email' is null,'password session is not trusted as the owner');
select set_config('request.jwt.claims','{"email":"admin@a.test"}',false);
select t.ok(t.n('select count(*) from passes')=0,'session with no sign-in method sees no passes');
reset role;
\pset format unaligned
\pset tuples_only on
select '=== '||count(*) filter (where ok)||' passed, '||count(*) filter (where not ok)||' failed' from t.results;
select 'FAILED: '||what from t.results where not ok;
