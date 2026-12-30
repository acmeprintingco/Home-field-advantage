// Walks the owner screens in a real browser, against a throwaway local Supabase.
//   supabase start && node tests/owner.test.js     (needs Docker, the Supabase CLI and Playwright)
// Set SHOTS=<folder> to also save a picture of each screen.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const assert = require("assert");

const cli = process.env.SUPABASE_CLI || "supabase";
const env = JSON.parse(execFileSync(cli, ["status", "-o", "json"], { cwd: __dirname + "/..", stdio: ["ignore", "pipe", "ignore"] }).toString().match(/\{[\s\S]*\}/)[0]);
assert(/127\.0\.0\.1|localhost/.test(env.API_URL), "refusing to run against anything but a local copy");
const sql = q => execFileSync("psql", [env.DB_URL, "-qAtv", "ON_ERROR_STOP=1", "-c", q]).toString().trim();
const id = Date.now().toString(36), owner = `boss-${id}@example.com`, admin = `ad-${id}@example.com`, coach = `co-${id}@example.com`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
sql(`truncate schools cascade; insert into platform_admins values('${owner}')`);

async function codeFor(email) {
  for (let i = 0; i < 40; i++, await sleep(250)) {
    const { messages } = await (await fetch(`${env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json();
    if (messages.length) return (await (await fetch(`${env.MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json()).Text.match(/\b\d{6,10}\b/)[0];
  }
  throw new Error("no email for " + email);
}

(async () => {
  let passed = 0, shot = 0;
  const ok = (cond, what) => { assert(cond, what); passed++; console.log("ok  " + what); };
  process.env.SUPABASE_URL = env.API_URL; process.env.SUPABASE_PUBLISHABLE_KEY = env.PUBLISHABLE_KEY;
  const server = require("./serve.js"); await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const open = async (path, opts = {}) => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, ...opts })).newPage();
    page.setDefaultTimeout(8000);
    if (!process.env.SHOTS) await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    page.on("pageerror", e => { console.error(e); process.exitCode = 1; });
    await page.goto(base + path); return page;
  };
  const at = async (page, name) => {
    await page.getByRole("heading", { name, level: 1 }).waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling: " + name);
    if (process.env.SHOTS) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${process.env.SHOTS}/${String(++shot).padStart(2, "0")}.png` }); }
  };
  const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
  const signIn = async email => {
    const page = await open("/signin"); await at(page, "Sign in");
    await page.getByLabel("Email").fill(email); await press(page, "Email me a code"); await at(page, "Check your email");
    await page.getByLabel("Code").fill(await codeFor(email)); await press(page, "Sign in"); await at(page, "You’re signed in"); return page;
  };

  try {
    let page = await open("/owner"); await at(page, "Sign in"); ok(true, "a visitor is sent to sign in");

    page = await signIn(owner);
    await page.getByRole("link", { name: /All schools/ }).click(); await at(page, "Add your first school");
    ok(true, "All schools opens the owner page");

    await press(page, "Add a school"); await at(page, "Which school?");
    await press(page, "Next"); ok(await page.getByText("Enter the school’s name.").isVisible(), "an empty name is caught");
    await page.getByLabel("School name").fill("Test <i>High</i>"); await page.getByLabel("Mascot").fill("Owls"); await page.getByLabel("Town").fill("Sampleville");
    await press(page, "Next"); await at(page, "Pick their colors");
    await page.getByLabel("Green and gold").check(); await at(page, "Pick their colors");
    ok(await page.locator(".hero").evaluate(e => getComputedStyle(e).backgroundColor) === "rgb(20, 83, 45)", "picking colors previews them");
    await press(page, "Back"); ok(await page.getByLabel("Mascot").inputValue() === "Owls", "going back keeps what was typed");
    await press(page, "Next"); ok(await page.getByLabel("Green and gold").isChecked(), "and the colors");
    await press(page, "Next"); await at(page, "Who runs it at the school?");
    await page.getByLabel("Their name").fill("Alex Admin"); await page.getByLabel("Their email").fill("nope");
    await press(page, "Add school"); ok(await page.getByText("Enter their full email address.").isVisible(), "a bad email is caught");

    // The connection drops after the school is saved but before the admin is.
    await page.getByLabel("Their email").fill(` ${admin.toUpperCase()} `);
    await page.route("**/rest/v1/school_staff*", r => r.abort());
    await press(page, "Add school"); await page.getByText("That didn’t save.").waitFor();
    await page.unroute("**/rest/v1/school_staff*");
    await press(page, "Add school"); await at(page, "Test <i>High</i> Owls is added");
    ok(sql("select count(*) from schools") === "1", "trying again doesn’t add the school twice");
    ok(sql("select id||published||(colors->>'main') from schools") === "test-i-high-ifalse#14532D", "the school is saved, not public yet");
    ok(sql("select email||role from school_staff") === admin + "admin", "the admin is saved in lowercase");
    ok((await page.locator("#note").innerText()).includes(`${base}/signin`), "the note has the sign-in link");

    await press(page, "Back to schools"); await at(page, "Your schools");
    await page.getByRole("button", { name: /Owls/ }).click(); await at(page, "Test <i>High</i> Owls");
    await press(page, "Change name or colors"); await at(page, "School name");
    await page.getByLabel("School name").fill("Test High"); await press(page, "Next"); await at(page, "School colors");
    await page.getByLabel("Choose your own").check(); await page.getByLabel("Main").fill("#ffe600"); await at(page, "School colors");
    ok(await page.locator(".hero").evaluate(e => getComputedStyle(e).color) === "rgb(11, 11, 12)", "text turns dark on a light color");
    await press(page, "Save"); await at(page, "Test High Owls");
    ok(sql("select name||(colors->>'main') from schools") === "Test High#ffe600", "changes are saved");

    await page.getByRole("button", { name: "Remove Alex Admin" }).click();
    ok(sql("select count(*) from school_staff") === "1", "removing an admin takes two taps");
    await press(page, "Tap again to remove"); await page.getByText("Nobody yet.").waitFor();
    ok(sql("select count(*) from school_staff") === "0", "then the admin is removed");
    await press(page, "Back to schools"); await at(page, "Test High Owls needs an admin"); ok(true, "a school with no admin becomes the next step");
    await press(page, "Add an admin"); await at(page, "Who runs it at the school?");
    await page.getByLabel("Their name").fill("Alex Admin"); await page.getByLabel("Their email").fill(admin);
    await press(page, "Add admin"); await at(page, "Alex Admin is added"); await press(page, "Back to schools"); await at(page, "Your schools");

    await press(page, "Add a school"); await at(page, "Which school?");
    await page.getByLabel("School name").fill("test high"); await page.getByLabel("Mascot").fill("owls"); await page.getByLabel("Town").fill("Sampleville");
    await press(page, "Next"); ok(await page.getByText("You’ve already added this school.").isVisible(), "the same school can’t be added twice");
    await page.getByLabel("School name").fill("Test i High i"); await page.getByLabel("Mascot").fill("Hawks");
    await press(page, "Next"); await at(page, "Pick their colors"); await press(page, "Next"); await at(page, "Who runs it at the school?");
    await page.getByLabel("Their name").fill("Sam"); await page.getByLabel("Their email").fill(coach);
    await press(page, "Add school"); await at(page, "Test i High i Hawks is added");
    ok(sql("select id from schools where mascot='Hawks'") === "test-i-high-i-hawks", "a taken short name gets a different one");

    await press(page, "Menu"); await page.getByRole("dialog").waitFor(); await at(page, "Test i High i Hawks is added");
    await page.keyboard.press("Escape"); ok(!await page.getByRole("dialog").isVisible(), "the menu opens and closes");
    await press(page, "Menu"); await press(page, "Sign out"); await at(page, "Sign in"); ok(true, "the menu signs you out");

    page = await signIn(admin); await page.goto(base + "/owner"); await at(page, "This page is for the owner");
    ok(!/Hawks|Add a school/.test(await page.locator("body").innerText()), "a school admin can’t use the owner page");
    const refused = await page.evaluate(async () => (await (await HFA.connect()).from("schools").insert({ id: "sneaky", name: "x", mascot: "y" })).error?.code);
    ok(refused === "42501", "and the database refuses them too");
    console.log(`=== ${passed} passed`);
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error("FAILED: " + (e.stack || e)); process.exit(1); });
