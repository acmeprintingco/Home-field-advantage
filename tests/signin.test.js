// Signs in through a real browser, against a throwaway local Supabase.
//   supabase start && node tests/signin.test.js     (needs Docker, the Supabase CLI and Playwright)
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const assert = require("assert");

const cli = process.env.SUPABASE_CLI || "supabase";
const env = JSON.parse(execFileSync(cli, ["status", "-o", "json"], { cwd: __dirname + "/..", stdio: ["ignore", "pipe", "ignore"] }).toString().match(/\{[\s\S]*\}/)[0]);
assert(/127\.0\.0\.1|localhost/.test(env.API_URL), "refusing to run against anything but a local copy");
const sql = q => execFileSync("psql", [env.DB_URL, "-qAtv", "ON_ERROR_STOP=1", "-c", q]).toString().trim();
const id = Date.now().toString(36), at = n => `${n}-${id}@example.com`, school = "t-" + id;
const sleep = ms => new Promise(r => setTimeout(r, ms));

sql(`insert into schools(id,name,mascot) values('${school}','Test High','<b>Owls</b>');
  insert into teams(school_id,slug,name) values('${school}','football','Football');
  insert into platform_admins values('${at("owner")}');
  insert into school_staff(school_id,email,role) values('${school}','${at("admin")}','admin');
  insert into school_staff(school_id,team_id,email,role) select '${school}',id,'${at("coach")}','coach' from teams where school_id='${school}';
  with b as (insert into businesses(school_id,name,category) values('${school}','Test Diner','Food') returning id) insert into business_contacts select id,'${at("biz")}' from b;
  insert into passes(school_id,pass_no,team_id,holder_name,holder_email,member_name,member_email,amount_cents,ends)
    select '${school}',101,id,'Fan','${at("fan")}','Pat','${at("household")}',2500,current_date+30 from teams where school_id='${school}';`);

async function codeFor(email, seen = 0) {
  for (let i = 0; i < 40; i++, await sleep(250)) {
    const { messages } = await (await fetch(`${env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json();
    if (messages.length <= seen) continue;
    const m = await (await fetch(`${env.MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json();
    assert(!/href=/.test(m.HTML), "the email has a code and no link");
    return m.Text.match(/\b\d{6,10}\b/)[0];
  }
  throw new Error("no email for " + email);
}

(async () => {
  let passed = 0;
  const ok = (cond, what) => { assert(cond, what); passed++; console.log("ok  " + what); };
  const server = require("./serve.js"); await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const open = async () => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    page.setDefaultTimeout(8000);
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    page.on("pageerror", e => { console.error(e); process.exitCode = 1; });
    await page.goto(base + "/signin"); return page;
  };
  const heading = (page, name) => page.getByRole("heading", { name, level: 1 }).waitFor();
  const ask = async (page, email) => { await page.getByLabel("Email").fill(email); await page.getByRole("button", { name: "Email me a code" }).click(); await heading(page, "Check your email"); };
  const enter = async (page, code) => { await page.getByLabel("Code").fill(code); await page.getByRole("button", { name: "Sign in" }).click(); };
  // Someone with one place to go is taken straight there, so come back to the list.
  const inside = async page => { await page.waitForFunction(() => document.querySelector("h1").textContent !== "Check your email"); await page.goto(base + "/signin"); await heading(page, "You’re signed in"); };
  const signIn = async (email, seen) => { const page = await open(); await ask(page, email); await enter(page, await codeFor(email, seen)); await inside(page); return page; };

  try {
    delete process.env.SUPABASE_URL;
    let page = await open(); await page.goto(base + "/"); await heading(page, /^One pass/); await page.getByRole("link", { name: "Sign in" }).click(); await heading(page, "Sign-in isn’t switched on yet");
    ok(true, "sign-in stays off until it is configured");
    process.env.SUPABASE_URL = env.API_URL; process.env.SUPABASE_PUBLISHABLE_KEY = env.SECRET_KEY;
    ok((await fetch(base + "/api/config")).status === 503, "a secret key is never sent to the browser");
    process.env.SUPABASE_PUBLISHABLE_KEY = env.PUBLISHABLE_KEY;

    await page.getByRole("button", { name: "Try again" }).click(); await heading(page, "Sign in");
    await page.getByLabel("Email").fill("nope"); await page.getByRole("button", { name: "Email me a code" }).click();
    ok(await page.getByText("Enter your full email address.").isVisible(), "a bad address is caught");

    await ask(page, ` ${at("Coach")} `);
    await enter(page, "12"); ok(await page.getByText("Enter all the numbers").isVisible(), "a short code is caught");
    const code = await codeFor(at("coach"));
    await enter(page, code.replace(/./g, d => 9 - d)); await page.getByText("That code didn’t work").waitFor(); ok(true, "a wrong code is refused");
    ok(await page.getByRole("button", { name: /Send a new code in/ }).isDisabled(), "a new code has a wait");
    await page.reload(); await heading(page, "Check your email"); ok(true, "the code step survives a reload");
    await enter(page, code.slice(0, 3) + " " + code.slice(3)); await page.waitForURL(/\/coach\?id=/); ok(true, "someone with one place to go is taken there");
    await inside(page);
    const text = await page.locator("main").innerText();
    ok(/Football\s+Coach · Test High <b>Owls<\/b>/.test(text), "coach sees their team, with names shown as plain text");
    ok(!/admin|Owner|Diner|Pass No/.test(text), "coach sees nothing else");
    await page.reload(); await heading(page, "You’re signed in"); ok(true, "stays signed in after a reload");
    await page.getByRole("button", { name: "Sign out" }).click(); await heading(page, "Sign in");
    await page.reload(); await heading(page, "Sign in"); ok(true, "sign out sticks");
    await page.goto(base + "/"); await heading(page, /^One pass/); await page.getByRole("link", { name: "Look around a sample school" }).click(); await heading(page, "Pick a sample school"); ok(true, "the front page leads to the sample schools");
    await page.getByRole("link", { name: /Tigers/ }).click(); await page.waitForURL(/\/tigers/); await heading(page, "Who do you want to be?"); ok(true, "a sample school still opens at its old address");

    const cases = { owner: /All schools\s+Owner/, admin: /School admin/, biz: /Test Diner\s+Business/, fan: /Pass No\. 101\s+Your pass · .* good through/, household: /Pass No\. 101\s+Shared with you/, nobody: /Nothing is linked to this email yet/ };
    await Promise.all(Object.entries(cases).map(async ([who, re]) => {
      const p = await signIn(at(who)); const t = await p.locator("main").innerText();
      ok(re.test(t) && (t.match(/^(All schools|Test |Football|Advantage)/gm) || []).length === (who === "nobody" ? 0 : 1), `${who} signs in and sees only their own`);
    }));
    page = await signIn(at("coach"), 1); ok(true, "a returning person gets a code too");
    sql(`delete from auth.users where email='${at("coach")}'`);
    await page.evaluate(() => { const s = JSON.parse(localStorage["hfa-session"]); s.expires_at = 1; localStorage["hfa-session"] = JSON.stringify(s); });
    await page.reload(); await heading(page, "Sign in"); ok(true, "a deleted account is sent back to sign-in");
    console.log(`=== ${passed} passed`);
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error("FAILED: " + (e.stack || e)); process.exit(1); });
