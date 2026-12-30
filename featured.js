// Featured deals on the front page: the newest live deals from schools open to fans, each with the teams that can use it.
// Uses only what the database shows anyone. With no open school yet it shows labelled examples from the sample school, and if the database can't be reached it stays hidden.
const Featured = (() => {
  const DEALS = 3, TEAMS = 3;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PLUS = `<svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M7 1.5v11M1.5 7h11"/></svg>`;
  let marks = 0;
  // Each drawing gets its own id for its outline, so one hidden icon can't blank out another.
  const icon = team => `<svg width="20" height="20" viewBox="0 0 100 100" aria-hidden="true">${MARKS[markFor(team)].replace(/\bmk\b/g, "mk" + ++marks)}</svg>`;
  const chip = (team, extra) => `<li class="team"${extra ? " data-extra hidden" : ""}>${icon(team)}${esc(team)}</li>`;
  const card = d => {
    const more = d.teams.length - TEAMS;
    return `<li><b>${esc(d.deal)}</b><span class="small muted">${esc(d.where)}</span><ul class="teams" aria-label="Teams that can use it">${d.teams.map((t, i) => chip(t, i >= TEAMS)).join("")}${more > 0 ? `<li><button class="team more" aria-label="Show ${more} more ${more === 1 ? "team" : "teams"}">${PLUS}${more}</button></li>` : ""}</ul></li>`;
  };

  // rows: deals with their business, school and teams inside. Newest first, one per business, leaving out paused ones.
  function pick(rows, sample) {
    const seen = new Set(), out = [];
    for (const d of rows) {
      const b = d.businesses, s = b.schools, today = new Intl.DateTimeFormat("en-CA", { timeZone: s.time_zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      // No teams on a deal means every team at the school.
      const teams = s.teams.filter(t => !d.team_ids || d.team_ids.includes(t.id)).sort((x, y) => x.sort - y.sort || x.name.localeCompare(y.name)).map(t => t.name);
      if (seen.has(b.id) || b.paused_until > today || !teams.length) continue;
      seen.add(b.id); out.push({ deal: d.deal, where: `${b.name}, ${sample ? "sample school" : `${s.name} ${s.mascot}`}`, teams });
      if (out.length === DEALS) break;
    }
    return out;
  }
  async function real() {
    const r = await fetch("/api/config"), c = r.headers.get("content-type")?.includes("json") ? await r.json() : null;
    if (c?.error === "not_configured") return [];
    if (!c?.url || !c.key) throw new Error("no settings");
    const cols = "deal,team_ids,businesses!inner(id,name,paused_until,schools!inner(name,mascot,time_zone,teams!teams_school_id_fkey(id,name,sort)))";
    const a = await fetch(`${c.url}/rest/v1/deals?select=${encodeURIComponent(cols)}&status=eq.live&businesses.status=eq.live&businesses.schools.published=is.true&order=created_at.desc,id&limit=60`, { headers: { apikey: c.key } });
    if (!a.ok) throw new Error(`deals answered ${a.status}`);
    return a.json();
  }
  // Some for every team and one for only two, so both kinds are on show.
  async function examples() {
    await new Promise((ok, bad) => document.head.append(Object.assign(document.createElement("script"), { src: "/sample/data.js", onload: ok, onerror: bad })));
    const t = sampleTables("tigers"), school = { ...t.schools[0], teams: t.teams };
    return ["$5 off any large pizza", "20% off cleats, gloves and bats", "Free shoe rental for up to 4"].map(x => t.deals.find(d => d.deal === x)).filter(Boolean).map(d => ({ ...d, businesses: { ...t.businesses.find(b => b.id === d.business_id), schools: school } }));
  }
  async function start(box) {
    const live = await real(), list = pick(live.length ? live : await examples(), !live.length);
    if (!list.length) return;
    box.innerHTML = `<h2>Featured deals</h2>${live.length ? "" : `<p class="muted">These are examples from a sample school. Real deals show up here when a school opens to fans.</p>`}<ul class="deals">${list.map(card).join("")}</ul>`;
    box.onclick = e => {
      const btn = e.target.closest(".more"); if (!btn) return;
      const extra = btn.closest(".teams").querySelectorAll("[data-extra]"); extra.forEach(x => x.hidden = false);
      extra[0].tabIndex = -1; extra[0].focus(); btn.parentNode.remove();
    };
    box.hidden = false;
  }
  return { start };
})();
Featured.start(document.getElementById("deals")).catch(() => {}); // The front page works without this part.
