// Walks the school admin screens. `supabase start && node tests/admin.test.js`; it empties the local copy first.
const { run, sql, tag, base } = require("./browser.js");
const admin = `ad-${tag}@example.com`, other = `ot-${tag}@example.com`;
sql(`truncate schools cascade; insert into schools(id,name,mascot,town,colors) values('north','North High','Owls','Sampleville','{"main":"#7A1E2C","dark":"#13214A","acc":"#E0B53E"}'),('south','South High','Hawks','Elsewhere','{}');
  insert into school_staff(school_id,email,name,role) values('north','${admin}','Alex Admin','admin'),('south','${other}','Olly Other','admin')`);

run(async ({ ok, at, press, signIn }) => {
  const page = await signIn(admin);
  await page.getByRole("link", { name: /North High Owls/ }).click(); await at(page, "Add your first team"); ok(true, "a new school starts with a team");
  await press(page, "Add a team"); await at(page, "Add your first team");
  await page.getByLabel("Team name").fill("Track & Field"); await page.getByLabel("Pass goal").fill("lots");
  await press(page, "Add team"); ok(await page.getByText("Enter a whole number").isVisible(), "a bad goal is caught");
  await page.getByLabel("Pass goal").fill("80"); await press(page, "Add team"); await at(page, "Who coaches Track & Field?");
  await page.getByLabel("Their name").fill("Casey Coach"); await page.getByLabel("Their email").fill(`Coach-${tag}@example.com`); await press(page, "Add coach");
  await at(page, "Casey Coach is added"); ok((await page.locator("#note").innerText()).includes(base() + "/signin"), "the coach gets a note with the sign-in link");
  await press(page, "Done"); await at(page, "Track & Field");
  ok(sql("select slug||goal_passes||(select email from school_staff where role='coach') from teams") === `track-field80coach-${tag}@example.com`, "the team and coach are saved");
  sql(`insert into teams(school_id,slug,name,goal_passes,sort) values('north','football','Football',60,1);
    insert into players(team_id,jersey,name) select id,'22','Sample Player' from teams where slug='football'`);

  await page.goto(base() + "/admin"); await at(page, "Add your first business"); await press(page, "Add a business"); await at(page, "Add a business");
  await page.getByLabel("Business name").fill("Test Bakery"); await page.getByLabel("Address").fill("1 Main St");
  await page.getByLabel("manager’s name").fill("Bo Baker"); await page.getByLabel("manager’s email").fill(`bo-${tag}@example.com`);
  await page.route("**/rest/v1/business_contacts*", r => r.abort());
  await press(page, "Add business"); await page.getByText("That didn’t save.").waitFor(); await page.unroute("**/rest/v1/business_contacts*");
  await press(page, "Add business"); await at(page, "Bo Baker is added"); ok(sql("select count(*) from businesses") === "1", "trying again doesn’t add the business twice");
  await press(page, "Done"); await at(page, "Test Bakery");
  await page.goto(base() + "/admin"); await at(page, "Waiting on your businesses"); ok(true, "a business with no deal is the next thing to chase");

  sql(`insert into deals(business_id,deal,use_limit,fine_print) select id,'Free <b>cookie</b> with coffee','monthly','One per visit' from businesses;
    insert into deals(business_id,deal,created_at) select id,'Bad deal',now()+interval '1 minute' from businesses`);
  await page.reload(); await at(page, "2 deals need your OK"); ok(await page.getByText("Free <b>cookie</b> with coffee").isVisible(), "deals are shown as plain text, oldest first");
  await press(page, "Approve"); await at(page, "One deal needs your OK");
  await press(page, "Turn it down"); await press(page, "Tap again to turn it down"); await at(page, "Ready to open to fans?");
  ok(sql("select string_agg(status,',' order by created_at) from deals") === "live,removed", "approve and turn down are saved");
  await press(page, "Open to fans"); await at(page, "Open to fans?"); await press(page, "Open to fans"); await at(page, "You’re all caught up");
  ok(sql("select published from schools where id='north'") === "t", "the admin opens the school to fans");

  sql(`insert into deal_changes(deal_id,deal,use_limit) select id,'Half off a cookie','monthly' from deals where status='live'`);
  await page.reload(); await at(page, "One deal needs your OK"); ok(/The deal now\s+Free <b>cookie/.test(await page.locator("main").innerText()), "a change shows the deal now and the new one");
  await press(page, "Keep the old deal"); await at(page, "You’re all caught up"); ok(sql("select deal from deals where status='live'") === "Free <b>cookie</b> with coffee", "keeping the old deal leaves it alone");

  await page.goto(base() + "/admin#businesses"); await at(page, "Businesses");
  await page.getByRole("link", { name: /Test Bakery/ }).click(); await at(page, "Test Bakery"); await press(page, "Add a deal for them"); await at(page, "Add a deal for Test Bakery");
  await page.getByLabel("What does a pass holder get?").fill("Free tea"); await page.getByLabel("Everyone").uncheck(); await press(page, "Add deal"); ok(await page.getByText("Pick at least one team").isVisible(), "a team deal needs a team");
  await page.getByLabel("Football fans").check(); await press(page, "Add deal"); await at(page, "Test Bakery");
  ok(sql("select status||cardinality(team_ids) from deals where deal='Free tea'") === "live1", "an admin’s own deal goes live for that team");
  await page.getByRole("link", { name: /Free tea/ }).click(); await at(page, "Change this deal"); await page.getByLabel("How often").selectOption("once"); await press(page, "Save"); await at(page, "Test Bakery");
  ok(sql("select use_limit from deals where deal='Free tea'") === "once", "and so does the admin’s change");
  await page.getByRole("link", { name: /Free tea/ }).click(); await at(page, "Change this deal"); await press(page, "Take this deal off the pass"); await press(page, "Tap again to take it off"); await at(page, "Test Bakery");
  ok(sql("select status from deals where deal='Free tea'") === "removed", "and removal");

  await page.goto(base() + "/admin#give"); await at(page, "Give someone a pass");
  await page.getByLabel("Their name").fill("Fran Fan"); await page.getByLabel("Their email").fill(`Fan-${tag}@example.com`); await press(page, "Give pass");
  ok(await page.getByText("Pick a team.", { exact: true }).isVisible(), "a pass needs a team");
  await page.getByLabel("Which team").selectOption("Football"); await page.getByLabel("Which player").selectOption("Sample Player #22"); await press(page, "Give pass"); await at(page, "Pass No. 101 is ready");
  ok(sql("select holder_email||amount_cents||(player_id is not null) from passes") === `fan-${tag}@example.com2500true`, "the pass is saved with its credit");
  await press(page, "Give another pass"); await at(page, "Give someone a pass");
  await page.getByLabel("Their name").fill("Fran Fan"); await page.getByLabel("Their email").fill(`fan-${tag}@example.com`); await page.getByLabel("Which team").selectOption("Football"); await press(page, "Give pass");
  await page.getByText("already has Pass No. 101").waitFor(); ok(sql("select count(*) from passes") === "1", "a second pass for the same email asks first");
  await press(page, "Give pass"); await at(page, "Pass No. 102 is ready");

  sql(`insert into redemptions(pass_id,deal_id,redeemed_by) select p.id,d.id,'Fran Fan' from passes p, deals d where pass_no=101 and d.status='live'`);
  await page.goto(base() + "/admin#passes"); await at(page, "Pass holders"); await page.getByRole("link", { name: /No\. 102/ }).waitFor();
  await page.getByLabel("Find someone").fill("zzz, (x)"); await page.getByText("Nobody matches that.").waitFor();
  await page.getByLabel("Find someone").fill("101"); await page.getByRole("link", { name: /No\. 102/ }).waitFor({ state: "detached" }); await page.getByLabel("Find someone").fill("fran");
  await page.getByRole("link", { name: /No\. 101/ }).click(); await at(page, "Fran Fan"); ok(true, "search finds people by name and number");
  await page.getByRole("button", { name: /Give back/ }).click(); await press(page, "Tap again to give it back"); await page.getByText("Given back").waitFor(); ok(sql("select undone_at is not null from redemptions") === "t", "a deal used by mistake can be given back");
  await press(page, "Fix or cancel this pass"); await at(page, "Fix Pass No. 101"); await page.getByLabel("Their email").fill(`fixed-${tag}@example.com`); await press(page, "Save"); await at(page, "Fran Fan");
  ok(sql("select holder_email||(player_id is not null) from passes where pass_no=101") === `fixed-${tag}@example.comtrue`, "a mistyped email can be fixed");
  await press(page, "Fix or cancel this pass"); await at(page, "Fix Pass No. 101"); await press(page, "Cancel this pass"); await press(page, "Tap again to cancel it for good"); await at(page, "Fran Fan");
  ok(await page.getByText("Pass No. 101, cancelled").isVisible(), "a pass can be cancelled");

  await page.goBack(); await page.goBack(); ok(/#/.test(page.url()), "the back button moves between screens");
  await page.goto(base() + "/admin#staff"); await at(page, "Staff"); ok(await page.getByText("You", { exact: true }).isVisible() && !await page.getByRole("button", { name: /Remove/ }).count(), "you can’t remove yourself");
  await press(page, "Add someone"); await at(page, "Who else helps run it?"); await page.getByLabel("Their name").fill("Pat"); await page.getByLabel("Their email").fill(admin); await press(page, "Add person");
  await page.getByText("That email is already added.").waitFor(); ok(true, "the same person can’t be added twice");
  await page.goto(base() + "/admin#look"); await at(page, "School colors"); await page.getByLabel("Blue and gold").check(); await press(page, "Save"); await at(page, "You’re all caught up"); ok(sql("select colors->>'main' from schools where id='north'") === "#123C8C", "colors are saved");
  await press(page, "Menu"); await at(page, "You’re all caught up"); await press(page, "Close");

  await page.goto(base() + "/admin?id=south"); await at(page, "This page is for school admins"); ok(!/Hawks/.test(await page.locator("body").innerText()), "another school is off limits");
});
