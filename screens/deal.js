// Setting up a deal: three short questions the first time, one form after that. Used by businesses and school admins.
const DEAL_IDEAS = ["Free item with a purchase", "A few dollars off something popular", "Buy one, get one"];
const teamNames = (ids, teams) => !ids ? "Everyone" : ids.map(i => teams.find(t => t.id === i)?.name || "A team").join(", ");
const changeOf = d => [].concat(d.deal_changes || [])[0]; // the change waiting for the school's OK, if any
const dealFacts = (d, teams) => facts([["How often", LIMITS[d.use_limit]], ["Who can use it", teamNames(d.team_ids, teams)], ...(d.fine_print ? [["Rules", d.fine_print]] : [])]);

const amount = cents => cents ? money(cents) : "Not given";
const amountField = cents => field("val", "About how much does it save them?", cents ? (cents / 100).toFixed(cents % 100 ? 2 : 0) : "", `inputmode="decimal" maxlength="8" autocomplete="off" placeholder="5"`, "In dollars, on a typical visit. It counts toward what the pass can save. Leave it blank if you’re not sure.");
function readAmount() {
  const v = $("val").value.replace(/[$\s]/g, ""); if (!v) return 0;
  if (!/^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(v) || +v > 1000) throw { field: "val", say: "Enter a dollar amount, like 5 or 3.50." };
  return Math.round(v * 100);
}

// deal: the one to change, or null for a new one. done(result) gets "pending", "live" or "change_pending".
function dealForm({ business, deal, teams, title, say, colors, brand, back, saveText, done, remove }) {
  const d = deal || { deal: "", use_limit: "monthly", fine_print: "", team_ids: null };
  show({
    title, say, colors, brand, focus: "dl",
    body: `<form novalidate>${field("dl", "What does a pass holder get?", d.deal, `maxlength="200" autocomplete="off" placeholder="Free cookie with any coffee"`)}
      ${amountField(d.value_cents)}
      ${choice("lim", "How often can someone use it?", Object.entries(LIMITS), d.use_limit)}
      ${field("fine", "Any rules?", d.fine_print, `maxlength="300" autocomplete="off" placeholder="One cookie per visit"`, "Leave this blank if there aren’t any.")}
      ${teams.length > 1 ? `<fieldset><legend>Who can use it?</legend><label class="check"><input type="checkbox" id="all"${d.team_ids ? "" : " checked"}>Everyone</label>
        <div id="some"${d.team_ids ? "" : " hidden"}>${teams.map(t => `<label class="check"><input type="checkbox" name="tm" value="${t.id}"${d.team_ids?.includes(t.id) ? " checked" : ""}>${esc(t.name)} fans</label>`).join("")}</div></fieldset>` : ""}
      ${actions(saveText, "Cancel", back)}${remove ? `<button type="button" class="link" id="rm">Take this deal off the pass</button>` : ""}</form>`
  });
  if ($("all")) $("all").onchange = e => $("some").hidden = e.target.checked;
  onSubmit(async () => {
    const text = need("dl", "Say what they get."), cents = readAmount();
    const ids = $("all") && !$("all").checked ? [...app.querySelectorAll("[name=tm]:checked")].map(x => x.value) : $("all") ? null : d.team_ids;
    if (ids && !ids.length) throw { say: "Pick at least one team, or choose Everyone." };
    await done(await saveDeal(business, deal?.id, text, $("lim").value, tidy($("fine").value), ids, cents));
  });
  onTap($("rm"), remove, "Tap again to take it off");
}
const saveDeal = (business, id, text, limit, fine, teams, cents) => ask(db.rpc("save_deal", { p_business: business, p_deal: id || null, p_text: text, p_limit: limit, p_fine: fine, p_teams: teams, p_value_cents: cents }));
