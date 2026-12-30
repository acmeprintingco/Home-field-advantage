// Checks reading rosters and schedules. `node tests/import.test.js`; needs nothing else.
const { parseRoster, parseSchedule, readDate, readTime } = require("../screens/import.js");
const assert = require("assert"), eq = assert.deepStrictEqual;
const roster = t => parseRoster(t).players.map(p => `${p.jersey} ${p.name}`);

eq(roster("7 Ann Example\n#12 Bo Example\nCy Example, 22\nDee Example 30\n4. Ed O’Example"), ["7 Ann Example", "12 Bo Example", "22 Cy Example", "30 Dee Example", "4 Ed O’Example"]);
eq(roster("#\tName\tGrade\tPosition\n07\tAnn Example\tSr.\tQB\n22\tBo Example\t11\tRB/LB"), ["7 Ann Example", "22 Bo Example"]);
eq(roster("Example, Ann, 7\n22,Bo Example,12,WR"), ["7 Ann Example", "22 Bo Example"]);
eq(roster("Name, Number\nJosé Muñoz, 5"), ["5 José Muñoz"]);
eq(parseRoster("7 Ann Example\n7 Bo Example\nCy Example\n99").skipped.length, 3);
eq([readDate("8/28/2027"), readDate("Fri, Aug 28, 2027"), readDate("2027-02-30"), readDate("8/5/27")], ["2027-08-28", "2027-08-28", null, "2027-08-05"]);
eq([readTime("7:00 PM"), readTime("7pm"), readTime("19:30"), readTime("TBA"), readTime("12:15 am"), readTime("soon"), readTime("7")], ["19:00", "19:00", "19:30", null, "00:15", undefined, undefined]);

let r = parseSchedule('Date,Time,Opponent,Home/Away,Location,Result\n8/28/2027,7:00 PM,"Perkins, West",Away,"Grant, NE",\n9/4/2027,TBA,vs Example High,,,W 28-14\nbad,7pm,Nobody,,,', "Football");
eq(r.events.map(e => [e.event_date, e.event_time, e.opponent, e.home_away, e.location, e.result]), [["2027-08-28", "19:00", "Perkins, West", "Away", "Grant, NE", null], ["2027-09-04", null, "Example High", "Home", null, "W 28-14"]]);
eq(r.skipped.length, 1);
r = parseSchedule("Date\tOpponent\n8/28/2027\t@ Example High", "Football"); eq([r.events[0].opponent, r.events[0].home_away], ["Example High", "Away"]);
eq(parseSchedule("hello", "Football").events, []);

const ev = (...l) => ["BEGIN:VEVENT", ...l, "END:VEVENT"].join("\r\n");
r = parseSchedule(["BEGIN:VCALENDAR", ev("DTSTART;TZID=America/Chicago:20270828T190000", "SUMMARY:North High Owls Varsity Football @ Example\r\n  High", "LOCATION:Grant\\, NE"), ev("DTSTART;VALUE=DATE:20270904", "SUMMARY:Football vs. South High", "DESCRIPTION:W 28-14"),
  ev("DTSTART:20270905T190000", "SUMMARY:Volleyball vs. South High"), ev("DTSTART:20270906T190000", "SUMMARY:Football vs. Gone", "STATUS:CANCELLED"), "END:VCALENDAR"].join("\r\n"), "Football", ["North High", "Owls"]);
eq(r.events.map(e => [e.event_date, e.event_time, e.opponent, e.home_away, e.location, e.result]), [["2027-08-28", "19:00", "Example High", "Away", "Grant, NE", null], ["2027-09-04", null, "South High", "Home", null, "W 28-14"]]);
assert(/has 3 events/.test(r.note));
console.log("=== import: all passed");
