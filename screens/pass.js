// A pass holder: pick a deal, show the staff.
let P, S, deals = [], used = [];
const AGAIN = 10 * 60e3; // how long a used deal can be shown again, in case the screen was closed too soon
const screen = o => show({ colors: S?.colors, brand: S ? full(S) : P.school, team: P.teams?.name, ...o });
// Dates count in the school's time zone, the same way the database counts them.
const month = d => new Intl.DateTimeFormat("en-CA", { timeZone: S.time_zone, year: "numeric", month: "2-digit" }).format(new Date(d));
const lastUse = d => used.find(r => r.deal_id === d.id && !r.undone_at);
const fresh = r => r && Date.now() - new Date(r.redeemed_at) < AGAIN;
// Says why a deal can't be used now, or nothing if it can.
function blocked(d) {
  const r = lastUse(d); if (!r) return "";
  if (d.use_limit === "once") return "Used";
  if (d.use_limit === "monthly" && month(r.redeemed_at) === month(Date.now())) { const [y, m] = month(Date.now()).split("-").map(Number); return `Back ${new Date(y, m, 1).toLocaleDateString("en-US", { month: "long" })} 1`; }
  return "";
}
async function loadAll() {
  const [p, s, r] = await Promise.all([
    ask(db.from("passes").select("*,teams(name)").eq("id", P.id).single()),
    ask(db.from("schools").select("name,mascot,colors,time_zone").eq("id", P.school_id).eq("published", true).maybeSingle()),
    ask(db.from("redemptions").select("*").eq("pass_id", P.id).order("redeemed_at", { ascending: false }))
  ]);
  P = { ...p, school: P.school }; S = s; used = r;
  const today = S && dayIn(S.time_zone);
  P.over = P.status !== "active" ? "This pass was cancelled" : P.ends < (today || isoDay()) ? "This pass has ended" : "";
  deals = !S ? [] : (await ask(db.from("deals").select("*,businesses!inner(*)").eq("businesses.school_id", P.school_id).eq("businesses.status", "live").eq("status", "live")))
    .filter(d => (!d.team_ids || d.team_ids.includes(P.team_id)) && !(d.businesses.paused_until > today))
    .sort((a, b) => !!blocked(a) - !!blocked(b) || a.businesses.name.localeCompare(b.businesses.name));
}
const toSave = () => savings(deals, monthsLeft(P.ends, S.time_zone), d => !!blocked(d));
const mine = () => P.holder_email === me.email;

async function home(load) {
  await load(loadAll());
  if (P.over) return screen({ title: P.over, say: P.status === "active" ? `It was good through ${longDay(P.ends)}. Ask the school about a new one.` : "Ask the school if that’s a surprise.", next: link("#mine", "See my pass", "next") });
  if (!S) return screen({ title: "Your deals open soon", say: `${esc(P.school)} is still signing up businesses. Your pass is ready and waiting.`, body: facts([["Pass No.", P.pass_no], ["Good through", longDay(P.ends)]]) });
  const list = q => { const f = deals.filter(d => `${d.deal} ${d.businesses.name} ${d.businesses.category}`.toLowerCase().includes(q)); return f.length ? rows(f.map(d => row(d.deal, d.businesses.name, `#deal/${d.id}`, fresh(lastUse(d)) ? "Just used" : blocked(d)))) : `<p class="muted">${q ? "No deals match that." : "No deals yet. Check back soon."}</p>`; };
  screen({ title: "Pick a deal to use", say: `Pass No. ${P.pass_no}, backing ${esc(P.teams.name)}.`,
    body: `${worth(toSave().cents, `in deals left to use by ${longDay(P.ends)}`, "#savings")}${used.length ? "" : link("#how", "See how it works")}${deals.length > 8 ? `<div class="field"><label for="q">Find a deal</label><input id="q" type="search" autocomplete="off" placeholder="Pizza, coffee, shopping"></div>` : ""}<div id="list">${list("")}</div>` });
  if ($("q")) $("q").oninput = () => $("list").innerHTML = list(tidy($("q").value).toLowerCase());
}
async function savingsLeft(load) {
  await load(loadAll());
  const s = S && !P.over && toSave(); if (!s?.cents) return go("#");
  screen({ title: `Up to ${money(s.cents)} left to save`, say: `That’s if you use every deal through ${longDay(P.ends)}.`, body: `${savingsRows(s)}${savingsNote(s)}${link("#", "Back to deals")}` });
}
async function deal(load, id) {
  await load(loadAll());
  const d = deals.find(x => x.id === id); if (!d || P.over) return go("#");
  const r = lastUse(d), again = fresh(r), no = blocked(d), to = showTo(d.businesses);
  if (!again && !no && !sawHow()) return location.replace(`#how/${id}`); // replace, so the back button doesn't land here again
  screen({ title: d.deal, say: esc([d.businesses.name, d.businesses.address].filter(Boolean).join(", ")),
    body: `${facts([["How often", LIMITS[d.use_limit]], ...(d.fine_print ? [["Good to know", d.fine_print]] : []), ...(r ? [["Last used", `${stamp(r.redeemed_at)}, ${r.redeemed_by}`]] : [])])}
      <p class="muted">${again ? "You just used this deal. You can show it for 10 minutes." : no === "Used" ? "This one works one time, and it’s been used." : no ? `You’ve used this one for the month. It’s ${no.toLowerCase().replace(/^back (.)/, (m, a) => "back " + a.toUpperCase())}.` : `${to.when} Tapping the button uses the deal.`}</p>
      ${formErr}<div class="actions">${again ? link(`#live/${r.id}`, "Show it again", "") : no ? "" : `<button class="btn" id="use">${to.button}</button>`}${link("#", "Back to deals")}</div>${again || no ? "" : `<a class="link" href="#how/${id}">See how it works</a>`}` });
  onTap($("use"), async () => {
    try { go(`#live/${(await ask(db.rpc("redeem_deal", { p_pass: P.id, p_deal: id }))).id}`); }
    catch (e) {
      // It may have gone through before the connection dropped, or someone at home just used it. Show what's true now.
      if (e.code === "P0001") return draw();
      throw e.code ? e : { say: "You’re not connected. Check your signal and try again." };
    }
  });
}
const CHECK = `<svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13" cy="13" r="11.5" stroke-width="2.4"/><path d="M7.8 13.4l3.6 3.6 7-7.4"/></svg>`;
const hour = t => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const stamp = t => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
async function live(load, id) {
  await load(loadAll());
  const r = used.find(x => x.id === id), d = r && deals.find(x => x.id === r.deal_id); if (!d || r.undone_at || !fresh(r)) return go("#");
  screen({ title: d.deal, body: `<div class="live full"><p class="who">${showTo(d.businesses).who}: this pass is good<span>Pass No. ${P.pass_no}, ${esc(full(S))}</span></p>
    <div><p class="deal wide">${esc(d.deal)}</p><p class="where">${esc(d.businesses.name)}</p>${d.fine_print ? `<p>${esc(d.fine_print)}</p>` : ""}</div>
    <div><p class="used">${CHECK}<span>Take the savings off. That’s all.<span id="ago"></span></span></p><p class="time wide" id="time" aria-hidden="true"></p><div class="stripes" aria-hidden="true"></div>${link(`#used/${r.id}`, "Done", "")}</div></div>` });
  // Counts up, so staff can tell a deal used just now from one that's being shown a second time.
  const ago = () => { const m = Math.max(0, Math.floor((Date.now() - new Date(r.redeemed_at)) / 60e3)), t = `Marked used ${m ? count(m, "minute") + " ago" : "just now"}, ${hour(r.redeemed_at)}`; if ($("ago").textContent !== t) $("ago").textContent = t; };
  ago(); tick(() => { if (!fresh(r)) return go("#"); ago(); });
}
// After the gold screen: says plainly that the deal was used, and when it can be used next.
async function usedUp(load, id) {
  await load(loadAll());
  const r = used.find(x => x.id === id), d = r && deals.find(x => x.id === r.deal_id); if (!d || r.undone_at || !fresh(r)) return go("#");
  const no = blocked(d);
  screen({ title: "You’re all set", say: `Your deal at ${esc(d.businesses.name)} is marked used.`, next: link("#", "Back to deals", "next"),
    body: `${facts([["Deal", d.deal], ["Used", stamp(r.redeemed_at)], ["Use it again", no === "Used" ? "This one works one time" : no ? no.replace("Back ", "Starting ") : "On your next visit"]])}
      <p class="muted">Closed it too soon? You can show it again for 10 minutes.</p>${link(`#live/${r.id}`, "Show it again")}` });
}

/* ---------- How it works: a short demo that plays by itself. Nothing is used while it plays. ---------- */
// Plays once on each phone, the first time someone opens a deal. After that it's in the menu.
const HOW = () => `hfa-how-${P.id}`, SCENE = 4500;
let sawIt = false; // in case this browser won't save anything
const sawHow = () => { try { return sawIt || !!localStorage.getItem(HOW()); } catch (e) { return sawIt; } };
async function how(load, id) {
  await load(loadAll());
  sawIt = true; try { localStorage.setItem(HOW(), "1"); } catch (e) {}
  const picked = deals.find(x => x.id === id), d = picked || deals.find(x => !blocked(x)) || { deal: "Free cookie with any coffee", businesses: { name: "Your favorite spot" } }, to = showTo(d.businesses);
  const says = [`${to.when} Then tap <b>${to.button}</b>.`, "Turn your phone around. The gold screen tells them what to take off.", "Tap <b>Done</b>. The app marks it used, so there’s nothing to explain or sign."];
  screen({ title: "How to use a deal", say: "Nothing is used while you watch.",
    body: `<div class="reel" id="reel"><div class="bars" aria-hidden="true"><i></i><i></i><i></i></div>
      <p class="cap" id="cap" role="status"></p>
      <div class="phone" aria-hidden="true"><div class="turn">
        <div class="face front-face"><div class="top"><b>${esc(d.deal)}</b><span>${esc(d.businesses.name)}</span></div><i class="bit"></i><i class="bit short"></i><div class="fake">${to.button}</div></div>
        <div class="face gold"><span>${to.who}: this pass is good</span><b class="wide">${esc(d.deal)}</b><div><div class="stripes"></div><div class="fake">Done</div></div></div>
        <div class="face done">${CHECK}<b class="wide">You’re all set</b><span>Marked used</span></div>
      </div><i class="finger"></i></div>
      </div>
      <div class="actions">${link(picked ? `#deal/${id}` : "#", "Skip", "")}<button class="btn plain" id="hold">Pause</button></div>` });
  const reel = $("reel"), hold = $("hold"), skip = app.querySelector(".actions a"); let at = 0, timer;
  const play = n => {
    clearTimeout(timer); at = n; reel.classList.remove("held"); hold.textContent = "Pause";
    reel.dataset.scene = ""; void reel.offsetWidth; reel.dataset.scene = n; // starts the scene's movement from the top
    $("cap").innerHTML = says[n];
    timer = setTimeout(() => { if (!reel.isConnected) return; if (n < 2) return play(n + 1); at = 3; skip.textContent = "Got it"; hold.textContent = "Watch again"; }, SCENE);
  };
  // Replaces the demo in the phone's history, so the back button skips over it.
  skip.onclick = e => { e.preventDefault(); location.replace(skip.getAttribute("href")); };
  hold.onclick = () => {
    if (at === 3) return play(0);
    if (reel.classList.contains("held")) return play(at);
    clearTimeout(timer); reel.classList.add("held"); hold.textContent = "Play";
  };
  play(0);
}

/* ---------- The pass itself ---------- */
async function myPass(load) {
  await load(loadAll());
  const names = Object.fromEntries((S ? await load(ask(db.from("deals").select("id,deal,businesses(name)").in("id", [...new Set(used.map(r => r.deal_id))]))) : []).map(d => [d.id, d]));
  screen({ title: `Pass No. ${P.pass_no}`, say: esc(P.over || `Good through ${longDay(P.ends)}.`),
    body: `${facts([["Name", P.holder_name], ["Email", P.holder_email], ["School", S ? full(S) : P.school], ["Team", P.teams?.name || "Your team"], ["Shared with", P.member_name || "Nobody yet"], ["Paid", money(P.amount_cents)]])}
      <h2>Deals used</h2>${used.length ? rows(used.map(r => row(names[r.deal_id]?.deal || "A past deal", [names[r.deal_id]?.businesses?.name, stamp(r.redeemed_at), r.redeemed_by].filter(Boolean).join(", "), null, r.undone_at ? "Given back" : ""))) : `<p class="muted">None yet.</p>`}
      <p class="small muted">Something wrong? The school can fix a name, an email or a deal used by mistake.</p>${link("#", "Back to deals")}` });
}
async function share(load) {
  await load(loadAll());
  if (!mine()) return screen({ title: "This pass is shared with you", say: `${esc(P.holder_name)} shares it with you. You use the same deals and the same limits.`, next: link("#", "See deals", "next") });
  if (P.over) return go("#");
  const locked = P.member_email && P.member_changes >= 1;
  if (P.member_email) {
    screen({ title: `You share with ${P.member_name}`, say: "You both use the same deals and the same limits.", body: `${facts([["Name", P.member_name], ["Email", P.member_email]])}${locked ? `<p class="muted">You’ve already switched once this season. If something’s wrong, ask the school.</p>` : `<p class="muted">You can switch to someone else one time each season.</p>`}${formErr}<div class="actions">${locked ? "" : `<button class="btn plain" id="rm">Stop sharing with ${esc(P.member_name)}</button>`}${link("#", "Back to deals")}</div>` });
    return onTap($("rm"), async () => { await ask(db.rpc("set_household", { p_pass: P.id, p_name: null, p_email: null })); await draw(); }, "Tap again to stop sharing");
  }
  screen({ title: "Share with someone at home", say: "One person in your household can use this pass too. You share the same deal limits.", body: `<form novalidate>${field("hn", "Their name", "", `maxlength="80" autocomplete="off"`)}${field("he", "Their email", "", EMAIL, "They sign in with this, so check the spelling.")}${actions("Share my pass", "Cancel", "#")}</form>` });
  onSubmit(async () => {
    const name = need("hn", "Enter their name."), email = needEmail("he"); if (email === P.holder_email) throw { field: "he", say: "That’s your own email. Use theirs." };
    await ask(db.rpc("set_household", { p_pass: P.id, p_name: name, p_email: email }));
    screen({ title: `${name} can use it now`, say: "The app doesn’t email them for you yet. Here’s a note you can send.", next: link("#", "Done", "next"), body: noteBlock(name, email, "Our Home Field Advantage pass", noteFor(name, `I shared our Home Field Advantage pass with you. It has deals at local businesses, and it backs ${S ? full(S) : P.school}.`)) });
    wireCopy();
  });
}
async function schedule(load) {
  await load(loadAll());
  const list = S ? await load(ask(db.from("events").select("*").eq("team_id", P.team_id).gte("event_date", isoDay()).order("event_date").order("event_time"))) : [];
  screen({ title: S ? `${P.teams.name} schedule` : "Team schedule", say: "Come cheer them on.", body: `${list.length ? rows(list.map(e => row(`${["Game", "Scrimmage"].includes(e.event_type) ? e.home_away === "Away" ? "at " : "vs. " : ""}${e.opponent}`, [shortDay(e.event_date), clock(e.event_time), e.location].filter(Boolean).join(", ")))) : `<p class="muted">Nothing coming up yet.</p>`}${link("#", "Back to deals")}` });
}

begin(async id => {
  const p = me.passes.find(x => id ? x.pass_id === id : x.active) || (!id && me.passes[0]); if (!p) return;
  P = { id: p.pass_id, school_id: p.school_id, school: p.school };
  menu([["Deals", "#"], ["My pass", "#mine"], ["What I can save", "#savings"], ["Team schedule", "#schedule"], ["How to use a deal", "#how"]], [["Share with someone at home", "#share"]], `Pass No. ${p.pass_no}, ${me.email}`);
  return { "": home, savings: savingsLeft, deal, live, used: usedUp, how, mine: myPass, share, schedule };
}, "pass holders");
