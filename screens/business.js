// A business: set up its deal in three questions, then see how it's doing.
let B, S, teams = [], uses = {}, draft = { text: "", limit: "monthly", fine: "", cents: 0 };
const screen = o => show({ colors: S?.colors, brand: B.name, ...o });
const school = () => me.businesses.find(b => b.business_id === B.id).school;
const paused = () => B.paused_until > isoDay();

async function loadAll() {
  const [b, n] = await Promise.all([ask(db.from("businesses").select("*,deals(*,deal_changes(*))").eq("id", B.id).single()), ask(db.rpc("business_totals", { p_business: B.id }))]);
  B = b; B.deals = b.deals.filter(d => d.status !== "removed").sort((x, y) => x.created_at < y.created_at ? -1 : 1); uses = Object.fromEntries(n.map(x => [x.deal_id, x]));
  B.used = n.reduce((a, x) => ({ month: a.month + x.this_month, all: a.all + x.all_time }), { month: 0, all: 0 });
}
const dealTag = d => d.status === "pending" ? "Waiting for OK" : changeOf(d)?.remove ? "Coming off" : changeOf(d) ? "Change waiting" : "";

async function home(load) {
  await load(loadAll());
  if (B.status === "closed") return screen({ title: "Your deals are off the pass", say: `${esc(school())} closed this business in the app. Ask them if you’d like to come back.` });
  if (!B.deals.length) return offer();
  const live = B.deals.filter(d => d.status === "live"), deals = `<h2>${B.deals.length > 1 ? "Your deals" : "Your deal"}</h2>${rows(B.deals.map(d => row(d.deal, LIMITS[d.use_limit], `#deal/${d.id}`, dealTag(d))))}${link("#deal", "Add another deal")}`;
  if (!live.length) return screen({ title: "Sent. The school will take a look.", say: `Your deal goes on the pass once ${esc(school())} approves it.`, next: link("#cashier", "See what your staff will see", "next"), body: deals });
  const stat = `<h2>Times used</h2>${stats([[B.used.month.toLocaleString("en-US"), "this month"], [B.used.all.toLocaleString("en-US"), "this season"]])}`;
  if (paused()) return screen({ title: "Your deals are paused", say: `They come back ${longDay(B.paused_until)}.`, next: link("#pause", "Change or end the pause", "next"), body: deals + stat });
  screen({ title: live.length > 1 ? `${live.length} deals are live` : "Your deal is live", say: S ? "Make sure your staff know what to look for." : `Pass holders will see it when ${esc(school())} opens the pass.`, next: link("#cashier", "Show my staff", "next"), body: deals + stat });
}

/* ---------- The first deal: three questions ---------- */
function offer() {
  screen({ title: "What’s your deal?", say: "Say what a pass holder gets, the way you’d say it at the counter.", step: 1,
    body: `<form novalidate>${field("dl", "Your deal", draft.text, `maxlength="200" autocomplete="off" placeholder="Free cookie with any coffee"`)}${amountField(draft.cents)}<button class="btn">Next</button></form><h2>Deals that work well</h2><ul class="plain-list">${DEAL_IDEAS.map(t => `<li>${t}</li>`).join("")}</ul>` });
  onSubmit(async () => { draft.text = need("dl", "Say what they get."); draft.cents = readAmount(); go("#often"); });
}
function often() {
  if (!draft.text) return go("#");
  screen({ title: "How often can someone use it?", say: "The app keeps count, so your staff don’t have to.", step: 2, body: `${rows(Object.entries(LIMITS).map(([v, t]) => `<li><button class="row" data-lim="${v}"><b>${t}</b>${CHEVRON}</button></li>`))}${link("#", "Back")}` });
  app.querySelectorAll("[data-lim]").forEach(b => b.onclick = () => { draft.limit = b.dataset.lim; go("#rules"); });
}
function rules() {
  if (!draft.text) return go("#");
  screen({ title: "Any rules?", say: "Leave this blank if there aren’t any.", step: 3,
    body: `<form novalidate>${field("fine", "Rules", draft.fine, `maxlength="300" autocomplete="off" placeholder="One cookie per visit"`)}${facts([["Your deal", draft.text], ["Saves about", amount(draft.cents)], ["How often", LIMITS[draft.limit]]])}${actions("Send to the school", "Back", "#often")}</form>` });
  onSubmit(async () => { draft.fine = tidy($("fine").value); await saveDeal(B.id, null, draft.text, draft.limit, draft.fine, null, draft.cents); draft = { text: "", limit: "monthly", fine: "", cents: 0 }; go("#"); }, "Sending…");
}

/* ---------- Later changes ---------- */
async function deal(load, id) {
  await load(loadAll());
  const d = id && B.deals.find(x => x.id === id); if (id && !d || B.status === "closed") return go("#");
  const c = d && changeOf(d), live = d?.status === "live", now = c && !c.remove ? { ...d, deal: c.deal, use_limit: c.use_limit, team_ids: c.team_ids, value_cents: c.value_cents ?? d.value_cents } : d;
  dealForm({
    business: B.id, deal: now || null, teams, title: d ? "Change this deal" : "Add a deal", colors: S?.colors, brand: B.name, back: "#", saveText: d ? "Save" : "Send to the school",
    say: c?.remove ? "You asked to take this deal off. Saving keeps it on instead." : c ? "This is the change waiting for the school’s OK." : live ? "The old deal stays on the pass until the school approves a change." : "The school approves it before pass holders see it.",
    done: r => r === "change_pending" ? sent("Your change is sent", "The old deal stays on the pass until they approve it.") : go("#"),
    remove: c?.remove ? null : d && (async () => { await ask(db.rpc("request_deal_removal", { p_deal: id })); live ? sent("The school will take it off", "It stays on the pass until they approve that.") : go("#"); })
  });
}
const sent = (title, say) => screen({ title, say, next: link("#", "Done", "next") });
async function pause(load) {
  await load(loadAll());
  const t = new Date(); t.setDate(t.getDate() + 1);
  screen({ title: paused() ? "Your deals are paused" : "Pause your deals?", say: "Pass holders won’t be able to use them until the day you pick.",
    body: `<form novalidate>${field("pd", "Bring them back on", paused() ? B.paused_until : "", `type="date" min="${isoDay(t)}"`)}${actions(paused() ? "Save" : "Pause my deals", "Cancel", "#")}</form>${paused() ? `<button class="btn plain" id="now">Bring them back now</button>` : ""}` });
  const set = async day => { await ask(db.rpc("update_business", { p_business: B.id, p_address: B.address || "", p_paused_until: day })); go("#"); };
  onSubmit(async () => { const v = $("pd").value; if (!v || v <= isoDay()) throw { field: "pd", say: "Pick a day after today." }; await set(v); });
  onTap($("now"), () => set(null));
}
async function info(load) {
  await load(loadAll());
  screen({ title: "Business info", say: "Pass holders see this with your deal.", body: `<form novalidate>${field("ba", "Address", B.address || "", `maxlength="150" autocomplete="off"`)}<p class="small muted">To change your business’s name or who can sign in, ask ${esc(school())}.</p>${actions("Save", "Cancel", "#")}</form>` });
  onSubmit(async () => { await ask(db.rpc("update_business", { p_business: B.id, p_address: tidy($("ba").value), p_paused_until: B.paused_until })); go("#"); });
}
// What the button on their deals says, so it fits a counter, a table or a front desk.
async function who(load) {
  await load(loadAll());
  const now = B.show_to in SHOW_TO ? B.show_to : "cashier";
  screen({ title: "Who should pass holders show?", say: "Pick what the button on your deals says.",
    body: `<form novalidate><div class="rows" role="radiogroup" aria-label="What the button says">${Object.entries(SHOW_TO).map(([v, t]) => `<label class="row line"><span class="pal"><input type="radio" name="who" value="${v}"${v === now ? " checked" : ""}><b>${t.button}</b></span></label>`).join("")}</div>
      <p class="muted" id="when" role="status"></p>${actions("Save", "Cancel", "#")}</form>` });
  const picked = () => app.querySelector("[name=who]:checked").value, tell = () => $("when").textContent = `We’ll tell them: “${SHOW_TO[picked()].when}” Your staff’s screen will start with “${SHOW_TO[picked()].who}.”`;
  app.querySelectorAll("[name=who]").forEach(x => x.onchange = tell); tell();
  onSubmit(async () => { await ask(db.rpc("set_show_to", { p_business: B.id, p_show_to: picked() })); go("#cashier"); });
}
async function cashier(load) {
  await load(loadAll());
  const d = B.deals?.find(x => x.status === "live") || B.deals?.[0];
  screen({ title: "Look for a gold screen with a moving clock", say: "If the clock is ticking, the pass is good. Take the savings off.",
    body: `<div class="live sample"><p class="who">${showTo(B).who}: this pass is good</p><p class="big wide">${esc(d?.deal || "Free cookie with any coffee")}</p><p class="time wide" id="time" aria-hidden="true"></p><div class="stripes" aria-hidden="true"></div></div>
      <p class="muted">A screenshot won’t have a moving clock. If it’s not moving, ask them to open the app.</p><p class="muted">The app keeps track of who has used what, so there’s nothing to write down.</p><div class="actions">${link("#", "Got it", "")}${link("#who", "Change who they show")}</div>` });
  tick();
}

begin(async id => {
  const mine = me.businesses.find(b => !id || b.business_id === id); if (!mine) return;
  B = { id: mine.business_id, name: mine.business };
  // Both are hidden from businesses until the school opens to fans.
  [S, teams] = await Promise.all([ask(db.from("schools").select("colors").eq("id", mine.school_id).eq("published", true).maybeSingle()), ask(db.from("teams").select("id,name").eq("school_id", mine.school_id).order("sort").order("name"))]);
  menu([["Home", "#"], ["Add a deal", "#deal"], ["Staff guide", "#cashier"]], [["Who pass holders show", "#who"], ["Pause my deals", "#pause"], ["Business info", "#info"]], `${B.name}, ${me.email}`);
  return { "": home, often, rules, deal, pause, info, who, cashier };
}, "businesses");
