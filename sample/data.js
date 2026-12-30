// The two sample schools: made-up people, businesses and numbers. Everything stays in the visitor's own browser.
const SAMPLES = {
  tigers: {
    name: "Dundy County-Stratton", mascot: "Tigers", logo: "/sample/tigers.png", town: "Benkelman, NE", colors: { main: "#7A1E2C", dark: "#13214A", acc: "#E0B53E" },
    rivals: ["Perkins County", "Hitchcock County", "Wallace", "Maywood-Hayes Center", "Southwest", "Arapahoe", "Medicine Valley", "Sutherland"],
    // team, coach, goal, passes credited to the whole team, then [jersey, passes] for each player
    teams: [["Football", "Dan Weber", 150, 14, [[7, 23], [12, 17], [22, 31], [54, 9]]], ["Volleyball", "Kara Lutz", 80, 6, [[2, 12], [9, 18], [11, 9], [15, 14]]], ["Boys Basketball", "Tom Fritzler", 80, 5, [[3, 11], [10, 15], [24, 8]]], ["Girls Basketball", "Jill Hansen", 80, 7, [[4, 9], [13, 16], [21, 12]]], ["Track & Field", "Rob Kuhlman", 60, 4, [[5, 10], [8, 7]]]],
    // business, kind, address, owner, then its deals: [deal, how often, rules, times used, more]
    businesses: [
      ["Mario’s Brick Oven", "Food", "214 Main St", "Mario Rossi", [["$5 off any large pizza", "monthly", "Dine-in or pickup", 71], ["Free 2-liter with any family meal", "monthly", "Dine-in or pickup", 18, { teams: ["Football"] }]]],
      ["Sunrise Coffee Co.", "Food", "9 Depot Square", "Jen Haddix", [["Free pastry with any drink", "monthly", "One pastry per visit", 88], ["Free hot chocolate on home game days", "unlimited", "Any home game day", 0, { pending: true }]]],
      ["Taqueria El Sol", "Food", "77 River Rd", "Luis Ortega", [["Free chips and queso with any entrée", "unlimited", "Dine-in only", 102]]],
      ["Lakeside Lanes", "Fun", "1200 Shoreline Dr", "Gary Pfeifer", [["Free shoe rental for up to 4", "monthly", "Not on league nights", 27, { change: { deal: "Free shoe rental for up to 2", use_limit: "monthly" } }]]],
      ["Main Street Cinema", "Fun", "140 Main St", "Tom Weller", [["$3 off any movie ticket", "unlimited", "One ticket per visit", 49]]],
      ["The Sport Shack", "Shopping", "3 Commerce Pkwy", "Brett Kunkel", [["20% off cleats, gloves and bats", "once", "Full-price items only", 21, { teams: ["Football", "Track & Field"] }]]],
      ["Pinecrest Hardware", "Shopping", "60 Pinecrest Blvd", "Dale Shaw", [["15% off one item", "once", "Not power tools or gift cards", 30]]],
      ["Glow Car Wash", "Services", "880 Route 9", "Chris Odle", [["$10 off the Ultimate wash", "once", "Not with memberships", 26]]],
      ["Fresh Cuts Barbershop", "Services", "31 Oak St", "Marcus Bell", [["$5 off any haircut", "monthly", "", 38]]],
      ["Prairie Rose Bakery", "Food", "712 Chief St", "Linda Weers", [["Free cookie with any coffee", "monthly", "One cookie per visit", 0, { pending: true }]]],
      ["Benkelman Flower Shop", "Shopping", "505 Chief St", "Rachel Fries", []]
    ]
  },
  bison: {
    name: "McCook", mascot: "Bison", logo: "/sample/bison.png", town: "McCook, NE", colors: { main: "#B8001F", dark: "#0B0B0C", acc: "#FFFFFF" },
    rivals: ["North Platte", "Gothenburg", "Lexington", "Holdrege", "Ogallala", "Cozad", "Sidney", "Broken Bow"],
    teams: [["Football", "Matt Ricketts", 200, 15, [[3, 28], [21, 19], [44, 22]]], ["Volleyball", "Erin Polk", 100, 9, [[8, 34], [12, 11], [17, 15]]], ["Boys Basketball", "Steve Cramer", 100, 6, [[5, 16], [23, 13]]], ["Girls Basketball", "Amy Dietz", 100, 7, [[2, 18], [14, 10]]], ["Wrestling", "Josh Peck", 60, 3, [[14, 12], [31, 9]]], ["Track & Field", "Lisa Vrbas", 80, 5, [[6, 11], [19, 8]]]],
    businesses: [
      ["Red Willow Pizza Co.", "Food", "118 W B St", "Nick Bauer", [["$5 off any large pizza", "monthly", "Dine-in or pickup", 81], ["Team night: 15% off your whole order", "monthly", "Dine-in only", 14, { teams: ["Volleyball"] }]]],
      ["Norris Ave Diner", "Food", "210 Norris Ave", "Carol Hinz", [["Free coffee with any breakfast", "monthly", "Until 11 am", 96], ["Free pancake stack on Saturday mornings", "monthly", "Before 11 am", 0, { pending: true }]]],
      ["Bison Bean Coffee", "Food", "402 Norris Ave", "Tasha Molcyk", [["Second drink half off", "unlimited", "Equal or lesser value", 150]]],
      ["Frontier Lanes", "Fun", "1501 W 5th St", "Ron Sis", [["One free game per visit", "unlimited", "Shoe rental not included", 37, { change: { deal: "One free game per month", use_limit: "monthly" } }]]],
      ["Prairie Cinema 4", "Fun", "220 Norris Ave", "Pete Garcia", [["$2 off any movie ticket", "unlimited", "One ticket per visit", 62]]],
      ["High Plains Outfitters", "Shopping", "1209 E 11th St", "Alex Hoyt", [["20% off one item", "once", "Full-price items only", 24]]],
      ["Heritage Hardware", "Shopping", "906 W 1st St", "Bill Stamm", [["10% off your purchase", "once", "Not power tools or gift cards", 33]]],
      ["Sparkle Express Wash", "Services", "1810 E 11th St", "Kelsey Ruff", [["$8 off the top wash", "once", "Not with memberships", 30]]],
      ["Main Street Barber Co.", "Services", "305 Norris Ave", "Andre Collins", [["$5 off any haircut", "monthly", "", 47]]],
      ["Sandhills Smokehouse", "Food", "1102 W B St", "Dustin Kaiser", [["Free side with any plate", "monthly", "Dine-in or carryout", 0, { pending: true }]]],
      ["McCook Floral", "Shopping", "315 Norris Ave", "Janet Ochsner", []]
    ]
  }
};
const FIRST = ["Megan", "Tyler", "Ashley", "Dan", "Brooke", "Ryan", "Kari", "Luke", "Holly", "Grant", "Tessa", "Cole", "Nina", "Wade", "Paige", "Seth"], LAST = ["Schultz", "Harsh", "Kroeger", "Novak", "Wilkinson", "Pankonin", "Schlake", "Brandt", "Fields", "Hobbs", "Jensen", "Keller", "Lang", "Mercer", "Owens", "Pratt", "Reyes"];
const mailOf = name => name.toLowerCase().replace(/[^a-z]+/g, ".") + "@example.com";

// Builds the tables a school starts with, in the same shape as the real database. Dates are set around today.
function sampleTables(id) {
  const s = SAMPLES[id], day = 864e5, now = Date.now(), ago = d => new Date(now - d * day).toISOString(), date = d => { const t = new Date(now + d * day); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  const year = new Date().getFullYear() + (new Date().getMonth() > 6 ? 1 : 0), ends = `${year}-08-31`;
  const t = { schools: [{ id, name: s.name, mascot: s.mascot, town: s.town, colors: s.colors, pass_price_cents: 2500, season_ends: ends, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, published: true }],
    teams: [], school_staff: [{ id: "you", school_id: id, team_id: null, role: "admin", name: "Sam Porter", email: "school.admin@example.com" }], players: [], events: [], businesses: [], business_contacts: [], deals: [], deal_changes: [], passes: [], redemptions: [] };
  const teamId = n => n.toLowerCase().replace(/[^a-z]+/g, "-");
  s.teams.forEach(([name, coach, goal, whole, players], i) => {
    const team_id = teamId(name), meet = /Track|Wrestling/.test(name);
    t.teams.push({ id: team_id, school_id: id, slug: team_id, name, goal_passes: goal, sort: i });
    t.school_staff.push({ id: "c-" + team_id, school_id: id, team_id, role: "coach", name: coach, email: mailOf(coach) });
    for (const [jersey, sold] of [[null, whole], ...players]) {
      const player_id = jersey && `${team_id}-${jersey}`;
      if (jersey) t.players.push({ id: player_id, team_id, jersey: String(jersey), name: "Sample Player", active: true });
      for (let k = 0; k < sold; k++) { const n = t.passes.length, holder_name = `${FIRST[n % 16]} ${LAST[n % 17]}`; t.passes.push({ id: "p" + n, school_id: id, pass_no: 101 + n, team_id, player_id, holder_name, holder_email: mailOf(holder_name), amount_cents: 2500, ends, status: "active", member_name: null, member_email: null, member_changes: 0 }); }
    }
    for (let k = 0; k < 9; k++) {
      const d = k * 7 - 19 + i, home = k % 2 === 0, rival = s.rivals[(k + i * 3) % s.rivals.length];
      t.events.push({ id: `${team_id}-e${k}`, team_id, event_date: date(d), event_time: meet ? "10:00" : "19:00", opponent: meet ? `${rival} Invitational` : rival, home_away: home ? "Home" : "Away", event_type: meet ? "Meet" : "Game", location: home ? `${s.name} High School` : rival, result: d >= 0 ? null : meet ? ["1st of 8", "3rd of 10", "2nd of 6"][k % 3] : k % 3 === 1 ? "L 14-21" : `W ${28 + k * 3}-${7 + k * 2}` });
    }
  });
  // The fan a visitor plays until they buy a pass of their own.
  Object.assign(t.passes[0], { holder_name: "Jordan Ellis", holder_email: "jordan.ellis@example.com" });
  s.businesses.forEach(([name, category, address, owner, deals], i) => {
    const business_id = "b" + i;
    t.businesses.push({ id: business_id, school_id: id, name, category, address, status: deals.some(d => !d[4]?.pending) ? "live" : "invited", paused_until: null });
    t.business_contacts.push({ business_id, name: owner, email: mailOf(owner) });
    deals.forEach(([deal, use_limit, fine_print, uses, more = {}], j) => {
      const deal_id = `${business_id}-d${j}`;
      t.deals.push({ id: deal_id, business_id, deal, use_limit, fine_print, team_ids: more.teams ? more.teams.map(teamId) : null, status: more.pending ? "pending" : "live", created_at: more.pending ? ago(.2 + i / 10) : ago(100 - i - j) });
      if (more.change) t.deal_changes.push({ id: "ch-" + deal_id, deal_id, remove: false, team_ids: null, requested_at: ago(.1), ...more.change });
      for (let k = 0; k < uses; k++) { const p = t.passes[1 + (k * 7 + i * 13) % (t.passes.length - 1)]; t.redemptions.push({ id: `${deal_id}-r${k}`, pass_id: p.id, deal_id, redeemed_at: ago(.1 + k * 80 / uses), redeemed_by: p.holder_name, undone_at: null }); }
    });
  });
  t.redemptions.push({ id: "mine", pass_id: "p0", deal_id: "b2-d0", redeemed_at: ago(3), redeemed_by: "Jordan Ellis", undone_at: null });
  return t;
}
