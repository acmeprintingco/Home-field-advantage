# Home Field Advantage

Fundraising pass demo: buy one pass, save at local businesses all season, and back the team.

This is a demo. Payments are simulated and the businesses are samples.

Static site (`index.html`), deployed on Vercel. No build step.

## Real version (branch `real-version`)

The live demo keeps everything in the visitor's browser. This branch adds the database for the real version.

- `supabase/migrations/` holds the tables, access rules and redemption logic for Supabase.
- `signin.html` is the sign-in page at `/signin`, and `session.js` is the shared sign-in code for later pages. The demo (`index.html`) doesn't use either.
- `app.html` is every page behind sign-in: `/owner`, `/admin`, `/coach`, `/business` and `/pass`. `app.js` has the shared parts (drawing screens, forms, colors, menu, moving between screens) and `screens/` has one file per role. Which record to open comes from `?id=`; the database's access rules decide who can see or save it.
- `app.css` is the new design, shared by every real page. A page sets `--main`, `--dark` and `--acc` to a school's colors.
- `supabase/tests/run.sh` checks the database rules on a throwaway local Postgres.
- Payments are not included yet. A school admin issues passes until Stripe is added.

- Waiting for Jared's yes: `supabase/migrations/20261230193000_fix_pass.sql` lets a school admin correct or cancel a pass. Until it is applied to the hosted database, that one screen says it isn't switched on yet.

### Sign-in by emailed code

A person enters their email, gets a code, and sees what that email is linked to. `my_access()` in the database decides that from the staff, business contact and pass lists. Anyone can request a code, and an email that isn't on a list sees nothing.

Sign-in stays switched off until each step below is done. **Each one changes a live service, so each needs Jared's yes.**

1. Done December 30, 2026. Supabase database: apply `supabase/migrations/20261230175154_sign_in.sql`.
2. Supabase, Authentication settings. Connect an email service such as Resend first (custom SMTP): free projects created after June 3, 2026 can't edit email templates without one, and Supabase's own sender only reaches members of its team.
   - Keep **Confirm email** on and anonymous sign-ins off.
   - Set the email code to expire after 600 seconds. Any code length from 6 to 10 digits works.
   - Paste `supabase/templates/code.html` into both the **Confirm sign up** and **Magic link or OTP** templates, with the subject from `supabase/config.jsonc`.
3. Done December 30, 2026 for Preview on `real-version` only; add Production before going live. Vercel: add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (starts with `sb_publishable_`), for Preview only at first. Vercel only uses new settings on the next build, so push or redeploy after changing them.
4. Owner: add their login email, in lowercase, to `platform_admins`.

A sign-in belongs to one web address, so signing in on the main site doesn't carry over to a school's own subdomain.

To try it on a computer with Docker, run `supabase start`, then `node tests/signin.test.js`, `node tests/owner.test.js` and `node tests/admin.test.js` for the browser checks, one at a time. The owner and admin checks empty the local copy first. Set `SHOTS=<folder>` to save a picture of each screen.
