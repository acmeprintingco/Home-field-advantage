// Stands in for sign-in and the database on the sample schools, so they run the app's own screens.
// It answers the same questions as Supabase, from this browser's storage. Nothing is sent anywhere.
const [SCHOOL, PART = ""] = location.pathname.split("/").filter(Boolean).map(x => x.toLowerCase());
const SAMPLE = SAMPLES[SCHOOL] ? `/${SCHOOL}` : "/demo", STORE = `hfa-sample-4-${SCHOOL}`;
const HFA = (() => {
  if (!SAMPLES[SCHOOL]) return { signedIn: async () => true, access: async () => ({ email: "visitor" }), connect: async () => null };
  try { for (const n of [1, 2, 3]) localStorage.removeItem(`hfa-sample-${n}-${SCHOOL}`); } catch (e) {} // from before full rosters, before businesses picked who to show, and before deals had amounts
  let s; try { s = JSON.parse(localStorage.getItem(STORE)); } catch (e) {}
  // Starts over after three weeks, so the schedule never looks stale.
  if (!s?.tables || Date.now() - s.made > 21 * 864e5) s = { made: Date.now(), fan: "jordan.ellis@example.com", tables: sampleTables(SCHOOL) };
  const T = s.tables, keep = () => { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {} };
  const copy = x => x === undefined ? x : JSON.parse(JSON.stringify(x)), newId = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), find = (t, id) => T[t].find(x => x.id === id), iso = () => new Date().toISOString();
  const no = (code, message) => { throw { code, message }; };

  /* ---------- Reading and changing tables ---------- */
  const ONE = { teams: "team_id", players: "player_id", businesses: "business_id", deals: "deal_id" }, MANY = { schools: "school_id", businesses: "business_id", deals: "deal_id", passes: "pass_id", teams: "team_id" };
  const NEW = { businesses: { status: "invited", paused_until: null, show_to: "cashier" }, players: { active: true }, events: { result: null, event_time: null, location: null } };
  const UNIQUE = { teams: ["school_id", "slug"], school_staff: ["school_id", "team_id", "email"], business_contacts: ["business_id", "email"] };
  const split = t => { const out = [""]; let deep = 0; for (const c of t) { if (c === "(") deep++; if (c === ")") deep--; c === "," && !deep ? out.push("") : out[out.length - 1] += c; } return out.map(x => x.trim()); };
  // Turns "name,deals(deal)" into just those columns, following links between tables.
  function pick(table, r, cols) {
    const out = {};
    for (const c of split(cols)) {
      const m = /^(\w+)(?:!\w+)?\((.*)\)$/.exec(c);
      if (c === "*") Object.assign(out, r); else if (!m) out[c] = r[c] ?? null;
      else { const key = ONE[m[1]]; out[m[1]] = key && key in r ? (x => x ? pick(m[1], x, m[2]) : null)(find(m[1], r[key])) : T[m[1]].filter(x => x[MANY[table]] === r.id).map(x => pick(m[1], x, m[2])); }
    }
    return out;
  }
  function from(table) {
    let cols = "*", job, vals, one, sorts = [], max = 1e9; const tests = [];
    const get = (r, k) => { const [a, b] = k.split("."); return b ? find(a, r[ONE[a]])?.[b] : r[k]; };
    const run = () => {
      if (job === "insert") {
        const list = [].concat(vals).map(v => ({ id: newId(), ...NEW[table], ...v }));
        for (const v of list) if (UNIQUE[table] && T[table].some(x => UNIQUE[table].every(k => x[k] === v[k]))) no("23505", "already there");
        T[table].push(...list); keep(); return list;
      }
      let list = T[table].filter(r => tests.every(f => f(r)));
      if (job === "update") { list.forEach(r => Object.assign(r, vals)); keep(); }
      if (job === "delete") { T[table] = T[table].filter(r => !list.includes(r)); keep(); }
      list = [...list].sort((a, b) => { for (const [k, up] of sorts) { const x = a[k] ?? "~", y = b[k] ?? "~"; if (x !== y) return (x < y ? -1 : 1) * up; } return 0; });
      return list.slice(0, max);
    };
    const q = {
      select: c => (cols = c || "*", q), insert: v => (job = "insert", vals = v, q), update: v => (job = "update", vals = v, q), delete: () => (job = "delete", q),
      eq: (k, v) => (tests.push(r => get(r, k) === v), q), gte: (k, v) => (tests.push(r => get(r, k) >= v), q), in: (k, v) => (tests.push(r => v.includes(r[k])), q),
      or: t => { const any = t.split(",").map(x => /^(\w+)\.ilike\."\*(.*)\*"$/.exec(x)); tests.push(r => any.some(([, k, v]) => (r[k] || "").toLowerCase().includes(v.toLowerCase()))); return q; },
      order: (k, o) => (sorts.push([k, o?.ascending === false ? -1 : 1]), q), limit: n => (max = n, q), single: () => (one = 1, q), maybeSingle: () => (one = 2, q),
      then: (ok, bad) => answer(() => { const l = run().map(r => pick(table, r, cols)); if (one === 1 && l.length !== 1) no("PGRST116", "not one row"); return one ? l[0] || null : l; }).then(ok, bad)
    };
    return q;
  }
  const answer = async work => { try { return { data: copy(work()) ?? null, error: null }; } catch (e) { if (!e.code) throw e; return { data: null, error: e }; } };

  /* ---------- The same actions as the real database, with the same rules ---------- */
  const RANK = { once: 0, monthly: 1, unlimited: 2 }, month = d => { const t = new Date(d); return t.getFullYear() * 12 + t.getMonth(); }, active = () => T.passes.filter(p => p.status === "active");
  const dropChange = id => { const c = T.deal_changes.find(x => x.deal_id === id); T.deal_changes = T.deal_changes.filter(x => x !== c); return c; };
  const actions = {
    team_totals: () => T.teams.map(t => { const l = active().filter(p => p.team_id === t.id); return { team_id: t.id, passes: l.length, raised_cents: l.reduce((a, p) => a + p.amount_cents, 0) }; }),
    player_totals: ({ p_team }) => { const n = {}; for (const p of active()) if (p.team_id === p_team) n[p.player_id || ""] = (n[p.player_id || ""] || 0) + 1; return Object.entries(n).map(([id, passes]) => ({ player_id: id || null, passes })); },
    business_totals: ({ p_business }) => T.deals.filter(d => d.business_id === p_business).map(d => { const l = T.redemptions.filter(r => r.deal_id === d.id && !r.undone_at); return { deal_id: d.id, this_month: l.filter(r => month(r.redeemed_at) === month(Date.now())).length, all_time: l.length }; }),
    issue_pass({ p_school, p_team, p_player, p_name, p_email }) { const S = find("schools", p_school), p = { id: newId(), school_id: p_school, pass_no: Math.max(100, ...T.passes.map(x => x.pass_no)) + 1, team_id: p_team, player_id: p_player, holder_name: p_name, holder_email: p_email, amount_cents: S.pass_price_cents, ends: S.season_ends, status: "active", member_name: null, member_email: null, member_changes: 0 }; T.passes.push(p); return p; },
    fix_pass({ p_pass, p_name, p_email, p_team, p_player }) { const p = find("passes", p_pass); if (p.holder_email === s.fan) s.fan = p_email; Object.assign(p, { holder_name: p_name, holder_email: p_email, team_id: p_team, player_id: p_player }); },
    cancel_pass({ p_pass }) { find("passes", p_pass).status = "cancelled"; },
    redeem_deal({ p_pass, p_deal }) {
      const p = find("passes", p_pass), d = find("deals", p_deal), before = T.redemptions.filter(r => r.pass_id === p_pass && r.deal_id === p_deal && !r.undone_at);
      if (p.status !== "active" || d.status !== "live" || before.some(r => d.use_limit === "once" || d.use_limit === "monthly" && month(r.redeemed_at) === month(Date.now()))) no("P0001", "not available");
      const r = { id: newId(), pass_id: p_pass, deal_id: p_deal, redeemed_at: iso(), redeemed_by: p.holder_name, undone_at: null }; T.redemptions.push(r); return r;
    },
    undo_redemption({ p_redemption }) { find("redemptions", p_redemption).undone_at = iso(); },
    set_household({ p_pass, p_name, p_email }) { const p = find("passes", p_pass); Object.assign(p, { member_changes: p.member_changes + (p.member_email ? 1 : 0), member_name: p_name, member_email: p_email }); },
    update_business({ p_business, p_address, p_paused_until }) { Object.assign(find("businesses", p_business), { address: p_address, paused_until: p_paused_until }); },
    set_show_to({ p_business, p_show_to }) { find("businesses", p_business).show_to = p_show_to; },
    // A change that makes a live deal worse waits for the school.
    save_deal({ p_business, p_deal, p_text, p_limit, p_fine, p_teams, p_value_cents }) {
      const d = p_deal && find("deals", p_deal), v = { deal: p_text, use_limit: p_limit, fine_print: p_fine || "", team_ids: p_teams, value_cents: p_value_cents ?? d?.value_cents ?? 0 };
      if (!d) { T.deals.push({ id: newId(), business_id: p_business, status: "pending", created_at: iso(), ...v }); return "pending"; }
      if (d.status === "pending") { Object.assign(d, v); return "pending"; }
      d.fine_print = v.fine_print; dropChange(d.id);
      if (d.deal === p_text && v.value_cents <= d.value_cents && RANK[p_limit] >= RANK[d.use_limit] && (!p_teams || d.team_ids && d.team_ids.every(t => p_teams.includes(t)))) { Object.assign(d, v); return "live"; }
      T.deal_changes.push({ id: newId(), deal_id: d.id, remove: false, deal: p_text, use_limit: p_limit, team_ids: p_teams, value_cents: v.value_cents, requested_at: iso() }); return "change_pending";
    },
    request_deal_removal({ p_deal }) { const d = find("deals", p_deal); if (d.status === "pending") return void (d.status = "removed"); dropChange(p_deal); T.deal_changes.push({ id: newId(), deal_id: p_deal, remove: true, requested_at: iso() }); },
    review_deal({ p_deal, p_approve }) {
      const d = find("deals", p_deal), b = find("businesses", d.business_id);
      if (d.status === "pending") { d.status = p_approve ? "live" : "removed"; if (p_approve && b.status === "invited") b.status = "live"; return; }
      const c = dropChange(p_deal); if (!c || !p_approve) return;
      if (c.remove) d.status = "removed"; else Object.assign(d, { deal: c.deal, use_limit: c.use_limit, team_ids: c.team_ids, value_cents: c.value_cents ?? d.value_cents });
    }
  };

  /* ---------- Who the visitor is, on each part of the sample ---------- */
  function access() {
    const S = T.schools[0], school = `${S.name} ${S.mascot}`, inSchool = { school_id: S.id, school }, me = { owner: false, schools: [], teams: [], businesses: [], passes: [] };
    // Opening a team from the school's screens keeps them as the school admin, the way it works for real.
    if (PART === "admin" || PART === "coach" && new URLSearchParams(location.search).get("id")) return { ...me, email: "school.admin@example.com", schools: [inSchool] };
    if (PART === "coach") { const as = new URLSearchParams(location.search).get("as"); if (find("teams", as)) { s.coach = as; keep(); } // the team picked on the sample's own page
      const t = find("teams", s.coach) || T.teams[0], c = T.school_staff.find(x => x.role === "coach" && x.team_id === t.id); return { ...me, email: c?.email || "coach@example.com", teams: [{ team_id: t.id, team: t.name, ...inSchool }] }; }
    if (PART === "business") { const b = T.businesses[0]; return { ...me, email: T.business_contacts.find(c => c.business_id === b.id)?.email || "owner@example.com", businesses: [{ business_id: b.id, business: b.name, ...inSchool }] }; }
    return { ...me, email: s.fan, passes: T.passes.filter(p => p.holder_email === s.fan).reverse().map(p => ({ pass_id: p.id, pass_no: p.pass_no, active: p.status === "active", ...inSchool })) };
  }
  return {
    signedIn: async () => true, access: async () => copy(access()), signOut: async () => {},
    connect: async () => ({ from, rpc: (name, a = {}) => answer(() => { const r = actions[name](a); keep(); return r; }) }),
    become(email) { s.fan = email; keep(); }, startOver() { try { localStorage.removeItem(STORE); Object.keys(localStorage).filter(k => k.startsWith("hfa-how-")).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
  };
})();
