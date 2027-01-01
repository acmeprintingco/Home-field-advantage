// The school admin: one decision at a time, giving out passes, businesses, teams and people.
const SPORTS = ["Football", "Volleyball", "Boys Basketball", "Girls Basketball", "Wrestling", "Track & Field", "Cross Country", "Baseball", "Softball", "Boys Soccer", "Girls Soccer", "Golf", "Tennis", "Swimming", "Cheer", "Dance", "Band", "Speech"];
const KINDS = ["Food", "Fun", "Shopping", "Services"];
let S, teams = [], businesses = [], totals = {};
const screen = o => show({ colors: S.colors, brand: full(S), ...o });

async function loadAll() {
  const [s, t, b, n] = await Promise.all([
    ask(db.from("schools").select("*,school_staff(id,name,email,role,team_id)").eq("id", S.id).single()),
    ask(db.from("teams").select("id,name,slug,goal_passes,sort").eq("school_id", S.id).order("sort").order("name")),
    ask(db.from("businesses").select("*,business_contacts(email,name,phone),deals(*,deal_changes(*))").eq("school_id", S.id).order("name")),
    ask(db.rpc("team_totals", { p_school: S.id }))
  ]);
  S = s; teams = t; businesses = b; totals = Object.fromEntries(n.map(x => [x.team_id, x]));
}
const sold = () => Object.values(totals).reduce((a, x) => a + x.passes, 0);
const coaches = id => S.school_staff.filter(x => x.role === "coach" && x.team_id === id);
// Everything waiting for a yes: new deals first, then changes. Oldest first.
const waiting = () => businesses.filter(b => b.status !== "closed").flatMap(b => b.deals.flatMap(d => {
  if (d.status === "pending") return [{ b, d, at: d.created_at }];
  const c = d.status === "live" && changeOf(d); return c ? [{ b, d, c, at: c.requested_at }] : [];
})).sort((x, y) => x.at < y.at ? -1 : 1);
const businessNote = b => b.status === "closed" ? "Closed" : b.paused_until > isoDay() ? `Paused until ${shortDay(b.paused_until)}` : b.status === "invited" ? (b.deals.some(d => d.status === "pending") ? "Deal needs your OK" : "Hasn’t added a deal yet") : count(b.deals.filter(d => d.status === "live").length, "live deal");

// Live deals a new pass could use today. No team means only the deals open to everyone.
const onPass = team => businesses.filter(b => b.status === "live" && !(b.paused_until > dayIn(S.time_zone))).flatMap(b => b.deals.filter(d => d.status === "live" && (!d.team_ids || d.team_ids.includes(team))).map(d => ({ ...d, businesses: b })));
const worthNow = team => savings(onPass(team), monthsLeft(S.season_ends, S.time_zone));
async function passWorth(load) {
  await load(loadAll());
  const s = worthNow(), extra = teams.map(t => [t, worthNow(t.id).cents]).filter(([, c]) => c > s.cents);
  const blank = businesses.filter(b => b.status === "live").flatMap(b => b.deals.filter(d => d.status === "live" && !d.value_cents).map(d => row(d.deal, b.name, `#deal/${b.id}/${d.id}`)));
  screen({ title: s.cents ? `A pass can save up to ${money(s.cents)}` : "What a pass can save", say: s.cents ? `That’s for a ${money(S.pass_price_cents)} pass given out today and used for every deal through ${longDay(S.season_ends)}.` : "Add about how much each deal saves, and the total shows up here.",
    body: `${s.list.length ? savingsRows(s) : ""}${extra.length ? `<h2>With team-only deals</h2>${rows(extra.map(([t, c]) => row(`${t.name} fans`, "", null, `Up to ${money(c)}`)))}` : ""}${blank.length ? `<h2>Needs an amount</h2>${rows(blank)}` : ""}${s.list.length ? savingsNote(s) : ""}${link("#", "Back")}` });
}

async function home(load) {
  await load(loadAll());
  const w = waiting(), quick = [row("Give someone a pass", "Once they’ve paid", "#give"), row("Pass holders", "Find a pass or fix a mistake", "#passes"), row("Businesses", count(businesses.filter(b => b.status !== "closed").length, "business", "businesses"), "#businesses"), row("Teams and coaches", count(teams.length, "team"), "#teams"), row("What a pass can save", worthNow().cents ? `Up to ${money(worthNow().cents)} in deals` : "Add amounts to your deals to see it", "#savings")];
  if (!teams.length) return screen({ title: "Add your first team", say: "Every pass helps a team, so start there.", next: link("#addteam", "Add a team", "next"),
    body: `<h2>What comes next</h2><p class="muted">After that you’ll add local businesses, approve their deals and open the school to fans. This page always shows the next step.</p>` });
  if (w.length) return approve(w, quick);
  const live = businesses.filter(b => b.status === "live" && b.deals.some(d => d.status === "live"));
  const season = `<h2>This season</h2>${stats([[sold().toLocaleString("en-US"), sold() === 1 ? "pass" : "passes"], [money(Object.values(totals).reduce((a, x) => a + x.raised_cents, 0)), "raised"], [live.length, live.length === 1 ? "business with a deal" : "businesses with deals"]])}`;
  if (!businesses.length) return screen({ title: "Add your first business", say: "They choose the deal. You approve it.", next: link("#addbusiness", "Add a business", "next"), body: rows(quick) });
  if (live.length && !S.published) return screen({ title: "Ready to open to fans?", say: "Pass holders can’t see any deals until you do.", next: link("#open", "Open to fans", "next"), body: season + rows(quick) });
  if (!live.length) return screen({ title: "Waiting on your businesses", say: "None of them has a live deal yet. You can add one for them.", next: link("#businesses", "See businesses", "next"), body: season + rows(quick) });
  screen({ title: "You’re all caught up", say: "Nothing is waiting on you.", next: link("#give", "Give someone a pass", "next"), body: season + rows(quick) });
}

function approve(w, quick) {
  const { b, d, c } = w[0], was = (now, then) => then && then !== now ? `${now} (was ${then})` : now;
  const what = c?.remove ? `Take a deal off the pass, from ${b.name}` : c ? `Change from ${b.name}` : `New deal from ${b.name}`;
  screen({
    title: w.length > 1 ? `${w.length} deals need your OK` : "One deal needs your OK", say: c ? "Fans see the old deal until you approve this." : "Fans won’t see this until you approve it.",
    body: `<div><p class="big wide">${esc(c && !c.remove ? c.deal : d.deal)}</p></div><p class="muted">${esc(what)}</p>
      ${c?.remove ? "" : facts([...(c && c.deal !== d.deal ? [["The deal now", d.deal]] : []), ["How often", was(LIMITS[(c || d).use_limit], c && LIMITS[d.use_limit])], ["Saves about", was(amount((c || d).value_cents ?? d.value_cents), c && amount(d.value_cents))], ["Who can use it", was(teamNames((c || d).team_ids, teams), c && teamNames(d.team_ids, teams))], ...(d.fine_print ? [["Rules", d.fine_print]] : [])])}
      ${formErr}<div class="actions"><button class="btn" id="yes">${c?.remove ? "Take it off" : "Approve"}</button><button class="btn plain" id="no">${c ? "Keep the old deal" : "Turn it down"}</button></div>
      ${rows(quick)}`
  });
  const answer = yes => async () => { await ask(db.rpc("review_deal", { p_deal: d.id, p_approve: yes })); await draw(); };
  onTap($("yes"), answer(true)); onTap($("no"), answer(false), c ? "" : "Tap again to turn it down");
}

function openToFans() {
  screen({
    title: S.published ? "Your school is open to fans" : "Open to fans?", say: S.published ? "Pass holders can see and use your deals." : "Pass holders will be able to see and use your deals.",
    body: `<h2>What anyone can see once it’s open</h2><p class="muted">Your school and team names, live deals, game schedules, pass totals, and players by first name and last initial.</p>
      ${formErr}<div class="actions"><button class="btn${S.published ? " plain" : ""}" id="flip">${S.published ? "Close to fans" : "Open to fans"}</button>${link("#", "Back")}</div>`
  });
  onTap($("flip"), async () => { S = { ...S, ...await save(db.from("schools").update({ published: !S.published }).eq("id", S.id)) }; go("#"); }, S.published ? "Tap again to close" : "");
}

/* ---------- Passes ---------- */
async function playersOf(team) { return ask(db.from("players").select("id,name,jersey").eq("team_id", team).eq("active", true).order("name")); }
const creditFields = (team) => `${choice("tm", "Which team does it help?", [["", "Pick a team"], ...teams.map(t => [t.id, t.name])], team || "")}
  <div class="field"><label for="pl">Which player gets the credit?</label><select id="pl" aria-describedby="pl-err"></select><p class="err" id="pl-err" role="alert"></p></div>`;
function wireCredit(player) {
  const fill = async () => {
    const team = $("tm").value, sel = $("pl"), base = `<option value="">${team ? "The whole team" : "Pick a team first"}</option>`;
    sel.innerHTML = base; sel.disabled = !team; if (!team) return;
    try { const list = await playersOf(team); if (sel.isConnected && $("tm").value === team) sel.innerHTML = base + list.map(p => `<option value="${p.id}"${p.id === player ? " selected" : ""}>${esc(p.name)} #${esc(p.jersey)}</option>`).join(""); }
    catch (e) { if (sel.isConnected) fail("pl", "The players didn’t load. Pick the team again."); }
  };
  $("tm").onchange = fill; return fill();
}
async function give(load) {
  if (!teams.length) await load(loadAll());
  if (!teams.length) return go("#");
  screen({
    title: "Give someone a pass", say: `Do this once they’ve paid the ${money(S.pass_price_cents)}.`, focus: "nm",
    body: `<form novalidate>${field("nm", "Their name", "", `maxlength="80" autocomplete="off"`)}${field("em", "Their email", "", EMAIL, "They sign in with this, so check the spelling.")}
      ${creditFields(teams.length === 1 ? teams[0].id : "")}${actions("Give pass", "Cancel", "#")}</form>`
  });
  let sure; wireCredit();
  onSubmit(async () => {
    const name = need("nm", "Enter their name."), email = needEmail("em"), team = $("tm").value;
    if (!team) throw { field: "tm", say: "Pick a team." };
    if (sure !== email) {
      const has = await ask(db.from("passes").select("pass_no").eq("school_id", S.id).eq("holder_email", email).eq("status", "active").limit(1));
      if (has.length) { sure = email; throw { field: "em", say: `This email already has Pass No. ${has[0].pass_no}. Tap Give pass again if they bought another.` }; }
    }
    const p = await ask(db.rpc("issue_pass", { p_school: S.id, p_team: team, p_player: $("pl").value || null, p_name: name, p_email: email }));
    screen({
      title: `Pass No. ${p.pass_no} is ready`, say: "The app doesn’t email them for you yet. Here’s a note you can send.", next: link("#", "Done", "next"),
      body: noteBlock(name, email, `Your ${full(S)} pass`, noteFor(name, `Thanks for backing ${full(S)}. Your Home Field Advantage pass is No. ${p.pass_no}, and it’s good through ${longDay(p.ends)}.`)) + `<button class="btn plain" id="more">Give another pass</button>`
    });
    wireCopy(); $("more").onclick = () => go("#give");
  });
}

async function passes(load) {
  await load(loadAll());
  screen({ title: "Pass holders", say: `${count(sold(), "pass", "passes")} so far.`, next: link("#give", "Give someone a pass", "next"),
    body: `<div class="field"><label for="q">Find someone</label><input id="q" type="search" autocomplete="off" placeholder="Name, email or pass number"></div><div id="list" aria-live="polite"><p class="muted">Loading…</p></div>` });
  let timer, n = 0;
  const run = async () => {
    if (!$("q")) return; // they moved on while the search was waiting
    const mine = ++n, q = $("q").value.replace(/[,()"\\*%:]/g, " ").trim();
    let r = db.from("passes").select("id,pass_no,holder_name,holder_email,status,teams(name)").eq("school_id", S.id).order("pass_no", { ascending: false }).limit(50);
    if (/^#?\d{1,8}$/.test(q)) r = r.eq("pass_no", +q.replace("#", ""));
    else if (q) r = r.or(["holder_name", "holder_email", "member_name", "member_email"].map(c => `${c}.ilike."*${q}*"`).join(","));
    let html;
    try { const list = await ask(r); html = list.length ? rows(list.map(p => row(p.holder_name, `No. ${p.pass_no}, ${p.teams?.name || ""}`, `#pass/${p.id}`, p.status === "cancelled" ? "Cancelled" : ""))) + (list.length === 50 ? `<p class="small muted">Showing the newest 50. Search to find others.</p>` : "") : `<p class="muted">${q ? "Nobody matches that." : "No passes yet."}</p>`; }
    catch (e) { console.error(e); html = `<p class="err">The list didn’t load. Check your connection and search again.</p>`; }
    if (mine === n && $("list")) $("list").innerHTML = html;
  };
  $("q").oninput = () => { clearTimeout(timer); timer = setTimeout(run, 250); };
  await run();
}

async function pass(load, id) {
  if (!teams.length) await load(loadAll());
  const p = await load(ask(db.from("passes").select("*,teams(name),players(name,jersey),redemptions(*,deals(deal,businesses(name)))").eq("id", id).maybeSingle()));
  if (!p) return go("#passes");
  const used = p.redemptions.sort((a, b) => a.redeemed_at < b.redeemed_at ? 1 : -1), when = t => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  screen({
    title: p.holder_name, say: `Pass No. ${p.pass_no}${p.status === "cancelled" ? ", cancelled" : ""}`,
    body: `${facts([["Email", p.holder_email], ["Team", p.teams.name], ["Credit goes to", p.players ? `${p.players.name} #${p.players.jersey}` : "The whole team"], ["Shared with", p.member_name ? `${p.member_name}, ${p.member_email}` : "Nobody"], ["Good through", longDay(p.ends)], ["Paid", money(p.amount_cents)]])}
      ${formErr}<h2>Deals used</h2>${used.length ? `<ul class="rows">${used.map(r => `<li class="row"><span><b>${esc(r.deals?.deal || "A deal")}</b><span class="small">${esc(r.deals?.businesses?.name || "")}, ${when(r.redeemed_at)}, ${esc(r.redeemed_by)}</span></span>${r.undone_at ? `<span class="tag">Given back</span>` : `<button class="link" data-undo="${r.id}" aria-label="Give back ${esc(r.deals?.deal || "this deal")}">Give back</button>`}</li>`).join("")}</ul>` : `<p class="muted">None yet.</p>`}
      <div class="actions">${p.status === "active" ? link(`#fix/${p.id}`, "Fix or cancel this pass") : ""}${link("#passes", "Back to pass holders")}</div>`
  });
  app.querySelectorAll("[data-undo]").forEach(b => onTap(b, async () => { await ask(db.rpc("undo_redemption", { p_redemption: b.dataset.undo, p_reason: "Used by mistake" })); await draw(); }, "Tap again to give it back"));
}
async function fix(load, id) {
  if (!teams.length) await load(loadAll());
  const p = await load(ask(db.from("passes").select("*").eq("id", id).maybeSingle()));
  if (!p) return go("#passes");
  screen({
    title: `Fix Pass No. ${p.pass_no}`, say: "Changes work right away.",
    body: `<form novalidate>${field("nm", "Their name", p.holder_name, `maxlength="80" autocomplete="off"`)}${field("em", "Their email", p.holder_email, EMAIL, "If you change this, only the new email can open the pass.")}
      ${creditFields(p.team_id)}${actions("Save", "Back", `#pass/${id}`)}<button type="button" class="link" id="cancel">Cancel this pass</button></form>`
  });
  wireCredit(p.player_id);
  onSubmit(async () => {
    const name = need("nm", "Enter their name."), email = needEmail("em"), team = $("tm").value;
    if (!team) throw { field: "tm", say: "Pick a team." };
    if (email === p.member_email) throw { field: "em", say: "This pass is already shared with that email." };
    await ask(db.rpc("fix_pass", { p_pass: id, p_name: name, p_email: email, p_team: team, p_player: $("pl").value || null })); go(`#pass/${id}`);
  });
  onTap($("cancel"), async () => { await ask(db.rpc("cancel_pass", { p_pass: id })); go(`#pass/${id}`); }, "Tap again to cancel it for good");
}

/* ---------- Businesses ---------- */
async function businessList(load) {
  await load(loadAll());
  screen({ title: "Businesses", say: businesses.length ? "Each one picks its own deal." : "Add the first one, and they’ll pick their deal.", next: link("#addbusiness", "Add a business", "next"),
    body: businesses.length ? rows(businesses.map(b => row(b.name, businessNote(b), `#business/${b.id}`))) : "" });
}
const personFields = who => field("cn", `${who} name`, "", `maxlength="80" autocomplete="off"`) + field("ce", `${who} email`, "", EMAIL, "They sign in with this.");
function addBusiness() {
  let saved;
  screen({
    title: "Add a business", say: "Then send them a note, and they’ll set up their deal.", focus: "bn",
    body: `<form novalidate>${field("bn", "Business name", "", `maxlength="100" autocomplete="off"`)}${choice("bk", "What kind?", KINDS.map(k => [k, k]), "Food")}${field("ba", "Address", "", `maxlength="150" autocomplete="off"`)}
      ${personFields("Owner or manager’s")}${actions("Add business", "Cancel", "#businesses")}</form>`
  });
  onSubmit(async () => {
    const name = need("bn", "Enter the business’s name."), address = tidy($("ba").value), person = need("cn", "Enter their name."), email = needEmail("ce");
    if (!saved && businesses.some(b => b.name.toLowerCase() === name.toLowerCase())) throw { field: "bn", say: "You’ve already added this business." };
    saved = saved || (await save(db.from("businesses").insert({ school_id: S.id, name, category: $("bk").value, address }))).id; // kept, so trying again doesn't add it twice
    const { error } = await db.from("business_contacts").insert({ business_id: saved, name: person, email });
    if (error && error.code !== "23505") throw error;
    invited(saved, name, person, email);
  });
}
function invited(id, name, person, email) {
  screen({ title: `${person} is added`, say: "The app doesn’t email them for you yet. Here’s a note you can send.", next: link(`#business/${id}`, "Done", "next"),
    body: noteBlock(person, email, `${full(S)} pass deal for ${name}`, noteFor(person, `Thanks for backing ${full(S)}. You can now set up ${name}’s deal for our pass holders. It’s three short questions.`)) });
  wireCopy();
}
async function business(load, id) {
  await load(loadAll());
  const b = businesses.find(x => x.id === id); if (!b) return go("#businesses");
  const deals = b.deals.filter(d => d.status !== "removed");
  screen({
    title: b.name, say: esc([b.category, b.address].filter(Boolean).join(", ")),
    body: `<h2>Deals</h2>${deals.length ? rows(deals.map(d => row(d.deal, LIMITS[d.use_limit], `#deal/${b.id}/${d.id}`, d.status === "pending" ? "Needs OK" : changeOf(d) ? "Change waiting" : ""))) : `<p class="muted">They haven’t added one yet.</p>`}
      ${b.status === "closed" ? "" : link(`#deal/${b.id}`, "Add a deal for them")}
      <h2>Who can sign in</h2>${b.business_contacts.length ? `<ul class="rows">${b.business_contacts.map(c => `<li class="row"><span><b>${esc(c.name || c.email)}</b>${c.name ? `<span class="small">${esc(c.email)}</span>` : ""}</span><button class="link" data-rm="${esc(c.email)}" aria-label="Remove ${esc(c.name || c.email)}">Remove</button></li>`).join("")}</ul>` : `<p class="muted">Nobody yet.</p>`}
      ${link(`#contact/${b.id}`, "Add a person")}${formErr}
      <div class="actions"><button class="btn plain" id="close">${b.status === "closed" ? "Bring this business back" : "Close this business"}</button>${link("#businesses", "Back to businesses")}</div>`
  });
  app.querySelectorAll("[data-rm]").forEach(x => onTap(x, async () => { await ask(db.from("business_contacts").delete().eq("business_id", id).eq("email", x.dataset.rm)); await draw(); }, "Tap again to remove"));
  const closed = b.status === "closed";
  onTap($("close"), async () => { await save(db.from("businesses").update({ status: !closed ? "closed" : deals.some(d => d.status === "live") ? "live" : "invited" }).eq("id", id)); await draw(); }, closed ? "" : "Tap again. Its deals come off the pass");
}
async function contact(load, id) {
  if (!businesses.length) await load(loadAll());
  const b = businesses.find(x => x.id === id); if (!b) return go("#businesses");
  screen({ title: `Who else is at ${b.name}?`, say: "They’ll be able to change its deals.", focus: "cn", body: `<form novalidate>${personFields("Their")}${actions("Add person", "Cancel", `#business/${id}`)}</form>` });
  onSubmit(async () => {
    const name = need("cn", "Enter their name."), email = needEmail("ce"), { error } = await db.from("business_contacts").insert({ business_id: id, name, email });
    if (error) throw error.code === "23505" ? { field: "ce", say: "That email can already sign in for this business." } : error;
    invited(id, b.name, name, email);
  });
}
async function deal(load, bid, did) {
  await load(loadAll());
  const b = businesses.find(x => x.id === bid), d = did && b?.deals.find(x => x.id === did); if (!b || did && !d) return go("#businesses");
  const now = d => ask(db.rpc("review_deal", { p_deal: d, p_approve: true }));
  dealForm({
    business: bid, deal: d || null, teams, title: d ? "Change this deal" : `Add a deal for ${b.name}`, say: "This goes live right away, so check it with them first.",
    colors: S.colors, brand: full(S), back: `#business/${bid}`, saveText: d ? "Save" : "Add deal",
    // An admin's own entry doesn't need a second OK.
    done: async result => {
      if (result !== "live") {
        let id = did;
        if (!id) { const had = new Set(b.deals.map(x => x.id)); id = (await ask(db.from("deals").select("id").eq("business_id", bid).eq("status", "pending"))).find(x => !had.has(x.id))?.id; }
        if (id) await now(id);
      }
      go(`#business/${bid}`);
    },
    remove: d && (async () => { await ask(db.rpc("request_deal_removal", { p_deal: did })); if (d.status === "live") await now(did); go(`#business/${bid}`); })
  });
}

/* ---------- Teams and people ---------- */
async function teamList(load) {
  await load(loadAll());
  if (!teams.length) return go("#addteam");
  screen({ title: "Teams and coaches", say: "Coaches add their own players and games.", next: link("#addteam", "Add a team", "next"),
    body: rows(teams.map(t => row(t.name, `${coaches(t.id).map(c => c.name || c.email).join(", ") || "No coach yet"}, ${totals[t.id]?.passes || 0} of ${t.goal_passes} passes`, `#team/${t.id}`))) });
}
const goalField = v => field("tg", "Pass goal for the season", v, `inputmode="numeric" maxlength="5"`);
const needGoal = () => { const n = +$("tg").value.replace(/,/g, ""); if (!Number.isInteger(n) || n < 1 || n > 99999) throw { field: "tg", say: "Enter a whole number, like 60." }; return n; };
function addTeam() {
  const left = SPORTS.filter(s => !teams.some(t => t.name === s));
  screen({ title: teams.length ? "Add a team" : "Add your first team", say: "A sport, club or activity.", focus: "tn",
    body: `<form novalidate>${field("tn", "Team name", "", `maxlength="60" autocomplete="off" list="sports" placeholder="Football"`)}<datalist id="sports">${left.map(s => `<option value="${esc(s)}">`).join("")}</datalist>${goalField(60)}${actions("Add team", "Cancel", teams.length ? "#teams" : "#")}</form>` });
  onSubmit(async () => {
    const name = need("tn", "Enter the team’s name."), goal = needGoal(), base = slug(name);
    if (base.length < 2) throw { field: "tn", say: "Use at least two letters or numbers." };
    if (teams.some(t => t.name.toLowerCase() === name.toLowerCase())) throw { field: "tn", say: "You’ve already added this team." };
    let id;
    for (const s of [base, base + "-2", base + "-3"]) {
      // Read it back separately: the access rules can't see a new team until its insert has finished.
      const { error } = await db.from("teams").insert({ school_id: S.id, slug: s, name, goal_passes: goal, sort: teams.length });
      if (!error) { id = (await ask(db.from("teams").select("id").eq("school_id", S.id).eq("slug", s).single())).id; break; }
      if (error.code !== "23505") throw error;
    }
    if (!id) throw new Error("no free team name");
    go(`#coach/${id}`);
  });
}
async function team(load, id) {
  await load(loadAll());
  const t = teams.find(x => x.id === id); if (!t) return go("#teams");
  const c = coaches(id), n = totals[id] || { passes: 0, raised_cents: 0 };
  screen({ title: t.name, say: `${n.passes} of ${t.goal_passes} passes, ${money(n.raised_cents)} raised`, next: link(`/coach?id=${id}`, "Players and schedule", "next"),
    body: `<h2>Coaches</h2>${c.length ? `<ul class="rows">${c.map(x => `<li class="row"><span><b>${esc(x.name || x.email)}</b>${x.name ? `<span class="small">${esc(x.email)}</span>` : ""}</span><button class="link" data-rm="${x.id}" aria-label="Remove ${esc(x.name || x.email)}">Remove</button></li>`).join("")}</ul>` : `<p class="muted">Nobody yet.</p>`}
      ${link(`#coach/${id}`, c.length ? "Add another coach" : "Add a coach")}
      <h2>Name and goal</h2><form novalidate>${field("tn", "Team name", t.name, `maxlength="60" autocomplete="off"`)}${goalField(t.goal_passes)}${actions("Save", "Back to teams", "#teams")}</form>` });
  app.querySelectorAll("[data-rm]").forEach(b => onTap(b, async () => { await ask(db.from("school_staff").delete().eq("id", b.dataset.rm)); await draw(); }, "Tap again to remove"));
  onSubmit(async () => { await ask(db.from("teams").update({ name: need("tn", "Enter the team’s name."), goal_passes: needGoal() }).eq("id", id).select("id").single()); go("#teams"); });
}
async function coach(load, id) {
  if (!teams.some(t => t.id === id)) await load(loadAll());
  const t = teams.find(x => x.id === id); if (!t) return go("#teams");
  person({ title: `Who coaches ${t.name}?`, say: "They only see their own team.", role: "coach", team_id: id, back: `#team/${id}`, backText: "Do this later", saveText: "Add coach", about: `You’re set up as the coach for ${full(S)} ${t.name} on Home Field Advantage. Next, add your players and schedule.` });
}
async function staff(load) {
  await load(loadAll());
  const a = S.school_staff.filter(x => x.role === "admin");
  screen({ title: "Staff", say: "These people can do everything you can at this school.", next: link("#addstaff", "Add someone", "next"),
    body: `<ul class="rows">${a.map(x => `<li class="row"><span><b>${esc(x.name || x.email)}</b>${x.name ? `<span class="small">${esc(x.email)}</span>` : ""}</span>${x.email === me.email ? `<span class="tag">You</span>` : `<button class="link" data-rm="${x.id}" aria-label="Remove ${esc(x.name || x.email)}">Remove</button>`}</li>`).join("")}</ul>${formErr}` });
  app.querySelectorAll("[data-rm]").forEach(b => onTap(b, async () => { await ask(db.from("school_staff").delete().eq("id", b.dataset.rm)); await draw(); }, "Tap again to remove"));
}
const addStaff = () => person({ title: "Who else helps run it?", say: "They’ll be able to give out passes and approve deals.", role: "admin", team_id: null, back: "#staff", backText: "Cancel", saveText: "Add person", about: `You can now help run Home Field Advantage for ${full(S)}.` });
function person({ title, say, role, team_id, back, backText, saveText, about }) {
  screen({ title, say, focus: "pn", body: `<form novalidate>${field("pn", "Their name", "", `maxlength="80" autocomplete="off"`)}${field("pe", "Their email", "", EMAIL, "They sign in with this.")}${actions(saveText, backText, back)}</form>` });
  onSubmit(async () => {
    const name = need("pn", "Enter their name."), email = needEmail("pe"), { error } = await db.from("school_staff").insert({ school_id: S.id, team_id, role, name, email });
    if (error) throw error.code === "23505" ? { field: "pe", say: "That email is already added." } : error;
    screen({ title: `${name} is added`, say: "The app doesn’t email them for you yet. Here’s a note you can send.", next: link(back, "Done", "next"), body: noteBlock(name, email, `Home Field Advantage for ${full(S)}`, noteFor(name, about)) });
    wireCopy();
  });
}
function look() {
  const c = colorPicker(S.colors);
  screen({ title: "School colors", say: "The top of this page shows how they’ll look.", colors: c.value(), body: `<form novalidate>${c.html}${actions("Save", "Cancel", "#")}</form>` });
  c.wire();
  onSubmit(async () => { S = { ...S, ...await save(db.from("schools").update({ colors: { ...S.colors, ...c.value() } }).eq("id", S.id)) }; go("#"); });
}

begin(async id => {
  id = id || me.schools[0]?.school_id;
  if (!id || !(me.owner || me.schools.some(s => s.school_id === id))) return;
  S = { id }; await loadAll();
  menu([["Home", "#"], ["Give someone a pass", "#give"], ["Pass holders", "#passes"], ["Businesses", "#businesses"], ["Teams and coaches", "#teams"], ["What a pass can save", "#savings"]], [["Staff", "#staff"], ["School colors", "#look"], ["Open or close to fans", "#open"], ...(me.owner ? [["All schools", "/owner"]] : [])], `${me.owner ? "Owner" : "School admin"}, ${me.email}`);
  return { "": home, savings: passWorth, open: openToFans, give, passes, pass, fix, businesses: businessList, addbusiness: addBusiness, business, contact, deal, teams: teamList, addteam: addTeam, team, coach, staff, addstaff: addStaff, look };
}, "school admins");
