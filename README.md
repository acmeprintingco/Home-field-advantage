# Home Field Advantage

A school fundraising app: buy one season pass, use deals at local businesses, and back a team.

Static site on Vercel with a Supabase database. No build step. New work goes on `real-version` and reaches `main`, the live site, through a pull request.

- `index.html` is the front page. It works even if sign-in is off or the database is down. Its picture, `front-phone.webp`, is an Adobe Stock photo (371359161, free license) with the app's gold staff screen placed on the phone; the school and restaurant are made up. If that screen changes, redo the picture.
- `featured.js` is the featured deals on the front page: the three newest live deals from schools open to fans, one per business, each with up to three teams and a plus for the rest. A deal with no teams picked counts for every team at the school. It only reads what the database already shows anyone. Until a school opens, it shows labelled examples from `sample/data.js`.
- `demo.html` is the sample schools, at `/demo`, `/tigers` and `/bison`. They run the real app's screens on made-up data, so a change to `screens/`, `app.js` or `app.css` shows up there too. `sample/data.js` has the two schools and their teams (rosters, coaches and schedules, all invented), `sample/db.js` stands in for sign-in and the database, and `sample/tour.js` has the pages only the sample needs. Everything stays in the visitor's browser. When a screen starts using a new table or database action, add it to `sample/db.js`.

## The real app

- `supabase/migrations/` holds the tables, access rules and redemption logic for Supabase.
- `signin.html` is the sign-in page at `/signin`, and `session.js` is the shared sign-in code for later pages. The sample schools don't use either.
- `app.html` is every page behind sign-in: `/owner`, `/admin`, `/coach`, `/business` and `/pass`. `app.js` has the shared parts (drawing screens, forms, colors, menu, moving between screens) and `screens/` has one file per role. Which record to open comes from `?id=`; the database's access rules decide who can see or save it.
- `icons.js` has the icon at the top of each screen: the foam finger, or the sport of the fan's or coach's team, worked out from the team's name. `icon.svg` and `icon.png` are the browser tab and use the same simple foam finger. `apple-touch-icon.png` is the phone home screen and has the full drawing, thumb and all. The front page, sign-in, `app.html` and `demo.html` each hold their own copy of the foam finger, so change all of them together. When a tab or home screen picture changes, raise the `?v=` number on its links so browsers fetch it again.
- `app.css` is the new design, shared by every real page. A page sets `--main`, `--dark` and `--acc` to a school's colors.
- `supabase/tests/run.sh` checks the database rules on a throwaway local Postgres.
- Who the button says to show ("Show the wait staff") is each business's choice, from the list in `SHOW_TO` in `app.js`. The database allows the same list, so change both together. `supabase/migrations/20261231150442_show_to.sql` adds it. Applied to the hosted database December 31, 2026.
- What a pass could save is added up in `app.js` (`savings`) from `deals.value_cents`, the rough dollar amount a business or school gives each deal. One-time deals count once and every other deal counts once a month until the pass ends, even "every visit" ones. Deals with no amount are left out. Pass holders see what's left to save, school admins see the total for a new pass, and the sample's buying steps show it before someone pays. `supabase/migrations/20270101150000_deal_value.sql` lets the app save the amount. **Not applied to the hosted database yet; it needs Jared's yes, and goes in before the site does**, because without it deals can't be added or changed.
- The how-it-works demo in `screens/pass.js` plays once per phone, the first time someone opens a deal. It's drawn by the page, not a video file, so it always shows that business's own deal and button.
- Payments are not included yet. A school admin issues passes until Stripe is added.
- `supabase/migrations/20261230193508_fix_pass.sql` lets a school admin correct or cancel a pass. Applied to the hosted database December 30, 2026.

### Sign-in by emailed code

A person enters their email, gets a code, and sees what that email is linked to. `my_access()` in the database decides that from the staff, business contact and pass lists. Anyone can request a code, and an email that isn't on a list sees nothing.

Sign-in stays switched off until each step below is done. **Each one changes a live service, so each needs Jared's yes.**

1. Done December 30, 2026. Supabase database: apply `supabase/migrations/20261230175154_sign_in.sql`.
2. Supabase, Authentication settings. Connect an email service such as Resend first (custom SMTP): free projects created after June 3, 2026 can't edit email templates without one, and Supabase's own sender only reaches members of its team.
   - Keep **Confirm email** on and anonymous sign-ins off.
   - Set the email code to expire after 600 seconds. Any code length from 6 to 10 digits works.
   - Paste `supabase/templates/code.html` into both the **Confirm sign up** and **Magic link or OTP** templates, with the subject from `supabase/config.jsonc`.
3. Preview on `real-version` and Production each need their own copy of both. To check the live site, open `/api/config` there: it names the setting that is missing or wrong, never its value. Vercel: add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (starts with `sb_publishable_`), one pair for each. The key must start exactly that way, with no quote marks or spaces before it. Vercel only uses new settings on the next build, so push or redeploy after changing them.
4. Owner: add their login email, in lowercase, to `platform_admins`.

A sign-in belongs to one web address, so signing in on the main site doesn't carry over to a school's own subdomain.

### If something goes wrong on the live site

In Vercel, open Deployments, then the last good production deployment, and choose **Instant Rollback**. The rollback stays in place, and later pushes to `main` don't go live, until someone undoes it in Vercel. Then revert the pull request so `main` matches. Rolling back the site doesn't change the database.

To try it on a computer with Docker, run `supabase start`, then the browser checks: `node tests/<name>.test.js` for `signin`, `coach`, `business`, `pass`, `owner` and `admin`. The owner and admin checks empty the local copy first, so run those two one at a time, after the others. Set `SHOTS=<folder>` to save a picture of each screen. `node tests/sample.test.js` walks through the sample schools, `node tests/import.test.js` checks reading rosters and schedules, and `node tests/featured.test.js` checks the featured deals. None of them needs a database.
