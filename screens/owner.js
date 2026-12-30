// The owner: every school, adding one, and who runs it.
let schools = [], draft;
const admins = s => s.school_staff.filter(x => x.role === "admin");
async function loadSchools() {
  schools = await ask(db.from("schools").select("id,name,mascot,town,colors,published,pass_price_cents,season_ends,school_staff(id,name,email,role),teams!teams_school_id_fkey(id)").order("name"));
}
const find = id => schools.find(s => s.id === id);

async function home(load) {
  draft = null; await load(loadSchools());
  const waiting = schools.find(s => !admins(s).length);
  if (!schools.length) return show({
    title: "Add your first school", say: "It takes three short steps.", next: link("#add", "Add a school", "next"),
    body: `<h2>Your schools</h2><p class="muted">None yet. Each school you add shows up here.</p>`
  });
  show({
    ...(waiting ? { title: `${full(waiting)} needs an admin`, say: "Add the person who runs it at the school.", next: link(`#admin/${waiting.id}`, "Add an admin", "next") }
      : { title: "Your schools", say: schools.length === 1 ? "One school is set up." : `${schools.length} schools are set up.`, next: link("#add", "Add a school", "next") }),
    body: `${waiting ? "<h2>Your schools</h2>" : ""}${rows(schools.map(s => row(full(s), [s.town, admins(s).length ? "" : "No admin yet", count(s.teams.length, "team")].filter(Boolean).join(", "), `#school/${s.id}`)))}${waiting ? link("#add", "Add a school") : ""}`
  });
}

async function school(load, id) {
  await load(loadSchools());
  const s = find(id); if (!s) return go("#");
  const a = admins(s);
  show({
    title: full(s), say: esc(s.town), colors: s.colors,
    next: a.length ? link(`/admin?id=${s.id}`, "Open this school", "next") : link(`#admin/${s.id}`, "Add an admin", "next"),
    body: `<h2>Who runs it</h2>
      ${a.length ? `<ul class="rows">${a.map(x => `<li class="row"><span><b>${esc(x.name || x.email)}</b>${x.name ? `<span class="small">${esc(x.email)}</span>` : ""}</span><button class="link" data-rm="${x.id}" aria-label="Remove ${esc(x.name || x.email)}">Remove</button></li>`).join("")}</ul>
        ${link(`#admin/${s.id}`, "Add another admin")}` : `<p class="muted">Nobody yet. You can still set it up yourself.</p>${link(`/admin?id=${s.id}`, "Open this school")}`}
      ${formErr}
      <h2>Details</h2>
      ${facts([["Open to fans", s.published ? "Yes" : "Not yet"], ["Teams", s.teams.length], ["Pass price", money(s.pass_price_cents)], ["Passes end", longDay(s.season_ends)]])}
      <div class="actions">${link(`#edit/${s.id}`, "Change name or colors")}${link("#", "Back to schools")}</div>`
  });
  app.querySelectorAll("[data-rm]").forEach(b => onTap(b, async () => { await ask(db.from("school_staff").delete().eq("id", b.dataset.rm)); go(`#school/${id}`); }, "Tap again to remove"));
}

function addSchool() {
  const d = draft = draft && !draft.id ? draft : { name: "", mascot: "", town: "", colors: null };
  nameForm(d, 1, "#", () => go("#colors"));
}
async function edit(load, id) {
  if (!find(id)) await load(loadSchools());
  const s = find(id); if (!s) return go("#");
  const d = draft = draft?.id === id ? draft : { id, name: s.name, mascot: s.mascot, town: s.town || "", colors: s.colors };
  nameForm(d, 0, `#school/${id}`, () => go("#colors"));
}
function nameForm(d, step, back, next) {
  show({
    title: d.id ? "School name" : "Which school?", step, colors: d.colors, focus: "name",
    body: `<form novalidate>${field("name", "School name", d.name, `maxlength="80" autocomplete="off" placeholder="Lincoln High"`)}
      ${field("mascot", "Mascot", d.mascot, `maxlength="40" autocomplete="off" placeholder="Eagles"`)}
      ${field("town", "Town", d.town, `maxlength="60" autocomplete="off"`)}${actions("Next", "Cancel", back)}</form>`
  });
  onSubmit(() => {
    for (const k of ["name", "mascot", "town"]) d[k] = tidy($(k).value);
    need("name", "Enter the school’s name."); need("mascot", "Enter the mascot."); need("town", "Enter the town.");
    const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
    if (schools.some(s => s.id !== d.id && s.id !== d.saved && same(s.name, d.name) && same(s.mascot, d.mascot) && same(s.town || "", d.town))) throw { field: "name", say: "You’ve already added this school." };
    next();
  });
}

function colors() {
  const d = draft; if (!d) return go("#");
  const c = colorPicker(d.colors);
  show({
    title: d.id ? "School colors" : "Pick their colors", say: "The top of this page shows how they’ll look.", step: d.id ? 0 : 2, colors: c.value(),
    body: `<form novalidate>${c.html}${actions(d.id ? "Save" : "Next", "Back", d.id ? `#edit/${d.id}` : "#add")}</form>`
  });
  c.wire();
  app.querySelector("a.btn").addEventListener("click", () => d.colors = c.value());
  onSubmit(async () => {
    d.colors = c.value();
    if (!d.id) return go("#admin");
    const { id, name, mascot, town, colors } = d;
    await save(db.from("schools").update({ name, mascot, town, colors: { ...find(id).colors, ...colors } }).eq("id", id));
    draft = null; go(`#school/${id}`);
  });
}

// The id is the school's short name in web addresses. It can't change later, so it comes from the name and town.
async function createSchool(d) {
  const base = slug(d.name).length > 1 ? slug(d.name) : slug("school", d.name);
  for (const id of [base, slug(d.name, d.mascot), slug(d.name, d.town), ...[2, 3, 4, 5].map(n => `${base}-${n}`)]) {
    const { error } = await db.from("schools").insert({ id, name: d.name, mascot: d.mascot, town: d.town, colors: d.colors });
    if (!error) return id;
    if (error.code !== "23505") throw error;
  }
  throw new Error("no free short name");
}

// With a school: adds an admin to it. Without: the last step of adding one.
async function admin(load, id) {
  if (id && !find(id)) await load(loadSchools());
  const s = id && find(id), d = draft;
  if (id ? !s : !d || d.id) return go("#");
  show({
    title: "Who runs it at the school?", say: "They’ll sign in with this email.", step: s ? 0 : 3, colors: (s || d).colors, focus: "aname",
    body: `<form novalidate>${field("aname", "Their name", "", `maxlength="80" autocomplete="off"`)}${field("aemail", "Their email", "", EMAIL)}
      ${actions(s ? "Add admin" : "Add school", s ? "Cancel" : "Back", s ? `#school/${s.id}` : "#colors")}</form>`
  });
  onSubmit(async () => {
    const name = need("aname", "Enter their name."), email = needEmail("aemail");
    if (s && admins(s).some(x => x.email === email)) throw { field: "aemail", say: "That email is already an admin here." };
    if (!s && !d.saved) d.saved = await createSchool(d); // kept, so trying again after a dropped connection doesn't add the school twice
    const { error } = await db.from("school_staff").insert({ school_id: s ? s.id : d.saved, role: "admin", name, email });
    if (error && error.code !== "23505") throw error;
    const to = s || d; draft = null;
    show({
      title: s ? `${name} is added` : `${full(to)} is added`, say: "The app doesn’t email them for you yet. Here’s a note you can send.", colors: to.colors,
      next: link(`#school/${s ? s.id : d.saved}`, "Done", "next"),
      body: noteBlock(name, email, `Home Field Advantage for ${full(to)}`, noteFor(name, `You’re set up to run Home Field Advantage for ${full(to)}.`))
    });
    wireCopy();
  });
}

begin(() => {
  if (!me.owner) return;
  menu([["Schools", "#"], ["Add a school", "#add"]], [], `Owner, ${me.email}`);
  return { "": home, school, add: addSchool, edit, colors, admin };
}, "the owner");
