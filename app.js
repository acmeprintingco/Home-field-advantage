// Shared by every page behind sign-in: drawing screens, forms, colors, the menu and moving between screens.
const $ = id => document.getElementById(id);
const app = $("app"), hero = $("hero");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const CHEVRON = `<svg width="9" height="16" viewBox="0 0 9 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l7 7-7 7"/></svg>`;
const LIMITS = { monthly: "Once a month", unlimited: "Every visit", once: "One time" };
// Who a pass holder shows their phone to. Each business picks one; the database allows only these.
const SHOW_TO = {
  cashier: { button: "Show the cashier", who: "Cashier", when: "Wait until you’re at the register." },
  waitstaff: { button: "Show the wait staff", who: "Wait staff", when: "Wait until you’re ready for the check." },
  bartender: { button: "Show the bartender", who: "Bartender", when: "Wait until you’re ready to pay." },
  frontdesk: { button: "Show the front desk", who: "Front desk", when: "Wait until you’re at the front desk." },
  staff: { button: "Show the staff", who: "Staff", when: "Wait until you’re ready to pay." }
};
const showTo = b => SHOW_TO[b?.show_to] || SHOW_TO.cashier;
let db, me;
// On a sample school, links to other parts of the app stay inside the sample.
const inSample = typeof SAMPLE !== "undefined", at = h => inSample && /^\/(admin|coach|business|pass|signin)\b/.test(h) ? SAMPLE + h.replace("/signin", "") : h;

/* ---------- Dates and words ---------- */
const p2 = n => String(n).padStart(2, "0");
const isoDay = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const longDay = d => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
// Adds the year when it's far off, so a wrong year in a schedule stands out.
const shortDay = d => { const t = new Date(d + "T12:00"); return t.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(Math.abs(t - Date.now()) > 300 * 864e5 ? { year: "numeric" } : {}) }); };
const clock = t => t ? new Date("2000-01-01T" + t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "Time TBA";
const money = c => "$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0 });
const count = (n, one, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const full = s => `${s.name} ${s.mascot}`;
const slug = (...w) => w.join(" ").normalize("NFKD").replace(/[\u0300-\u036f’']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 36).replace(/^-+|-+$/g, "");

/* ---------- Colors ---------- */
const HEX = /^#[0-9a-f]{6}$/i;
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
const inkOn = h => lum(h) > .179 ? "#0B0B0C" : "#FFFFFF";
function paint(c) {
  const st = document.documentElement.style;
  for (const k of ["main", "dark", "acc"]) {
    const good = c && HEX.test(c[k]);
    good ? st.setProperty(`--${k}`, c[k]) : st.removeProperty(`--${k}`);
    good ? st.setProperty(`--${k}-ink`, inkOn(c[k])) : st.removeProperty(`--${k}-ink`);
  }
}
const PALETTES = [
  ["Maroon and navy", "#7A1E2C", "#13214A", "#E0B53E"], ["Red and black", "#B8001F", "#0B0B0C", "#FFFFFF"],
  ["Blue and gold", "#123C8C", "#0A1F44", "#F2C230"], ["Green and gold", "#14532D", "#0B2E19", "#E0B53E"],
  ["Purple and gold", "#4C1D80", "#2A0F4A", "#F2C230"], ["Orange and black", "#C2410C", "#0B0B0C", "#FFFFFF"]
];
// A list of color sets plus "Choose your own". The colored block at the top previews the choice.
function colorPicker(now) {
  const OWN = PALETTES.length, keys = ["main", "dark", "acc"];
  let pick = now && HEX.test(now.main) ? PALETTES.findIndex(p => p[1] === now.main && p[2] === now.dark && p[3] === now.acc) : 0;
  if (pick < 0) pick = OWN;
  const own = { main: "#7A1E2C", dark: "#13214A", acc: "#E0B53E", ...(pick === OWN ? Object.fromEntries(keys.filter(k => HEX.test(now[k])).map(k => [k, now[k]])) : {}) };
  const of = i => i === OWN ? { ...own } : { main: PALETTES[i][1], dark: PALETTES[i][2], acc: PALETTES[i][3] };
  const bits = c => `<span class="swatch" aria-hidden="true">${keys.map(k => `<i style="background:${c[k]}"></i>`).join("")}</span>`;
  return {
    value: () => of(pick),
    html: `<div class="rows" role="radiogroup" aria-label="School colors">${[...PALETTES.map(p => p[0]), "Choose your own"].map((n, i) => `<label class="row" style="border-bottom:1px solid var(--line)"><span class="pal"><input type="radio" name="pal" value="${i}"${i === pick ? " checked" : ""}><b>${n}</b></span>${i === OWN ? "" : bits(of(i))}</label>`).join("")}</div>
      <div class="own" id="own"${pick === OWN ? "" : " hidden"}>${[["main", "Main"], ["dark", "Second"], ["acc", "Buttons"]].map(([k, l]) => `<div class="field"><label for="c-${k}">${l}</label><input type="color" id="c-${k}" value="${own[k]}"></div>`).join("")}</div>`,
    wire() {
      app.querySelectorAll("[name=pal]").forEach(r => r.onchange = () => { pick = +r.value; $("own").hidden = pick !== OWN; paint(of(pick)); });
      for (const k of keys) $("c-" + k).oninput = e => { own[k] = e.target.value; paint(of(pick)); };
    }
  };
}

/* ---------- Drawing a screen ---------- */
// title, say: what this screen is for. team: a team's name, so the icon at the top matches its sport. next: the one gold button. body: everything else.
function show({ title, say = "", step, of = 3, next = "", body = "", focus, colors, brand, team }) {
  paint(colors);
  setMark(team);
  $("brand").textContent = brand || "Home Field Advantage";
  document.title = `${title} – Home Field Advantage`;
  hero.innerHTML = `${step ? `<div class="steps">Step ${step} of ${of}<div aria-hidden="true">${Array.from({ length: of }, (_, i) => `<i class="${i < step ? "on" : ""}"></i>`).join("")}</div></div>` : ""}
    <div class="say"><h1 tabindex="-1">${esc(title)}</h1>${say ? `<p>${say}</p>` : ""}</div>${next}`;
  app.innerHTML = body;
  scrollTo(0, 0);
  ($(focus) || hero.querySelector("h1")).focus({ preventScroll: true });
}
const link = (href, text, kind = "plain") => `<a class="btn ${kind}" href="${esc(at(href))}">${text}</a>`;
const row = (title, note, href, tag) => { const t = `<span><b>${esc(title)}</b>${note ? `<span class="small">${esc(note)}</span>` : ""}</span>${tag ? `<span class="tag">${esc(tag)}</span>` : ""}`;
  return `<li>${href ? `<a class="row" href="${esc(at(href))}">${t}${tag ? "" : CHEVRON}</a>` : `<div class="row">${t}</div>`}</li>`; };
const rows = list => `<ul class="rows">${list.join("")}</ul>`;
const facts = list => `<dl class="facts">${list.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
const stats = list => `<div class="stats">${list.map(([n, l]) => `<div><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join("")}</div>`;

/* ---------- What a pass could save ---------- */
// Uses the amount on each deal, entered by the business or the school. One-time deals count once and the rest once a month until the pass ends.
// "Every visit" deals count once a month too, so the total stays believable. Deals with no amount are left out.
const dayIn = tz => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const monthsLeft = (ends, tz) => { const [y, m] = dayIn(tz).split("-"), [ey, em] = ends.split("-"); return ends < dayIn(tz) ? 0 : (ey - y) * 12 + (em - m) + 1; };
// used(deal) is true when a pass has already used that deal, this month or for good.
function savings(deals, months, used = () => false) {
  const priced = deals.filter(d => d.value_cents > 0), list = priced.map(d => { const times = Math.max(0, (d.use_limit === "once" ? Math.min(1, months) : months) - (used(d) ? 1 : 0)); return { d, times, cents: times * d.value_cents }; }).filter(x => x.times).sort((a, b) => b.cents - a.cents);
  return { list, cents: Math.floor(list.reduce((a, x) => a + x.cents, 0) / 100) * 100, left: deals.length - priced.length };
}
const worth = (cents, text, href) => cents ? `<a class="worth" href="${esc(at(href))}"><span><b class="wide">Up to ${money(cents)}</b><span>${esc(text)}</span></span>${CHEVRON}</a>` : "";
const savingsRows = s => rows(s.list.map(x => row(x.d.deal, `${x.d.businesses.name}, ${money(x.d.value_cents)}${x.d.use_limit === "once" ? " one time" : ` a month × ${x.times}`}`, null, money(x.cents))));
const savingsNote = s => `<p class="small muted">These are estimates of a typical visit. Every deal counts at most once a month, even the ones good on every visit.${s.left ? ` ${count(s.left, "deal")} with no amount ${s.left === 1 ? "isn’t" : "aren’t"} counted.` : ""}</p>`;

/* ---------- Forms ---------- */
const field = (id, label, value = "", more = "", hint = "") => `<div class="field"><label for="${id}">${label}</label>${hint ? `<span class="hint" id="${id}-hint">${hint}</span>` : ""}<input id="${id}" value="${esc(value)}" aria-describedby="${id}-err${hint ? ` ${id}-hint` : ""}" ${more}><p class="err" id="${id}-err" role="alert"></p></div>`;
const EMAIL = `type="email" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false"`;
const choice = (id, label, options, value) => `<div class="field"><label for="${id}">${label}</label><select id="${id}" aria-describedby="${id}-err">${options.map(([v, t]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(t)}</option>`).join("")}</select><p class="err" id="${id}-err" role="alert"></p></div>`;
const formErr = `<p class="err" id="form-err" role="alert"></p>`;
const actions = (save, backText, backHref) => `${formErr}<div class="actions"><button class="btn">${save}</button>${backHref == null ? "" : link(backHref, backText)}</div>`;
function fail(id, text) {
  $(id + "-err").textContent = text;
  const el = $(id); if (el) { el.setAttribute("aria-invalid", String(!!text)); if (text) el.focus(); }
}
const tidy = v => v.trim().replace(/\s+/g, " ");
const need = (id, text) => { const v = tidy($(id).value); if (!v) throw { field: id, say: text }; return v; };
const needEmail = id => { const v = $(id).value.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(v)) throw { field: id, say: "Enter their full email address." }; return v; };
// Runs a form's work once at a time, and puts any problem next to the field it's about.
function onSubmit(work, busy = "Saving…") {
  app.querySelector("form").addEventListener("submit", async e => {
    e.preventDefault();
    const btn = e.target.querySelector("button.btn:not([type=button])"), label = btn.textContent;
    if (btn.disabled) return;
    app.querySelectorAll(".err").forEach(x => fail(x.id.slice(0, -4), ""));
    btn.disabled = true; btn.textContent = busy;
    try { await work(); }
    catch (err) { if (btn.isConnected) fail(err.field && $(err.field) ? err.field : "form", err.say || oops(err)); }
    btn.disabled = false; btn.textContent = label;
  });
}
// A button that does something straight away. With sure, it asks for a second tap first.
function onTap(btn, work, sure) {
  if (!btn) return;
  btn.onclick = async () => {
    if (sure && !btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = sure; btn.removeAttribute("aria-label"); return; }
    btn.disabled = true; if ($("form-err")) fail("form", "");
    try { await work(); }
    catch (e) { if (btn.isConnected && $("form-err")) fail("form", e.say || oops(e)); }
    btn.disabled = false;
  };
}
function oops(e) {
  console.error(e);
  if (e.code === "PGRST202") return "This isn’t switched on yet.";
  if (e.code === "42501") return "You don’t have permission to do that. Try signing out and back in.";
  return "That didn’t save. Check your connection and try again.";
}
const ask = async q => { const { data, error } = await q; if (error) throw error; return data; };
// One saved row. Access rules can quietly skip a change, so insist that something was saved.
const save = q => ask(q.select().single());

/* ---------- A note to send someone, since the app can't email invites yet ---------- */
const noteFor = (name, about) => `Hi ${name.split(" ")[0]},\n\n${about}\n\nSign in here with this email address. You’ll get a code by email, so there’s no password:\n${location.origin}/signin`;
const noteBlock = (name, email, subject, text) => `<h2>Note to ${esc(name)}</h2><p class="note" id="note">${esc(text)}</p>
  <div class="actions"><button class="btn" id="copy">Copy the note</button>${email ? link(`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`, "Open in my email") : ""}</div><p class="small muted" role="status" id="copied"></p>`;
function wireCopy() {
  $("copy").onclick = async () => {
    try { await navigator.clipboard.writeText($("note").textContent); $("copied").textContent = "Copied."; }
    catch (e) { getSelection().selectAllChildren($("note")); $("copied").textContent = "It’s selected. Copy it from here."; }
  };
}

/* ---------- The ticking clock on the gold screen ---------- */
function tick(each) {
  const el = $("time"), set = () => el.textContent = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  const t = setInterval(() => { if (!el.isConnected) return clearInterval(t); set(); if (each) each(); }, 1000); set();
}

/* ---------- Moving between screens ---------- */
// Each screen has its own address after the #, so the phone's back button works.
let screens = {}, turn = 0;
const go = h => { location.hash === h || (h === "#" && !location.hash) ? draw() : location.hash = h; };
async function draw() {
  const mine = ++turn, [name, ...rest] = location.hash.slice(1).split("/").map(decodeURIComponent);
  if ($("menu").open) $("menu").close();
  // Hand each screen a way to load data that gives up if the person has already moved on.
  const load = async q => { const r = await q; if (mine !== turn) throw draw; return r; };
  try { await (screens[name] || screens[""])(load, ...rest); }
  catch (e) {
    if (e === draw || mine !== turn) return;
    console.error(e); viewProblem("This page didn’t load", "Check your connection and try again.", draw);
  }
}
function viewProblem(title, text, again) {
  show({ title, say: esc(text), next: `<button class="btn next" id="retry">Try again</button>` });
  $("retry").onclick = again;
}
function menu(everyDay, settings, who) {
  const list = items => rows(items.map(([t, h]) => `<li><a class="row" href="${esc(at(h))}"><b>${esc(t)}</b></a></li>`));
  $("mlist").innerHTML = `<div><h2 class="muted">Every day</h2>${list(everyDay)}</div><div><h2 class="muted">Settings</h2>${list([...settings, ...(inSample ? [["Be someone else", SAMPLE], ["Leave the sample", "/"]] : [["Switch account or role", "/signin"]])])}${inSample ? "" : `<ul class="rows"><li><button class="row" id="mout"><b>Sign out</b></button></li></ul>`}</div>`;
  $("who").textContent = who;
  $("menubtn").hidden = false;
  if ($("mout")) $("mout").onclick = async () => { await HFA.signOut().catch(() => {}); location.href = "/signin"; };
  // A link to the screen already showing doesn't change the address, so close the menu and redraw.
  $("mlist").querySelectorAll('a[href^="#"]').forEach(a => a.onclick = e => { e.preventDefault(); $("menu").close(); go(a.getAttribute("href")); });
}
$("menubtn").onclick = () => $("menu").showModal();
$("mclose").onclick = () => $("menu").close();
$("menu").onclick = e => { if (e.target === $("menu")) $("menu").close(); };
$("home").onclick = e => { e.preventDefault(); go("#"); };

// setUp decides whether this person belongs here. It returns the screens, or nothing if they don't.
async function begin(setUp, whoFor) {
  try {
    if (!await HFA.signedIn()) return location.replace("/signin");
    me = await HFA.access();
    if (!me.email) { await HFA.signOut().catch(() => {}); return location.replace("/signin"); }
    db = await HFA.connect();
    const found = await setUp(new URLSearchParams(location.search).get("id"));
    if (!found) return show({ title: `This page is for ${whoFor}`, say: `You’re signed in as ${esc(me.email)}.`, next: link("/signin", "See what you can open", "next") });
    screens = found;
    addEventListener("hashchange", draw);
    await draw();
  } catch (e) {
    console.error(e);
    viewProblem("This page didn’t load", "Check your connection and try again.", () => begin(setUp, whoFor));
  }
}
