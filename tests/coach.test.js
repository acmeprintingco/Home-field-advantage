// Walks the coach screens. `supabase start && node tests/coach.test.js`; it adds its own school.
const { run, sql, tag, base } = require("./browser.js");
const coach = `co-${tag}@example.com`, s = `c-${tag}`, q = w => sql(`${w} where team_id=(select id from teams where school_id='${s}' and slug='football')`);
sql(`insert into schools(id,name,mascot,published,colors) values('${s}','North High','Owls',true,'{"main":"#7A1E2C","dark":"#13214A","acc":"#E0B53E"}');
  insert into teams(school_id,slug,name,goal_passes) values('${s}','football','Football',10),('${s}','golf','Golf',10);
  insert into school_staff(school_id,team_id,email,name,role) select '${s}',id,'${coach}','Casey','coach' from teams where school_id='${s}' and slug='football'`);

run(async ({ ok, at, press, signIn }) => {
  const page = await signIn(coach);
  await page.getByRole("link", { name: /Football/ }).click(); await at(page, "Add your players"); ok(await page.getByText("Step 1 of 3").isVisible(), "a new team starts with its players");
  await page.getByLabel("Your roster").fill("nobody here"); await press(page, "Check the list"); ok(await page.getByText("Nobody to add.").isVisible(), "a list with no players is caught");
  await page.getByLabel("Your roster").fill("7 Ann <b>Example</b>\n12 Bo Example\n22\tCy Example\nDee Example"); await press(page, "Check the list"); await at(page, "Add 3 players?");
  ok(/Left out\s+Dee Example: no jersey number/.test(await page.locator("main").innerText()), "it says who was left out, before adding");
  await press(page, "Go back and fix"); await at(page, "Add your players"); ok((await page.getByLabel("Your roster").inputValue()).includes("Dee Example"), "going back keeps the list");
  await press(page, "Check the list"); await press(page, "Add 3 players"); await at(page, "Add your schedule");
  ok(q("select count(*) from players") === "3", "the players are saved");

  await page.getByLabel("Schedule file").setInputFiles({ name: "s.csv", mimeType: "text/csv", buffer: Buffer.from("Date,Time,Opponent,Home/Away\n8/28/2027,7:00 PM,South High,Away\n1/8/2026,6:00 PM,West High,Home\n") });
  await press(page, "Check the schedule"); await at(page, "Add 2 events?"); await press(page, "Add 2 events"); await at(page, "Tell your players");
  ok(q("select string_agg(opponent||home_away||event_time,',' order by event_date) from events") === "West HighHome18:00:00,South HighAway19:00:00", "the schedule is saved");
  ok(/North High Owls Football.*\$25/.test(await page.locator("#note").innerText()), "there is a message for players");
  await press(page, "Go to my team"); await at(page, "10 more passes to reach your goal"); ok(await page.getByText("at South High").isVisible(), "home shows the next game");

  sql(`insert into passes(school_id,pass_no,team_id,player_id,holder_name,holder_email,amount_cents,ends) select '${s}',100+n,t.id,case when n<4 then p.id end,'Secret Buyer','b@example.com',2500,current_date+30 from generate_series(1,4) n, teams t join players p on p.team_id=t.id and jersey='22' where t.school_id='${s}'`);
  await page.reload(); await at(page, "6 more passes to reach your goal"); ok(/4 of 10 passes, \$100 raised[\s\S]*Cy Example #22\s+3 passes/.test(await page.locator("body").innerText()), "home counts passes and shows the top player");
  await page.getByRole("link", { name: /Pass totals/ }).click(); await at(page, "Pass totals"); ok(/The whole team\s+1/.test(await page.locator("main").innerText()) && !/Secret/.test(await page.locator("body").innerText()), "totals add up and never name buyers");

  await page.goto(base() + "/coach#players"); await at(page, "Players"); await page.getByRole("link", { name: /Ann/ }).click(); await at(page, "Ann <b>Example</b> #7");
  await page.getByLabel("Jersey number").fill("22"); await press(page, "Save"); ok(await page.getByText("Cy Example already has number 22").isVisible(), "two players can’t share a number");
  await page.getByLabel("Jersey number").fill("8"); await press(page, "Save"); await at(page, "Players"); ok(q("select string_agg(jersey,',' order by jersey::int) from players") === "8,12,22", "a player can be changed");
  await page.getByRole("link", { name: /Cy/ }).click(); await at(page, "Cy Example #22"); await press(page, "Take off the team"); await press(page, "Tap again to take them off"); await at(page, "Players");
  await page.goto(base() + "/coach#totals"); await at(page, "Pass totals"); ok(/no longer on the team\s+3/.test(await page.locator("main").innerText()), "a removed player’s passes still count");
  await page.goto(base() + "/coach#addplayers"); await at(page, "Add your players"); await page.getByLabel("Your roster").fill("12 Bo Example\n22 New Example"); await press(page, "Check the list"); await at(page, "Add 1 player?"); ok(await page.getByText("already on your team").isVisible(), "pasting a roster again skips who’s there");
  await press(page, "Add 1 player"); await at(page, "Players");

  await page.goto(base() + "/coach#import"); await at(page, "Add your schedule"); await page.getByLabel("Or paste").fill("Date\tTime\tOpponent\tHome/Away\n8/28/2027\t6:30 PM\tSouth High\tAway\n1/8/2026\t6:00 PM\tWest High\tHome");
  await press(page, "Check the schedule"); await at(page, "Update 1 event?"); await press(page, "Update 1 event"); await at(page, "Schedule");
  ok(q("select count(*)||max(event_time)::text from events") === "218:30:00", "uploading again updates games and adds no doubles");
  await page.getByRole("link", { name: /West High/ }).click(); await at(page, "vs. West High"); await page.getByLabel("Final score").fill("W 28-14"); await press(page, "Save"); await at(page, "Schedule"); ok(await page.getByText(/W 28-14/).isVisible(), "a score can be added");
  await press(page, "Add a game"); await at(page, "Add a game"); await page.getByLabel("Opponent").fill("East High"); await press(page, "Add game"); ok(await page.getByText("Pick a date.").isVisible(), "a game needs a date");
  await page.getByLabel("Date").fill("2027-09-10"); await page.getByLabel("Time").fill(""); await press(page, "Add game"); await at(page, "Schedule"); ok(await page.getByText(/Time TBA/).isVisible(), "a game can be added with no time yet");
  await page.getByRole("link", { name: /East High/ }).click(); await at(page, "vs. East High"); await press(page, "Delete this event"); await press(page, "Tap again to delete it"); await at(page, "Schedule"); ok(q("select count(*) from events") === "2", "a game can be deleted");

  await page.goto(base() + "/coach#goal"); await at(page, "Season goal"); await page.getByLabel("Pass goal").fill("4"); await press(page, "Save"); await at(page, "You reached your goal"); ok(true, "the goal can be changed");
  await press(page, "Menu"); ok(!await page.getByText("Back to the school").isVisible(), "a coach isn’t offered the school’s page");
  await page.goto(base() + "/coach?id=" + sql(`select id from teams where school_id='${s}' and slug='golf'`)); await at(page, "This page is for coaches"); ok(true, "a coach can’t open another team");
  sql(`update schools set published=false where id='${s}'`); await page.goto(base() + "/coach"); await at(page, "You reached your goal"); ok(true, "it all works before the school opens to fans");
});
