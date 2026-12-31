// Walks the pass holder screens. `supabase start && node tests/pass.test.js`; it adds its own school.
const { run, sql, tag, base } = require("./browser.js");
const fan = `fn-${tag}@example.com`, home = `hm-${tag}@example.com`, s = `p-${tag}`;
const deal = (name, limit, more = "", v = "") => `insert into deals(business_id,deal,use_limit,status,fine_print${more}) select b.id,'${name}','${limit}','live','One per visit'${v} from businesses b where school_id='${s}' and name='Test Bakery';`;
sql(`insert into schools(id,name,mascot,colors) values('${s}','North High','Owls','{"main":"#7A1E2C","dark":"#13214A","acc":"#E0B53E"}'); insert into teams(school_id,slug,name) values('${s}','football','Football'),('${s}','golf','Golf');
  insert into businesses(school_id,name,category,address,status,paused_until) values('${s}','Test Bakery','Food','1 Main St','live',null),('${s}','Paused Shop','Shopping',null,'live','2090-01-01'),('${s}','Closed Shop','Shopping',null,'closed',null);
  insert into deals(business_id,deal,status) select id,'Deal at '||name,'live' from businesses where school_id='${s}' and name<>'Test Bakery';
  ${deal("Free <b>cookie</b>", "monthly")}${deal("Free tea", "unlimited")}${deal("Golf only", "once", ",team_ids", `,(select array_agg(id) from teams where school_id='${s}' and slug='golf')`)}
  insert into passes(school_id,pass_no,team_id,holder_name,holder_email,amount_cents,ends) select '${s}',101,id,'Fran Fan','${fan}',2500,current_date+30 from teams where school_id='${s}' and slug='football';
  insert into events(team_id,event_date,event_time,opponent,home_away) select id,current_date+3,'19:00','South High','Away' from teams where school_id='${s}' and slug='football'`);

run(async ({ ok, at, press, signIn }) => {
  const page = await signIn(fan), text = () => page.locator("body").innerText();
  await page.getByRole("link", { name: /Pass No. 101/ }).click(); await at(page, "Your deals open soon"); ok(true, "a pass bought early says deals open soon");
  sql(`update schools set published=true where id='${s}'`); await page.reload(); await at(page, "Pick a deal to use");
  let t = await text(); ok(/Free <b>cookie<\/b>/.test(t) && /Free tea/.test(t) && !/Paused|Closed|Golf only/.test(t), "only deals this pass can use are listed");

  await page.getByRole("link", { name: /cookie/ }).click(); await at(page, "How to use a deal"); await press(page, "Skip"); await at(page, "Free <b>cookie</b>"); ok(sql(`select count(*) from redemptions r join passes p on p.id=pass_id where school_id='${s}'`) === "0", "the demo uses nothing");
  await page.route("**/rpc/redeem_deal", r => r.abort()); await press(page, "Show the cashier"); await page.getByText("You’re not connected.").waitFor(); await page.unroute("**/rpc/redeem_deal");
  ok(sql(`select count(*) from redemptions r join passes p on p.id=pass_id where school_id='${s}'`) === "0", "with no signal, nothing is used up");
  await press(page, "Show the cashier"); await page.getByText("Cashier: this pass is good").waitFor(); await at(page, "Free <b>cookie</b>"); ok(/Pass No\. 101, North High Owls/.test(await text()), "the cashier screen shows the deal and the pass");
  const a = await page.locator("#time").innerText(); await page.waitForTimeout(1200); ok(a !== await page.locator("#time").innerText(), "its clock moves");
  await page.reload(); await page.getByText("Cashier: this pass is good").waitFor(); ok(sql(`select count(*) from redemptions r join passes p on p.id=pass_id where school_id='${s}'`) === "1", "a reload doesn’t use it twice");
  await press(page, "Done"); await at(page, "You’re all set"); await press(page, "Back to deals"); await at(page, "Pick a deal to use"); await page.getByRole("link", { name: /cookie/ }).click(); await at(page, "Free <b>cookie</b>"); await press(page, "Show it again"); await page.getByText("Cashier: this pass is good").waitFor(); ok(true, "it can be shown again for ten minutes");
  sql(`update redemptions set redeemed_at=now()-interval '11 minutes' where pass_id in (select id from passes where school_id='${s}')`);
  await page.reload(); await at(page, "Pick a deal to use"); await page.getByRole("link", { name: /cookie/ }).click(); await at(page, "Free <b>cookie</b>"); ok(/It’s back [A-Z][a-z]+ 1\./.test(await text()) && !await page.getByRole("button", { name: "Show the cashier" }).isVisible(), "after that it’s used until next month");

  await page.goto(base() + "/pass#share"); await at(page, "Share with someone at home"); await page.getByLabel("Their name").fill("Pat Home"); await page.getByLabel("Their email").fill(fan); await press(page, "Share my pass"); ok(await page.getByText("That’s your own email.").isVisible(), "sharing with yourself is caught");
  await page.getByLabel("Their email").fill(home); await press(page, "Share my pass"); await at(page, "Pat Home can use it now"); ok((await page.locator("#note").innerText()).includes("/signin"), "there’s a note for the person at home");
  const pat = await signIn(home, "/pass"); await at(pat, "Pick a deal to use"); await pat.getByRole("link", { name: /Free tea/ }).click(); await at(pat, "How to use a deal"); await press(pat, "Skip"); sql(`update businesses set show_to='waitstaff' where school_id='${s}' and name='Test Bakery'`); await at(pat, "Free tea"); await pat.reload(); await at(pat, "Free tea"); await press(pat, "Show the wait staff"); await pat.getByText("Wait staff: this pass is good").waitFor();
  ok(sql(`select string_agg(redeemed_by,',' order by redeemed_at) from redemptions r join passes p on p.id=pass_id where school_id='${s}'`) === "Fran Fan,Pat Home", "the person at home can use deals");
  await pat.goto(base() + "/pass#share"); await at(pat, "This pass is shared with you"); ok(true, "but can’t share it on");
  await page.goto(base() + "/pass#mine"); await at(page, "Pass No. 101"); ok(/Free tea[\s\S]*Pat Home[\s\S]*Free <b>cookie/.test(await text()), "the pass lists what was used and by whom");
  await page.goto(base() + "/pass#share"); await at(page, "You share with Pat Home"); await press(page, "Stop sharing with Pat Home"); await press(page, "Tap again to stop sharing"); await at(page, "Share with someone at home");
  await page.getByLabel("Their name").fill("Lee Home"); await page.getByLabel("Their email").fill(`le-${tag}@example.com`); await press(page, "Share my pass"); await at(page, "Lee Home can use it now");
  await press(page, "Done"); await at(page, "Pick a deal to use"); await page.goto(base() + "/pass#share"); await at(page, "You share with Lee Home"); ok(/already switched once/.test(await text()), "one switch a season");
  await page.goto(base() + "/pass#schedule"); await at(page, "Football schedule"); ok(/at South High/.test(await text()), "the team’s next games are listed");
  sql(`update passes set status='cancelled' where school_id='${s}'`); await page.goto(base() + "/pass"); await at(page, "This pass was cancelled"); ok(!await page.getByText("Free tea").isVisible(), "a cancelled pass shows no deals");
  await pat.goto(base() + "/pass"); await at(pat, "This page is for pass holders"); ok(true, "and someone no longer sharing can’t open it");
});
