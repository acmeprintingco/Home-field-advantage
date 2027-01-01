// The sample's own pages: pick a school, pick who to be, and buying a pass. Everything else is the real app's screens.
let S, teams = [], totals = {}, players = [], deals = [];

// A school's logo in a circle, or its initial in school colors until it has one. To add one, put the picture in /sample/ and its path in `logo` in data.js.
const logo = s => s.logo ? `<img class="logo" src="${s.logo}" alt="">` : `<span class="logo" style="background:${s.colors.main};color:${s.colors.acc}" aria-hidden="true">${esc(s.mascot[0])}</span>`;
// A picture with its own background fills the circle and is clipped to it. One with see-through corners sits whole inside.
async function fitLogo(img) {
  await img.decode();
  const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = 32;
  g.drawImage(img, 0, 0, 32, 32);
  if ([[0, 0], [31, 0], [0, 31], [31, 31]].some(([x, y]) => g.getImageData(x, y, 1, 1).data[3] < 128)) img.classList.add("clear");
}

function schools() {
  document.querySelector(".strip").hidden = true;
  show({ title: "Pick a sample school", say: "See how it works for fans, coaches, businesses and the school.",
    body: `<ul class="rows">${Object.entries(SAMPLES).map(([id, s]) => `<li><a class="row" href="/${id}"><span class="pal">${logo(s)}<span><b>${esc(full(s))}</b><span class="small">${esc(s.town)}</span></span></span>${CHEVRON}</a></li>`).join("")}</ul>
      <p class="small muted">The people, businesses and numbers in the samples are made up.</p>${link("/", "Back to the front page")}` });
  document.querySelectorAll("img.logo").forEach(i => fitLogo(i).catch(() => {}));
}
function people() {
  document.querySelector(".strip").hidden = true;
  show({ title: "Who do you want to be?", say: "Tap around as much as you like. Nothing here is real, and it stays on your device.", colors: S.colors, brand: full(S),
    body: `${rows([row("A fan buying a pass", "Pick a team, then a player to credit", `${SAMPLE}/buy`), row("A fan using a pass", "Pick a deal and show the cashier", `${SAMPLE}/pass`), row("A coach", "Pick a team to see its players and schedule", "#coaching"), row("A local business", "Its deal and how often it’s used", `${SAMPLE}/business`), row("The school", "Approve deals, give out passes, add teams", `${SAMPLE}/admin`)])}
      <div class="actions">${link("/demo", "Pick a different school")}<button class="link" id="over">Start this sample over</button></div>` });
  onTap($("over"), () => { HFA.startOver(); location.reload(); }, "Tap again to clear your changes");
}

async function coaching(load) {
  const [list, staff] = await load(Promise.all([ask(db.from("teams").select("*").order("sort")), ask(db.from("school_staff").select("*").eq("role", "coach")), loadAll()]));
  document.querySelector(".strip").hidden = true;
  screen({ title: "Which team do you coach?", say: "Each one has made-up players, coaches and games.",
    body: `${rows(list.map(t => row(t.name, [staff.filter(c => c.team_id === t.id).map(c => c.name).join(", "), count(players.filter(p => p.team_id === t.id).length, "player")].filter(Boolean).join(". "), `${SAMPLE}/coach?as=${t.id}`)))}${link("#", "Back")}` });
}

/* ---------- Buying a pass ---------- */
// Fans see a first name and last initial, the same as the real app.
const fanName = p => p.name.replace(/^(\S+)\s.*?(\S)\S*$/, "$1 $2.");
const screen = o => show({ colors: S.colors, brand: full(S), ...o });
async function loadAll() {
  const [t, n, p, d] = await Promise.all([ask(db.from("teams").select("*").order("sort")), ask(db.rpc("team_totals")), ask(db.from("players").select("*").eq("active", true)), ask(db.from("deals").select("*,businesses!inner(*)").eq("businesses.status", "live").eq("status", "live"))]);
  deals = d.filter(x => !(x.businesses.paused_until > dayIn(S.time_zone)));
  teams = t; totals = Object.fromEntries(n.map(x => [x.team_id, x])); players = p.sort((a, b) => a.jersey - b.jersey);
}
// What a pass bought today could save, with the deals open to everyone plus that team's own.
const passSaves = team => savings(deals.filter(d => !d.team_ids || d.team_ids.includes(team)), monthsLeft(S.season_ends, S.time_zone));
async function saves(load) {
  await load(loadAll());
  const s = passSaves(); if (!s.cents) return go("#");
  screen({ title: `One pass can save you up to ${money(s.cents)}`, say: `That’s if you use every deal through ${longDay(S.season_ends)}. The pass is ${money(S.pass_price_cents)}.`, next: link("#", "Pick a team to back", "next"), body: `${savingsRows(s)}${savingsNote(s)}` });
}
async function pickTeam(load) {
  await load(loadAll());
  screen({ title: "Which team are you backing?", say: `One pass is ${money(S.pass_price_cents)}. You get local deals all season, and the money helps the team.`, step: 1,
    body: worth(passSaves().cents, `in deals with one pass, through ${longDay(S.season_ends)}`, "#savings") + rows(teams.map(t => row(t.name, `${totals[t.id].passes} of ${t.goal_passes} passes sold`, `#credit/${t.id}`))) });
}
async function credit(load, id) {
  await load(loadAll());
  const t = teams.find(x => x.id === id); if (!t) return go("#");
  screen({ team: t.name, title: "Did a player send you?", say: "They’ll get the credit for your pass.", step: 2,
    body: `${rows([row("Back the whole team", t.name, `#details/${id}`), ...players.filter(p => p.team_id === id).map(p => row(`${fanName(p)} #${p.jersey}`, "", `#details/${id}/${p.id}`))])}${link("#", "Back")}` });
}
async function details(load, id, player) {
  await load(loadAll());
  const t = teams.find(x => x.id === id), p = players.find(x => x.id === player); if (!t) return go("#");
  screen({ team: t.name, title: "Your details", say: "Your pass goes to this email. There’s no app to download.", step: 3,
    body: `${facts([["Backing", t.name], ["Credit goes to", p ? `${fanName(p)} #${p.jersey}` : "The whole team"], ["Good through", longDay(S.season_ends)], ...(passSaves(id).cents ? [["Could save you", `Up to ${money(passSaves(id).cents)}`]] : [])])}
      <form novalidate>${field("nm", "Your name", "Taylor Reed", `maxlength="80" autocomplete="off"`)}${field("em", "Your email", "taylor.reed@example.com", EMAIL)}<p class="small muted">No card is needed in the sample. Buying online isn’t in the real app yet, so for now schools give out passes.</p>${actions(`Buy pass for ${money(S.pass_price_cents)}`, "Back", `#credit/${id}`)}</form>` });
  onSubmit(async () => {
    const name = need("nm", "Enter your name."), email = needEmail("em"), pass = await ask(db.rpc("issue_pass", { p_school: S.id, p_team: id, p_player: p?.id || null, p_name: name, p_email: email }));
    HFA.become(email);
    screen({ team: t.name, title: `Pass No. ${pass.pass_no} is yours`, say: `Thanks for backing ${esc(t.name)}. It’s good at local businesses through ${longDay(pass.ends)}.`, next: link(`${SAMPLE}/pass`, "See my deals", "next"), body: link(SAMPLE, "Look around as someone else") });
  }, "One moment…");
}

begin(async () => {
  if (!db) return { "": schools };
  S = await ask(db.from("schools").select("*").single());
  if (!PART) return { "": people, coaching };
  await loadAll();
  menu([["Buy a pass", "#"], ["Use a pass", `${SAMPLE}/pass`]], [], "");
  // A team's address, like /tigers/football?player=22, goes straight to that team and player.
  const t = teams.find(x => x.slug === PART), n = new URLSearchParams(location.search).get("player"), p = t && players.find(x => x.team_id === t.id && x.jersey === n);
  return { "": t ? load => p ? details(load, t.id, p.id) : credit(load, t.id) : pickTeam, savings: saves, credit, details, teams: pickTeam };
}, "visitors");
