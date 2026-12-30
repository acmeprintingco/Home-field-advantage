// Checks the featured deals on the front page, with made-up answers standing in for the database. Needs only a browser.
const { chromium } = require("playwright"), assert = require("assert"), server = require("./serve.js");
let passed = 0; const ok = (c, what) => { assert(c, what); passed++; console.log("ok  " + what); };
const teams = ["Football", "Volleyball", "Girls Basketball", "Wrestling", "Golf"].map((name, i) => ({ id: "t" + i, name, sort: 9 - i }));
const school = { name: "Test", mascot: "Owls", time_zone: "America/Chicago", teams };
const deal = (n, team_ids, more = {}) => ({ deal: "Deal " + n, team_ids, businesses: { id: "b" + n, name: "Shop " + n, paused_until: null, schools: school, ...more } });
(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r)); const root = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch();
  const open = async (answer, width = 390) => {
    const page = await (await browser.newContext({ viewport: { width, height: 844 }, colorScheme: process.env.DARK ? "dark" : "light", deviceScaleFactor: 2 })).newPage(); page.setDefaultTimeout(5000);
    page.on("pageerror", e => { console.error(e); process.exitCode = 1; });
    await page.route("**/api/config", r => answer === "off" ? r.fulfill({ status: 503, json: { error: "not_configured" } }) : r.fulfill({ json: { url: "https://db.example", key: "sb_publishable_test" } }));
    await page.route("https://db.example/**", r => answer === "down" ? r.abort() : r.fulfill({ json: answer, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }));
    await page.goto(root + "/"); await page.waitForLoadState("networkidle"); return page;
  };
  const cards = page => page.locator(".deals > li"), seen = (page, i) => cards(page).nth(i).locator(".team:visible").allInnerTexts();
  try {
    let page = await open([deal(1, null), deal(2, ["t0", "t1", "t2"]), deal(3, ["t3"], { paused_until: "2999-01-01" }), deal(1, ["t0"]), deal(4, ["gone"]), deal(5, ["t0"]), deal(6, null)]);
    assert.deepEqual(await cards(page).locator("> b").allInnerTexts(), ["Deal 1", "Deal 2", "Deal 5"]); ok(true, "shows three deals: one per business, none paused, none without a team");
    assert.deepEqual(await seen(page, 0), ["Golf", "Wrestling", "Girls Basketball", "2"]); ok(true, "five teams show as three and a plus");
    assert.deepEqual(await seen(page, 1), ["Girls Basketball", "Volleyball", "Football"]); ok(await cards(page).nth(1).locator(".more").count() === 0, "exactly three teams show with no plus");
    assert.deepEqual(await seen(page, 2), ["Football"]); ok(!/example/i.test(await page.locator("#deals").innerText()), "real deals aren't called examples");
    await page.getByRole("button", { name: "Show 2 more teams" }).click(); assert.deepEqual(await seen(page, 0), ["Golf", "Wrestling", "Girls Basketball", "Volleyball", "Football"]); ok(true, "tapping the plus shows the rest");
    page = await open([deal("<img src=x>", null, { name: "<b>x</b>" })]); ok(await page.locator("#deals img, #deals .small b").count() === 0, "a business's words can't add code to the page");
    page = await open("down"); ok(await page.locator("#deals").isHidden() && await page.getByRole("heading", { name: "How it works" }).isVisible(), "if the database can't be reached, the rest of the page still works");
    for (const answer of ["off", []]) { page = await open(answer); ok(/examples from a sample school/.test(await page.locator("#deals").innerText()) && await cards(page).count() === 3, "with no open school, labelled examples show"); }
    for (const w of [320, 390, 1280]) { page = await open([], w); await page.evaluate(() => document.fonts.ready); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `fits a ${w} wide screen`); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/featured-${w}.png`, fullPage: true }); }
    console.log(`=== featured: ${passed} passed`);
  } catch (e) { console.error(`FAILED after ${passed}: ${e.stack}`); process.exitCode = 1; } finally { await browser.close(); server.close(); }
})();
