// Walks the business screens. `supabase start && node tests/business.test.js`; it adds its own school.
const { run, sql, tag, base } = require("./browser.js");
const biz = `bz-${tag}@example.com`, s = `b-${tag}`, mine = `business_id=(select id from businesses where school_id='${s}' and name='Test Bakery')`;
sql(`insert into schools(id,name,mascot) values('${s}','North High','Owls'); insert into teams(school_id,slug,name,sort) values('${s}','football','Football',1),('${s}','golf','Golf',2);
  insert into businesses(school_id,name,category) values('${s}','Test Bakery','Food'),('${s}','Other Shop','Shopping');
  insert into business_contacts(business_id,email,name) select id,'${biz}','Bo' from businesses where school_id='${s}' and name='Test Bakery'`);

run(async ({ ok, at, press, signIn }) => {
  const page = await signIn(biz), text = () => page.locator("body").innerText();
  await page.getByRole("link", { name: /Test Bakery/ }).click(); await at(page, "What’s your deal?"); ok(true, "a new business starts with its deal");
  await press(page, "Next"); ok(await page.getByText("Say what they get.").isVisible(), "an empty deal is caught");
  await page.getByLabel("Your deal").fill("Free <i>cookie</i>"); await press(page, "Next"); await at(page, "How often can someone use it?");
  await page.goBack(); await at(page, "What’s your deal?"); ok(await page.getByLabel("Your deal").inputValue() === "Free <i>cookie</i>", "the back button keeps what they typed"); await press(page, "Next");
  await press(page, "Once a month"); await at(page, "Any rules?"); await page.getByLabel("Rules").fill("One per visit"); await press(page, "Send to the school"); await at(page, "Sent. The school will take a look.");
  ok(sql(`select status||use_limit||fine_print from deals where ${mine}`) === "pendingmonthlyOne per visit", "the deal is sent for approval");
  await press(page, "See what your staff will see"); await at(page, "Look for a gold screen with a moving clock"); const a = await page.locator("#time").innerText(); await page.waitForTimeout(1200); ok(a !== await page.locator("#time").innerText(), "the sample clock moves");
  await press(page, "Change who they show"); await at(page, "Who should pass holders show?"); await page.getByLabel("Show the wait staff").check(); await press(page, "Save"); await page.getByText("Wait staff: this pass is good").waitFor(); ok(sql(`select show_to from businesses where school_id='${s}' and name='Test Bakery'`) === "waitstaff", "they pick who pass holders show");

  sql(`update deals set status='live' where ${mine}; update businesses set status='live' where school_id='${s}' and name='Test Bakery'`);
  await press(page, "Got it"); await at(page, "Your deal is live"); ok(/will see it when North High Owls opens the pass/.test(await text()), "it says when the school isn’t open yet");
  sql(`update schools set published=true where id='${s}'; insert into passes(school_id,pass_no,team_id,holder_name,holder_email,amount_cents,ends) select '${s}',101,id,'Secret Fan','f@example.com',2500,current_date+30 from teams where school_id='${s}' and slug='golf';
    insert into redemptions(pass_id,deal_id,redeemed_by,redeemed_at) select p.id,d.id,'Secret Fan',t from passes p, deals d, (values (now()),(now()-interval '70 days')) v(t) where p.school_id='${s}' and d.${mine}`);
  await page.reload(); await at(page, "Your deal is live"); ok(/1\s+this month\s+2\s+this season/.test(await text()) && !/Secret/.test(await text()), "it counts uses without naming anyone");

  await page.getByRole("link", { name: /cookie/ }).click(); await at(page, "Change this deal"); await page.getByLabel("How often").selectOption("unlimited"); await press(page, "Save"); await at(page, "Your deal is live"); ok(sql(`select use_limit from deals where ${mine}`) === "unlimited", "a better deal goes live right away");
  await page.getByRole("link", { name: /cookie/ }).click(); await at(page, "Change this deal"); await page.getByLabel("How often").selectOption("once"); await press(page, "Save"); await at(page, "Your change is sent"); await press(page, "Done"); await at(page, "Your deal is live");
  ok(await page.getByText("Change waiting").isVisible() && sql(`select use_limit from deals where ${mine}`) === "unlimited", "a smaller deal waits for the school");
  await page.getByRole("link", { name: /cookie/ }).click(); await at(page, "Change this deal"); ok(await page.getByLabel("How often").inputValue() === "once", "opening it again shows the change they asked for");
  await press(page, "Take this deal off the pass"); await press(page, "Tap again to take it off"); await at(page, "The school will take it off"); await press(page, "Done"); await at(page, "Your deal is live"); ok(await page.getByText("Coming off").isVisible(), "taking a live deal off waits too");

  await press(page, "Add another deal"); await at(page, "Add a deal"); await page.getByLabel("What does a pass holder get?").fill("Free tea"); await page.getByLabel("Everyone").uncheck(); await page.getByLabel("Football fans").check(); await press(page, "Send to the school"); await at(page, "Your deal is live"); ok(/Free tea/.test(await text()), "they can add a second deal for one team");
  await page.goto(base() + "/business#pause"); await at(page, "Pause your deals?"); await press(page, "Pause my deals"); ok(await page.getByText("Pick a day after today.").isVisible(), "a pause needs an end");
  await page.getByLabel("Bring them back on").fill("2030-01-15"); await press(page, "Pause my deals"); await at(page, "Your deals are paused"); ok(/January 15, 2030/.test(await text()), "deals can be paused");
  await page.goto(base() + "/business#info"); await at(page, "Business info"); await page.getByLabel("Address").fill("2 Main St"); await press(page, "Save"); await at(page, "Your deals are paused"); ok(sql(`select address||paused_until from businesses where school_id='${s}' and name='Test Bakery'`) === "2 Main St2030-01-15", "changing the address keeps the pause");
  await press(page, "Change or end the pause"); await press(page, "Bring them back now"); await at(page, "Your deal is live"); ok(true, "and brought back");
  await page.goto(base() + "/business?id=" + sql(`select id from businesses where school_id='${s}' and name='Other Shop'`)); await at(page, "This page is for businesses"); ok(true, "a business can’t open another one");
  sql(`update businesses set status='closed' where school_id='${s}'`); await page.goto(base() + "/business"); await at(page, "Your deals are off the pass"); ok(true, "a closed business is told so");
});
