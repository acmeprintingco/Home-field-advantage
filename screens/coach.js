// The coach: players, schedule, and how close the team is to its goal.
let S, T, players = [], events = [], totals = {}, sold = 0, raised = null, draft = "";
const ours = () => S ? `${S.name} ${S.mascot} ${T.name}` : `${me.teams.find(t => t.team_id === T.id)?.school || ""} ${T.name}`.trim();
const screen = o => show({ colors: S?.colors, brand: S ? `${S.mascot} ${T.name}` : T.name, team: T.name, ...o });
const tag = p => `${p.name} #${p.jersey}`;
// "Do this later" is remembered on this phone only.
const later = { has: k => { try { return !!localStorage.getItem(`hfa-later-${T.id}-${k}`); } catch (e) { return false; } }, set: k => { try { localStorage.setItem(`hfa-later-${T.id}-${k}`, 1); } catch (e) {} } };

async function loadAll() {
  const [t, p, e, n, sum] = await Promise.all([
    ask(db.from("teams").select("id,name,school_id,goal_passes").eq("id", T.id).single()),
    ask(db.from("players").select("id,name,jersey,active").eq("team_id", T.id)),
    ask(db.from("events").select("*").eq("team_id", T.id).order("event_date").order("event_time", { nullsFirst: false })),
    ask(db.rpc("player_totals", { p_team: T.id })), ask(db.rpc("team_totals", { p_school: T.school_id }))
  ]);
  T = t; players = p.sort((a, b) => a.jersey - b.jersey); events = e;
  totals = Object.fromEntries(n.map(x => [x.player_id || "team", x.passes])); sold = n.reduce((a, x) => a + x.passes, 0);
  raised = sum.find(x => x.team_id === T.id)?.raised_cents ?? null; // only shared once the school is open to fans
}
const active = () => players.filter(p => p.active), when = e => `${shortDay(e.event_date)}, ${clock(e.event_time)}`;
const title = e => e.event_type === "Game" || e.event_type === "Scrimmage" ? `${e.home_away === "Away" ? "at" : "vs."} ${e.opponent}` : e.opponent;
const eventNote = e => [when(e), e.result, e.location].filter(Boolean).join(", ");

async function home(load) {
  await load(loadAll());
  if (!active().length && !later.has("players")) return addPlayers(load, 1);
  if (!events.length && !later.has("games")) return importGames(load, 2);
  const left = T.goal_passes - sold, top = active().filter(p => totals[p.id]).sort((a, b) => totals[b.id] - totals[a.id]).slice(0, 3), next = events.find(e => e.event_date >= isoDay());
  screen({
    title: left > 0 ? `${count(left, "more pass", "more passes")} to reach your goal` : "You reached your goal", say: `${sold} of ${T.goal_passes} passes${raised == null ? "" : `, ${money(raised)} raised`}.`,
    next: `<div class="goal" role="img" aria-label="${sold} of ${T.goal_passes} passes"><i style="width:${Math.min(100, sold / T.goal_passes * 100)}%"></i></div>${active().length ? link("#share", "Get a message for players", "next") : link("#addplayers", "Add your players", "next")}`,
    body: `${top.length ? `<h2>Top players</h2>${facts(top.map(p => [tag(p), count(totals[p.id], "pass", "passes")]))}` : ""}${next ? `<h2>Next up</h2>${rows([row(title(next), eventNote(next), `#game/${next.id}`)])}` : ""}
      ${rows([row("Players", count(active().length, "player"), "#players"), row("Schedule", count(events.length, "event"), "#schedule"), row("Pass totals", "Who has brought in how many", "#totals")])}`
  });
}

/* ---------- Players ---------- */
async function playerList(load) {
  await load(loadAll());
  screen({ title: "Players", say: "Fans only see a first name and last initial.", next: link("#addplayers", "Add players", "next"),
    body: active().length ? rows(active().map(p => row(tag(p), count(totals[p.id] || 0, "pass", "passes"), `#player/${p.id}`))) : `<p class="muted">Nobody yet.</p>` });
}
async function addPlayers(load, step) {
  if (!step) await load(loadAll());
  screen({
    title: "Add your players", say: "Paste your roster from an email, a spreadsheet or MaxPreps. We’ll sort out the names and numbers.", step, focus: step ? "" : "ros",
    body: `<form novalidate><div class="field"><label for="ros">Your roster</label><span class="hint" id="ros-hint">One player on each line, with a jersey number.</span><textarea id="ros" rows="8" autocomplete="off" spellcheck="false" aria-describedby="ros-hint ros-err" placeholder="7 Sample Player&#10;12 Sample Player&#10;22 Sample Player">${esc(draft)}</textarea><p class="err" id="ros-err" role="alert"></p></div>
      <p class="small muted">Fans only see a first name and last initial.</p>${formErr}<div class="actions"><button class="btn">Check the list</button>${step ? `<button type="button" class="btn plain" id="later">Do this later</button>` : link("#players", "Cancel")}</div></form>`
  });
  if (step) $("later").onclick = () => { later.set("players"); draw(); };
  onSubmit(async () => {
    draft = $("ros").value;
    const { players: found, skipped } = parseRoster(draft), fresh = [];
    for (const p of found) { const has = active().find(x => x.jersey === p.jersey); has ? skipped.push(`${p.name}: number ${p.jersey} is already ${has.name === p.name ? "on your team" : `taken by ${has.name}`}`) : fresh.push(p); }
    if (!fresh.length) throw { field: "ros", say: skipped[0] ? `Nobody to add. ${skipped[0]}.` : "Paste or type at least one player, like 22 Sample Player." };
    screen({
      title: `Add ${count(fresh.length, "player")}?`, say: "Check the names and numbers first.", step,
      body: `${skipped.length ? `<h2>Left out</h2><ul class="plain-list">${skipped.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}<h2>Players</h2>${facts(fresh.map(p => [p.name, "#" + p.jersey]))}${formErr}<div class="actions"><button class="btn" id="add">Add ${count(fresh.length, "player")}</button><button class="btn plain" id="back">Go back and fix</button></div>`
    });
    $("back").onclick = () => addPlayers(load, step);
    onTap($("add"), async () => { await ask(db.from("players").insert(fresh.map(p => ({ ...p, team_id: T.id })))); draft = ""; step ? await draw() : go("#players"); });
  }, "Checking…");
}
async function player(load, id) {
  await load(loadAll());
  const p = active().find(x => x.id === id); if (!p) return go("#players");
  screen({ title: tag(p), say: `${count(totals[id] || 0, "pass", "passes")} so far.`,
    body: `<form novalidate>${field("pn", "Name", p.name, `maxlength="80" autocomplete="off"`)}${field("pj", "Jersey number", p.jersey, `inputmode="numeric" maxlength="3" autocomplete="off"`)}${actions("Save", "Back to players", "#players")}<button type="button" class="link" id="rm">Take off the team</button></form>` });
  onSubmit(async () => {
    const name = need("pn", "Enter their name."), n = $("pj").value.trim(); if (!/^\d{1,3}$/.test(n)) throw { field: "pj", say: "Enter a number from 0 to 999." };
    const has = active().find(x => x.jersey === String(+n) && x.id !== id); if (has) throw { field: "pj", say: `${has.name} already has number ${+n}.` };
    await save(db.from("players").update({ name, jersey: String(+n) }).eq("id", id)); go("#players");
  });
  // Kept in the database so their passes still count for the team.
  onTap($("rm"), async () => { await save(db.from("players").update({ active: false }).eq("id", id)); go("#players"); }, "Tap again to take them off");
}
async function totalsList(load) {
  await load(loadAll());
  const gone = players.filter(p => !p.active && totals[p.id]).reduce((a, p) => a + totals[p.id], 0);
  screen({ title: "Pass totals", say: `${sold} of ${T.goal_passes} passes. Buyers’ names stay private.`,
    body: `${facts([...active().sort((a, b) => (totals[b.id] || 0) - (totals[a.id] || 0) || a.jersey - b.jersey).map(p => [tag(p), String(totals[p.id] || 0)]), ...(totals.team ? [["The whole team", String(totals.team)]] : []), ...(gone ? [["Players no longer on the team", String(gone)]] : [])])}${link("#", "Back")}` });
}

/* ---------- Schedule ---------- */
async function schedule(load) {
  await load(loadAll());
  const today = isoDay(), list = l => rows(l.map(e => row(title(e), eventNote(e), `#game/${e.id}`))), soon = events.filter(e => e.event_date >= today), past = events.filter(e => e.event_date < today).reverse();
  screen({ title: "Schedule", say: "Tap a game to change it or add the score.", next: link("#game", "Add a game", "next"),
    body: `${link("#import", "Upload or paste a schedule")}${soon.length ? `<h2>Coming up</h2>${list(soon)}` : ""}${past.length ? `<h2>Already played</h2>${list(past)}` : ""}${events.length ? "" : `<p class="muted">Nothing yet.</p>`}` });
}
async function importGames(load, step) {
  if (!step) await load(loadAll());
  screen({
    title: "Add your schedule", say: "Upload it once and every game comes in by itself.", step,
    body: `<form novalidate><div class="field"><label for="file">Schedule file</label><span class="hint" id="file-hint">A calendar file (.ics) from MaxPreps or your school calendar, or a spreadsheet saved as CSV.</span><input type="file" id="file" accept=".ics,.csv,.txt,text/calendar,text/csv" aria-describedby="file-hint file-err"><p class="err" id="file-err" role="alert"></p></div>
      <div class="field"><label for="txt">Or paste from a spreadsheet</label><span class="hint" id="txt-hint">Include the headings. Date and opponent are needed. Time, home or away, and location are nice to have.</span><textarea id="txt" rows="4" autocomplete="off" spellcheck="false" aria-describedby="txt-hint txt-err"></textarea><p class="err" id="txt-err" role="alert"></p></div>
      ${formErr}<div class="actions"><button class="btn">Check the schedule</button>${step ? `${link("#game", "Type in one game")}<button type="button" class="btn plain" id="later">Do this later</button>` : link("#schedule", "Cancel")}</div></form>`
  });
  if (step) $("later").onclick = () => { later.set("games"); go("#share/3"); };
  onSubmit(async () => {
    const f = $("file").files[0], from = f ? "file" : "txt"; if (f && f.size > 2e6) throw { field: "file", say: "That file is too big to be a schedule." };
    const text = f ? await f.text() : $("txt").value; if (!text.trim()) throw { field: from, say: f ? "That file is empty." : "Choose a file or paste your schedule." };
    const { events: found, skipped, note } = parseSchedule(text, T.name, S ? [S.name, S.mascot] : []);
    if (!found.length) throw { field: from, say: skipped[0] ? `No games found. ${skipped[0]}.` : "No games found in that." };
    // Uploading again updates games already here instead of adding them twice.
    const key = e => `${e.event_date} ${e.opponent.toLowerCase()}`, have = new Map(events.map(e => [key(e), e])), seen = new Set(), add = [], change = [];
    for (const e of found) {
      if (seen.has(key(e) + e.event_time)) continue; seen.add(key(e) + e.event_time);
      const old = have.get(key(e)); if (!old) { add.push(e); continue; }
      const next = { event_time: e.event_time ?? old.event_time, home_away: e.home_away, location: e.location ?? old.location, result: e.result ?? old.result };
      if ((old.event_time || "").slice(0, 5) !== (next.event_time || "").slice(0, 5) || ["home_away", "location", "result"].some(k => old[k] !== next[k])) change.push({ ...e, ...next, id: old.id, next });
    }
    if (!add.length && !change.length) throw { field: from, say: "Every game in that is already on your schedule." };
    const games = add.length ? `Add ${count(add.length, "event")}` : `Update ${count(change.length, "event")}`, list = l => rows(l.map(e => row(title(e), eventNote(e))));
    screen({
      title: `${games}?`, say: esc(note) || "Check the dates and times first.", step,
      body: `${skipped.length ? `<h2>Left out</h2><ul class="plain-list">${skipped.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}${add.length ? `<h2>New</h2>${list(add)}` : ""}${change.length ? `<h2>Changed</h2>${list(change)}` : ""}${formErr}<div class="actions"><button class="btn" id="add">${games}</button><button class="btn plain" id="back">Go back</button></div>`
    });
    $("back").onclick = () => importGames(load, step);
    let added = false;
    onTap($("add"), async () => {
      if (add.length && !added) { await ask(db.from("events").insert(add.map(e => ({ ...e, team_id: T.id })))); added = true; }
      for (const c of change) await save(db.from("events").update(c.next).eq("id", c.id));
      go(step ? "#share/3" : "#schedule");
    });
  }, "Checking…");
}
async function game(load, id) {
  await load(loadAll());
  const e = id ? events.find(x => x.id === id) : { event_date: "", event_time: "19:00", opponent: "", home_away: "Home", event_type: "Game" }; if (!e) return go("#schedule");
  screen({
    title: id ? title(e) : "Add a game", say: id ? when(e) : "Or a meet, tournament or practice.",
    body: `<form novalidate>${field("eo", "Opponent or event name", e.opponent, `maxlength="100" autocomplete="off"`)}<div class="two">${field("ed", "Date", e.event_date, `type="date"`)}${field("et", "Time", (e.event_time || "").slice(0, 5), `type="time"`)}</div>
      <div class="two">${choice("eh", "Where", ["Home", "Away", "Neutral"].map(x => [x, x]), e.home_away || "Home")}${choice("ey", "What kind?", EVENT_TYPES.map(x => [x, x]), e.event_type)}</div>
      ${field("el", "Location", e.location || "", `maxlength="150" autocomplete="off"`)}${id ? field("er", "Final score", e.result || "", `maxlength="40" autocomplete="off" placeholder="W 28-14"`, "Add this after the game.") : ""}
      <p class="small muted">Leave the time empty if it isn’t set yet.</p>${actions(id ? "Save" : "Add game", "Cancel", events.length ? "#schedule" : "#")}${id ? `<button type="button" class="link" id="rm">Delete this event</button>` : ""}</form>`
  });
  onSubmit(async () => {
    const v = { opponent: need("eo", "Enter who you’re playing, or the event’s name."), event_date: $("ed").value, event_time: $("et").value || null, home_away: $("eh").value, event_type: $("ey").value, location: tidy($("el").value) || null, ...(id ? { result: tidy($("er").value) || null } : {}) };
    if (!v.event_date) throw { field: "ed", say: "Pick a date." };
    await save(id ? db.from("events").update(v).eq("id", id) : db.from("events").insert({ ...v, team_id: T.id })); go("#schedule");
  });
  onTap($("rm"), async () => { await ask(db.from("events").delete().eq("id", id)); go("#schedule"); }, "Tap again to delete it");
}

/* ---------- Spreading the word, and the goal ---------- */
function shareText(load, step) {
  const text = `Help ${ours()}! A Home Field Advantage pass is ${money(S?.pass_price_cents ?? 2500)}. The money backs our team, and you get deals at local businesses all season. Ask the school how to get one, and tell them which player sent you.`;
  screen({ title: "Tell your players", say: "Send this to your team’s group chat. They pass it on to family and friends.", step: +step || undefined, next: step ? link("#", "Go to my team", "next") : "",
    body: `<h2>The message</h2><p class="note" id="note">${esc(text)}</p><div class="actions"><button class="btn" id="copy">Copy the message</button>${step ? "" : link("#", "Back")}</div><p class="small muted" role="status" id="copied"></p><p class="small muted">People can’t buy a pass online yet. The school gives them out and picks which player gets the credit.</p>` });
  wireCopy();
}
async function goal(load) {
  await load(loadAll());
  screen({ title: "Season goal", say: `${count(sold, "pass", "passes")} so far.`, focus: "tg", body: `<form novalidate>${field("tg", "Pass goal for the season", T.goal_passes, `inputmode="numeric" maxlength="6"`)}${actions("Save", "Cancel", "#")}</form>` });
  onSubmit(async () => { const n = +$("tg").value.replace(/,/g, ""); if (!Number.isInteger(n) || n < 1 || n > 99999) throw { field: "tg", say: "Enter a whole number, like 60." }; await ask(db.from("teams").update({ goal_passes: n }).eq("id", T.id).select("id").single()); go("#"); });
}

begin(async id => {
  id = id || me.teams[0]?.team_id; if (!id) return;
  T = await ask(db.from("teams").select("id,name,school_id,goal_passes").eq("id", id).maybeSingle());
  const admin = T && (me.owner || me.schools.some(s => s.school_id === T.school_id));
  if (!T || !(admin || me.teams.some(t => t.team_id === id))) return;
  S = await ask(db.from("schools").select("name,mascot,colors,pass_price_cents").eq("id", T.school_id).maybeSingle()); // hidden from coaches until the school opens
  menu([["Home", "#"], ["Players", "#players"], ["Schedule", "#schedule"], ["Pass totals", "#totals"], ["Message for players", "#share"]], [["Season goal", "#goal"], ...(admin ? [["Back to the school", `/admin?id=${T.school_id}`]] : [])], `${admin ? "School admin" : "Coach"}, ${me.email}`);
  return { "": home, players: playerList, addplayers: load => addPlayers(load), player, totals: totalsList, schedule, import: load => importGames(load), game, share: shareText, goal };
}, "coaches");
