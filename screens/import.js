// Reads a roster or a schedule that a coach pastes or uploads. No page code in here, so tests can load it on its own.
const EVENT_TYPES = ["Game", "Meet", "Tournament", "Scrimmage", "Practice", "Other"];
const clean = v => String(v || "").replace(/\s+/g, " ").trim();
const two = n => String(n).padStart(2, "0");
const day = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

// One player per line: "22 Sample Player", "Sample Player, 22", or columns copied from a spreadsheet or roster page.
function parseRoster(text) {
  const players = [], skipped = [], GRADE = /^(sr|jr|so|fr|senior|junior|sophomore|freshman|\d{1,2}(th)?)\.?$/i;
  text.split(/\r?\n/).forEach(raw => {
    const line = raw.replace(/\u00a0/g, " ").trim(); if (!line) return;
    if (/^(#|no\.?|number|jersey)?[\s,|]*(player|name|athlete)s?\b/i.test(line) && !/\d/.test(line)) return; // headings
    const skip = why => skipped.push(`${line.slice(0, 40)}: ${why}`);
    const cells = line.split(/\t|\s{2,}|\s*,\s*|\s*\|\s*/).map(clean).filter(Boolean);
    const isName = c => /\p{L}{2,}/u.test(c) && !GRADE.test(c) && !/^[A-Z]{1,3}(\/[A-Z]{1,3})*$/.test(c) && !/\d/.test(c);
    let num, name, m;
    if (cells.length === 1) {
      if (m = /^#?(\d{1,3})[\s.\-–:)]+(.+)$/.exec(line)) [, num, name] = m;
      else if (m = /^(.+?)[\s\-–(]+#?(\d{1,3})\)?$/.exec(line)) [, name, num] = m;
      name = name?.replace(/\s+(sr|jr|so|fr)\.?(\s.*)?$/i, "");
    } else {
      const at = cells.findIndex(c => /^#?\d{1,3}$/.test(c)), names = cells.filter((c, i) => i !== at && isName(c));
      if (at >= 0) num = cells[at].replace("#", "");
      else if (m = /^#?(\d{1,3})[\s.\-–]+(.+)$/.exec(cells[0])) { num = m[1]; names.unshift(m[2]); }
      // "Last, First" has two one-word names side by side.
      name = names.length > 1 && line.includes(",") && !/\s/.test(names[0] + names[1]) ? `${names[1]} ${names[0]}` : names[0];
    }
    name = clean(name);
    if (!num) return skip("no jersey number found");
    if (!/\p{L}/u.test(name)) return skip("no name found");
    if (players.some(p => p.jersey === String(+num))) return skip(`number ${+num} is on the list twice`);
    players.push({ jersey: String(+num), name: name.slice(0, 80) });
  });
  return { players, skipped };
}

function readDate(v) {
  v = clean(v).replace(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+/i, "");
  let y, m, d, x;
  if (x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v)) [, y, m, d] = x;
  else if (x = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(v)) { [, m, d, y] = x; if (y.length === 2) y = "20" + y; }
  else if ((x = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(v))) { m = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(x[1].slice(0, 3).toLowerCase()) / 3 + 1; d = x[2]; y = x[3]; }
  else return null;
  const t = new Date(+y, +m - 1, +d);
  return t.getMonth() === +m - 1 && t.getDate() === +d ? day(t) : null;
}
// Returns null for "to be announced", and undefined when it can't be read.
function readTime(v) {
  v = clean(v); if (!v || /^tb[ad]$/i.test(v)) return null;
  const m = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(?:([ap])\.?m?\.?)?$/i.exec(v);
  if (!m || (!m[2] && !m[3])) return undefined;
  let h = +m[1]; if (m[3]) { if (h < 1 || h > 12) return undefined; h = h % 12 + (/p/i.test(m[3]) ? 12 : 0); }
  return h > 23 || +(m[2] || 0) > 59 ? undefined : `${two(h)}:${m[2] || "00"}`;
}
function cellsOf(text) {
  const sep = text.split(/\r?\n/, 1)[0].includes("\t") ? "\t" : ",", out = []; let line = [], f = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') f += c; else if (text[i + 1] === '"') { f += '"'; i++; } else quoted = false; }
    else if (c === '"' && !f) quoted = true;
    else if (c === sep) { line.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; line.push(f); out.push(line); line = []; f = ""; }
    else f += c;
  }
  if (f || line.length) { line.push(f); out.push(line); }
  return out.filter(r => r.some(x => x.trim()));
}
function fromSheet(text) {
  const [head = [], ...lines] = cellsOf(text), skipped = [], events = [];
  const cols = head.map(h => clean(h).toLowerCase().replace(/[^a-z]+/g, " ").trim());
  const col = (...names) => cols.findIndex(c => names.includes(c));
  const at = { date: col("date", "game date", "event date"), time: col("time", "start time", "game time"), opp: col("opponent", "event", "game", "opponent or event"), ha: col("home away", "home or away", "h a", "ha", "site"), loc: col("location", "place", "venue", "where"), type: col("event type", "type"), res: col("result", "score"), note: col("notes", "note") };
  if (at.date < 0 || at.opp < 0) return { events, skipped: ["The first line needs headings. At least “date” and “opponent” are needed."] };
  lines.forEach(r => {
    const g = k => clean(r[at[k]]), date = readDate(g("date")), time = readTime(g("time")), label = clean(r.join(" ")).slice(0, 40), skip = why => skipped.push(`${label}: ${why}`);
    let opp = g("opp"), ha = g("ha").toLowerCase();
    if (!date) return skip("the date can’t be read. Use one like 8/28/2027");
    if (!opp) return skip("no opponent");
    if (time === undefined) return skip("the time can’t be read. Use one like 7:00 PM");
    const away = /^(@|at\s)\s*/i, home = /^vs?\.?\s+/i;
    if (away.test(opp)) { opp = opp.replace(away, ""); ha = ha || "away"; } else opp = opp.replace(home, "");
    events.push({ event_date: date, event_time: time, opponent: opp, home_away: ha[0] === "a" || ha === "@" ? "Away" : ha[0] === "n" ? "Neutral" : "Home", event_type: EVENT_TYPES.find(t => t.toLowerCase() === g("type").toLowerCase()) || "Game", location: g("loc") || null, result: g("res") || null, notes: g("note") || null });
  });
  return { events, skipped };
}
// A calendar file (.ics), which MaxPreps and most school calendars can export.
function fromCalendar(text, team, schoolWords) {
  const found = [], skipped = []; let cur = null, events = [], note = "";
  const plain = v => clean(v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1")), safe = w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const ln of text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
    if (ln === "BEGIN:VEVENT") cur = {}; else if (ln === "END:VEVENT") { if (cur) found.push(cur); cur = null; }
    else if (cur) { const m = /^([A-Z-]+)((?:;[^:"]*(?:"[^"]*")?)*):(.*)$/i.exec(ln); if (m) cur[m[1].toUpperCase()] = m[3]; }
  }
  const own = schoolWords.filter(Boolean).length ? new RegExp(`(^|[^\\p{L}])(${schoolWords.filter(Boolean).map(safe).join("|")})(?=$|[^\\p{L}])`, "giu") : null;
  for (const e of found) {
    if (/^CANCELLED$/i.test(e.STATUS || "")) continue;
    const sum = plain(e.SUMMARY || ""), m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z)?)?/.exec(e.DTSTART || "");
    if (!sum || !m) { skipped.push(`${sum || "An event"}: no ${sum ? "date" : "title"}`); continue; }
    const [, y, mo, d, h, mi, z] = m, when = z ? new Date(Date.UTC(y, mo - 1, d, h, mi)) : new Date(+y, mo - 1, +d, +(h || 12), +(mi || 0));
    let opp = sum, ha = "Home", x;
    if (x = /(?:^|\s)(?:@|at)\s+(.+)$/i.exec(sum)) { ha = "Away"; opp = x[1]; } else if (x = /(?:^|\s)vs?\.?\s+(.+)$/i.exec(sum)) opp = x[1];
    opp = clean((own ? opp.replace(own, "$1") : opp).replace(new RegExp(safe(team), "ig"), "").replace(/\b(varsity|jv|junior varsity|freshman)\b/gi, "").replace(/\(\s*\)|\[\s*\]/g, "")).replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, "") || sum;
    const more = plain(e.DESCRIPTION || ""), score = /\b([WLT])\s*(\d+)\s*-\s*(\d+)/.exec(`${more} ${sum}`);
    events.push({ about: `${sum} ${more} ${plain(e.CATEGORIES || "")}`, event_date: day(when), event_time: h ? `${two(when.getHours())}:${two(when.getMinutes())}` : null, opponent: opp, home_away: /neutral/i.test(more) ? "Neutral" : ha, event_type: /tournament|championship/i.test(sum) ? "Tournament" : /invitational|\bmeet\b/i.test(sum) ? "Meet" : "Game", location: plain(e.LOCATION || "") || null, result: score ? `${score[1]} ${score[2]}-${score[3]}` : null, notes: null });
  }
  // A whole-school calendar covers every sport, so keep only this team's when the calendar names it.
  const mine = events.filter(e => e.about.toLowerCase().includes(team.toLowerCase()));
  if (mine.length && mine.length < events.length) { note = `This calendar has ${events.length} events. These are the ${mine.length} for ${team}.`; events = mine; }
  events.forEach(e => delete e.about);
  return { events, skipped, note };
}
const parseSchedule = (text, team, schoolWords = []) => { text = text.replace(/^\uFEFF/, "").trim(); return /^BEGIN:VCALENDAR/i.test(text) ? fromCalendar(text, team, schoolWords) : fromSheet(text); };

if (typeof module !== "undefined") module.exports = { parseRoster, parseSchedule, readDate, readTime };
