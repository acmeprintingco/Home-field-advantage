// Shared by the browser checks: a real browser, this site, and a throwaway local Supabase.
// Set SHOTS=<folder> to also save a picture of each screen.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const assert = require("assert"), path = require("path");

const cli = process.env.SUPABASE_CLI || "supabase";
const env = JSON.parse(execFileSync(cli, ["status", "-o", "json"], { cwd: __dirname + "/..", stdio: ["ignore", "pipe", "ignore"] }).toString().match(/\{[\s\S]*\}/)[0]);
assert(/127\.0\.0\.1|localhost/.test(env.API_URL), "refusing to run against anything but a local copy");
const sql = q => execFileSync("psql", [env.DB_URL, "-qAtv", "ON_ERROR_STOP=1", "-c", "set client_min_messages=warning", "-c", q]).toString().trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
let root;

async function codeFor(email, seen = 0) {
  for (let i = 0; i < 40; i++, await sleep(250)) {
    const { messages } = await (await fetch(`${env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json();
    if (messages.length > seen) return (await (await fetch(`${env.MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json()).Text.match(/\b\d{6,10}\b/)[0];
  }
  throw new Error("no email for " + email);
}

exports.sql = sql; exports.tag = Date.now().toString(36); exports.base = () => root;
exports.run = async checks => {
  let passed = 0, shot = 0;
  const name = path.basename(process.argv[1], ".test.js");
  const ok = (cond, what) => { assert(cond, what); passed++; console.log("ok  " + what); };
  process.env.SUPABASE_URL = env.API_URL; process.env.SUPABASE_PUBLISHABLE_KEY = env.PUBLISHABLE_KEY;
  const server = require("./serve.js"); await new Promise(r => server.listen(0, "127.0.0.1", r));
  root = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const open = async (where, opts = {}) => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, ...opts })).newPage();
    page.setDefaultTimeout(8000);
    if (!process.env.SHOTS) await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    page.on("pageerror", e => { console.error(e); process.exitCode = 1; });
    await page.goto(root + where); return page;
  };
  // Waits for a screen by its heading, and checks nothing runs off the side.
  const at = async (page, heading) => {
    await page.getByRole("heading", { name: heading, level: 1, exact: typeof heading === "string" }).waitFor().catch(async e => { throw new Error(`expected “${heading}”, got “${await page.locator("h1").innerText()}”: ${await page.locator(".err").allInnerTexts()}`); });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling: " + heading);
    if (process.env.SHOTS) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${String(++shot).padStart(2, "0")}.png` }); }
  };
  // Presses a button or follows a link by its exact words.
  const press = (page, words) => page.getByRole("button", { name: words, exact: true }).or(page.getByRole("link", { name: words, exact: true })).first().click();
  const signIn = async (email, where) => {
    const page = await open("/signin"); await at(page, "Sign in");
    await page.getByLabel("Email").fill(email); await press(page, "Email me a code"); await at(page, "Check your email");
    await page.getByLabel("Code").fill(await codeFor(email)); await press(page, "Sign in"); await page.waitForFunction(() => document.querySelector("h1").textContent !== "Check your email");
    await page.goto(root + (where || "/signin")); if (!where) await at(page, "You’re signed in");
    return page;
  };
  try { await checks({ ok, open, at, press, signIn }); console.log(`=== ${name}: ${passed} passed`); }
  catch (e) { console.error(`FAILED after ${passed}: ${e.stack || e}`); process.exitCode = 1; }
  finally { await browser.close(); server.close(); }
};
