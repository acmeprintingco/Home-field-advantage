# Home Field Advantage

Fundraising pass demo: buy one pass, save at local businesses all season, and back the team.

This is a demo. Payments are simulated and the businesses are samples.

Static site (`index.html`), deployed on Vercel. No build step.

## Real version (branch `real-version`)

The live demo keeps everything in the visitor's browser. This branch adds the database for the real version.

- `supabase/migrations/` holds the tables, access rules and redemption logic for Supabase.
- `supabase/tests/run.sh` checks them on a throwaway local Postgres.
- Payments are not included yet. A school admin issues passes until Stripe is added.
